import type { GroupPrimitive, Scene, ScenePrimitive } from '@retikz/core';
import { encodePropertyPath } from '@retikz/foundation';
import { SCENE_ROOT_IDENTITY } from '@retikz/reconciler';
import type { SceneBinding, SceneCommit, SceneIdentity, SceneOccurrence } from '@retikz/reconciler';

import { isPaintResourceRef } from '../_shared';
import { RetikzRenderError, RetikzRenderErrorCode } from '../error';

/** 运行时已提交的完整场景与节点拓扑快照 */
export type SceneRuntimeSnapshot = Readonly<{
  /** 快照对应的会话修订号 */
  revision: number;
  /** 按只读契约消费的完整场景对象 */
  scene: Scene;
  /** 场景文档根节点对应的稳定标识（不指向具体图元） */
  root: SceneIdentity;
  /** 与场景中所有图元出现位置一一对应的拓扑列表 */
  topology: ReadonlyArray<SceneOccurrence>;
}>;

/** 一个已布局的出现位置；旧帧与新帧共享未变化的节点 */
type FrameNode = Readonly<{
  binding: SceneBinding;
  primitive: ScenePrimitive;
  children: ReadonlyArray<FrameNode>;
}>;

/** `RenderSceneFrame.prepare` 返回的事务式候选帧句柄 */
export type PreparedSceneFrame = Readonly<{
  snapshot: SceneRuntimeSnapshot;
  visitChanges: (
    visit: (identity: SceneIdentity, before?: ScenePrimitive, after?: ScenePrimitive) => void,
    includePaintUsers?: boolean,
  ) => void;
  rootOf: (identity: SceneIdentity) => FrameNode;
  commit: () => void;
  rollback: () => void;
}>;

type Location = { node: FrameNode; parent: string };

type SceneFrameState = {
  locations: Map<string, Location>;
  paintUsers: Set<string>;
  roots: ReadonlyArray<FrameNode>;
  current: SceneRuntimeSnapshot | undefined;
};

const keyOf = (identity: SceneIdentity) => encodePropertyPath(identity.path);

const rootKey = keyOf(SCENE_ROOT_IDENTITY);

const throwScenePatchInvalidError = (message: string): never => {
  throw new RetikzRenderError(RetikzRenderErrorCode.RuntimeScenePatchInvalid, message);
};

/** 同批结构变化只建立一次兄弟链，顺序在准备完毕后一次性投影 */
class FrameSiblingOrder {
  private readonly links = new Map<string, { previous?: string; next?: string }>();
  private first?: string;
  private last?: string;

  constructor(initialKeys: Iterable<string>) {
    for (const key of initialKeys) this.insert(key);
  }

  /** 移除指定兄弟键 */
  remove(key: string): void {
    const link = this.links.get(key) ?? throwScenePatchInvalidError('Missing sibling');
    if (link.previous) this.links.get(link.previous)!.next = link.next;
    else this.first = link.next;
    if (link.next) this.links.get(link.next)!.previous = link.previous;
    else this.last = link.previous;
    this.links.delete(key);
  }

  /** 将键插入指定锚点之前；省略锚点时追加至末尾 */
  insert(key: string, before?: string): void {
    const anchor =
      before === undefined
        ? undefined
        : (this.links.get(before) ?? throwScenePatchInvalidError('Invalid sibling anchor'));
    const previous = anchor ? anchor.previous : this.last;
    this.links.set(key, { previous, next: before });
    if (previous) this.links.get(previous)!.next = key;
    else this.first = key;
    if (anchor) anchor.previous = key;
    else this.last = key;
  }

  /** 按当前链表顺序遍历全部兄弟键 */
  *keys(): IterableIterator<string> {
    for (let key = this.first; key !== undefined; key = this.links.get(key)!.next) yield key;
  }
}

const buildGroupWithChildren = (
  own: Omit<GroupPrimitive, 'children'>,
  children: ReadonlyArray<FrameNode>,
): GroupPrimitive => {
  let primitives: Array<ScenePrimitive> | undefined;
  const result = {
    type: 'group' as const,
    get children() {
      return (primitives ??= children.map(node => node.primitive));
    },
  } as GroupPrimitive;
  for (const key of Object.keys(own)) {
    if (key === 'children' || key === 'type') continue;
    (result as Record<string, unknown>)[key] = (own as Record<string, unknown>)[key];
  }
  return result;
};

const applySceneRootFields = (
  scene: Scene,
  root: NonNullable<Extract<SceneCommit, { kind: 'patch' }>['root']>,
): Scene => {
  const { layout, resources, animations } = root;
  if (layout === undefined && resources === undefined && animations === undefined) return scene;

  return {
    ...scene,
    ...(layout === undefined ? {} : { layout }),
    ...(resources === undefined ? {} : { resources }),
    ...(animations === undefined ? {} : { animations }),
  };
};

/** 只在消费完整拓扑时展开保留树，快照不引用先前版本或事务 */
const buildSnapshot = (roots: ReadonlyArray<FrameNode>, scene: Scene, revision: number): SceneRuntimeSnapshot => {
  let topology: ReadonlyArray<SceneOccurrence> | undefined;

  return {
    revision,
    scene,
    root: SCENE_ROOT_IDENTITY,
    get topology() {
      if (topology) return topology;

      const result: Array<SceneOccurrence> = [];
      const visit = (
        items: ReadonlyArray<FrameNode>,
        parent: SceneIdentity,
        prefix: ReadonlyArray<string | number>,
      ) => {
        items.forEach((node, index) => {
          const primitivePath = [...prefix, index];
          result.push({
            ...node.binding,
            parent,
            primitivePath,
            ...(node.primitive.id === undefined ? {} : { publicId: node.primitive.id }),
          });
          if (node.children.length) visit(node.children, node.binding.identity, [...primitivePath, 'children']);
        });
      };
      visit(roots, SCENE_ROOT_IDENTITY, ['primitives']);

      return (topology = result);
    },
  };
};

/** 判断图元是否可能从引用的填充、描边或内嵌箭头中携带动画 */
export const doesPrimitiveUsePaintContent = (primitive: ScenePrimitive): boolean => {
  if (primitive.type === 'text' || primitive.type === 'group') return false;
  return (
    isPaintResourceRef(primitive.fill) ||
    isPaintResourceRef(primitive.stroke) ||
    (primitive.type === 'path' && (primitive.arrowStart !== undefined || primitive.arrowEnd !== undefined))
  );
};

/** 单次场景帧准备事务，隔离候选编辑、兄弟顺序投影与提交回滚 */
class SceneFrameTransaction {
  private readonly previous: SceneRuntimeSnapshot | undefined;
  private readonly oldRoots: ReadonlyArray<FrameNode>;
  private readonly oldIndex: Map<string, Location>;
  private readonly oldPaintUsers: Set<string>;
  private readonly full: boolean;
  private readonly index: Map<string, Location>;
  private readonly paintUsers: Set<string>;
  private readonly edits = new Map<string, Location | undefined>();
  private readonly undo = new Map<string, Location | undefined>();
  private readonly orders = new Map<string, FrameSiblingOrder>();
  private readonly dirty = new Set<string>();
  private roots: ReadonlyArray<FrameNode>;
  private scene: Scene;
  private committed = false;

  constructor(
    private readonly frameState: SceneFrameState,
    private readonly message: SceneCommit,
  ) {
    this.previous = frameState.current;
    this.oldRoots = frameState.roots;
    this.oldIndex = frameState.locations;
    this.oldPaintUsers = frameState.paintUsers;
    this.full = message.kind === 'snapshot';
    this.index = this.full ? new Map<string, Location>() : this.oldIndex;
    this.paintUsers = this.full ? new Set<string>() : this.oldPaintUsers;
    this.roots = this.full ? [] : this.oldRoots;
    this.scene = message.kind === 'snapshot' ? message.scene : this.previous!.scene;
  }

  /** 应用消息并构造事务式候选帧句柄 */
  build(): PreparedSceneFrame {
    const { message } = this;
    if (message.kind === 'snapshot') {
      this.roots = this.bind(this.scene.primitives, message.identities, rootKey);
    } else {
      if (message.root) this.scene = applySceneRootFields(this.scene, message.root);
      this.applyPatches(message.patches);
    }

    if (this.dirty.has(rootKey)) {
      this.roots = Array.from(this.keysOf(rootKey), key => this.project(key));
    }

    if (!this.full && this.roots !== this.oldRoots) {
      const { layout, resources, animations } = this.scene;
      const roots = this.roots;
      let items: Array<ScenePrimitive> | undefined;
      this.scene = {
        layout,
        resources,
        animations,
        get primitives() {
          return (items ??= roots.map(node => node.primitive));
        },
      };
    }

    const snapshot = buildSnapshot(this.roots, this.scene, message.revision);

    return {
      snapshot,
      visitChanges: (visit, includePaintUsers = false) => this.visitChanges(visit, includePaintUsers),
      rootOf: identity => this.rootOf(identity),
      commit: () => this.commit(snapshot),
      rollback: () => this.rollback(),
    };
  }

  private get(key: string): Location | undefined {
    return this.edits.has(key) ? this.edits.get(key) : this.index.get(key);
  }

  private requireLocation(key: string): Location {
    return this.get(key) ?? throwScenePatchInvalidError('Scene patch target is absent');
  }

  private bind(
    primitives: ReadonlyArray<ScenePrimitive>,
    identities: ReadonlyArray<SceneBinding>,
    parent: string,
  ): Array<FrameNode> {
    let cursor = 0;
    const visit = (primitive: ScenePrimitive, parentKey: string): FrameNode => {
      if (cursor >= identities.length) return throwScenePatchInvalidError('Missing scene binding');
      const binding = identities[cursor++];
      const key = keyOf(binding.identity);
      if (key === rootKey || this.get(key)) throwScenePatchInvalidError('Duplicate scene identity');

      const node: FrameNode = {
        binding,
        primitive,
        children: primitive.type === 'group' ? primitive.children.map(child => visit(child, key)) : [],
      };
      if (primitive.type === 'group' && this.get(key)) throwScenePatchInvalidError('Duplicate descendant identity');
      this.edits.set(key, { node, parent: parentKey });
      return node;
    };

    const result = primitives.map(primitive => visit(primitive, parent));
    if (cursor !== identities.length) throwScenePatchInvalidError('Excess scene bindings');
    return result;
  }

  private childrenOf(key: string): ReadonlyArray<FrameNode> {
    if (key === rootKey) return this.roots;
    const { node } = this.requireLocation(key);
    if (node.primitive.type !== 'group') throwScenePatchInvalidError('Scene parent must be a group');
    return node.children;
  }

  private markDirtyAncestors(start: string): void {
    for (let key = start; !this.dirty.has(key); key = this.requireLocation(key).parent) {
      this.dirty.add(key);
      if (key === rootKey) break;
    }
  }

  private getOrCreateSiblingOrder(key: string): FrameSiblingOrder {
    let order = this.orders.get(key);
    if (!order) {
      order = new FrameSiblingOrder(this.childrenOf(key).map(node => keyOf(node.binding.identity)));
      this.orders.set(key, order);
    }
    return order;
  }

  private keysOf(key: string): Iterable<string> {
    return this.orders.get(key)?.keys() ?? this.childrenOf(key).map(node => keyOf(node.binding.identity));
  }

  private detach(key: string): void {
    const location = this.requireLocation(key);
    this.getOrCreateSiblingOrder(location.parent).remove(key);
    this.markDirtyAncestors(location.parent);
  }

  private insert(
    node: FrameNode,
    parent: string,
    before?: SceneIdentity,
    order: FrameSiblingOrder = this.getOrCreateSiblingOrder(parent),
  ): void {
    const key = keyOf(node.binding.identity);
    order.insert(key, before && keyOf(before));
    this.edits.set(key, { node, parent });
    this.markDirtyAncestors(parent);
  }

  private forgetSubtree(nodeKey: string): void {
    const location = this.requireLocation(nodeKey);
    if (location.node.primitive.type === 'group') {
      for (const child of this.keysOf(nodeKey)) this.forgetSubtree(child);
    }
    this.orders.delete(nodeKey);
    this.dirty.delete(nodeKey);
    this.edits.set(nodeKey, undefined);
  }

  private applyPatches(patches: Extract<SceneCommit, { kind: 'patch' }>['patches']): void {
    for (const patch of patches) {
      switch (patch.kind) {
        case 'insert': {
          const parent = keyOf(patch.parent);
          // 绑定新子树前先验证并准备目标父级兄弟链（确保父级存在且为 group 或 root，避免成环与重复查询）
          const order = this.getOrCreateSiblingOrder(parent);
          const [node] = this.bind([patch.subtree.primitive], patch.subtree.identities, parent);
          this.insert(node, parent, patch.before, order);
          break;
        }
        case 'remove': {
          const key = keyOf(patch.identity);
          this.detach(key);
          this.forgetSubtree(key);
          break;
        }
        case 'move': {
          const key = keyOf(patch.identity);
          const { node } = this.requireLocation(key);
          const destination = keyOf(patch.parent);
          for (let ancestor = destination; ancestor !== rootKey; ancestor = this.requireLocation(ancestor).parent) {
            if (ancestor === key) throwScenePatchInvalidError('Cannot move a group into its own subtree');
          }
          this.detach(key);
          this.insert(node, destination, patch.before);
          break;
        }
        case 'update': {
          const key = keyOf(patch.identity);
          const { node, parent } = this.requireLocation(key);
          if (node.primitive.type !== patch.primitive.type)
            throwScenePatchInvalidError('Cannot change primitive type in place');
          const primitive: ScenePrimitive =
            patch.primitive.type === 'group' ? buildGroupWithChildren(patch.primitive, node.children) : patch.primitive;
          this.edits.set(key, {
            node: { ...node, binding: { identity: patch.identity, semanticOwner: patch.semanticOwner }, primitive },
            parent,
          });
          this.markDirtyAncestors(parent);
          break;
        }
      }
    }
  }

  private project(key: string): FrameNode {
    const location = this.requireLocation(key);
    if (!this.dirty.has(key)) return location.node;

    const children = Array.from(this.keysOf(key), childKey => this.project(childKey));
    const node = {
      ...location.node,
      children,
      primitive: buildGroupWithChildren(location.node.primitive as GroupPrimitive, children),
    };
    this.edits.set(key, { node, parent: location.parent });
    return node;
  }

  private visitChanges(
    visit: (identity: SceneIdentity, before?: ScenePrimitive, after?: ScenePrimitive) => void,
    includePaintUsers: boolean,
  ): void {
    if (includePaintUsers) {
      for (const key of this.oldPaintUsers) {
        if (this.edits.has(key)) continue;
        const node = this.oldIndex.get(key)!.node;
        visit(node.binding.identity, node.primitive, node.primitive);
      }
    }

    for (const [key, location] of this.edits) {
      const old = this.oldIndex.get(key);
      const binding = location?.node.binding ?? old?.node.binding;
      if (binding) visit(binding.identity, old?.node.primitive, location?.node.primitive);
    }
  }

  private rootOf(identity: SceneIdentity): FrameNode {
    let location = this.requireLocation(keyOf(identity));
    while (location.parent !== rootKey) location = this.requireLocation(location.parent);
    return location.node;
  }

  private commit(snapshot: SceneRuntimeSnapshot): void {
    for (const [key, location] of this.edits) {
      if (!this.full) this.undo.set(key, this.index.get(key));
      if (location && doesPrimitiveUsePaintContent(location.node.primitive)) this.paintUsers.add(key);
      else this.paintUsers.delete(key);
      if (location) this.index.set(key, location);
      else this.index.delete(key);
    }

    this.frameState.paintUsers = this.paintUsers;
    this.frameState.locations = this.index;
    this.frameState.roots = this.roots;
    this.frameState.current = snapshot;
    this.committed = true;
  }

  private rollback(): void {
    if (!this.committed) return;

    for (const [key, location] of this.undo) {
      if (location && doesPrimitiveUsePaintContent(location.node.primitive)) this.paintUsers.add(key);
      else this.paintUsers.delete(key);
      if (location) this.index.set(key, location);
      else this.index.delete(key);
    }

    this.frameState.paintUsers = this.oldPaintUsers;
    this.frameState.locations = this.oldIndex;
    this.frameState.roots = this.oldRoots;
    this.frameState.current = this.previous;
    this.committed = false;
  }
}

/** 维护保留式绘制树与身份索引；准备阶段仅写入局部覆盖表，提交或回滚时才切换已发布状态 */
export class RenderSceneFrame {
  private readonly state: SceneFrameState = {
    locations: new Map<string, Location>(),
    paintUsers: new Set<string>(),
    roots: [],
    current: undefined,
  };

  /** 仅返回最近已提交的场景快照 */
  get snapshot(): SceneRuntimeSnapshot | undefined {
    return this.state.current;
  }

  /** 渲染器销毁时清空保留树与索引 */
  clear(): void {
    this.state.locations.clear();
    this.state.paintUsers.clear();
    this.state.roots = [];
    this.state.current = undefined;
  }

  /** 将权威消息准备为可读取的下一帧；完整拓扑仅在消费者读取时展开 */
  prepare(message: SceneCommit): PreparedSceneFrame {
    const previous = this.state.current;
    const full = message.kind === 'snapshot';

    if (
      !Number.isSafeInteger(message.revision) ||
      message.revision < 0 ||
      (previous && message.revision !== previous.revision + 1) ||
      (!full && (!previous || previous.revision !== message.baseRevision))
    ) {
      throw new RetikzRenderError({ code: RetikzRenderErrorCode.RuntimeScenePatchRevisionMismatch, cause: message });
    }

    return new SceneFrameTransaction(this.state, message).build();
  }
}
