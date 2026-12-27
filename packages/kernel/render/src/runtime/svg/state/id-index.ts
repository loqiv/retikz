import type { MutationJournal } from '../dom';

const DOCUMENT_POSITION_PRECEDING = 2;
const DOCUMENT_POSITION_FOLLOWING = 4;
const EMPTY_ELEMENTS: ReadonlyArray<Element> = Object.freeze([]);

/** 更新单个 SVG 元素的 `data-retikz-id` 索引条目所需的输入 */
export type InputUpdateSvgIdElement = {
  previousElement: Element;
  previousId: string | null;
  nextElement: Element;
  nextId: string | null;
};

/** 按文档顺序比较两个 DOM 元素位置（不依赖宿主全局 `Node` 构造器，跨窗口安全） */
const compareDocumentOrder = (left: Element, right: Element): number => {
  if (left === right) return 0;
  const position = left.compareDocumentPosition(right);
  if ((position & DOCUMENT_POSITION_FOLLOWING) !== 0) return -1;
  if ((position & DOCUMENT_POSITION_PRECEDING) !== 0) return 1;
  return 0;
};

/** 收集单棵子树内所有带 `data-retikz-id` 的 `(id, element)` 对（按文档顺序） */
const collectSubtreeIds = (root: Element): Array<readonly [string, Element]> => {
  const entries: Array<readonly [string, Element]> = [];
  const rootId = root.getAttribute('data-retikz-id');
  if (rootId !== null) entries.push([rootId, root]);
  for (const candidate of root.querySelectorAll('[data-retikz-id]')) {
    const id = candidate.getAttribute('data-retikz-id');
    if (id !== null) entries.push([id, candidate]);
  }
  return entries;
};

/** 维护 SVG 根内按 `data-retikz-id` 分组、按文档顺序排列的公共元素索引，支持 O(树深度) 局部判定与事务增量同步 */
export class SvgIdIndex {
  private readonly idMap = new Map<string, Array<Element>>();
  private duplicateIdCount = 0;

  /** 扫描指定 SVG 根构建独立的 `SvgIdIndex`（供脱离内置渲染器的独立调用使用） */
  static collect(root: Element): SvgIdIndex {
    const index = new SvgIdIndex();
    for (const [id, element] of collectSubtreeIds(root)) {
      index.append(id, element);
    }
    return index;
  }

  /** 按文档顺序追加单条索引项（用于单趟遍历建表） */
  append(id: string, element: Element): void {
    const list = this.idMap.get(id);
    if (list === undefined) {
      this.idMap.set(id, [element]);
      return;
    }
    if (list.length === 1) this.duplicateIdCount += 1;
    list.push(element);
  }

  /** 返回指定 `data-retikz-id` 对应的全部元素（按文档顺序） */
  getAll(id: string): ReadonlyArray<Element> {
    return this.idMap.get(id) ?? EMPTY_ELEMENTS;
  }

  /** 在给定 `scope`（含自身）内解析匹配 `id` 的元素；不跨出 `scope`，沿父链回溯保持 O(同名数 × 树深度) */
  resolveInScope(scope: Element, id: string): Element | undefined {
    const candidates = this.idMap.get(id);
    if (candidates === undefined) return undefined;
    for (const candidate of candidates) {
      if (scope.contains(candidate)) return candidate;
    }
    return undefined;
  }

  /**
   * 为带 `data-retikz-animation-owner` 的元素解析实际触发宿主：
   * - 全局唯一 `id` 直接 O(1) 返回；
   * - 同名重复 `id` 优先匹配 `scope` 子树内宿主，其次匹配包裹 `scope` 的祖先宿主，最后回退文档顺序首个宿主
   */
  resolveOwner(scope: Element, id: string): Element | undefined {
    const candidates = this.idMap.get(id);
    if (candidates === undefined || candidates.length === 0) return undefined;
    if (candidates.length === 1) return candidates[0];

    for (const candidate of candidates) {
      if (scope.contains(candidate)) return candidate;
    }
    for (const candidate of candidates) {
      if (candidate.contains(scope)) return candidate;
    }
    return candidates[0];
  }

  /** 将已按文档顺序准备好的 `(id, element)` 条目增量写入索引（零 `querySelectorAll`），并向事务日志登记回滚操作 */
  insertEntries(entries: ReadonlyArray<readonly [string, Element]>, journal: MutationJournal): void {
    if (entries.length === 0) return;

    const addedById = new Map<string, Array<Element>>();
    for (const [id, element] of entries) {
      const bucket = addedById.get(id);
      if (bucket === undefined) addedById.set(id, [element]);
      else bucket.push(element);
    }

    const snapshots = this.snapshotIds(addedById.keys());
    journal.mutate(
      () => {
        for (const [id, added] of addedById) {
          const existing = this.idMap.get(id);
          if (existing === undefined) {
            const unique = added.length === 1 ? [...added] : Array.from(new Set(added));
            this.setIdList(id, unique);
            continue;
          }
          const merged = new Set(existing);
          for (const element of added) merged.add(element);
          const nextList = Array.from(merged);
          if (nextList.length > 1) nextList.sort(compareDocumentOrder);
          this.setIdList(id, nextList);
        }
      },
      () => this.restoreSnapshots(snapshots),
    );
  }

  /** 从索引增量移除指定的 `(id, element)` 条目（零 `querySelectorAll`），并向事务日志登记回滚操作 */
  removeEntries(entries: ReadonlyArray<readonly [string, Element]>, journal: MutationJournal): void {
    if (entries.length === 0) return;

    const removedById = new Map<string, Set<Element>>();
    for (const [id, element] of entries) {
      let set = removedById.get(id);
      if (set === undefined) {
        set = new Set<Element>();
        removedById.set(id, set);
      }
      set.add(element);
    }

    const snapshots = this.snapshotIds(removedById.keys());
    journal.mutate(
      () => {
        for (const [id, removed] of removedById) {
          const list = this.idMap.get(id);
          if (list === undefined) continue;
          const remaining = list.filter(item => !removed.has(item));
          this.setIdList(id, remaining);
        }
      },
      () => this.restoreSnapshots(snapshots),
    );
  }

  /** 同步单个元素的替换或 `data-retikz-id` 变更，未变化时跳过，并向事务日志登记回滚操作 */
  updateElement(input: InputUpdateSvgIdElement, journal: MutationJournal): void {
    const { previousElement, previousId, nextElement, nextId } = input;
    if (previousElement === nextElement && previousId === nextId) return;
    if (previousId === null && nextId === null) return;

    const touchedIds = new Set<string>();
    if (previousId !== null) touchedIds.add(previousId);
    if (nextId !== null) touchedIds.add(nextId);
    const snapshots = this.snapshotIds(touchedIds);

    journal.mutate(
      () => {
        if (previousId !== null && previousId === nextId) {
          const list = this.idMap.get(previousId);
          if (list !== undefined) {
            const index = list.indexOf(previousElement);
            if (index >= 0) {
              list[index] = nextElement;
              return;
            }
          }
        }
        if (previousId !== null) {
          const list = this.idMap.get(previousId);
          if (list !== undefined) {
            this.setIdList(
              previousId,
              list.filter(item => item !== previousElement),
            );
          }
        }
        if (nextId !== null) {
          const list = this.idMap.get(nextId);
          if (list === undefined) {
            this.setIdList(nextId, [nextElement]);
          } else if (!list.includes(nextElement)) {
            const nextList = [...list, nextElement];
            if (nextList.length > 1) nextList.sort(compareDocumentOrder);
            this.setIdList(nextId, nextList);
          }
        }
      },
      () => this.restoreSnapshots(snapshots),
    );
  }

  /** 子树移动后仅在整图存在重复 `id` 时重排受影响列表；无重复 `id` 时 O(1) 零扫描短路 */
  reorderSubtree(root: Element, journal: MutationJournal): void {
    if (this.duplicateIdCount === 0) return;

    const duplicateIds = new Set<string>();
    for (const [id] of collectSubtreeIds(root)) {
      const list = this.idMap.get(id);
      if (list !== undefined && list.length > 1) duplicateIds.add(id);
    }
    if (duplicateIds.size === 0) return;

    const snapshots = this.snapshotIds(duplicateIds);
    journal.mutate(
      () => {
        for (const id of duplicateIds) {
          this.idMap.get(id)?.sort(compareDocumentOrder);
        }
      },
      () => this.restoreSnapshots(snapshots),
    );
  }

  private setIdList(id: string, nextList: Array<Element> | undefined): void {
    const previous = this.idMap.get(id);
    const wasDuplicate = previous !== undefined && previous.length > 1;
    const isDuplicate = nextList !== undefined && nextList.length > 1;
    if (wasDuplicate !== isDuplicate) {
      this.duplicateIdCount += isDuplicate ? 1 : -1;
    }
    if (nextList === undefined || nextList.length === 0) this.idMap.delete(id);
    else this.idMap.set(id, nextList);
  }

  private snapshotIds(ids: Iterable<string>): Array<readonly [string, Array<Element> | undefined]> {
    const snapshots: Array<readonly [string, Array<Element> | undefined]> = [];
    for (const id of ids) {
      const current = this.idMap.get(id);
      snapshots.push([id, current === undefined ? undefined : [...current]]);
    }
    return snapshots;
  }

  private restoreSnapshots(snapshots: ReadonlyArray<readonly [string, Array<Element> | undefined]>): void {
    for (const [id, previous] of snapshots) {
      this.setIdList(id, previous === undefined ? undefined : [...previous]);
    }
  }
}
