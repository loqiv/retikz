import type {
  CompositeChildHandle,
  CompositeLayoutContext,
  CompositeLayoutRequest,
  LayoutChildHandle,
  LayoutProposal,
} from '@retikz/core';
import { Anchor, LayoutAxisProposalKind, naturalLayoutProposal } from '@retikz/core';
import type { IRLayoutAxisSize } from '@retikz/layout';
import {
  LayoutAlignment,
  LayoutAxisSizeKind,
  calculateLayoutAxisSize,
  compensatedLayoutSum,
  contentRectOf,
  exactLayoutProposal,
  intrinsicLayoutProposal,
  positionedLayoutSlotOf,
} from '@retikz/layout';
import type { BoundsRect } from '@retikz/math';
import { mergeBoundsRects } from '@retikz/math';

import { RetikzStandardError, RetikzStandardErrorCode, translateBounds } from '../../_shared';
import { LegendDirection } from './constants';
import type { CanonicalLegend, CanonicalLegendRampContent } from './resolve';

/** 单个子节点在自然尺寸提案下的槽位宽高 */
type MeasuredSlotSize = Readonly<{
  /** 槽位宽度 */
  width: number;
  /** 槽位高度 */
  height: number;
}>;

/** 已完成自然尺寸测量的连续图例刻度 */
type MeasuredLegendRampTick = Readonly<{
  /** 刻度在原始刻度数组中的零基索引 */
  sourceIndex: number;
  /** 刻度沿连续样本主轴的归一化位置，范围在 0 到 1 之间 */
  offset: number;
  /** 刻度标签在自然尺寸提案下的槽位尺寸 */
  label?: MeasuredSlotSize;
}>;

/** 连续图例单个刻度的局部标签槽位 */
type LegendRampTickStructure = Readonly<{
  /** 刻度在原始刻度数组中的零基索引 */
  sourceIndex: number;
  /** 刻度标签的布局槽位，未声明标签时为 `null` */
  labelSlot: BoundsRect | null;
}>;

/** 连续图例正文在局部坐标系中的样本与刻度布局结构 */
type LegendRampStructure = Readonly<{
  /** 连续样本与所有刻度标签共同构成的整体包围矩形 */
  bounds: BoundsRect;
  /** 连续样本的布局槽位 */
  sampleSlot: BoundsRect;
  /** 按原始声明顺序排列的刻度布局结构 */
  ticks: ReadonlyArray<LegendRampTickStructure>;
}>;

/** 连续色带布局阶段所需的容器结构句柄 */
export type LegendRampInput = Readonly<{
  node: CanonicalLegend;
  title: CompositeChildHandle | undefined;
  sample: CompositeChildHandle;
  labels: ReadonlyArray<CompositeChildHandle | undefined>;
  ramp: CanonicalLegendRampContent;
}>;

/** 连续色带布局求解返回：尺寸贡献或已放置子项列表 */
export type LegendRampLayoutSolved =
  | Readonly<{
      kind: 'contribution';
      contribution:
        | { axis: 'x'; width: number }
        | { axis: 'y'; height: number }
        | { axis: 'both'; width: number; height: number };
    }>
  | Readonly<{
      kind: 'layout';
      allocationBounds: BoundsRect;
      placed: ReadonlyArray<{ selected: LayoutChildHandle; translation: { x: number; y: number } }>;
    }>;

/** 按左上角坐标和宽高构造局部坐标系中的定位槽位矩形 */
const positionedSlot = (x: number, y: number, width: number, height: number): BoundsRect =>
  positionedLayoutSlotOf({
    content: { x: 0, y: 0, width: 0, height: 0 },
    at: { x, y },
    self: Anchor.TopLeft,
    offset: { x: 0, y: 0 },
    size: { width, height },
  });

/** 按指定偏移平移连续图例局部布局结构（整体边界、样本槽位及各刻度标签槽位）并返回冻结副本 */
const translateLegendRampStructure = (
  structure: LegendRampStructure,
  origin: Readonly<{ x: number; y: number }>,
): LegendRampStructure => {
  const translateRect = (rect: BoundsRect): BoundsRect => Object.freeze(translateBounds(rect, origin));
  return Object.freeze({
    bounds: translateRect(structure.bounds),
    sampleSlot: translateRect(structure.sampleSlot),
    ticks: Object.freeze(
      structure.ticks.map(tick =>
        Object.freeze({
          sourceIndex: tick.sourceIndex,
          labelSlot: tick.labelSlot === null ? null : translateRect(tick.labelSlot),
        }),
      ),
    ),
  });
};

/** 根据连续样本与刻度标签测量结果构建图例正文局部布局结构，并平移使整体包围矩形左上角对齐原点 */
const createLegendRampStructure = (
  content: CanonicalLegendRampContent,
  sample: MeasuredSlotSize,
  ticks: ReadonlyArray<MeasuredLegendRampTick>,
): LegendRampStructure => {
  const sampleWidth = sample.width;
  const sampleHeight = sample.height;
  const mainSize = content.direction === LegendDirection.Horizontal ? sampleWidth : sampleHeight;
  if (mainSize <= 0) {
    throw new RetikzStandardError({
      code: RetikzStandardErrorCode.PipelineInvariant,
      message: 'Legend ramp sample main-axis slot must be greater than zero',
      details: { mainSize },
    });
  }

  const provisionalSample = positionedSlot(0, 0, sampleWidth, sampleHeight);
  const provisionalTicks = ticks.map((tick): LegendRampTickStructure => {
    const labelSlot =
      tick.label === undefined
        ? null
        : content.direction === LegendDirection.Horizontal
          ? positionedSlot(
              tick.offset * sampleWidth - tick.label.width / 2,
              sampleHeight + content.sampleGap,
              tick.label.width,
              tick.label.height,
            )
          : positionedSlot(
              sampleWidth + content.sampleGap,
              tick.offset * sampleHeight - tick.label.height / 2,
              tick.label.width,
              tick.label.height,
            );

    return Object.freeze({ sourceIndex: tick.sourceIndex, labelSlot });
  });

  const provisionalUnion =
    mergeBoundsRects(provisionalSample, ...provisionalTicks.map(tick => tick.labelSlot ?? undefined)) ??
    provisionalSample;

  return translateLegendRampStructure(
    { bounds: provisionalUnion, sampleSlot: provisionalSample, ticks: provisionalTicks },
    { x: -provisionalUnion.x, y: -provisionalUnion.y },
  );
};

/** 使用误差补偿求和计算容器内边距在指定物理轴上的两侧总和 */
const paddingAxisSize = (
  padding: Readonly<{ top: number; right: number; bottom: number; left: number }>,
  axis: 'x' | 'y',
): number =>
  axis === 'x'
    ? compensatedLayoutSum([padding.left, padding.right])
    : compensatedLayoutSum([padding.top, padding.bottom]);

/** 合并标题、正文、标题间距与容器内边距得到图例根容器单轴最小与自然尺寸 */
const rootProfile = (
  title: Readonly<{ minimum: number; natural: number }>,
  body: Readonly<{ minimum: number; natural: number }>,
  paddingSize: number,
  titleGap: number,
  stackTitle: boolean,
): Readonly<{ minimum: number; natural: number }> => ({
  minimum: stackTitle
    ? compensatedLayoutSum([paddingSize, title.minimum, body.minimum, titleGap])
    : compensatedLayoutSum([paddingSize, Math.max(title.minimum, body.minimum)]),
  natural: stackTitle
    ? compensatedLayoutSum([paddingSize, title.natural, body.natural, titleGap])
    : compensatedLayoutSum([paddingSize, Math.max(title.natural, body.natural)]),
});

/** 按容器尺寸策略与父级布局提案解析图例在指定物理轴上的最终分配尺寸 */
const calculateLegendAxisSize = (
  policy: IRLayoutAxisSize,
  request: { proposal: LayoutProposal },
  axis: 'x' | 'y',
  profile: Readonly<{ minimum: number; natural: number }>,
): number =>
  calculateLayoutAxisSize({
    axis,
    policy,
    proposal: request.proposal[axis],
    minimumContribution: profile.minimum,
    naturalContribution: profile.natural,
  }).allocationSize;

/** 按内容对齐方式计算图例结构块在内容区域内的水平起始坐标 */
const alignedContentX = (
  contentBounds: BoundsRect,
  structuralWidth: number,
  alignment: CanonicalLegend['contentAlign'],
): number => {
  switch (alignment) {
    case LayoutAlignment.End:
      return contentBounds.x + contentBounds.width - structuralWidth;
    case LayoutAlignment.Center:
      return contentBounds.x + (contentBounds.width - structuralWidth) / 2;
    default:
      return contentBounds.x;
  }
};

/** 测量单个子项在指定布局提案下的最终分配边界与槽位尺寸 */
const selectChild = (context: CompositeLayoutContext, child: CompositeChildHandle, proposal: LayoutProposal) => {
  const probe = context.tryLayoutChild(child, proposal);
  if (probe.kind === 'failed') return context.raise(probe.failure);
  const selected = probe.result;
  return {
    selected,
    allocationBounds: context.getAllocationBounds(selected),
    slotSize: context.getSlotSize(selected),
  };
};

/** 求解连续色带图例的尺寸贡献与标题、样本及刻度标签的最终放置 */
export const layoutLegendRamp = (
  input: LegendRampInput,
  request: CompositeLayoutRequest,
  context: CompositeLayoutContext,
): LegendRampLayoutSolved => {
  const { node, title: titleHandle, ramp, sample: sampleHandle, labels } = input;
  const measureNatural = (child: CompositeChildHandle): MeasuredSlotSize => {
    const probe = context.tryMeasureChild(child, naturalLayoutProposal, 'both');
    if (probe.kind === 'failed') return context.raise(probe.failure);
    return { width: probe.result.width, height: probe.result.height };
  };
  const measureWidth = (child: CompositeChildHandle, mode: 'natural' | 'minimum'): number => {
    const probe = context.tryMeasureChild(child, intrinsicLayoutProposal(mode), 'x');
    return probe.kind === 'failed' ? context.raise(probe.failure) : probe.result.width;
  };

  const sampleNatural = measureNatural(sampleHandle);
  const measuredTicks = ramp.ticks.map((tick, sourceIndex) => {
    const labelHandle = labels[sourceIndex];
    return {
      sourceIndex,
      offset: tick.offset,
      ...(labelHandle === undefined ? {} : { label: measureNatural(labelHandle) }),
    };
  });
  const localStructure = createLegendRampStructure(ramp, sampleNatural, measuredTicks);

  const padding = node.padding;
  const paddingX = paddingAxisSize(padding, 'x');
  const paddingY = paddingAxisSize(padding, 'y');
  const needsTitleWidth =
    titleHandle !== undefined &&
    node.size.x.kind !== LayoutAxisSizeKind.Fixed &&
    request.proposal.x.kind !== LayoutAxisProposalKind.Exact;
  const titleX = needsTitleWidth
    ? { minimum: measureWidth(titleHandle, 'minimum'), natural: measureWidth(titleHandle, 'natural') }
    : { minimum: 0, natural: 0 };
  const bodyX = { minimum: localStructure.bounds.width, natural: localStructure.bounds.width };
  const allocationWidth = calculateLegendAxisSize(
    node.size.x,
    request,
    'x',
    rootProfile(titleX, bodyX, paddingX, 0, false),
  );
  if (request.kind === 'contribution' && request.axis === 'x') {
    return { kind: 'contribution', contribution: { axis: 'x', width: allocationWidth } };
  }

  const contentWidth = Math.max(0, allocationWidth - paddingX);
  const titleResult = titleHandle
    ? selectChild(context, titleHandle, { x: { kind: 'range', min: 0, max: contentWidth }, y: naturalLayoutProposal.y })
    : undefined;
  const titleHeight = titleResult?.slotSize.height ?? 0;
  const appliedTitleGap = titleResult === undefined ? 0 : node.titleGap;
  const bodyY = { minimum: localStructure.bounds.height, natural: localStructure.bounds.height };
  const allocationHeight = calculateLegendAxisSize(
    node.size.y,
    request,
    'y',
    rootProfile({ minimum: titleHeight, natural: titleHeight }, bodyY, paddingY, appliedTitleGap, true),
  );
  if (request.kind === 'contribution') {
    return {
      kind: 'contribution',
      contribution:
        request.axis === 'y'
          ? { axis: 'y', height: allocationHeight }
          : { axis: 'both', width: allocationWidth, height: allocationHeight },
    };
  }

  const allocationBounds = Object.freeze({ x: 0, y: 0, width: allocationWidth, height: allocationHeight });
  const contentBounds = contentRectOf(allocationBounds, padding);
  const structure = translateLegendRampStructure(localStructure, {
    x: alignedContentX(contentBounds, localStructure.bounds.width, node.contentAlign),
    y: contentBounds.y + titleHeight + appliedTitleGap,
  });
  const position = (result: ReturnType<typeof selectChild>, slotBounds: BoundsRect) => ({
    selected: result.selected,
    translation: { x: slotBounds.x - result.allocationBounds.x, y: slotBounds.y - result.allocationBounds.y },
  });
  const place = (handle: CompositeChildHandle, slot: BoundsRect) =>
    position(selectChild(context, handle, exactLayoutProposal(slot)), slot);

  const placed: Array<{ selected: LayoutChildHandle; translation: { x: number; y: number } }> = [];
  if (titleResult) {
    placed.push(
      position(titleResult, {
        ...titleResult.slotSize,
        x: alignedContentX(contentBounds, titleResult.slotSize.width, node.contentAlign),
        y: contentBounds.y,
      }),
    );
  }
  placed.push(place(sampleHandle, structure.sampleSlot));
  for (const { sourceIndex, labelSlot } of structure.ticks) {
    const handle = labels[sourceIndex];
    if (labelSlot && handle) placed.push(place(handle, labelSlot));
  }

  return { kind: 'layout', allocationBounds, placed };
};
