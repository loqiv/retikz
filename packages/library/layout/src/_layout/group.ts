import type {
  LayoutAlignmentGuide,
  LayoutAxisProposal,
  LayoutContribution,
  LayoutProposal,
  LayoutMeasurementAxis,
  CompositeLayoutRequest,
  CompositeLayoutContext,
  CompositeContextKey,
} from '@retikz/core';
import { createCompositeContextKey, createContractViolationError } from '@retikz/core';
import type { BoundsRect } from '@retikz/math';
import { isFiniteBoundsRect } from '@retikz/math';

import type { IRFlexLayoutItem } from '../flex/schema';
import type { IRGridLayoutItem } from '../grid/schema';
import { translateLayoutRect } from './artifact';
import type { LayoutEvaluationContext, SelectedItem } from './layout-session';
import { requireAxisMeasurement, requireSourceChildProbe } from './measurement';

/** 槽位、实际外框和放置均使用父容器局部坐标，按来源顺序提供 */
export type LayoutItemPlacement = Readonly<{
  /** 子项在容器内的稳定标识键 */
  key: string;
  /** 子项在原始声明列表中的零基索引 */
  sourceIndex: number;
  /** 子项在容器局部空间中的分配槽位矩形 */
  slotBounds: Readonly<BoundsRect>;
  /** 平移至容器局部空间后的子项实际占位边界 */
  allocationBounds: Readonly<BoundsRect>;
  /** 从子项局部原点到容器局部坐标的平移量 */
  translation: Readonly<{ x: number; y: number }>;
}>;

/** 只承载布局几何，不携带选择、绘制或发布权的领域投影键 */
export const layoutItemPlacementsKey: CompositeContextKey<ReadonlyArray<LayoutItemPlacement>> =
  createCompositeContextKey<ReadonlyArray<LayoutItemPlacement>>('layout.itemPlacements');

/**
 * 数值求解的直接子项配置，最终选择由调用方拥有
 * @template TItem 底层 Flex 或 Grid 项配置类型
 * @template TSelection 调用方在 `layout` 中附带的私有选择结果类型
 */
export type InputLayoutItem<TItem extends IRFlexLayoutItem | IRGridLayoutItem, TSelection> = Omit<TItem, 'child'> &
  Readonly<{
    /** 仅返回所问轴的尺寸贡献 */
    measure: <TAxis extends LayoutMeasurementAxis>(
      proposal: LayoutProposal,
      axis: TAxis,
    ) => Extract<LayoutContribution, { axis: TAxis }>;
    /** 在指定提案下求解该子项的局部占位边界、可选对齐线及调用方私有选择 */
    layout: (proposal: LayoutProposal) => Readonly<{
      allocationBounds: Readonly<BoundsRect>;
      alignmentGuides?: ReadonlyArray<LayoutAlignmentGuide>;
      selected: TSelection;
    }>;
  }>;

/**
 * 数值分组的完整布局结果及按来源序排列的各项最终选择
 * @template TSelection 调用方在各项 `layout` 回调中返回的选择结果类型
 */
export type LayoutGroupResult<TSelection> = Readonly<{
  /** 容器自身的局部占位边界 */
  allocationBounds: Readonly<BoundsRect>;
  /** 扣除内边距后的内容区域边界 */
  contentBounds: Readonly<BoundsRect>;
  /** 容器对外发布的对齐参考线，省略表示无对齐线 */
  alignmentGuides?: ReadonlyArray<LayoutAlignmentGuide>;
  /** 按来源顺序排列的各项放置几何及其最终选择 */
  items: ReadonlyArray<LayoutItemPlacement & { readonly selected: TSelection }>;
}>;

/** 数值分组求解上下文；分组键仅在当前实例内有效，显式输入须覆盖回调读取的非追踪数据 */
export type LayoutGroupContext = Pick<CompositeLayoutContext, 'getOrCreateLayoutFact'> &
  Readonly<{
    /** 实例内稳定且非空的逻辑分组标识键 */
    groupKey: string;
    /** 覆盖回调闭包所读非追踪数据的显式依赖列表 */
    inputs: ReadonlyArray<unknown>;
  }>;

/**
 * 共享 Flex 或 Grid 分配算法的数值分组计算函数签名
 * @template TBox 容器盒模型配置类型
 * @template TItem 对应容器的子项配置类型
 */
export type LayoutGroupCalculator<TBox, TItem extends IRFlexLayoutItem | IRGridLayoutItem> = {
  <TSelection>(
    context: LayoutGroupContext,
    box: TBox,
    items: ReadonlyArray<InputLayoutItem<TItem, TSelection>>,
    request: Extract<CompositeLayoutRequest, { kind: 'contribution' }>,
  ): LayoutContribution;
  <TSelection>(
    context: LayoutGroupContext,
    box: TBox,
    items: ReadonlyArray<InputLayoutItem<TItem, TSelection>>,
    request: Extract<CompositeLayoutRequest, { kind: 'layout' }>,
  ): LayoutGroupResult<TSelection>;
};

/** 求解器只读取子项几何，选择随最终放置原样交还 */
export type ItemGeometry = Readonly<{
  allocationBounds: Readonly<BoundsRect>;
  alignmentGuides?: ReadonlyArray<LayoutAlignmentGuide>;
  slotSize: Readonly<{ width: number; height: number }>;
}>;

/** 统一 Definition 与数值分组入口的子项查询及事实缓存需求接口 */
export type GroupDemand<TResult extends ItemGeometry = ItemGeometry> = {
  proposal: LayoutProposal;
  evaluation: CompositeLayoutRequest;
  measure: (index: number, proposal: LayoutProposal, axis: 'x' | 'y') => number;
  layout: (index: number, proposal: LayoutProposal) => TResult;
  fact: <TValue>(
    key: CompositeContextKey<TValue>,
    inputs: ReadonlyArray<unknown>,
    compute: () => NoInfer<TValue>,
  ) => TValue;
};

const createGroupFactAccessor = ({
  groupKey,
  inputs,
  getOrCreateLayoutFact,
}: LayoutGroupContext): GroupDemand['fact'] => {
  if (typeof groupKey !== 'string' || !groupKey.trim())
    throw createContractViolationError('Layout groupKey must not be empty.');
  return (key, params, create) => getOrCreateLayoutFact(key, [groupKey, inputs.length, ...inputs, ...params], create);
};

/** Definition 提供真实子项与查询，不参与数值算法的实现 */
export const createDefinitionDemand = (
  context: LayoutEvaluationContext,
  groupKey: string,
): GroupDemand<SelectedItem> => ({
  proposal: context.proposal,
  evaluation: { ...context.evaluation, proposal: context.proposal },
  fact: createGroupFactAccessor({ groupKey, inputs: [], getOrCreateLayoutFact: context.context.getOrCreateLayoutFact }),
  measure: (index, proposal, axis) => {
    const { result } = requireAxisMeasurement(context, index, proposal, axis);
    return result.axis === 'x' ? result.width : result.height;
  },
  layout: (index, proposal) => requireSourceChildProbe(context, index, proposal),
});

const calculateAxisSlotSize = (actual: number, axis: LayoutAxisProposal) =>
  axis.kind === 'exact'
    ? axis.value
    : axis.kind === 'range'
      ? Math.max(axis.min, Math.min(actual, axis.max ?? Infinity))
      : actual;

/** 调用方传入实际分配，只在完整求解时按提案投影槽位 */
export const createNumericDemand = <TItem extends IRFlexLayoutItem | IRGridLayoutItem, TSelection>(
  context: LayoutGroupContext,
  items: ReadonlyArray<InputLayoutItem<TItem, TSelection>>,
  request: CompositeLayoutRequest,
): GroupDemand<ItemGeometry & { selected: TSelection }> => ({
  proposal: request.proposal,
  evaluation: request,
  fact: createGroupFactAccessor(context),
  measure: (index, proposal, axis) => {
    const result = items[index].measure(proposal, axis);
    const value = result.axis === 'x' ? result.width : result.height;
    if (result.axis !== axis || !Number.isFinite(value) || value < 0)
      throw createContractViolationError('Invalid layout group contribution.');
    return value;
  },
  layout: (index, proposal) => {
    const { allocationBounds, alignmentGuides, selected } = items[index].layout(proposal);
    const { x, y, width, height } = allocationBounds;
    if (
      !isFiniteBoundsRect(allocationBounds) ||
      width < 0 ||
      height < 0 ||
      !Number.isFinite(x + width) ||
      !Number.isFinite(y + height) ||
      alignmentGuides?.some(g => !Number.isFinite(g.position))
    )
      throw createContractViolationError('Invalid layout group geometry.');
    return {
      allocationBounds,
      alignmentGuides,
      selected,
      slotSize: { width: calculateAxisSlotSize(width, proposal.x), height: calculateAxisSlotSize(height, proposal.y) },
    };
  },
});

/** 将求解器内部结果装配为公开的 `LayoutGroupResult` */
export const buildLayoutGroupResult = <TSelection>(solved: {
  allocation: BoundsRect;
  content: BoundsRect;
  alignmentGuides?: ReadonlyArray<LayoutAlignmentGuide>;
  measured: ReadonlyArray<{ authored: { key: string } }>;
  placedBySource: ReadonlyArray<{
    sourceIndex: number;
    result: ItemGeometry & { selected: TSelection };
    translation: { x: number; y: number };
    slotBounds: BoundsRect;
  }>;
}): LayoutGroupResult<TSelection> => ({
  allocationBounds: solved.allocation,
  contentBounds: solved.content,
  alignmentGuides: solved.alignmentGuides,
  items: solved.placedBySource.map(({ sourceIndex, result, translation, slotBounds }) => ({
    sourceIndex,
    key: solved.measured[sourceIndex].authored.key,
    translation,
    slotBounds,
    allocationBounds: translateLayoutRect(result.allocationBounds, translation),
    selected: result.selected,
  })),
});
