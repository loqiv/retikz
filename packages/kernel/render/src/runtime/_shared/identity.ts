import type { PropertyPath } from '@retikz/foundation';
import { createSceneIdentity } from '@retikz/reconciler';
import type { SceneIdentity } from '@retikz/reconciler';

import { RetikzRenderError, RetikzRenderErrorCode } from '../../error';

type SceneIdentityMapNode<TValue> = {
  children: Map<string, SceneIdentityMapNode<TValue>>;
  entry?: Readonly<{ value: TValue }>;
};

/** 同一语义归属者的公开 ID 聚合状态 */
type SemanticOwnerPublicIdState = {
  /** 首次出现的公开 ID */
  publicId: string;
  /** 是否出现相互冲突的公开 ID */
  ambiguous: boolean;
};

/** 基于前缀树维护路径唯一性与自动裁剪的场景身份值索引 */
export class SceneIdentityMap<TValue> {
  private readonly root: SceneIdentityMapNode<TValue> = { children: new Map() };

  constructor(entries: ReadonlyArray<readonly [SceneIdentity, TValue]> = []) {
    for (const [identity, value] of entries) {
      if (!this.set(identity, value)) {
        throw new RetikzRenderError({
          code: RetikzRenderErrorCode.SceneIdentityInvalid,
          message: 'Duplicate runtime identity path',
          cause: createSceneIdentity(identity.path),
        });
      }
    }
  }

  /** 查询指定身份对应的值 */
  get(identity: SceneIdentity): TValue | undefined {
    return this.locate(identity, false)?.entry?.value;
  }

  /** 为尚不存在的身份写入值，已存在时返回 `false` */
  set(identity: SceneIdentity, value: TValue): boolean {
    const node = this.locate(identity, true);
    if (node === undefined || node.entry !== undefined) return false;

    node.entry = { value };

    return true;
  }

  /** 删除指定身份的记录并自底向上裁剪空分支，不存在时返回 `false` */
  delete(identity: SceneIdentity): boolean {
    const trail: Array<readonly [SceneIdentityMapNode<TValue>, string, SceneIdentityMapNode<TValue>]> = [];
    let current = this.root;
    for (const segment of identity.path) {
      const child = current.children.get(segment);
      if (child === undefined) return false;
      trail.push([current, segment, child]);
      current = child;
    }
    if (current.entry === undefined) return false;

    delete current.entry;

    // 自底向上裁剪无 entry 且无子节点的空 trie 分支，避免长会话累积历史路径
    for (let index = trail.length - 1; index >= 0; index -= 1) {
      const [parent, segment, node] = trail[index];
      if (node.entry !== undefined || node.children.size > 0) break;
      parent.children.delete(segment);
    }

    return true;
  }

  private locate(identity: SceneIdentity, create: boolean): SceneIdentityMapNode<TValue> | undefined {
    let current = this.root;
    for (const segment of identity.path) {
      let child: SceneIdentityMapNode<TValue> | undefined = current.children.get(segment);
      if (child === undefined) {
        if (!create) return undefined;
        child = { children: new Map() };
        current.children.set(segment, child);
      }

      current = child;
    }

    return current;
  }
}

/** 按语义归属者聚合可供匿名图元继承的唯一公开 ID；相同 ID 重复出现视为唯一，冲突时不提供回退 */
export const createSemanticOwnerPublicIdMap = (
  topology: ReadonlyArray<Readonly<{ semanticOwner: SceneIdentity; publicId?: string }>>,
): SceneIdentityMap<string> => {
  const stateByOwner = new SceneIdentityMap<SemanticOwnerPublicIdState>();
  const states: Array<readonly [SceneIdentity, SemanticOwnerPublicIdState]> = [];

  for (const node of topology) {
    if (node.publicId === undefined) continue;

    const existing = stateByOwner.get(node.semanticOwner);
    if (existing === undefined) {
      const state = { publicId: node.publicId, ambiguous: false };
      stateByOwner.set(node.semanticOwner, state);
      states.push([node.semanticOwner, state]);
    } else if (existing.publicId !== node.publicId) existing.ambiguous = true;
  }

  return new SceneIdentityMap(
    states.flatMap(([identity, state]) => (state.ambiguous ? [] : ([[identity, state.publicId]] as const))),
  );
};

/** 按有效公开 ID 聚合拓扑中的全部图元属性路径 */
export const createPublicIdPrimitivePathMap = (
  topology: ReadonlyArray<Readonly<{ semanticOwner: SceneIdentity; primitivePath: PropertyPath; publicId?: string }>>,
  publicIdByOwner: SceneIdentityMap<string>,
): ReadonlyMap<string, ReadonlyArray<PropertyPath>> => {
  const pathsByPublicId = new Map<string, Array<PropertyPath>>();

  for (const node of topology) {
    const publicId = node.publicId ?? publicIdByOwner.get(node.semanticOwner);
    if (publicId === undefined) continue;

    const paths = pathsByPublicId.get(publicId) ?? [];
    paths.push(node.primitivePath);
    pathsByPublicId.set(publicId, paths);
  }

  return new Map(Array.from(pathsByPublicId, ([publicId, paths]) => [publicId, Object.freeze(paths)] as const));
};
