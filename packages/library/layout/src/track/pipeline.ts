import type {
  CompositeBoundChild,
  CompositeCompileContext,
  CompositeCompileResult,
  CompositeEvaluationResult,
  LayoutAlignmentGuide,
  LayoutChildResult,
} from '@retikz/core';
import {
  BuiltinLayoutAlignmentGuideName,
  LayoutAlignmentGuideDimension,
  LayoutAxisProposalKind,
  LayoutChildProbeKind,
  LayoutIntrinsicMode,
} from '@retikz/core';
import type { BoundsRect } from '@retikz/math';

import { resolveLayoutGuides, selectLayoutChild } from '../_guides';
import type { LayoutTrackArtifact } from '../_layout';
import {
  LayoutAlignment,
  LayoutAlignmentWithBaseline,
  alignAllocationInSlot,
  alignedSlotStart,
  boundedAxisProposal,
  compensatedLayoutSum,
  contentRectOf,
  createEffectiveLayoutItems,
  createLayoutContributionResult,
  exactAxisProposal,
  exactLayoutProposal,
  finalizeLayoutResult,
  finiteAxisContentLimitOf,
  intrinsicAxisProposal,
  intrinsicLayoutProposal,
  outsetLayoutRect,
  replayPlacedChildren,
  requireLayoutProbe,
  tryCalculateKnownLayoutAxisSize,
  tryCalculateKnownLayoutContribution,
  calculateLayoutAxisSize,
  calculateOutgoingPlacedGuide,
  calculateSpaceDistribution,
  structuralGuideOffsetOf,
  translateLayoutRect,
} from '../_layout';
import type { CompiledTrackLayoutLine } from './artifact';
import { createTrackLayoutArtifact } from './artifact';
import type { TrackFlowItem, TrackFlowMeasuredSlot } from './flow';
import { lastNonNullSlotIndex, solveTrackFlowFrozenX } from './flow';
import type { CanonicalTrackLayoutTrack } from './resolve';
import { materializeTrackLayoutTracks, resolveTrackLayout } from './resolve';
import type { IRTrackLayout, TrackLayoutArtifact, TrackLayoutArtifactItem, TrackLayoutArtifactSlot } from './schema';
import { TrackLayoutDirection, TrackLayoutWrap } from './schema';

/** 单条条目内经宽度约束重测后求得的垂直行高与首末基线目标偏移 */
type TrackItemRowMetrics = Readonly<{
  /** 条目最终内容行高 */
  height: number;
  /** 首行基线对齐目标相对条目内容顶边的偏移 */
  firstTarget?: number;
  /** 末行基线对齐目标相对条目内容顶边的偏移 */
  lastTarget?: number;
}>;

/** 单个非空槽位绑定句柄与可选的初始固有测量尺寸（固定轨道且无需初测高度时跳过） */
type BoundSlot = Readonly<{
  slotIndex: number;
  handle: CompositeBoundChild;
  justify: LayoutAlignment;
  minimum?: Readonly<{ width: number; height: number }>;
  natural?: Readonly<{ width: number; height: number }>;
}>;

type MeasureSlotIntrinsicSizeInput = Readonly<{
  handle: CompositeBoundChild;
  mode: LayoutIntrinsicMode;
  needWidth: boolean;
  needHeight: boolean;
  fixedWidth: number;
}>;

/** 探测单个槽位最小纵轴高度时横向保持自然固有宽度，避免文本按最窄断词折行抬高最小行高 */
const MINIMUM_HEIGHT_PROPOSAL = {
  x: intrinsicAxisProposal(LayoutIntrinsicMode.Natural),
  y: intrinsicAxisProposal(LayoutIntrinsicMode.Minimum),
} as const;

/** 按需使用轻量 measureChild 探测单个槽位指定坐标轴的固有尺寸 */
const measureSlotIntrinsicSize = (
  context: CompositeCompileContext,
  input: MeasureSlotIntrinsicSizeInput,
): Readonly<{ width: number; height: number }> => {
  const { handle, mode, needWidth, needHeight, fixedWidth } = input;
  if (!needWidth && !needHeight) return { width: fixedWidth, height: 0 };
  if (mode === LayoutIntrinsicMode.Minimum && needHeight) {
    let width = fixedWidth;
    if (needWidth) {
      const widthProbe = context.measureChild(handle, intrinsicLayoutProposal(LayoutIntrinsicMode.Minimum), 'x');
      if (widthProbe.kind === LayoutChildProbeKind.Failed) context.raise(widthProbe.failure);
      if (widthProbe.result.axis !== 'y') width = widthProbe.result.width;
    }
    const heightProbe = context.measureChild(handle, MINIMUM_HEIGHT_PROPOSAL, 'y');
    if (heightProbe.kind === LayoutChildProbeKind.Failed) context.raise(heightProbe.failure);
    const height = heightProbe.result.axis === 'x' ? 0 : heightProbe.result.height;
    return { width, height };
  }

  const axis = needWidth && needHeight ? 'both' : needWidth ? 'x' : 'y';
  const probe = context.measureChild(handle, intrinsicLayoutProposal(mode), axis);
  if (probe.kind === LayoutChildProbeKind.Failed) context.raise(probe.failure);
  if (probe.result.axis === 'both') return { width: probe.result.width, height: probe.result.height };
  return probe.result.axis === 'x'
    ? { width: probe.result.width, height: 0 }
    : { width: fixedWidth, height: probe.result.height };
};

/** 按迭代方式求序列中的最大值，避免大数组展开触发参数上限 */
const maxOf = <TItem>(
  items: ReadonlyArray<TItem>,
  getValue: (item: TItem, index: number) => number,
  fallback = 0,
): number => {
  let result = fallback;
  for (let index = 0; index < items.length; index += 1) {
    const value = getValue(items[index], index);
    if (value > result) result = value;
  }
  return result;
};

/** 判断对齐方式是否为首行或末行基线对齐 */
const isBaselineAlignment = (align: LayoutAlignmentWithBaseline): boolean =>
  align === LayoutAlignmentWithBaseline.FirstBaseline || align === LayoutAlignmentWithBaseline.LastBaseline;

/** 按槽位水平对齐策略计算宽度约束重测提案 */
const remeasureSlotProposal = (justify: LayoutAlignment, trackWidth: number) => ({
  x: justify === LayoutAlignment.Stretch ? exactAxisProposal(trackWidth) : boundedAxisProposal(trackWidth),
  y: intrinsicAxisProposal(LayoutIntrinsicMode.Natural),
});

/** 读取槽位布局结果中的真实水平基线偏移；缺失真实基线时返回 `undefined` 以统一回退 `start` */
const realSlotBaselineOffset = (result: LayoutChildResult, align: LayoutAlignmentWithBaseline): number | undefined => {
  const guideName =
    align === LayoutAlignmentWithBaseline.FirstBaseline
      ? BuiltinLayoutAlignmentGuideName.FirstBaseline
      : BuiltinLayoutAlignmentGuideName.LastBaseline;
  const found = structuralGuideOffsetOf(result, LayoutAlignmentGuideDimension.Y, guideName);
  return found.real ? found.offset : undefined;
};

/** 计算单条条目在给定对齐策略下的行高与基线目标（缺真实基线的槽位统一回退 `start`） */
const calculateItemRowMetrics = (
  slotResults: ReadonlyArray<LayoutChildResult | null>,
  align: LayoutAlignmentWithBaseline,
): TrackItemRowMetrics => {
  let maxRawHeight = 0;
  let ascent = 0;
  let descent = 0;
  let hasRealBaseline = false;

  for (const result of slotResults) {
    if (result === null) continue;
    if (result.slotSize.height > maxRawHeight) maxRawHeight = result.slotSize.height;
    if (!isBaselineAlignment(align)) continue;

    const offset = realSlotBaselineOffset(result, align);
    if (offset === undefined) continue;
    hasRealBaseline = true;
    if (offset > ascent) ascent = offset;
    const below = result.slotSize.height - offset;
    if (below > descent) descent = below;
  }

  if (!hasRealBaseline) return { height: maxRawHeight };

  const height = Math.max(ascent + descent, maxRawHeight);
  return align === LayoutAlignmentWithBaseline.FirstBaseline
    ? { height, firstTarget: ascent }
    : { height, lastTarget: ascent };
};

/** 计算容器在指定轴上的总固有贡献（含对应内边距） */
const withPadding = (contentSize: number, startPadding: number, endPadding: number): number =>
  compensatedLayoutSum([startPadding, contentSize, endPadding]);

/** 计算条目内槽位总宽（基于求解器给出的有效轨道列表） */
const itemInnerWidth = (trackWidths: ReadonlyArray<number>, slotGap: number): number => {
  if (trackWidths.length === 0) return 0;
  return compensatedLayoutSum([...trackWidths, Math.max(0, trackWidths.length - 1) * slotGap]);
};

/**
 * 编译多槽轨道流布局容器，完成单向分组、轨道宽冻结、宽度约束重测、对齐定位、产物构建与辅助框叠加
 * @param source 原始轨道流布局 IR 配置
 * @param context 当前复合组件的 Core 编译上下文
 * @returns 尺寸贡献结果或包含重放子节点、对齐参考线与 `TrackLayoutArtifact` 的最终编译结果
 */
export const compileTrackLayout = (
  source: IRTrackLayout,
  context: CompositeCompileContext,
): CompositeEvaluationResult<TrackLayoutArtifact> | CompositeCompileResult<TrackLayoutArtifact> => {
  const node = resolveTrackLayout(source);
  const early = tryCalculateKnownLayoutContribution(context, node.size);
  if (early !== undefined) return early;

  const keyedItems = createEffectiveLayoutItems(node.children);
  const explicitTrackCount = node.tracks.length;
  const maxItemSlotCount = keyedItems.reduce((max, item) => Math.max(max, lastNonNullSlotIndex(item.slots) + 1), 0);
  const slotCount = Math.max(explicitTrackCount, maxItemSlotCount);
  const canonicalTracks: ReadonlyArray<CanonicalTrackLayoutTrack> = materializeTrackLayoutTracks(
    node.tracks,
    slotCount,
  );
  const padding = node.padding;
  const finiteContentX = finiteAxisContentLimitOf(
    node.size,
    LayoutAlignmentGuideDimension.X,
    context.proposal.x,
    padding,
  );
  const finiteContentY = finiteAxisContentLimitOf(
    node.size,
    LayoutAlignmentGuideDimension.Y,
    context.proposal.y,
    padding,
  );
  const isHorizontal = node.direction === TrackLayoutDirection.Horizontal;
  const needsInitialHeight = !isHorizontal && node.wrap === TrackLayoutWrap.Wrap;
  const needsMinimumHeight =
    needsInitialHeight ||
    (context.proposal.y.kind === LayoutAxisProposalKind.Intrinsic &&
      context.proposal.y.mode === LayoutIntrinsicMode.Minimum);

  // 第一阶段：按需绑定源子项句柄并仅通过轻量 measureChild 探测必需的固有轮廓
  const boundItems: Array<Array<BoundSlot | null>> = keyedItems.map((item, itemIndex) =>
    item.slots.map((slot, slotIndex) => {
      if (slot === null) return null;
      const handle = selectLayoutChild(
        context,
        slot.wrapped
          ? ['children', itemIndex, 'slots', slotIndex, 'child']
          : ['children', itemIndex, 'slots', slotIndex],
      );
      const track = canonicalTracks[slotIndex];
      const needWidth = track.size.kind !== 'fixed';
      const fixedWidth = track.size.kind === 'fixed' ? track.size.value : 0;
      if (!needWidth && !needsMinimumHeight) {
        return { slotIndex, handle, justify: slot.justify ?? track.justify };
      }

      const minimum = measureSlotIntrinsicSize(context, {
        handle,
        mode: LayoutIntrinsicMode.Minimum,
        needWidth,
        needHeight: needsMinimumHeight,
        fixedWidth,
      });
      const natural = measureSlotIntrinsicSize(context, {
        handle,
        mode: LayoutIntrinsicMode.Natural,
        needWidth,
        needHeight: needsInitialHeight,
        fixedWidth,
      });
      return {
        slotIndex,
        handle,
        justify: slot.justify ?? track.justify,
        minimum,
        natural,
      };
    }),
  );

  const flowItems: Array<TrackFlowItem> = keyedItems.map((item, itemIndex) => ({
    key: item.key,
    sourceIndex: itemIndex,
    margin: item.margin,
    slots: boundItems[itemIndex].map((bound, slotIndex): TrackFlowMeasuredSlot | null => {
      if (bound === null) return null;
      if (bound.minimum === undefined || bound.natural === undefined) {
        const trackSize = canonicalTracks[slotIndex].size;
        const fixedWidth = trackSize.kind === 'fixed' ? trackSize.value : 0;
        return {
          minimum: { width: fixedWidth, height: 0 },
          natural: { width: fixedWidth, height: 0 },
        };
      }

      return {
        minimum: bound.minimum,
        natural: bound.natural,
      };
    }),
  }));

  const flowBaseOptions = {
    direction: node.direction,
    wrap: node.wrap,
    trackScope: node.trackScope,
    tracks: node.tracks,
    slotGap: node.slotGap,
    gap: node.gap,
    items: flowItems,
  };

  // 第二阶段：单向确定水平容器尺寸并冻结每条行/列的槽轨道宽度（已知宽度时直接按约束求解避免二次求解）
  const knownWidth = tryCalculateKnownLayoutAxisSize({ axis: 'x', policy: node.size.x, proposal: context.proposal.x });
  const intrinsicX =
    knownWidth !== undefined && !isHorizontal
      ? undefined
      : solveTrackFlowFrozenX({
          ...flowBaseOptions,
          ...(isHorizontal
            ? finiteContentX === undefined
              ? {}
              : { availableMainSize: finiteContentX }
            : finiteContentY === undefined
              ? {}
              : { availableMainSize: finiteContentY }),
        });

  const width =
    knownWidth ??
    calculateLayoutAxisSize({
      axis: 'x',
      policy: node.size.x,
      proposal: context.proposal.x,
      minimumContribution: withPadding(intrinsicX!.minimumX, padding.left, padding.right),
      naturalContribution: withPadding(intrinsicX!.naturalX, padding.left, padding.right),
    }).allocationSize;

  if (context.evaluation.kind === 'contribution') {
    if (context.evaluation.axis === 'x') {
      return { kind: 'contribution', contribution: { axis: 'x', width } };
    }
    const knownHeight = tryCalculateKnownLayoutAxisSize({
      axis: 'y',
      policy: node.size.y,
      proposal: context.proposal.y,
    });
    if (knownHeight !== undefined) {
      return createLayoutContributionResult(context, width, knownHeight);
    }
  }

  const preliminaryContentX = Math.max(0, width - compensatedLayoutSum([padding.left, padding.right]));
  const hasFiniteXBudget = finiteContentX !== undefined;
  const frozenX =
    intrinsicX !== undefined && (!hasFiniteXBudget || (isHorizontal && preliminaryContentX === finiteContentX))
      ? intrinsicX
      : solveTrackFlowFrozenX({
          ...flowBaseOptions,
          ...(isHorizontal
            ? { availableMainSize: preliminaryContentX }
            : {
                ...(finiteContentY === undefined ? {} : { availableMainSize: finiteContentY }),
                availableCrossSize: preliminaryContentX,
              }),
        });
  const trackWidthsByItem = frozenX.trackWidthsByItem;

  // 第三阶段：以冻结轨道宽度重测全部非空槽；contribution 且非基线条目改用轻量 measureChild('y')
  const isContribution = context.evaluation.kind === 'contribution';
  const remeasuredResults: Array<Array<LayoutChildResult | null>> = [];
  const rowMetrics: Array<TrackItemRowMetrics> = [];
  const minItemHeights: Array<number> = [];

  for (let itemIndex = 0; itemIndex < keyedItems.length; itemIndex += 1) {
    const item = keyedItems[itemIndex];
    const align = item.alignSelf ?? node.alignItems;
    const slots = boundItems[itemIndex];
    if (isContribution && !isBaselineAlignment(align)) {
      let maxRawHeight = 0;
      let slotMinHeight = 0;
      for (let slotIndex = 0; slotIndex < slots.length; slotIndex += 1) {
        const bound = slots[slotIndex];
        if (bound === null) continue;
        const trackWidth = trackWidthsByItem[itemIndex][slotIndex];
        const probe = context.measureChild(bound.handle, remeasureSlotProposal(bound.justify, trackWidth), 'y');
        if (probe.kind === LayoutChildProbeKind.Failed) context.raise(probe.failure);
        const h = probe.result.axis === 'y' ? probe.result.height : 0;
        if (h > maxRawHeight) maxRawHeight = h;
        const candidateMin = needsMinimumHeight ? (bound.minimum?.height ?? h) : h;
        if (candidateMin > slotMinHeight) slotMinHeight = candidateMin;
      }
      rowMetrics.push({ height: maxRawHeight });
      minItemHeights.push(Math.min(maxRawHeight, slotMinHeight));
      remeasuredResults.push([]);
      continue;
    }

    const slotResults: Array<LayoutChildResult | null> = slots.map((bound, slotIndex) => {
      if (bound === null) return null;
      const trackWidth = trackWidthsByItem[itemIndex][slotIndex];
      return requireLayoutProbe(context, bound.handle, remeasureSlotProposal(bound.justify, trackWidth));
    });
    remeasuredResults.push(slotResults);
    const metrics = calculateItemRowMetrics(slotResults, align);
    rowMetrics.push(metrics);
    const slotMinimumHeight = maxOf(slots, (bound, slotIndex) => {
      if (bound === null) return 0;
      return needsMinimumHeight
        ? (bound.minimum?.height ?? slotResults[slotIndex]?.slotSize.height ?? 0)
        : (slotResults[slotIndex]?.slotSize.height ?? 0);
    });
    minItemHeights.push(Math.min(metrics.height, slotMinimumHeight));
  }

  const lineHeights = frozenX.lines.map(line => {
    if (line.itemIndexes.length === 0) return 0;
    if (isHorizontal) {
      return maxOf(line.itemIndexes, itemIndex => {
        const margin = keyedItems[itemIndex].margin;
        return compensatedLayoutSum([margin.top, rowMetrics[itemIndex].height, margin.bottom]);
      });
    }

    return compensatedLayoutSum([
      ...line.itemIndexes.map(itemIndex => {
        const margin = keyedItems[itemIndex].margin;
        return compensatedLayoutSum([margin.top, rowMetrics[itemIndex].height, margin.bottom]);
      }),
      Math.max(0, line.itemIndexes.length - 1) * node.gap.row,
    ]);
  });

  const naturalContentHeight =
    lineHeights.length === 0
      ? 0
      : isHorizontal
        ? compensatedLayoutSum([...lineHeights, Math.max(0, lineHeights.length - 1) * node.gap.row])
        : maxOf(lineHeights, value => value);
  const minLineHeights = frozenX.lines.map(line => {
    if (line.itemIndexes.length === 0) return 0;
    if (isHorizontal) {
      return maxOf(line.itemIndexes, itemIndex => {
        const margin = keyedItems[itemIndex].margin;
        return compensatedLayoutSum([margin.top, minItemHeights[itemIndex], margin.bottom]);
      });
    }

    return compensatedLayoutSum([
      ...line.itemIndexes.map(itemIndex => {
        const margin = keyedItems[itemIndex].margin;
        return compensatedLayoutSum([margin.top, minItemHeights[itemIndex], margin.bottom]);
      }),
      Math.max(0, line.itemIndexes.length - 1) * node.gap.row,
    ]);
  });
  const minimumContentHeight =
    minLineHeights.length === 0
      ? 0
      : !isHorizontal && node.wrap === TrackLayoutWrap.Wrap
        ? maxOf(keyedItems, (item, itemIndex) =>
            compensatedLayoutSum([item.margin.top, minItemHeights[itemIndex], item.margin.bottom]),
          )
        : isHorizontal
          ? compensatedLayoutSum([...minLineHeights, Math.max(0, minLineHeights.length - 1) * node.gap.row])
          : maxOf(minLineHeights, value => value);

  const height = calculateLayoutAxisSize({
    axis: 'y',
    policy: node.size.y,
    proposal: context.proposal.y,
    minimumContribution: withPadding(minimumContentHeight, padding.top, padding.bottom),
    naturalContribution: withPadding(naturalContentHeight, padding.top, padding.bottom),
  }).allocationSize;

  if (context.evaluation.kind === 'contribution') {
    return createLayoutContributionResult(context, width, height);
  }

  // 第四阶段：应用容器水平/垂直剩余空间分布、定位槽位、按需生成产物与重放节点
  const allocation: BoundsRect = { x: 0, y: 0, width, height };
  const content = contentRectOf(allocation, padding);
  const guides = resolveLayoutGuides(context);
  const needsArtifact = context.shouldCaptureArtifacts || guides !== undefined;
  const artifactItems: Array<TrackLayoutArtifactItem> | undefined = needsArtifact
    ? Array.from({ length: keyedItems.length })
    : undefined;
  const itemTracks: Array<Array<LayoutTrackArtifact>> | undefined = needsArtifact
    ? Array.from({ length: keyedItems.length }, () => [])
    : undefined;
  const artifactLines: Array<CompiledTrackLayoutLine> | undefined = needsArtifact ? [] : undefined;
  const placedForReplay: Array<{
    sourceIndex: number;
    alignment: LayoutAlignmentWithBaseline;
    result: LayoutChildResult;
    translation: Readonly<{ x: number; y: number }>;
  }> = [];
  const placedSlotsByItem: Array<
    Array<{
      sourceIndex: number;
      alignment: LayoutAlignmentWithBaseline;
      result: LayoutChildResult;
      translation: Readonly<{ x: number; y: number }>;
    }>
  > = Array.from({ length: keyedItems.length }, () => []);

  const placeItemSlots = (input: {
    itemIndex: number;
    itemX: number;
    itemY: number;
    rowHeight: number;
    trackWidths: ReadonlyArray<number>;
  }): { itemBounds: BoundsRect; marginBounds: BoundsRect; resolvedTracks?: Array<LayoutTrackArtifact> } => {
    const item = keyedItems[input.itemIndex];
    const align = item.alignSelf ?? node.alignItems;
    const metrics = rowMetrics[input.itemIndex];
    const activeCount = input.trackWidths.length;
    const slotArtifacts: Array<TrackLayoutArtifactSlot | null> | undefined = needsArtifact
      ? Array.from({ length: item.slots.length }, () => null)
      : undefined;
    const resolvedTracks: Array<LayoutTrackArtifact> | undefined = needsArtifact ? [] : undefined;

    let trackX = input.itemX;
    for (let slotIndex = 0; slotIndex < activeCount; slotIndex += 1) {
      const trackWidth = input.trackWidths[slotIndex];
      resolvedTracks?.push({ start: trackX, size: trackWidth });
      const bound = slotIndex < item.slots.length ? boundItems[input.itemIndex][slotIndex] : null;
      const measured = slotIndex < item.slots.length ? remeasuredResults[input.itemIndex][slotIndex] : null;
      if (bound !== null && measured !== null) {
        const slotWidth = bound.justify === LayoutAlignment.Stretch ? trackWidth : measured.slotSize.width;
        const slotHeight = align === LayoutAlignmentWithBaseline.Stretch ? input.rowHeight : measured.slotSize.height;
        const slotX = alignedSlotStart(trackX, trackWidth, slotWidth, bound.justify);
        let slotY: number;
        let resolvedAlignment: LayoutAlignmentWithBaseline = align;
        if (isBaselineAlignment(align)) {
          const baselineOffset = realSlotBaselineOffset(measured, align);
          const target = align === LayoutAlignmentWithBaseline.FirstBaseline ? metrics.firstTarget : metrics.lastTarget;
          if (baselineOffset !== undefined && target !== undefined) {
            slotY = input.itemY + target - baselineOffset;
          } else {
            resolvedAlignment = LayoutAlignment.Start;
            slotY = input.itemY;
          }
        } else {
          slotY = alignedSlotStart(input.itemY, input.rowHeight, slotHeight, align);
        }

        const slotBounds: BoundsRect = { x: slotX, y: slotY, width: slotWidth, height: slotHeight };
        const finalResult =
          measured.slotSize.width === slotBounds.width && measured.slotSize.height === slotBounds.height
            ? measured
            : requireLayoutProbe(context, bound.handle, exactLayoutProposal(slotBounds));
        const translation = {
          x: alignAllocationInSlot(
            slotBounds,
            finalResult.allocationBounds,
            LayoutAlignmentGuideDimension.X,
            bound.justify,
          ),
          y: isBaselineAlignment(resolvedAlignment)
            ? slotBounds.y - finalResult.allocationBounds.y
            : alignAllocationInSlot(
                slotBounds,
                finalResult.allocationBounds,
                LayoutAlignmentGuideDimension.Y,
                resolvedAlignment,
              ),
        };
        const placedEntry = {
          sourceIndex: slotIndex,
          alignment: resolvedAlignment,
          result: finalResult,
          translation,
        };
        placedForReplay.push(placedEntry);
        placedSlotsByItem[input.itemIndex].push(placedEntry);
        if (slotArtifacts !== undefined) {
          slotArtifacts[slotIndex] = {
            slotBounds,
            allocationBounds: translateLayoutRect(finalResult.allocationBounds, translation),
            visualBounds: translateLayoutRect(finalResult.visualBounds, translation),
            translation,
          };
        }
      }
      trackX += trackWidth + node.slotGap;
    }

    const innerWidth = itemInnerWidth(input.trackWidths, node.slotGap);
    const itemBounds: BoundsRect = { x: input.itemX, y: input.itemY, width: innerWidth, height: input.rowHeight };
    const marginBounds = outsetLayoutRect(itemBounds, item.margin);
    if (
      artifactItems !== undefined &&
      itemTracks !== undefined &&
      slotArtifacts !== undefined &&
      resolvedTracks !== undefined
    ) {
      artifactItems[input.itemIndex] = {
        key: item.key,
        sourceIndex: input.itemIndex,
        marginBounds,
        itemBounds,
        slots: slotArtifacts,
      };
      itemTracks[input.itemIndex] = resolvedTracks;
    }

    return resolvedTracks === undefined ? { itemBounds, marginBounds } : { itemBounds, marginBounds, resolvedTracks };
  };

  if (isHorizontal) {
    const yDistribution = calculateSpaceDistribution(
      node.alignContent,
      content.height - naturalContentHeight,
      frozenX.lines.length,
    );
    let rowY = content.y + yDistribution.leading;

    for (const [lineIndex, line] of frozenX.lines.entries()) {
      const lineHeight = lineHeights[lineIndex];
      if (line.itemIndexes.length === 0) {
        if (artifactLines !== undefined) {
          const lineWidth = line.width;
          const xDistribution = calculateSpaceDistribution(node.justifyContent, content.width - lineWidth, 1);
          let trackStart = content.x + xDistribution.leading;
          const tracks: Array<LayoutTrackArtifact> = line.tracks.map(size => {
            const entry = { start: trackStart, size };
            trackStart += size + node.slotGap;
            return entry;
          });
          artifactLines.push({
            bounds: { x: content.x + xDistribution.leading, y: rowY, width: lineWidth, height: lineHeight },
            itemIndexes: [],
            tracks,
          });
        }
        rowY += lineHeight + node.gap.row + yDistribution.between;
        continue;
      }

      const rowWidth = compensatedLayoutSum([
        Math.max(0, line.itemIndexes.length - 1) * node.gap.column,
        ...line.itemIndexes.map(itemIndex => {
          const margin = keyedItems[itemIndex].margin;
          return compensatedLayoutSum([
            margin.left,
            itemInnerWidth(trackWidthsByItem[itemIndex], node.slotGap),
            margin.right,
          ]);
        }),
      ]);
      const xDistribution = calculateSpaceDistribution(
        node.justifyContent,
        content.width - rowWidth,
        line.itemIndexes.length,
      );
      let cursorX = content.x + xDistribution.leading;
      const lineTracks: Array<LayoutTrackArtifact> | undefined = artifactLines !== undefined ? [] : undefined;

      for (const itemIndex of line.itemIndexes) {
        const item = keyedItems[itemIndex];
        const trackWidths = trackWidthsByItem[itemIndex];
        const itemX = cursorX + item.margin.left;
        const { marginBounds, resolvedTracks } = placeItemSlots({
          itemIndex,
          itemX,
          itemY: rowY + item.margin.top,
          rowHeight: rowMetrics[itemIndex].height,
          trackWidths,
        });
        if (lineTracks !== undefined && resolvedTracks !== undefined) lineTracks.push(...resolvedTracks);
        cursorX += marginBounds.width + node.gap.column + xDistribution.between;
      }

      if (artifactLines !== undefined && lineTracks !== undefined) {
        const lineStartX = content.x + xDistribution.leading;
        const resolvedLineWidth = Math.max(0, cursorX - node.gap.column - xDistribution.between - lineStartX);
        artifactLines.push({
          bounds: { x: lineStartX, y: rowY, width: resolvedLineWidth, height: lineHeight },
          itemIndexes: [...line.itemIndexes],
          tracks: lineTracks,
        });
      }
      rowY += lineHeight + node.gap.row + yDistribution.between;
    }
  } else {
    const colWidths = frozenX.lines.map(line => line.width);
    const totalColsWidth = compensatedLayoutSum([...colWidths, Math.max(0, colWidths.length - 1) * node.gap.column]);
    const xDistribution = calculateSpaceDistribution(
      node.justifyContent,
      content.width - totalColsWidth,
      frozenX.lines.length,
    );
    let columnX = content.x + xDistribution.leading;

    for (const [lineIndex, line] of frozenX.lines.entries()) {
      const colWidth = colWidths[lineIndex];
      const colHeight = lineHeights[lineIndex];
      const maxMarginLeft = maxOf(line.itemIndexes, itemIndex => keyedItems[itemIndex].margin.left);
      let colTracks: Array<LayoutTrackArtifact> | undefined;
      if (artifactLines !== undefined) {
        colTracks = [];
        let trackStart = columnX + maxMarginLeft;
        for (const size of line.tracks) {
          colTracks.push({ start: trackStart, size });
          trackStart += size + node.slotGap;
        }
      }

      if (line.itemIndexes.length === 0) {
        if (artifactLines !== undefined && colTracks !== undefined) {
          artifactLines.push({
            bounds: { x: columnX, y: content.y, width: colWidth, height: 0 },
            itemIndexes: [],
            tracks: colTracks,
          });
        }
        columnX += colWidth + node.gap.column + xDistribution.between;
        continue;
      }

      const yDistribution = calculateSpaceDistribution(
        node.alignContent,
        content.height - colHeight,
        line.itemIndexes.length,
      );
      let cursorY = content.y + yDistribution.leading;
      for (const itemIndex of line.itemIndexes) {
        const item = keyedItems[itemIndex];
        const { marginBounds } = placeItemSlots({
          itemIndex,
          itemX: columnX + maxMarginLeft,
          itemY: cursorY + item.margin.top,
          rowHeight: rowMetrics[itemIndex].height,
          trackWidths: trackWidthsByItem[itemIndex],
        });
        cursorY += marginBounds.height + node.gap.row + yDistribution.between;
      }

      if (artifactLines !== undefined && colTracks !== undefined) {
        const lineStartY = content.y + yDistribution.leading;
        const resolvedColHeight = Math.max(0, cursorY - node.gap.row - yDistribution.between - lineStartY);
        artifactLines.push({
          bounds: { x: columnX, y: lineStartY, width: colWidth, height: resolvedColHeight },
          itemIndexes: [...line.itemIndexes],
          tracks: colTracks,
        });
      }
      columnX += colWidth + node.gap.column + xDistribution.between;
    }
  }

  let alignmentGuides: Array<LayoutAlignmentGuide> | undefined;
  const nonEmptyItems = placedSlotsByItem.filter(entries => entries.length > 0);
  if (nonEmptyItems.length > 0) {
    alignmentGuides = [
      {
        dimension: LayoutAlignmentGuideDimension.Y,
        name: BuiltinLayoutAlignmentGuideName.FirstBaseline,
        position: calculateOutgoingPlacedGuide(
          nonEmptyItems[0],
          BuiltinLayoutAlignmentGuideName.FirstBaseline,
          'track',
        ),
      },
      {
        dimension: LayoutAlignmentGuideDimension.Y,
        name: BuiltinLayoutAlignmentGuideName.LastBaseline,
        position: calculateOutgoingPlacedGuide(
          nonEmptyItems[nonEmptyItems.length - 1],
          BuiltinLayoutAlignmentGuideName.LastBaseline,
          'track',
        ),
      },
    ];
  }

  const artifact =
    needsArtifact && artifactItems !== undefined && itemTracks !== undefined && artifactLines !== undefined
      ? createTrackLayoutArtifact({
          allocation,
          content,
          direction: node.direction,
          gap: node.gap,
          slotGap: node.slotGap,
          items: artifactItems,
          itemTracks,
          lines: artifactLines,
        })
      : undefined;

  return finalizeLayoutResult({
    context,
    children: replayPlacedChildren(context, placedForReplay),
    allocation,
    overflow: node.overflow,
    ...(alignmentGuides === undefined ? {} : { alignmentGuides }),
    ...(guides === undefined ? {} : { guides }),
    ...(artifact === undefined ? {} : { artifact }),
  });
};
