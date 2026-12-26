import type { PropertyPath } from '@retikz/foundation';
import { createSceneIdentity } from '@retikz/reconciler';
import type { SceneIdentity } from '@retikz/reconciler';

import { RetikzRenderError, RetikzRenderErrorCode } from '../error';

/** 判断动态值是否为普通对象 */
const isPlainObject = (value: object): boolean => {
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
};

type SceneIdentityMapNode<TValue> = {
  children: Map<string, SceneIdentityMapNode<TValue>>;
  entry?: Readonly<{ value: TValue }>;
};

/** 基于结构化身份路径的值索引 */
export type SceneIdentityMap<TValue> = Readonly<{
  /** 查询指定身份对应的值 */
  get: (identity: SceneIdentity) => TValue | undefined;
  /** 为尚不存在的身份写入值，已存在时返回 `false` */
  set: (identity: SceneIdentity, value: TValue) => boolean;
  /** 删除指定身份的记录，不存在时返回 `false` */
  delete: (identity: SceneIdentity) => boolean;
}>;

/** 创建基于前缀树的场景身份值索引；初始条目存在重复路径时抛出错误 */
export const createSceneIdentityMap = <TValue>(
  entries: ReadonlyArray<readonly [SceneIdentity, TValue]>,
): SceneIdentityMap<TValue> => {
  const root: SceneIdentityMapNode<TValue> = { children: new Map() };

  const locate = (identity: SceneIdentity, create: boolean): SceneIdentityMapNode<TValue> | undefined => {
    let current = root;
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
  };

  const get = (identity: SceneIdentity): TValue | undefined => locate(identity, false)?.entry?.value;

  const set = (identity: SceneIdentity, value: TValue): boolean => {
    const node = locate(identity, true);
    if (node === undefined || node.entry !== undefined) return false;

    node.entry = { value };

    return true;
  };

  const remove = (identity: SceneIdentity): boolean => {
    const trail: Array<readonly [SceneIdentityMapNode<TValue>, string, SceneIdentityMapNode<TValue>]> = [];
    let current = root;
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
  };

  for (const [identity, value] of entries) {
    if (!set(identity, value))
      throw new RetikzRenderError({
        code: RetikzRenderErrorCode.SceneIdentityInvalid,
        message: 'Duplicate runtime identity path',
        cause: createSceneIdentity(identity.path),
      });
  }

  return Object.freeze({ get, set, delete: remove });
};

/** 同一语义归属者的公开 ID 聚合状态 */
type SemanticOwnerPublicIdState = {
  /** 首次出现的公开 ID */
  publicId: string;
  /** 是否出现相互冲突的公开 ID */
  ambiguous: boolean;
};

/** 按语义归属者聚合可供匿名图元继承的唯一公开 ID；相同 ID 重复出现视为唯一，冲突时不提供回退 */
export const createSemanticOwnerPublicIdMap = (
  topology: ReadonlyArray<Readonly<{ semanticOwner: SceneIdentity; publicId?: string }>>,
): SceneIdentityMap<string> => {
  const stateByOwner = createSceneIdentityMap<SemanticOwnerPublicIdState>([]);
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

  return createSceneIdentityMap(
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

/** 对运行时数据做结构相等性比较；函数与非普通对象按引用相等比较 */
export const isRuntimeStructurallyEqual = (left: unknown, right: unknown): boolean => {
  if (Object.is(left, right)) return true;
  if (typeof left !== 'object' || left === null || typeof right !== 'object' || right === null) return false;
  if (Array.isArray(left) || Array.isArray(right)) {
    if (!Array.isArray(left) || !Array.isArray(right) || left.length !== right.length) return false;

    for (let index = 0; index < left.length; index += 1) {
      const leftHasValue = index in left;
      if (leftHasValue !== index in right) return false;
      if (leftHasValue && !isRuntimeStructurallyEqual(left[index], right[index])) return false;
    }

    return true;
  }

  if (!isPlainObject(left) || !isPlainObject(right)) return false;

  const leftKeys = Reflect.ownKeys(left);
  const rightKeys = Reflect.ownKeys(right);
  if (leftKeys.length !== rightKeys.length || leftKeys.some(key => !rightKeys.includes(key))) return false;

  return leftKeys.every(key => isRuntimeStructurallyEqual(Reflect.get(left, key), Reflect.get(right, key)));
};

/** 依次执行全部清理任务，全部尝试完成后重抛首个捕获的异常 */
export const runBestEffortCleanup = (cleanups: ReadonlyArray<() => void>): void => {
  let failed = false;
  let firstCause: unknown;

  for (const cleanup of cleanups) {
    try {
      cleanup();
    } catch (cause) {
      if (!failed) {
        failed = true;
        firstCause = cause;
      }
    }
  }

  if (failed) throw firstCause;
};

/** 跨提交周期保留释放失败对象的延迟清理队列 */
export type DisposableCleanupQueue<T extends Readonly<{ dispose: () => void }>> = Readonly<{
  /** 尝试释放对象；失败时保留到待重试队列 */
  dispose: (item: T) => void;
  /** 直接登记已确认初次释放失败的对象 */
  retain: (item: T) => void;
  /** 尽力重试队列中全部待释放对象 */
  disposePending: () => void;
}>;

/** 创建跨提交周期保留释放失败对象的延迟清理队列 */
export const createDisposableCleanupQueue = <
  T extends Readonly<{ dispose: () => void }>,
>(): DisposableCleanupQueue<T> => {
  const pending = new Set<T>();

  const dispose = (item: T): void => {
    try {
      item.dispose();
      pending.delete(item);
    } catch (cause) {
      pending.add(item);
      throw cause;
    }
  };

  const retain = (item: T): void => {
    pending.add(item);
  };

  const disposePending = (): void => {
    runBestEffortCleanup([...pending].map(item => () => dispose(item)));
  };

  return Object.freeze({ dispose, retain, disposePending });
};
