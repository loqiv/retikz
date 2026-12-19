import type {
  CompositeLayout,
  CompositeLayoutContext,
  CompositeLayoutRequest,
  CompositeLayoutResult,
  CompositeOutputContext,
  CompositeOutput,
  CompositeStructureContext,
  LayoutProposal,
} from '@retikz/core';
import type { CompositeChildHandle } from '@retikz/core';
import {
  LayoutAlignmentGuideDimension,
  LayoutAxisProposalKind,
  LayoutChildProbeKind,
  LayoutIntrinsicMode,
} from '@retikz/core';
import type { BoundsRect } from '@retikz/math';

import { resolveLayoutGuides, selectLayoutChild } from '../_guides';
import type { LayoutAlignmentWithBaseline } from '../_layout';
import {
  LayoutAlignment,
  boundedAxisProposal,
  calculateLayoutAxisSize,
  compensatedLayoutSum,
  contentRectOf,
  createKeyedLayoutItems,
  createLayoutContributionResult,
  exactAxisProposal,
  finalizeLayoutResult,
  finiteAxisContentLimitOf,
  intrinsicAxisProposal,
  intrinsicLayoutProposal,
  selectItem,
  tryCalculateKnownLayoutAxisSize,
  tryCalculateKnownLayoutContribution,
} from '../_layout';
import type { SelectedItem } from '../_layout/layout-session';
import { itemPlacements, placeItems, resolveItemHandleKeys } from '../_layout/layout-session';
import type { TrackWidths } from './flow';
import { lastNonNullSlotIndex, maxOf, solveTrackWidths, sumWithGap } from './flow';
import { captureTrackLayout } from './placement';
import type { PlacedTrackLayout, TrackBoundItem, TrackBoundSlot, TrackItemRowMetrics } from './placement';
import { isBaselineAlignment, placeTrackLayout, realSlotBaselineOffset } from './placement';
import type { CanonicalTrackLayout, CanonicalTrackLayoutTrack } from './resolve';
import { materializeTrackLayoutTracks, resolveTrackLayout } from './resolve';
import type { IRTrackLayout, TrackLayoutArtifact } from './schema';
import { TrackLayoutDirection, TrackLayoutWrap } from './schema';

type InputSlotIntrinsicMeasurement = Readonly<{
  handle: CompositeChildHandle;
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
  context: TrackRun,
  input: InputSlotIntrinsicMeasurement,
): Readonly<{ width: number; height: number }> => {
  const { handle, mode, needWidth, needHeight, fixedWidth } = input;
  if (!needWidth && !needHeight) return { width: fixedWidth, height: 0 };
  if (mode === LayoutIntrinsicMode.Minimum && needHeight) {
    let width = fixedWidth;
    if (needWidth) {
      const widthProbe = context.context.tryMeasureChild(
        handle,
        intrinsicLayoutProposal(LayoutIntrinsicMode.Minimum),
        'x',
      );
      if (widthProbe.kind === LayoutChildProbeKind.Failed) context.context.raise(widthProbe.failure);
      width = widthProbe.result.width;
    }
    const heightProbe = context.context.tryMeasureChild(handle, MINIMUM_HEIGHT_PROPOSAL, 'y');
    if (heightProbe.kind === LayoutChildProbeKind.Failed) context.context.raise(heightProbe.failure);
    const height = heightProbe.result.height;
    return { width, height };
  }

  const axis = needWidth && needHeight ? 'both' : needWidth ? 'x' : 'y';
  const probe = context.context.tryMeasureChild(handle, intrinsicLayoutProposal(mode), axis);
  if (probe.kind === LayoutChildProbeKind.Failed) context.context.raise(probe.failure);
  if (probe.result.axis === 'both') return { width: probe.result.width, height: probe.result.height };
  return probe.result.axis === 'x'
    ? { width: probe.result.width, height: 0 }
    : { width: fixedWidth, height: probe.result.height };
};

/** 按槽位水平对齐策略计算宽度约束重测提案 */
const remeasureSlotProposal = (justify: LayoutAlignment, trackWidth: number) => ({
  x: justify === LayoutAlignment.Stretch ? exactAxisProposal(trackWidth) : boundedAxisProposal(trackWidth),
  y: intrinsicAxisProposal(LayoutIntrinsicMode.Natural),
});

/** 计算单条条目在给定对齐策略下的行高与基线目标（缺真实基线的槽位统一回退 `start`） */
const calculateItemRowMetrics = (
  slotResults: ReadonlyArray<SelectedItem | null>,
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
  return { height: Math.max(ascent + descent, maxRawHeight), baselineTarget: ascent };
};

/** 计算容器在指定轴上的总固有贡献（含对应内边距） */
const withPadding = (contentSize: number, startPadding: number, endPadding: number): number =>
  compensatedLayoutSum([startPadding, contentSize, endPadding]);

/** 阶段一：绑定全部非空槽位并探测所需的最小与自然固有尺寸 */
const bindTrackItems = (
  context: TrackRun,
  node: CanonicalTrackLayout,
  needsInitialHeight: boolean,
  needsMinimumHeight: boolean,
): Readonly<{ canonicalTracks: ReadonlyArray<CanonicalTrackLayoutTrack>; boundItems: Array<TrackBoundItem> }> => {
  const keyedItems = createKeyedLayoutItems(node.children);
  const nonNullSlotCounts = keyedItems.map(item => lastNonNullSlotIndex(item.slots) + 1);
  const maxItemSlotCount = maxOf(nonNullSlotCounts, count => count);
  const slotCount = Math.max(node.tracks.length, maxItemSlotCount);
  const canonicalTracks = materializeTrackLayoutTracks(node.tracks, slotCount);

  const boundItems = keyedItems.map((item, itemIndex): TrackBoundItem => ({
    key: item.key,
    margin: item.margin,
    alignSelf: item.alignSelf,
    nonNullSlotCount: nonNullSlotCounts[itemIndex],
    slots: item.slots.map((slot, slotIndex): TrackBoundSlot | null => {
      if (slot === null) return null;
      const handle = context.children[itemIndex][slotIndex]!;
      const track = canonicalTracks[slotIndex];
      const needWidth = track.size.kind !== 'fixed';
      const fixedWidth = track.size.kind === 'fixed' ? track.size.value : 0;
      if (!needWidth && !needsMinimumHeight) {
        const size = { width: fixedWidth, height: 0 };
        return { handle, justify: slot.justify ?? track.justify, minimum: size, natural: size };
      }

      return {
        handle,
        justify: slot.justify ?? track.justify,
        minimum: measureSlotIntrinsicSize(context, {
          handle,
          mode: LayoutIntrinsicMode.Minimum,
          needWidth,
          needHeight: needsMinimumHeight,
          fixedWidth,
        }),
        natural: measureSlotIntrinsicSize(context, {
          handle,
          mode: LayoutIntrinsicMode.Natural,
          needWidth,
          needHeight: needsInitialHeight,
          fixedWidth,
        }),
      };
    }),
  }));

  return { canonicalTracks, boundItems };
};

/** 阶段三（前半）：以冻结轨道宽度重测全部非空槽，计算条目行高、基线目标与最小高度 */
const remeasureTrackItems = (
  context: TrackRun,
  node: CanonicalTrackLayout,
  boundItems: ReadonlyArray<TrackBoundItem>,
  trackWidthsByItem: ReadonlyArray<ReadonlyArray<number>>,
  needsMinimumHeight: boolean,
): Readonly<{
  remeasuredResults: Array<Array<SelectedItem | null>>;
  rowMetrics: Array<TrackItemRowMetrics>;
  minItemHeights: Array<number>;
}> => {
  const isContribution = context.evaluation.kind === 'contribution';
  const remeasuredResults: Array<Array<SelectedItem | null>> = [];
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
        const proposal = remeasureSlotProposal(bound.justify, trackWidthsByItem[itemIndex][slotIndex]);
        const probe = context.context.tryMeasureChild(bound.handle, proposal, 'y');
        if (probe.kind === LayoutChildProbeKind.Failed) context.context.raise(probe.failure);
        const h = probe.result.height;
        if (h > maxRawHeight) maxRawHeight = h;
        const candidateMin = needsMinimumHeight ? bound.minimum.height : h;
        if (candidateMin > slotMinHeight) slotMinHeight = candidateMin;
      }
      rowMetrics.push({ height: maxRawHeight });
      minItemHeights.push(Math.min(maxRawHeight, slotMinHeight));
      remeasuredResults.push([]);
      continue;
    }

    const slotResults = slots.map((bound, slotIndex): SelectedItem | null =>
      bound === null
        ? null
        : selectItem(
            context.context,
            bound.handle,
            remeasureSlotProposal(bound.justify, trackWidthsByItem[itemIndex][slotIndex]),
          ),
    );
    remeasuredResults.push(slotResults);
    const metrics = calculateItemRowMetrics(slotResults, align);
    rowMetrics.push(metrics);
    const slotMinimumHeight = maxOf(slots, (bound, slotIndex) =>
      bound === null ? 0 : needsMinimumHeight ? bound.minimum.height : (slotResults[slotIndex]?.slotSize.height ?? 0),
    );
    minItemHeights.push(Math.min(metrics.height, slotMinimumHeight));
  }

  return { remeasuredResults, rowMetrics, minItemHeights };
};

/** 阶段三（后半）：汇总各物理行/列高度以及容器纵轴的自然与最小内容高度 */
const summarizeLineHeights = (
  node: CanonicalTrackLayout,
  boundItems: ReadonlyArray<TrackBoundItem>,
  lines: TrackWidths['lines'],
  rowMetrics: ReadonlyArray<TrackItemRowMetrics>,
  minItemHeights: ReadonlyArray<number>,
): Readonly<{ lineHeights: Array<number>; naturalContentHeight: number; minimumContentHeight: number }> => {
  const isHorizontal = node.direction === TrackLayoutDirection.Horizontal;
  const lineHeights: Array<number> = [];
  const minimumHeights: Array<number> = [];
  let tallestItem = 0;

  for (const line of lines) {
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

  return { lineHeights, naturalContentHeight, minimumContentHeight };
};

/** Track `prepare` 阶段产出的容器结构与按行列排列的槽位句柄 */
export type TrackStructure = {
  node: CanonicalTrackLayout;
  children: Array<Array<CompositeChildHandle | null>>;
};

/** Track `layout` 选中后传给 `compose` 的布局求解结果 */
export type TrackLayoutOutput = PlacedTrackLayout & {
  allocation: BoundsRect;
  content: BoundsRect;
};

/** 规范化 Track 容器配置并按稳定条目键与槽位索引声明直接子项句柄 */
export const prepareTrack = (source: IRTrackLayout, context: CompositeStructureContext): TrackStructure => {
  const node = resolveTrackLayout(source);
  const itemKeys = resolveItemHandleKeys(node.children, 'row');
  const children = node.children.map((item, i) =>
    item.slots.map((slot, j) =>
      slot === null
        ? null
        : context.getOrCreateChild(itemKeys[i] + ':slot:' + j, () =>
            selectLayoutChild(
              context,
              slot.wrapped ? ['children', i, 'slots', j, 'child'] : ['children', i, 'slots', j],
            ),
          ),
    ),
  );
  return { node, children };
};

type TrackRun = {
  context: CompositeLayoutContext;
  proposal: LayoutProposal;
  evaluation: CompositeLayoutRequest;
  children: TrackStructure['children'];
};
const calculateTrackAllocation = (node: CanonicalTrackLayout, context: TrackRun) => {
  const early = tryCalculateKnownLayoutContribution(context, node.size);
  if (early !== undefined) return early;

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

  // 第一阶段：绑定源子项句柄并探测必需的固有尺寸轮廓
  const { canonicalTracks, boundItems } = bindTrackItems(context, node, needsInitialHeight, needsMinimumHeight);

  // 第二阶段：单向确定水平容器尺寸并冻结每条行/列的槽轨道宽度
  const widthInput = {
    direction: node.direction,
    wrap: node.wrap,
    trackScope: node.trackScope,
    trackDefs: canonicalTracks.map(track => track.size),
    slotGap: node.slotGap,
    gap: node.gap,
    items: boundItems,
  };
  const knownWidth = tryCalculateKnownLayoutAxisSize({ axis: 'x', policy: node.size.x, proposal: context.proposal.x });
  const intrinsicX =
    knownWidth !== undefined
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
      return { kind: 'contribution', contribution: { axis: 'x', width } } as const;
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

  // 第三阶段：按冻结轨宽重测纵轴高度并求容器高度
  const { remeasuredResults, rowMetrics, minItemHeights } = remeasureTrackItems(
    context,
    node,
    boundItems,
    frozenX.trackWidthsByItem,
    needsMinimumHeight,
  );
  const { lineHeights, naturalContentHeight, minimumContentHeight } = summarizeLineHeights(
    node,
    boundItems,
    frozenX.lines,
    rowMetrics,
    minItemHeights,
  );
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

  // 第四阶段：应用容器剩余空间分布、定位槽位、按需生成产物与重放节点
  const allocation: BoundsRect = { x: 0, y: 0, width, height };
  const content = contentRectOf(allocation, padding);
  const placed = placeTrackLayout({
    context: context.context,
    node,
    content,
    boundItems,
    frozenX,
    remeasuredResults,
    rowMetrics,
    lineHeights,
    naturalContentHeight,
  });
  return { allocation, content, ...placed };
};

/** 按父级请求求解 Track 容器的尺寸贡献或完整局部布局 */
export const layoutTrack = (
  { node, children }: TrackStructure,
  request: CompositeLayoutRequest,
  context: CompositeLayoutContext,
): CompositeLayoutResult<TrackLayoutOutput> => {
  const result = calculateTrackAllocation(node, { context, children, proposal: request.proposal, evaluation: request });
  if ('contribution' in result) return result;
  return {
    kind: 'layout',
    layout: {
      allocationBounds: result.allocation,
      alignmentGuides: result.alignmentGuides,
      placements: itemPlacements(result.placedForReplay),
      outputInput: result,
    },
  };
};

/** 放置已选 Track 槽位子项并按需生成辅助线与布局产物 */
export const composeTrack = (
  { node }: TrackStructure,
  { outputInput }: CompositeLayout<TrackLayoutOutput>,
  context: CompositeOutputContext,
): CompositeOutput<TrackLayoutArtifact> => {
  const { allocation, content, placedForReplay, capture } = outputInput;
  const guides = resolveLayoutGuides(context);
  const artifact =
    context.shouldCaptureArtifacts || guides
      ? captureTrackLayout(context, node, allocation, content, capture)
      : undefined;

  return finalizeLayoutResult({
    context,
    children: placeItems(context, placedForReplay),
    allocation,
    overflow: node.overflow,
    ...(guides === undefined ? {} : { guides }),
    ...(artifact === undefined ? {} : { artifact }),
  });
};
