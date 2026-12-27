import type { SceneIdentity } from '@retikz/reconciler';

import type { MutationJournal } from '../dom';

/** 单个 SVG occurrence 元素自身的固有水合元数据（不含跨节点或祖先派生继承字段） */
export type SvgElementMeta = Readonly<{
  /** 图元在当前场景中的稳定身份 */
  identity: SceneIdentity;
  /** 图元的语义归属身份 */
  semanticOwner: SceneIdentity;
  /** 图元自身直接声明的公开 ID；匿名图元为 `undefined` */
  publicId?: string;
}>;

/** 更新单个 SVG 元素水合元数据索引所需的输入 */
export type InputUpdateSvgTargetElement = {
  previousElement: Element;
  nextElement: Element;
  nextMeta: SvgElementMeta;
};

/** 维护 SVG occurrence 外层 DOM 元素到固有水合元数据的增量索引，支持事务回滚 */
export class SvgTargetIndex {
  private readonly metaMap = new WeakMap<Element, SvgElementMeta>();

  /** 读取指定 DOM 元素对应的固有水合元数据 */
  get(element: Element): SvgElementMeta | undefined {
    return this.metaMap.get(element);
  }

  /** 判断指定 DOM 元素是否登记为可定位的 occurrence 元素 */
  has(element: Element): boolean {
    return this.metaMap.has(element);
  }

  /** 直接写入单条元数据（用于单趟遍历建表） */
  set(element: Element, meta: SvgElementMeta): void {
    this.metaMap.set(element, meta);
  }

  /** 增量写入多条新插入元素的元数据，并向事务日志登记回滚操作 */
  insertEntries(entries: ReadonlyArray<readonly [Element, SvgElementMeta]>, journal: MutationJournal): void {
    if (entries.length === 0) return;
    const snapshots = entries.map(([element]) => [element, this.metaMap.get(element)] as const);

    journal.mutate(
      () => {
        for (const [element, meta] of entries) this.metaMap.set(element, meta);
      },
      () => this.restoreSnapshots(snapshots),
    );
  }

  /** 从索引增量移除多条被删除元素的元数据，并向事务日志登记回滚操作 */
  removeElements(elements: ReadonlyArray<Element>, journal: MutationJournal): void {
    if (elements.length === 0) return;
    const snapshots = elements.map(element => [element, this.metaMap.get(element)] as const);

    journal.mutate(
      () => {
        for (const element of elements) this.metaMap.delete(element);
      },
      () => this.restoreSnapshots(snapshots),
    );
  }

  /** 同步单个元素的替换或固有元数据变更，未变化时零开销跳过，并登记回滚操作 */
  updateElement(input: InputUpdateSvgTargetElement, journal: MutationJournal): void {
    const { previousElement, nextElement, nextMeta } = input;
    const previousMeta = this.metaMap.get(previousElement);
    if (
      previousElement === nextElement &&
      previousMeta !== undefined &&
      previousMeta.identity === nextMeta.identity &&
      previousMeta.semanticOwner === nextMeta.semanticOwner &&
      previousMeta.publicId === nextMeta.publicId
    ) {
      return;
    }

    const snapshots: Array<readonly [Element, SvgElementMeta | undefined]> = [[previousElement, previousMeta]];
    if (nextElement !== previousElement) snapshots.push([nextElement, this.metaMap.get(nextElement)]);

    journal.mutate(
      () => {
        if (nextElement !== previousElement) this.metaMap.delete(previousElement);
        this.metaMap.set(nextElement, nextMeta);
      },
      () => this.restoreSnapshots(snapshots),
    );
  }

  private restoreSnapshots(snapshots: ReadonlyArray<readonly [Element, SvgElementMeta | undefined]>): void {
    for (const [element, previous] of snapshots) {
      if (previous === undefined) this.metaMap.delete(element);
      else this.metaMap.set(element, previous);
    }
  }
}
