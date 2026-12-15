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
import type { MeasuredTrackSlot } from './flow';
import { lastNonNullSlotIndex, maxOf, positionTracks, solveTrackWidths, sumWithGap } from './flow';
import type { CanonicalTrackLayoutTrack } from './resolve';
import { materializeTrackLayoutTracks, resolveTrackLayout } from './resolve';
import type { IRTrackLayout, TrackLayoutArtifact, TrackLayoutArtifactItem, TrackLayoutArtifactSlot } from './schema';
import { TrackLayoutDirection, TrackLayoutWrap } from './schema';

/** 单条条目内经宽度约束重测后求得的垂直行高与首末基线目标偏移 */
type TrackItemRowMetrics = Readonly<{
  /** 条目最终内容行高 */
  height: number;
  /** 条目选择的首行或末行基线相对内容顶边的偏移 */
  baselineTarget?: number;
}>;

/** 单个非空槽位绑定句柄与初始固有尺寸（固定轨道且无需初测高度时跳过） */
type BoundSlot = MeasuredTrackSlot &
  Readonly<{
    handle: CompositeBoundChild;
    justify: LayoutAlignment;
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
  return { height, baselineTarget: ascent };
};

/** 计算容器在指定轴上的总固有贡献（含对应内边距） */
const withPadding = (contentSize: number, startPadding: number, endPadding: number): number =>
  compensatedLayoutSum([startPadding, contentSize, endPadding]);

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
  const boundItems = keyedItems.map((item, itemIndex) => ({
    key: item.key,
    margin: item.margin,
    alignSelf: item.alignSelf,
    slots: item.slots.map((slot, slotIndex): BoundSlot | null => {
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
        const size = { width: fixedWidth, height: 0 };
        return { handle, justify: slot.justify ?? track.justify, minimum: size, natural: size };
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
        handle,
        justify: slot.justify ?? track.justify,
        minimum,
        natural,
      };
    }),
  }));

  const widthInput = {
    direction: node.direction,
    wrap: node.wrap,
    trackScope: node.trackScope,
    trackDefs: canonicalTracks.map(track => track.size),
    slotGap: node.slotGap,
    gap: node.gap,
    items: boundItems,
  };

  // 第二阶段：单向确定水平容器尺寸并冻结每条行/列的槽轨道宽度（已知宽度时直接按约束求解避免二次求解）
  const knownWidth = tryCalculateKnownLayoutAxisSize({ axis: 'x', policy: node.size.x, proposal: context.proposal.x });
  const intrinsicX =
    knownWidth !== undefined && !isHorizontal
      ? undefined
      : solveTrackWidths({
          ...widthInput,
          availableMainSize: isHorizontal ? finiteContentX : finiteContentY,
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
      : solveTrackWidths({
          ...widthInput,
          availableMainSize: isHorizontal ? preliminaryContentX : finiteContentY,
          availableCrossSize: isHorizontal ? undefined : preliminaryContentX,
        });
  const trackWidthsByItem = frozenX.trackWidthsByItem;

  // 第三阶段：以冻结轨道宽度重测全部非空槽；contribution 且非基线条目改用轻量 measureChild('y')
  const isContribution = context.evaluation.kind === 'contribution';
  const remeasuredResults: Array<Array<LayoutChildResult | null>> = [];
  const rowMetrics: Array<TrackItemRowMetrics> = [];
  const minItemHeights: Array<number> = [];

  for (let itemIndex = 0; itemIndex < boundItems.length; itemIndex += 1) {
    const item = boundItems[itemIndex];
    const align = item.alignSelf ?? node.alignItems;
    const slots = item.slots;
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
        const candidateMin = needsMinimumHeight ? bound.minimum.height : h;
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
      return needsMinimumHeight ? bound.minimum.height : (slotResults[slotIndex]?.slotSize.height ?? 0);
    });
    minItemHeights.push(Math.min(metrics.height, slotMinimumHeight));
  }

  // 横排按行取最大外高；纵排不折列时累加整列，允许折列时最小高度只需容纳最高的单个条目
  const lineHeights: Array<number> = [];
  const minimumHeights: Array<number> = [];
  let tallestItem = 0;
  for (const line of frozenX.lines) {
    const columnHeights: Array<number> = [];
    let rowHeight = 0;
    let minimumRowHeight = 0;
    for (const index of line.itemIndexes) {
      const { top, bottom } = boundItems[index].margin;
      const natural = compensatedLayoutSum([top, rowMetrics[index].height, bottom]);
      const minimum = compensatedLayoutSum([top, minItemHeights[index], bottom]);
      if (isHorizontal) {
        rowHeight = Math.max(rowHeight, natural);
        minimumRowHeight = Math.max(minimumRowHeight, minimum);
      } else {
        columnHeights.push(natural);
        if (node.wrap === TrackLayoutWrap.Wrap) tallestItem = Math.max(tallestItem, minimum);
        else minimumHeights.push(minimum);
      }
    }
    lineHeights.push(isHorizontal ? rowHeight : sumWithGap(columnHeights, node.gap.row));
    if (isHorizontal) minimumHeights.push(minimumRowHeight);
  }
  const naturalContentHeight = isHorizontal
    ? sumWithGap(lineHeights, node.gap.row)
    : maxOf(lineHeights, value => value);
  const minimumContentHeight =
    !isHorizontal && node.wrap === TrackLayoutWrap.Wrap ? tallestItem : sumWithGap(minimumHeights, node.gap.row);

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
  const capture =
    context.shouldCaptureArtifacts || guides !== undefined
      ? {
          items: Array.from<TrackLayoutArtifactItem>({ length: boundItems.length }),
          itemTracks: Array.from<Array<LayoutTrackArtifact>>({ length: boundItems.length }),
          lines: new Array<CompiledTrackLayoutLine>(),
        }
      : undefined;
  const placedForReplay: Array<{
    sourceIndex: number;
    alignment: LayoutAlignmentWithBaseline;
    result: LayoutChildResult;
    translation: Readonly<{ x: number; y: number }>;
  }> = [];
  let firstItemEnd = 0;
  let lastItemStart = 0;

  const placeItemSlots = (itemIndex: number, itemX: number, itemY: number): BoundsRect => {
    const start = placedForReplay.length;
    const item = boundItems[itemIndex];
    const align = item.alignSelf ?? node.alignItems;
    const metrics = rowMetrics[itemIndex];
    const trackWidths = trackWidthsByItem[itemIndex];
    const slotArtifacts: Array<TrackLayoutArtifactSlot | null> | undefined =
      capture !== undefined ? Array.from({ length: item.slots.length }, () => null) : undefined;
    const resolvedTracks: Array<LayoutTrackArtifact> | undefined = capture !== undefined ? [] : undefined;

    let trackX = itemX;
    for (let slotIndex = 0; slotIndex < trackWidths.length; slotIndex += 1) {
      const trackWidth = trackWidths[slotIndex];
      resolvedTracks?.push({ start: trackX, size: trackWidth });
      const bound = slotIndex < item.slots.length ? item.slots[slotIndex] : null;
      const measured = slotIndex < item.slots.length ? remeasuredResults[itemIndex][slotIndex] : null;
      if (bound !== null && measured !== null) {
        const slotWidth = bound.justify === LayoutAlignment.Stretch ? trackWidth : measured.slotSize.width;
        const slotHeight = align === LayoutAlignmentWithBaseline.Stretch ? metrics.height : measured.slotSize.height;
        const slotX = alignedSlotStart(trackX, trackWidth, slotWidth, bound.justify);
        let slotY: number;
        let resolvedAlignment: LayoutAlignmentWithBaseline = align;
        if (isBaselineAlignment(align)) {
          const baselineOffset = realSlotBaselineOffset(measured, align);
          const target = metrics.baselineTarget;
          if (baselineOffset !== undefined && target !== undefined) {
            slotY = itemY + target - baselineOffset;
          } else {
            resolvedAlignment = LayoutAlignment.Start;
            slotY = itemY;
          }
        } else {
          slotY = alignedSlotStart(itemY, metrics.height, slotHeight, align);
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

    const innerWidth = sumWithGap(trackWidths, node.slotGap);
    const itemBounds: BoundsRect = { x: itemX, y: itemY, width: innerWidth, height: metrics.height };
    const marginBounds = outsetLayoutRect(itemBounds, item.margin);
    if (capture !== undefined && slotArtifacts !== undefined && resolvedTracks !== undefined) {
      capture.items[itemIndex] = {
        key: item.key,
        sourceIndex: itemIndex,
        marginBounds,
        itemBounds,
        slots: slotArtifacts,
      };
      capture.itemTracks[itemIndex] = resolvedTracks;
    }

    if (placedForReplay.length > start) {
      if (start === 0) firstItemEnd = placedForReplay.length;
      lastItemStart = start;
    }
    return marginBounds;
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
      const empty = line.itemIndexes.length === 0;
      const xDistribution = calculateSpaceDistribution(
        node.justifyContent,
        content.width - line.width,
        empty ? 1 : line.itemIndexes.length,
      );
      let cursorX = content.x + xDistribution.leading;

      for (const itemIndex of line.itemIndexes) {
        const item = boundItems[itemIndex];
        const marginBounds = placeItemSlots(itemIndex, cursorX + item.margin.left, rowY + item.margin.top);
        cursorX += marginBounds.width + node.gap.column + xDistribution.between;
      }

      if (capture !== undefined) {
        const lineStartX = content.x + xDistribution.leading;
        const resolvedLineWidth = empty
          ? line.width
          : Math.max(0, cursorX - node.gap.column - xDistribution.between - lineStartX);
        capture.lines.push({
          bounds: { x: lineStartX, y: rowY, width: resolvedLineWidth, height: lineHeight },
          itemIndexes: line.itemIndexes,
          tracks: empty
            ? positionTracks(line.tracks, lineStartX, node.slotGap)
            : line.itemIndexes.flatMap(index => capture.itemTracks[index]),
        });
      }
      rowY += lineHeight + node.gap.row + yDistribution.between;
    }
  } else {
    const totalColsWidth = sumWithGap(
      frozenX.lines.map(line => line.width),
      node.gap.column,
    );
    const xDistribution = calculateSpaceDistribution(
      node.justifyContent,
      content.width - totalColsWidth,
      frozenX.lines.length,
    );
    let columnX = content.x + xDistribution.leading;

    for (const [lineIndex, line] of frozenX.lines.entries()) {
      const colWidth = line.width;
      const colHeight = lineHeights[lineIndex];
      const maxMarginLeft = line.marginLeft;
      const yDistribution = calculateSpaceDistribution(
        node.alignContent,
        content.height - colHeight,
        line.itemIndexes.length,
      );
      let cursorY = content.y + yDistribution.leading;
      for (const itemIndex of line.itemIndexes) {
        const item = boundItems[itemIndex];
        const marginBounds = placeItemSlots(itemIndex, columnX + maxMarginLeft, cursorY + item.margin.top);
        cursorY += marginBounds.height + node.gap.row + yDistribution.between;
      }

      if (capture !== undefined) {
        const colTracks = positionTracks(line.tracks, columnX + maxMarginLeft, node.slotGap);
        const lineStartY = content.y + yDistribution.leading;
        const resolvedColHeight =
          line.itemIndexes.length === 0 ? 0 : Math.max(0, cursorY - node.gap.row - yDistribution.between - lineStartY);
        capture.lines.push({
          bounds: { x: columnX, y: lineStartY, width: colWidth, height: resolvedColHeight },
          itemIndexes: line.itemIndexes,
          tracks: colTracks,
        });
      }
      columnX += colWidth + node.gap.column + xDistribution.between;
    }
  }

  let alignmentGuides: Array<LayoutAlignmentGuide> | undefined;
  if (placedForReplay.length > 0) {
    alignmentGuides = [
      {
        dimension: LayoutAlignmentGuideDimension.Y,
        name: BuiltinLayoutAlignmentGuideName.FirstBaseline,
        position: calculateOutgoingPlacedGuide(
          placedForReplay.slice(0, firstItemEnd),
          BuiltinLayoutAlignmentGuideName.FirstBaseline,
          'track',
        ),
      },
      {
        dimension: LayoutAlignmentGuideDimension.Y,
        name: BuiltinLayoutAlignmentGuideName.LastBaseline,
        position: calculateOutgoingPlacedGuide(
          placedForReplay.slice(lastItemStart),
          BuiltinLayoutAlignmentGuideName.LastBaseline,
          'track',
        ),
      },
    ];
  }

  const artifact =
    capture !== undefined
      ? createTrackLayoutArtifact({
          allocation,
          content,
          direction: node.direction,
          gap: node.gap,
          slotGap: node.slotGap,
          ...capture,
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
