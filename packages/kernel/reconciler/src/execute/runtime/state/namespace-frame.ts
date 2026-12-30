import type { CompiledReferenceGeometry } from '@retikz/core';
import type { PropertyPath } from '@retikz/foundation';

import type { CompileNamespaceKey } from '../../provenance';

/** 名称绑定的几何编译产物的编译生命周期状态 */
export type NamespaceEntryState = 'resolved' | 'scope-placeholder';

/** namespace 中带生命周期状态的内部条目 */
export type NamespaceEntry = {
  /** 驱动提供的稳定作者身份，生成内容沿用其作者实例 */
  producer?: object;
  /** 当前名称绑定的来源路径 */
  irPath: PropertyPath;
  /** 当前名称绑定的几何编译产物 */
  geometry: CompiledReferenceGeometry;
  /** 区分已就绪引用与尚未闭合的 Scope 占位引用 */
  state: NamespaceEntryState;
  /** Scope 自身的内部身份，不随占位布局替换或投影改变 */
  scopeId?: string;
};

/** probe 相对父 namespace 当前 frame 的可提交变更 */
export type NamespaceFrameChange = {
  /** 注册或覆盖的 id */
  id: string;
  /** probe 完成后的 entry */
  entry: NamespaceEntry;
  /** 相对 probe baseline 新增的全部注册位置，按声明顺序排列 */
  irPaths: ReadonlyArray<PropertyPath>;
};

/** 单向不可变声明位置历史节点，保证每次 register 仅 O(1) 追加且 fork 快照互不污染 */
export type PathHistoryNode = {
  readonly path: PropertyPath;
  readonly previous?: PathHistoryNode;
  readonly length: number;
};

/** 单层命名空间的身份、有效绑定与声明记录 */
export type NamespaceFrame = {
  /** 同步交付时只读借用，父帧在子树返回前保持稳定 */
  base?: NamespaceFrame;
  /** 注册覆盖不改变的命名空间身份 */
  identity: CompileNamespaceKey;
  /** 各 id 当前生效的绑定 */
  entryMap: Map<string, NamespaceEntry>;
  /** 各 id 按声明顺序记录的不可变位置历史链，覆盖绑定时仍保留 */
  pathMap: Map<string, PathHistoryNode>;
};

const collectVisibleEntries = (frame: NamespaceFrame): Map<string, NamespaceEntry> => {
  if (!frame.base) return new Map(frame.entryMap);
  const result = collectVisibleEntries(frame.base);
  for (const [id, entry] of frame.entryMap) result.set(id, entry);
  return result;
};

/** 展开不可变路径历史链片段 */
export const materializePathHistory = (head: PathHistoryNode, start = 0): Array<PropertyPath> => {
  const count = head.length - start;
  if (count <= 0) return [];
  const result = new Array<PropertyPath>(count);
  let cursor: PathHistoryNode | undefined = head;
  for (let index = count - 1; index >= 0 && cursor !== undefined; index--) {
    result[index] = cursor.path;
    cursor = cursor.previous;
  }
  return result;
};

/** 创建单层命名空间帧 */
export const createNamespaceFrame = (identity: CompileNamespaceKey = {} as CompileNamespaceKey): NamespaceFrame => ({
  identity,
  entryMap: new Map(),
  pathMap: new Map(),
});

/** 沿基底链查找有效绑定 */
export const entryOf = (frame: NamespaceFrame, id: string): NamespaceEntry | undefined => {
  for (let current: NamespaceFrame | undefined = frame; current; current = current.base) {
    const entry = current.entryMap.get(id);
    if (entry) return entry;
  }
  return undefined;
};

/** 沿基底链查找声明位置历史链 */
export const pathsOf = (frame: NamespaceFrame, id: string): PathHistoryNode | undefined => {
  for (let current: NamespaceFrame | undefined = frame; current; current = current.base) {
    const paths = current.pathMap.get(id);
    if (paths) return paths;
  }
  return undefined;
};

/** 仅持久快照或全表几何替换需要展开基底；Map 覆盖保持原声明顺序 */
export const snapshotFrame = (frame: NamespaceFrame): NamespaceFrame => {
  if (!frame.base)
    return { identity: frame.identity, entryMap: new Map(frame.entryMap), pathMap: new Map(frame.pathMap) };
  const result = snapshotFrame(frame.base);
  for (const [id, entry] of frame.entryMap) result.entryMap.set(id, entry);
  for (const [id, paths] of frame.pathMap) result.pathMap.set(id, paths);
  return result;
};

/** 返回当前帧及基底帧的可见绑定表 */
export const visibleEntries = (frame: NamespaceFrame): Map<string, NamespaceEntry> =>
  frame.base ? collectVisibleEntries(frame) : frame.entryMap;

/** 新名称按首次发布追加，多个覆盖项才需要恢复原声明顺序 */
export const orderChanges = (
  frame: NamespaceFrame,
  overwritten: Map<string, NamespaceFrameChange>,
  added: Array<NamespaceFrameChange>,
): Array<NamespaceFrameChange> => {
  if (!overwritten.size) return added;
  if (overwritten.size === 1) return [...overwritten.values(), ...added];
  const ordered: Array<NamespaceFrameChange> = [];
  for (const id of visibleEntries(frame).keys()) {
    const change = overwritten.get(id);
    if (change) ordered.push(change);
    if (ordered.length === overwritten.size) break;
  }
  return [...ordered, ...added];
};
