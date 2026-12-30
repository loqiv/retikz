import type { SceneIdentity } from '@retikz/reconciler';

import type { HydrationTarget } from '../../../_hydration';
import { SceneIdentityMap } from '../../../_runtime';
import type { MutationJournal } from '../dom';
import { SvgIdIndex } from './id-index';
import { SvgTargetIndex } from './target-index';

const EMPTY_WAAPI: GroupedSvgWaapiElements = Object.freeze({
  root: Object.freeze([]),
  occurrences: Object.freeze([]),
});
const EMPTY_ELEMENTS: ReadonlyArray<Element> = Object.freeze([]);
const EMPTY_ANIMATION_OWNERS: ReadonlyMap<string, ReadonlyArray<Element>> = new Map();

/** SVG WAAPI 动画元素按场景根与各 occurrence 归组后的单趟收集结果 */
export type GroupedSvgWaapiElements = Readonly<{
  root: ReadonlyArray<Element>;
  occurrences: ReadonlyArray<Readonly<{ identity: SceneIdentity; elements: ReadonlyArray<Element> }>>;
}>;

/** 构造 `SvgDomRegistry` 的可选保留态分片集合 */
type SvgDomRegistryOptions = {
  elements?: SceneIdentityMap<SVGElement>;
  idIndex?: SvgIdIndex;
  targetIndex?: SvgTargetIndex;
  waapi?: GroupedSvgWaapiElements;
  cssAnimatedElements?: ReadonlyArray<Element>;
  animationOwnerIndex?: ReadonlyMap<string, ReadonlyArray<Element>>;
};

/** 增量同步单个已更新图元在 `SvgDomRegistry` 中索引条目所需的输入 */
type InputSyncUpdatedElement = {
  previousElement: Element;
  previousId: string | null;
  nextElement: Element;
  nextTarget: HydrationTarget;
};

/** 统一承载单帧已提交 SVG DOM 的全部保留态索引与单趟收集到的动画元素集合，作为各子模块共享的单一事实源 */
export class SvgDomRegistry {
  readonly elements: SceneIdentityMap<SVGElement>;
  readonly idIndex: SvgIdIndex;
  readonly targetIndex: SvgTargetIndex;
  readonly waapi: GroupedSvgWaapiElements;
  readonly cssAnimatedElements: ReadonlyArray<Element>;
  readonly animationOwnerIndex: ReadonlyMap<string, ReadonlyArray<Element>>;

  /** 创建空保留态（用于初始未提交或 `dispose` 重置） */
  static empty(): SvgDomRegistry {
    return new SvgDomRegistry();
  }

  constructor(options: SvgDomRegistryOptions = {}) {
    this.elements = options.elements ?? new SceneIdentityMap<SVGElement>();
    this.idIndex = options.idIndex ?? new SvgIdIndex();
    this.targetIndex = options.targetIndex ?? new SvgTargetIndex();
    this.waapi = options.waapi ?? EMPTY_WAAPI;
    this.cssAnimatedElements = options.cssAnimatedElements ?? EMPTY_ELEMENTS;
    this.animationOwnerIndex = options.animationOwnerIndex ?? EMPTY_ANIMATION_OWNERS;
  }

  /** 增量同步单个元素的属性/标签替换与 `data-retikz-id` / 水合目标，挂入事务日志支持回滚 */
  syncUpdatedElement(input: InputSyncUpdatedElement, journal: MutationJournal): void {
    const { previousElement, previousId, nextElement, nextTarget } = input;
    this.idIndex.updateElement(
      { previousElement, previousId, nextElement, nextId: nextElement.getAttribute('data-retikz-id') },
      journal,
    );
    this.targetIndex.updateElement({ previousElement, nextElement, nextTarget }, journal);
  }

  /** 增量登记已插入 DOM 子树的 `data-retikz-id` 与水合目标（零 `querySelectorAll`），支持回滚 */
  recordInsertedTargets(
    insertedTargets: ReadonlyArray<readonly [Element, HydrationTarget]>,
    journal: MutationJournal,
  ): void {
    const idEntries: Array<readonly [string, Element]> = [];
    for (const [element, target] of insertedTargets) {
      if (target.publicId !== undefined) idEntries.push([target.publicId, element]);
    }
    this.idIndex.insertEntries(idEntries, journal);
    this.targetIndex.insertEntries(insertedTargets, journal);
  }

  /** 增量重排被移动子树中全局重复的 `data-retikz-id` 文档顺序（无重复 ID 时零扫描） */
  recordMovedSubtree(root: Element, journal: MutationJournal): void {
    this.idIndex.reorderSubtree(root, journal);
  }

  /** 批量移除被删除 occurrence 的 `data-retikz-id` 与水合目标（零 `querySelectorAll`），支持回滚 */
  removeTargets(elements: ReadonlyArray<Element>, journal: MutationJournal): void {
    if (elements.length === 0) return;

    const idEntries: Array<readonly [string, Element]> = [];
    for (const element of elements) {
      const publicId = this.targetIndex.get(element)?.publicId;
      if (publicId !== undefined) idEntries.push([publicId, element]);
    }
    this.idIndex.removeEntries(idEntries, journal);
    this.targetIndex.removeElements(elements, journal);
  }
}
