import type { HydrationTarget } from '../../../_hydration';
import type { MutationJournal } from '../dom';

/** 更新单个 SVG 元素水合目标索引所需的输入 */
type InputUpdateSvgTargetElement = {
  previousElement: Element;
  nextElement: Element;
  nextTarget: HydrationTarget;
};

/** 索引 SVG 元素自身的水合目标，不包含从语义归属或祖先继承的公开 ID，支持事务回滚 */
export class SvgTargetIndex {
  private readonly targetMap = new WeakMap<Element, HydrationTarget>();

  /** 读取指定 DOM 元素对应的固有水合目标 */
  get(element: Element): HydrationTarget | undefined {
    return this.targetMap.get(element);
  }

  /** 判断指定 DOM 元素是否登记为可定位的 occurrence 元素 */
  has(element: Element): boolean {
    return this.targetMap.has(element);
  }

  /** 直接写入单条水合目标（用于单趟遍历建表） */
  set(element: Element, target: HydrationTarget): void {
    this.targetMap.set(element, target);
  }

  /** 增量写入多条新插入元素的水合目标，并向事务日志登记回滚操作 */
  insertEntries(entries: ReadonlyArray<readonly [Element, HydrationTarget]>, journal: MutationJournal): void {
    if (entries.length === 0) return;
    const snapshots = entries.map(([element]) => [element, this.targetMap.get(element)] as const);

    journal.mutate(
      () => {
        for (const [element, target] of entries) this.targetMap.set(element, target);
      },
      () => this.restoreSnapshots(snapshots),
    );
  }

  /** 从索引增量移除多条被删除元素的水合目标，并向事务日志登记回滚操作 */
  removeElements(elements: ReadonlyArray<Element>, journal: MutationJournal): void {
    if (elements.length === 0) return;
    const snapshots = elements.map(element => [element, this.targetMap.get(element)] as const);

    journal.mutate(
      () => {
        for (const element of elements) this.targetMap.delete(element);
      },
      () => this.restoreSnapshots(snapshots),
    );
  }

  /** 同步单个元素的替换或固有水合目标变更，未变化时零开销跳过，并登记回滚操作 */
  updateElement(input: InputUpdateSvgTargetElement, journal: MutationJournal): void {
    const { previousElement, nextElement, nextTarget } = input;
    const previousTarget = this.targetMap.get(previousElement);
    if (
      previousElement === nextElement &&
      previousTarget !== undefined &&
      previousTarget.identity === nextTarget.identity &&
      previousTarget.semanticOwner === nextTarget.semanticOwner &&
      previousTarget.publicId === nextTarget.publicId
    ) {
      return;
    }

    const snapshots: Array<readonly [Element, HydrationTarget | undefined]> = [[previousElement, previousTarget]];
    if (nextElement !== previousElement) snapshots.push([nextElement, this.targetMap.get(nextElement)]);

    journal.mutate(
      () => {
        if (nextElement !== previousElement) this.targetMap.delete(previousElement);
        this.targetMap.set(nextElement, nextTarget);
      },
      () => this.restoreSnapshots(snapshots),
    );
  }

  private restoreSnapshots(snapshots: ReadonlyArray<readonly [Element, HydrationTarget | undefined]>): void {
    for (const [element, previous] of snapshots) {
      if (previous === undefined) this.targetMap.delete(element);
      else this.targetMap.set(element, previous);
    }
  }
}
