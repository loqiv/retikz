import type { PaintValue, Scene, ScenePrimitive } from '@retikz/core';
import { encodePropertyPath } from '@retikz/foundation';
import type { SceneBinding, SceneCommit, SceneIdentity, SceneOutputPatch } from '@retikz/reconciler';

import { RetikzRenderError, RetikzRenderErrorCode } from '../../../error';
import type { SvgNode } from '../../../svg';
import { SvgOutputMode } from '../../../svg';
import { buildPrimitive } from '../../../svg/primitives';
import type { PreparedSceneFrame, SceneIdentityMap } from '../../_shared';
import type { MutationJournal } from '../dom';
import { createSvgElement, isSvgElement } from '../dom';
import type { SvgDomRegistry, SvgElementMeta } from '../state';

/** 缓存可安全执行实体级 DOM 补丁的场景，模块私有以避免外部改写 */
const simpleScenes = new WeakMap<Scene, boolean>();
const HYDRATABLE_PRIMITIVE_OPTIONS = Object.freeze({ mode: SvgOutputMode.Hydratable });

/** 场景增量提交消息（由 `SceneCommit` 收窄为 `'patch'` 分支） */
export type ScenePatch = Extract<SceneCommit, { kind: 'patch' }>;

type PatchPrimitive =
  | ScenePrimitive
  | (Omit<Extract<ScenePrimitive, { type: 'group' }>, 'children'> & { children?: undefined });

/** 局部纯属性快路径的单个预解析更新指令 */
export type PreparedAttributeUpdate = Readonly<{
  element: SVGElement;
  descriptor: SvgNode;
  reconcileChildren: boolean;
  targetMeta: SvgElementMeta;
}>;

/** 实体级 DOM 补丁的单个预解析执行指令 */
type PreparedEntityPatch =
  | Readonly<{ kind: 'remove'; element: SVGElement }>
  | Readonly<{ kind: 'move'; element: SVGElement; parent: Node; before: Node | null }>
  | Readonly<{
      kind: 'insert';
      element: SVGElement;
      parent: Node;
      before: Node | null;
      insertedTargets: ReadonlyArray<readonly [Element, SvgElementMeta]>;
    }>
  | Readonly<{
      kind: 'update';
      descriptor: SvgNode;
      element: SVGElement;
      existing: SVGElement;
      isGroup: boolean;
      targetMeta: SvgElementMeta;
    }>;

/** 实体级补丁预解析计划 */
export type PreparedEntityPatchPlan = Readonly<{
  patches: ReadonlyArray<PreparedEntityPatch>;
  removedTargets: ReadonlyArray<Element>;
  publish: () => void;
  restore: () => void;
}>;

const isPaintResourceRef = (paint: PaintValue | undefined): boolean =>
  typeof paint === 'object' && paint.kind === 'resourceRef';

const hasPrimitiveAnimation = (primitive: PatchPrimitive): boolean =>
  (primitive.animations?.length ?? 0) > 0 ||
  (primitive.type === 'group' && (primitive.children?.some(child => hasPrimitiveAnimation(child)) ?? false));

const doesPrimitiveNeedDerivedResource = (primitive: PatchPrimitive): boolean => {
  switch (primitive.type) {
    case 'group':
      return (
        primitive.clipRef !== undefined ||
        (primitive.children?.some(child => doesPrimitiveNeedDerivedResource(child)) ?? false)
      );
    case 'path':
      return (
        isPaintResourceRef(primitive.fill) ||
        isPaintResourceRef(primitive.stroke) ||
        primitive.shadow !== undefined ||
        primitive.arrowStart !== undefined ||
        primitive.arrowEnd !== undefined
      );
    case 'rect':
    case 'ellipse':
      return (
        isPaintResourceRef(primitive.fill) || isPaintResourceRef(primitive.stroke) || primitive.shadow !== undefined
      );
    case 'text':
      return false;
  }
};

const toStandaloneUpdatePrimitive = (primitive: PatchPrimitive): ScenePrimitive =>
  primitive.type === 'group' ? { ...primitive, children: [] } : primitive;

/** 为无动画、无资源引用与派生滤镜的简单图元直接构建局部 `SvgNode`（跳过整图 collector 与 `<svg>` 根分配） */
const buildSimplePrimitiveDescriptor = (primitive: ScenePrimitive): SvgNode =>
  buildPrimitive(primitive, HYDRATABLE_PRIMITIVE_OPTIONS);

const doesPatchIntroduceComplexFeature = (patches: ReadonlyArray<SceneOutputPatch>): boolean => {
  for (const outputPatch of patches) {
    const primitive =
      outputPatch.kind === 'insert'
        ? outputPatch.subtree.primitive
        : outputPatch.kind === 'update'
          ? outputPatch.primitive
          : undefined;
    if (primitive !== undefined && (hasPrimitiveAnimation(primitive) || doesPrimitiveNeedDerivedResource(primitive))) {
      return true;
    }
  }
  return false;
};

/** 事务内的新宿主立即参与后续寻址；仅在提交或回滚时切换实际索引项 */
class StagedSvgElementIndex {
  private readonly edits = new Map<string, { identity: SceneIdentity; before?: SVGElement; next?: SVGElement }>();

  constructor(private readonly current: SceneIdentityMap<SVGElement>) {}

  resolve(identity: SceneIdentity): Readonly<{ element: SVGElement | undefined; prepared: boolean }> {
    const key = encodePropertyPath(identity.path);
    const entry = this.edits.get(key);
    return entry !== undefined
      ? { element: entry.next, prepared: true }
      : { element: this.current.get(identity), prepared: false };
  }

  set(identity: SceneIdentity, next?: SVGElement): void {
    const key = encodePropertyPath(identity.path);
    const prior = this.edits.get(key);
    this.edits.set(key, { identity, before: prior ? prior.before : this.current.get(identity), next });
  }

  delete(identity: SceneIdentity): void {
    this.set(identity);
  }

  publish(): void {
    this.apply('next');
  }

  restore(): void {
    this.apply('before');
  }

  private apply(side: 'before' | 'next'): void {
    for (const entry of this.edits.values()) {
      this.current.delete(entry.identity);
      const element = entry[side];
      if (element) this.current.set(entry.identity, element);
    }
  }
}

/** 将本次插入的无动画子树按 DFS 同步写入候选索引，并返回对应的水合目标元数据列表 */
const indexInsertedSubtree = (
  root: SVGElement,
  subtree: Readonly<{
    primitive: ScenePrimitive;
    identities: ReadonlyArray<Pick<SceneBinding, 'identity' | 'semanticOwner'>>;
  }>,
  target: StagedSvgElementIndex,
): Array<readonly [Element, SvgElementMeta]> => {
  const { primitive, identities } = subtree;
  const targetEntries: Array<readonly [Element, SvgElementMeta]> = [];
  let cursor = 0;

  const visit = (node: ScenePrimitive, element: SVGElement): void => {
    const binding = identities.at(cursor);
    cursor += 1;
    if (binding === undefined) {
      throw new RetikzRenderError(RetikzRenderErrorCode.Runtime, 'SVG candidate topology index is invalid');
    }
    target.set(binding.identity, element);
    targetEntries.push([
      element,
      Object.freeze({
        identity: binding.identity,
        semanticOwner: binding.semanticOwner,
        ...(node.id === undefined ? {} : { publicId: node.id }),
      }),
    ]);

    if (node.type !== 'group') return;

    for (let index = 0; index < node.children.length; index += 1) {
      const childElement = element.childNodes[index];
      if (!isSvgElement(childElement, element)) {
        throw new RetikzRenderError(RetikzRenderErrorCode.Runtime, 'SVG candidate group element is missing');
      }
      visit(node.children[index], childElement);
    }
  };

  visit(primitive, root);
  return targetEntries;
};

/** 标记场景为无动画无资源的简单场景，供后续实体级补丁快速放行 */
export const markSimpleScene = (scene: Scene): void => {
  simpleScenes.set(scene, true);
};

/** 判断场景是否满足实体级 DOM 补丁的前置条件（无动画、无资源与派生滤镜） */
export const canUseEntityPatch = (scene: Scene): boolean => {
  const cached = simpleScenes.get(scene);
  if (cached !== undefined) return cached;
  const supported =
    scene.animations.length === 0 &&
    scene.resources.paints.length === 0 &&
    scene.resources.clips.length === 0 &&
    !scene.primitives.some(
      primitive => hasPrimitiveAnimation(primitive) || doesPrimitiveNeedDerivedResource(primitive),
    );
  simpleScenes.set(scene, supported);
  return supported;
};

/** 判断当前提交补丁能否在简单场景上安全应用实体级 DOM 补丁 */
export const canApplyEntityPatch = (
  current: Scene | undefined,
  patch: ScenePatch | undefined,
  next: Scene,
): patch is ScenePatch => {
  if (current === undefined || patch === undefined || patch.root !== undefined || !canUseEntityPatch(current)) {
    return false;
  }

  const cached = simpleScenes.get(next);
  if (cached !== undefined) return cached;

  const supported =
    next.animations.length === 0 &&
    next.resources.paints.length === 0 &&
    next.resources.clips.length === 0 &&
    !doesPatchIntroduceComplexFeature(patch.patches);
  simpleScenes.set(next, supported);
  return supported;
};

/** 准备局部纯属性更新列表；任一补丁不满足原地更新条件时返回 `undefined` 以回退常规路径 */
export const preparePureAttributeUpdates = (input: {
  host: SVGSVGElement;
  patch: ScenePatch;
  currentElements: SceneIdentityMap<SVGElement>;
}): ReadonlyArray<PreparedAttributeUpdate> | undefined => {
  const { host, patch, currentElements } = input;
  if (!patch.patches.every(item => item.kind === 'update')) return undefined;

  const updates: Array<PreparedAttributeUpdate> = [];
  for (const item of patch.patches) {
    const primitive = toStandaloneUpdatePrimitive(item.primitive);
    if (hasPrimitiveAnimation(primitive) || doesPrimitiveNeedDerivedResource(primitive)) {
      return undefined;
    }
    const element = currentElements.get(item.identity);
    if (!element || !host.contains(element)) {
      throw new RetikzRenderError(RetikzRenderErrorCode.Runtime, 'SVG update target is missing');
    }
    const descriptor = buildSimplePrimitiveDescriptor(primitive);
    if (element.localName !== descriptor.tag) return undefined;
    updates.push({
      element,
      descriptor,
      reconcileChildren: item.primitive.type !== 'group',
      targetMeta: Object.freeze({
        identity: item.identity,
        semanticOwner: item.semanticOwner,
        ...(item.primitive.id === undefined ? {} : { publicId: item.primitive.id }),
      }),
    });
  }

  return updates;
};

/** 原地应用纯属性更新并同步更新 `SvgDomRegistry`，支持通过日志原子回滚 */
export const applyPureAttributeUpdates = (
  updates: ReadonlyArray<PreparedAttributeUpdate>,
  journal: MutationJournal,
  registry: SvgDomRegistry,
): void => {
  for (const { element, descriptor, reconcileChildren, targetMeta } of updates) {
    const previousId = element.getAttribute('data-retikz-id');
    journal.reconcileElement(element, descriptor, { reconcileChildren });
    registry.syncUpdatedElement(
      { previousElement: element, previousId, nextElement: element, nextMeta: targetMeta },
      journal,
    );
  }
};

/** 准备实体级 DOM 变更计划与候选元素索引 */
export const prepareEntityPatchPlan = (input: {
  host: SVGSVGElement;
  patch: ScenePatch;
  currentElements: SceneIdentityMap<SVGElement>;
  frame: Pick<PreparedSceneFrame, 'visitChanges'>;
}): PreparedEntityPatchPlan => {
  const { host, patch, currentElements, frame } = input;
  const candidates = new StagedSvgElementIndex(currentElements);
  const elementFor = (identity: SceneIdentity): SVGElement => {
    const { element, prepared } = candidates.resolve(identity);
    if (!element || (!prepared && element !== host && !host.contains(element))) {
      throw new RetikzRenderError(RetikzRenderErrorCode.Runtime, 'SVG update target is missing');
    }
    return element;
  };

  const patches: ReadonlyArray<PreparedEntityPatch> = patch.patches.map(outputPatch => {
    switch (outputPatch.kind) {
      case 'remove': {
        const element = elementFor(outputPatch.identity);
        candidates.delete(outputPatch.identity);
        return { kind: 'remove', element };
      }

      case 'move':
        return {
          kind: 'move',
          element: elementFor(outputPatch.identity),
          parent: elementFor(outputPatch.parent),
          before: outputPatch.before ? elementFor(outputPatch.before) : null,
        };

      case 'insert': {
        const subtreeDescriptor = buildSimplePrimitiveDescriptor(outputPatch.subtree.primitive);
        const parent = elementFor(outputPatch.parent);
        const before = outputPatch.before ? elementFor(outputPatch.before) : null;
        const element = createSvgElement(host.ownerDocument, subtreeDescriptor);
        const insertedTargets = indexInsertedSubtree(element, outputPatch.subtree, candidates);
        return { kind: 'insert', element, parent, before, insertedTargets };
      }

      case 'update': {
        const subtreeDescriptor = buildSimplePrimitiveDescriptor(toStandaloneUpdatePrimitive(outputPatch.primitive));
        const existing = elementFor(outputPatch.identity);
        const element =
          existing.localName === subtreeDescriptor.tag
            ? existing
            : createSvgElement(host.ownerDocument, subtreeDescriptor);
        if (element !== existing) candidates.set(outputPatch.identity, element);
        return {
          kind: 'update',
          element,
          existing,
          descriptor: subtreeDescriptor,
          isGroup: outputPatch.primitive.type === 'group',
          targetMeta: Object.freeze({
            identity: outputPatch.identity,
            semanticOwner: outputPatch.semanticOwner,
            ...(outputPatch.primitive.id === undefined ? {} : { publicId: outputPatch.primitive.id }),
          }),
        };
      }
    }
  });

  const removedTargets: Array<Element> = [];
  frame.visitChanges((identity, _before, after) => {
    if (!after) {
      const removed = currentElements.get(identity);
      if (removed !== undefined) removedTargets.push(removed);
      candidates.delete(identity);
    }
  });

  return { patches, removedTargets, publish: () => candidates.publish(), restore: () => candidates.restore() };
};

/** 通过可逆变更日志原子应用已准备好的实体级 DOM 变更计划，并同步更新 `SvgDomRegistry`（零 `querySelectorAll`） */
export const applyEntityPatchPlan = (
  plan: PreparedEntityPatchPlan,
  journal: MutationJournal,
  registry: SvgDomRegistry,
): void => {
  // 先从索引移除本帧确定删除的 occurrence，避免同批先删后插同名 ID 时对已离屏节点做文档序比较
  registry.removeTargets(plan.removedTargets, journal);

  for (const prepared of plan.patches) {
    switch (prepared.kind) {
      case 'remove': {
        const { element } = prepared;
        const parent = element.parentNode!;
        const next = element.nextSibling;
        journal.mutate(
          () => element.remove(),
          () => parent.insertBefore(element, next),
        );
        break;
      }

      case 'move':
        journal.moveNode(prepared.parent, prepared.element, prepared.before);
        registry.recordMovedSubtree(prepared.element, journal);
        break;

      case 'insert': {
        const { parent, before, element, insertedTargets } = prepared;
        journal.mutate(
          () => parent.insertBefore(element, before),
          () => element.remove(),
        );
        registry.recordInsertedTargets(insertedTargets, journal);
        break;
      }

      case 'update': {
        const { existing, element } = prepared;
        const previousId = existing.getAttribute('data-retikz-id');
        if (element !== existing) {
          const parent = existing.parentNode!;
          journal.mutate(
            () => parent.replaceChild(element, existing),
            () => {
              if (element.parentNode === parent) parent.replaceChild(existing, element);
            },
          );
        } else {
          journal.reconcileElement(existing, prepared.descriptor, { reconcileChildren: !prepared.isGroup });
        }
        registry.syncUpdatedElement(
          { previousElement: existing, previousId, nextElement: element, nextMeta: prepared.targetMeta },
          journal,
        );
        break;
      }
    }
  }

  journal.mutate(plan.publish, plan.restore);
};
