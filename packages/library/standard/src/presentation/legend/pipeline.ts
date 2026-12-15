import type { CompositeCompileContext, CompositeEvaluationResult, LayoutChildResult } from '@retikz/core';
import { LayoutAxisProposalKind, naturalLayoutProposal } from '@retikz/core';
import type { IRTrackLayoutTrack, LayoutProbeChild, TrackFlowItem, TrackFlowPlan } from '@retikz/layout';
import {
  LayoutAlignment,
  LayoutAxisSizeKind,
  TrackLayoutTrackScope,
  contentRectOf,
  measureLayoutChild,
  calculateTrackFlowIntrinsicMainProfile,
  solveTrackFlowPlan,
  translateTrackFlowPlan,
} from '@retikz/layout';
import { mergeBoundsRects } from '@retikz/math';

import { RetikzStandardError, RetikzStandardErrorCode } from '../../_shared';
import { LegendContentKind, LegendDirection } from './constants';
import type { MeasuredLegendItem } from './layout';
import { createLegendRampStructure, trackFlowItemsOf, translateLegendRampStructure } from './layout';
import {
  alignedContentX,
  finalTitleProbe,
  finishLegendLayout,
  geometryOf,
  paddingAxisSize,
  placeFinalChild,
  calculateLegendAxisSize,
  rootProfile,
  titleAxisProfile,
} from './placement';
import type { CanonicalLegend, CanonicalLegendItemsContent } from './resolve';
import { resolveLegend } from './resolve';
import type { IRLegend, IRLegendItem, LegendArtifact, LegendRampArtifact } from './schema';

/** 在已测量的离散图例项基础上附带子元素句柄，用于最终放置与重放 */
type CompileMeasuredItem = MeasuredLegendItem &
  Readonly<{
    /** 视觉样本对应的子元素句柄 */
    sampleHandle: LayoutProbeChild;
    /** 说明标签对应的子元素句柄 */
    labelHandle?: LayoutProbeChild;
  }>;

const LEGEND_TRACK_FLOW_TRACKS: ReadonlyArray<IRTrackLayoutTrack> = [
  { size: { kind: 'content', mode: 'natural' }, justify: LayoutAlignment.Stretch },
  { size: { kind: 'content', mode: 'natural' }, justify: LayoutAlignment.Start },
];

/** 根据规范化离散图例配置与测量条目构造共享轨道流布局的输入参数 */
const trackFlowOptionsOf = (content: CanonicalLegendItemsContent, items: ReadonlyArray<TrackFlowItem>) => ({
  direction: content.direction,
  wrap: content.wrap,
  trackScope: TrackLayoutTrackScope.PerLine,
  tracks: LEGEND_TRACK_FLOW_TRACKS,
  gap: content.gap,
  slotGap: content.sampleGap,
  alignItems: content.sampleAlign,
  items,
});

/** 从轨道流布局方案中读取指定物理坐标轴上的最小尺寸与自然尺寸 */
const trackFlowAxisProfileOf = (
  plan: TrackFlowPlan,
  direction: CanonicalLegendItemsContent['direction'],
  axis: 'x' | 'y',
): Readonly<{ minimum: number; natural: number }> => {
  const mainAxis = direction === LegendDirection.Horizontal ? 'x' : 'y';
  return mainAxis === axis
    ? { minimum: plan.minimumMainSize, natural: plan.naturalMainSize }
    : { minimum: plan.minimumCrossSize, natural: plan.naturalCrossSize };
};

/** 计算离散图例的轨道流布局方案，在提供主轴可用空间时按预算执行折行或折列 */
const solveLegendTrackFlowPlan = (
  content: CanonicalLegendItemsContent,
  items: ReadonlyArray<TrackFlowItem>,
  options: Readonly<{ availableMainSize?: number }> = {},
): TrackFlowPlan =>
  solveTrackFlowPlan({
    ...trackFlowOptionsOf(content, items),
    ...(options.availableMainSize === undefined ? {} : { availableMainSize: options.availableMainSize }),
  });

/** 仅按自然约束探测子项宽高，避免为不读取 minimum 的样本与刻度运行双探测 */
const measureNaturalSlotSize = (
  context: CompositeCompileContext,
  child: LayoutProbeChild,
): Readonly<{ width: number; height: number }> => {
  const probed = context.measureChild(child, naturalLayoutProposal, 'both');
  if (probed.kind === 'failed') return context.raise(probed.failure);
  if (probed.result.axis !== 'both') {
    throw new RetikzStandardError({
      code: RetikzStandardErrorCode.PipelineInvariant,
      message: 'Expected both-axis contribution while measuring Legend child',
      details: { axis: probed.result.axis },
    });
  }
  return { width: probed.result.width, height: probed.result.height };
};

/**
 * 编译连续色带形态的图例，完成样本与刻度测量、坐标归一化、最终放置及产物构建
 * @param node 已解析默认值的连续图例配置
 * @param context 当前图例复合节点的编译上下文
 * @returns 包含已重放子节点、整体分配边界与连续图例产物的编译结果
 * @throws `RetikzStandardError` 当传入节点的 `content.kind` 不是 `LegendContentKind.Ramp` 时抛出
 */
const compileLegendRamp = (
  node: CanonicalLegend,
  context: CompositeCompileContext,
): CompositeEvaluationResult<LegendRampArtifact> => {
  if (node.content.kind !== LegendContentKind.Ramp) {
    throw new RetikzStandardError({
      code: RetikzStandardErrorCode.PipelineInvariant,
      message: 'Expected Legend ramp content',
      details: { contentKind: node.content.kind },
    });
  }

  const ramp = node.content;
  const titleHandle = node.title === undefined ? undefined : context.selectSourceChild(['title']);
  const sampleHandle = context.selectSourceChild(['content', 'sample']);
  const needsTitleWidth =
    titleHandle !== undefined &&
    node.size.x.kind !== LayoutAxisSizeKind.Fixed &&
    context.proposal.x.kind !== LayoutAxisProposalKind.Exact;
  const titleMeasured = needsTitleWidth ? measureLayoutChild(context, titleHandle) : undefined;
  const sampleNatural = measureNaturalSlotSize(context, sampleHandle);
  const measuredTicks = ramp.ticks.map((tick, sourceIndex) => {
    const labelHandle =
      tick.label === undefined ? undefined : context.selectSourceChild(['content', 'ticks', sourceIndex, 'label']);
    return {
      key: tick.key,
      sourceIndex,
      offset: tick.offset,
      ...(labelHandle === undefined ? {} : { labelHandle, label: measureNaturalSlotSize(context, labelHandle) }),
    };
  });

  const localStructure = createLegendRampStructure(ramp, sampleNatural, measuredTicks);
  const padding = node.padding;
  const paddingX = paddingAxisSize(padding, 'x');
  const paddingY = paddingAxisSize(padding, 'y');

  const titleX = titleAxisProfile(titleMeasured, 'x');
  const bodyX = { minimum: localStructure.bounds.width, natural: localStructure.bounds.width };
  const allocationWidth = calculateLegendAxisSize(node, context, 'x', rootProfile(titleX, bodyX, paddingX, 0, false));
  if (context.evaluation.kind === 'contribution' && context.evaluation.axis === 'x') {
    return { kind: 'contribution', contribution: { axis: 'x', width: allocationWidth } };
  }
  const contentWidth = Math.max(0, allocationWidth - paddingX);
  const titleResult = finalTitleProbe(context, titleHandle, contentWidth);
  const titleHeight = titleResult?.slotSize.height ?? 0;
  const appliedTitleGap = titleResult === undefined ? 0 : node.titleGap;
  const bodyY = { minimum: localStructure.bounds.height, natural: localStructure.bounds.height };
  const allocationHeight = calculateLegendAxisSize(
    node,
    context,
    'y',
    rootProfile({ minimum: titleHeight, natural: titleHeight }, bodyY, paddingY, appliedTitleGap, true),
  );
  if (context.evaluation.kind === 'contribution') {
    return {
      kind: 'contribution',
      contribution:
        context.evaluation.axis === 'y'
          ? { axis: 'y', height: allocationHeight }
          : { axis: 'both', width: allocationWidth, height: allocationHeight },
    };
  }

  const allocation = Object.freeze({ x: 0, y: 0, width: allocationWidth, height: allocationHeight });
  const contentBounds = contentRectOf(allocation, padding);
  const structure = translateLegendRampStructure(localStructure, {
    x: alignedContentX(contentBounds, localStructure.bounds.width, node.contentAlign),
    y: contentBounds.y + titleHeight + appliedTitleGap,
  });

  const sample = placeFinalChild(context, sampleHandle, structure.sampleSlot, 'ramp-sample', 0);
  const bodyChildren = [sample];
  const finalTicks:
    | Array<Readonly<{ tick: (typeof structure.ticks)[number]; label: ReturnType<typeof placeFinalChild> | null }>>
    | undefined = context.shouldCaptureArtifacts ? [] : undefined;

  for (const tick of structure.ticks) {
    const measured = measuredTicks[tick.sourceIndex];
    const label =
      tick.labelSlot === null || measured.labelHandle === undefined
        ? null
        : placeFinalChild(
            context,
            measured.labelHandle,
            tick.labelSlot,
            context.shouldCaptureArtifacts ? `tick-label:${tick.key}` : '',
            tick.sourceIndex,
          );
    if (label !== null) bodyChildren.push(label);
    if (finalTicks !== undefined) finalTicks.push({ tick, label });
  }

  const root = finishLegendLayout(context, node, allocation, contentBounds, titleHandle, titleResult, bodyChildren);

  if (!context.shouldCaptureArtifacts) {
    return {
      children: root.children,
      allocationBounds: allocation,
    };
  }
  if (root.container === undefined || sample.artifact === undefined || finalTicks === undefined) {
    throw new RetikzStandardError({
      code: RetikzStandardErrorCode.PipelineInvariant,
      message: 'Expected Legend ramp artifacts when shouldCaptureArtifacts is enabled',
      details: { contentKind: node.content.kind },
    });
  }

  const bodyBounds = mergeBoundsRects(
    ...bodyChildren.flatMap(child => (child.artifact === undefined ? [] : [child.artifact.allocationBounds])),
  ) ?? {
    x: 0,
    y: 0,
    width: 0,
    height: 0,
  };

  return {
    children: root.children,
    allocationBounds: allocation,
    artifact: Object.freeze({
      kind: LegendContentKind.Ramp,
      container: root.container,
      title: root.title ?? null,
      bodyBounds,
      sample: sample.artifact,
      ticks: finalTicks.map(({ tick, label }) =>
        Object.freeze({
          key: tick.key,
          sourceIndex: tick.sourceIndex,
          anchor: tick.anchor,
          label: label?.artifact ?? null,
        }),
      ),
    }),
  };
};

/**
 * 编译标准图例复合节点，按内容形态分发并生成最终渲染子树与布局观测产物
 * @description 先补齐容器盒模型与内容布局默认值，再根据 `content.kind` 执行对应流程：连续色带形态委托给连续图例编译分支；离散条目形态则依次测量标题与各图例项、按水平或垂直主轴协商容器宽高并执行成对流式排版，最后统一放置标题与正文并输出图例产物
 * @param sourceLegend 待编译的图例 IR 配置
 * @param context 复合节点编译上下文
 * @returns 包含最终子节点列表、分配边界以及离散或连续图例产物的编译结果
 */
export const compileLegend = (
  sourceLegend: IRLegend,
  context: CompositeCompileContext,
): CompositeEvaluationResult<LegendArtifact> => {
  const node = resolveLegend(sourceLegend);
  context = context.withScope(node);
  if (node.content.kind === LegendContentKind.Ramp) return compileLegendRamp(node, context);

  const titleHandle = node.title === undefined ? undefined : context.selectSourceChild(['title']);
  const titleMeasured = titleHandle === undefined ? undefined : measureLayoutChild(context, titleHandle);
  const measured: Array<CompileMeasuredItem> = node.content.items.map((authored: IRLegendItem, sourceIndex) => {
    const sampleHandle = context.selectSourceChild(['content', 'items', sourceIndex, 'sample']);
    const labelHandle =
      authored.label === undefined ? undefined : context.selectSourceChild(['content', 'items', sourceIndex, 'label']);
    return {
      authored,
      sourceIndex,
      sampleHandle,
      sample: measureLayoutChild(context, sampleHandle),
      ...(labelHandle === undefined ? {} : { labelHandle, label: measureLayoutChild(context, labelHandle) }),
    };
  });

  const padding = node.padding;
  const paddingX = paddingAxisSize(padding, 'x');
  const paddingY = paddingAxisSize(padding, 'y');
  const hasBody = measured.length > 0;
  const appliedTitleGap = titleMeasured !== undefined && hasBody ? node.titleGap : 0;
  const titleX = titleAxisProfile(titleMeasured, 'x');

  const flowItems = trackFlowItemsOf(measured);
  const flowOptions = trackFlowOptionsOf(node.content, flowItems);
  const intrinsicMain = calculateTrackFlowIntrinsicMainProfile(flowOptions);

  let allocationWidth: number;
  let allocationHeight: number;
  let flowPlan: TrackFlowPlan;
  let titleResult: LayoutChildResult | undefined;

  if (node.content.direction === LegendDirection.Horizontal) {
    const preliminaryX = rootProfile(titleX, intrinsicMain, paddingX, 0, false);
    allocationWidth = calculateLegendAxisSize(node, context, 'x', preliminaryX);
    const preliminaryContentWidth = Math.max(0, allocationWidth - paddingX);
    flowPlan = solveLegendTrackFlowPlan(node.content, flowItems, { availableMainSize: preliminaryContentWidth });
    if (node.size.x.kind === LayoutAxisSizeKind.Content && context.proposal.x.kind !== LayoutAxisProposalKind.Exact) {
      const formedMain = trackFlowAxisProfileOf(flowPlan, node.content.direction, 'x');
      allocationWidth = calculateLegendAxisSize(
        node,
        context,
        'x',
        rootProfile(titleX, formedMain, paddingX, 0, false),
      );
    }
    if (context.evaluation.kind === 'contribution' && context.evaluation.axis === 'x') {
      return { kind: 'contribution', contribution: { axis: 'x', width: allocationWidth } };
    }

    const contentWidth = Math.max(0, allocationWidth - paddingX);
    titleResult = finalTitleProbe(context, titleHandle, contentWidth);
    const finalTitleY = {
      minimum: titleResult?.slotSize.height ?? 0,
      natural: titleResult?.slotSize.height ?? 0,
    };
    const rowsCross = trackFlowAxisProfileOf(flowPlan, node.content.direction, 'y');
    allocationHeight = calculateLegendAxisSize(
      node,
      context,
      'y',
      rootProfile(finalTitleY, rowsCross, paddingY, appliedTitleGap, true),
    );
  } else {
    const unwrappedPlan = solveTrackFlowPlan({ ...flowOptions, wrap: 'nowrap' });
    const preliminaryCross = trackFlowAxisProfileOf(unwrappedPlan, node.content.direction, 'x');
    allocationWidth = calculateLegendAxisSize(
      node,
      context,
      'x',
      rootProfile(titleX, preliminaryCross, paddingX, 0, false),
    );
    const preliminaryContentWidth = Math.max(0, allocationWidth - paddingX);
    titleResult = finalTitleProbe(context, titleHandle, preliminaryContentWidth);
    const finalTitleY = {
      minimum: titleResult?.slotSize.height ?? 0,
      natural: titleResult?.slotSize.height ?? 0,
    };
    const preliminaryY = rootProfile(finalTitleY, intrinsicMain, paddingY, appliedTitleGap, true);
    allocationHeight = calculateLegendAxisSize(node, context, 'y', preliminaryY);
    const preliminaryBodyHeight = Math.max(0, allocationHeight - paddingY - finalTitleY.natural - appliedTitleGap);
    flowPlan = solveLegendTrackFlowPlan(node.content, flowItems, { availableMainSize: preliminaryBodyHeight });
    if (node.size.y.kind === LayoutAxisSizeKind.Content && context.proposal.y.kind !== LayoutAxisProposalKind.Exact) {
      const formedMain = trackFlowAxisProfileOf(flowPlan, node.content.direction, 'y');
      allocationHeight = calculateLegendAxisSize(
        node,
        context,
        'y',
        rootProfile(finalTitleY, formedMain, paddingY, appliedTitleGap, true),
      );
    }

    if (node.size.x.kind === LayoutAxisSizeKind.Content && context.proposal.x.kind !== LayoutAxisProposalKind.Exact) {
      const reconciledCross = trackFlowAxisProfileOf(flowPlan, node.content.direction, 'x');
      const reconciled = calculateLegendAxisSize(
        node,
        context,
        'x',
        rootProfile(titleX, reconciledCross, paddingX, 0, false),
      );
      allocationWidth = Math.max(allocationWidth, reconciled);
    }
  }

  if (context.evaluation.kind === 'contribution') {
    return {
      kind: 'contribution',
      contribution:
        context.evaluation.axis === 'x'
          ? { axis: 'x', width: allocationWidth }
          : context.evaluation.axis === 'y'
            ? { axis: 'y', height: allocationHeight }
            : { axis: 'both', width: allocationWidth, height: allocationHeight },
    };
  }

  const allocation = Object.freeze({ x: 0, y: 0, width: allocationWidth, height: allocationHeight });
  const contentBounds = contentRectOf(allocation, padding);
  const titleHeight = titleResult?.slotSize.height ?? 0;
  const structuralBodyWidth = flowPlan.bounds.width;
  const bodyOrigin = {
    x: alignedContentX(contentBounds, structuralBodyWidth, node.contentAlign),
    y: contentBounds.y + titleHeight + appliedTitleGap,
  };
  const structuralPlacement = translateTrackFlowPlan(flowPlan, bodyOrigin);

  const bodyChildren: Array<ReturnType<typeof placeFinalChild>> = [];
  const finalItems:
    | Array<
        Readonly<{
          measured: CompileMeasuredItem;
          sample: ReturnType<typeof placeFinalChild>;
          label: ReturnType<typeof placeFinalChild> | null;
        }>
      >
    | undefined = context.shouldCaptureArtifacts ? [] : undefined;

  for (const entry of structuralPlacement.slots) {
    const measuredItem = measured[entry.sourceIndex];
    const primarySlot = entry.slots[0];
    if (primarySlot === null) {
      throw new RetikzStandardError({
        code: RetikzStandardErrorCode.PipelineInvariant,
        message: 'Expected primary sample slot for Legend item',
        details: { key: measuredItem.authored.key, sourceIndex: entry.sourceIndex },
      });
    }
    const secondarySlot = entry.slots.length > 1 ? entry.slots[1] : null;
    const sample = placeFinalChild(
      context,
      measuredItem.sampleHandle,
      primarySlot,
      context.shouldCaptureArtifacts ? `sample:${measuredItem.authored.key}` : '',
      measuredItem.sourceIndex,
    );
    const label =
      secondarySlot === null || measuredItem.labelHandle === undefined
        ? null
        : placeFinalChild(
            context,
            measuredItem.labelHandle,
            secondarySlot,
            context.shouldCaptureArtifacts ? `label:${measuredItem.authored.key}` : '',
            measuredItem.sourceIndex,
          );
    bodyChildren.push(sample);
    if (label !== null) bodyChildren.push(label);
    if (finalItems !== undefined) finalItems.push({ measured: measuredItem, sample, label });
  }

  const root = finishLegendLayout(context, node, allocation, contentBounds, titleHandle, titleResult, bodyChildren);

  if (!context.shouldCaptureArtifacts) {
    return {
      children: root.children,
      allocationBounds: allocation,
    };
  }
  if (root.container === undefined || finalItems === undefined) {
    throw new RetikzStandardError({
      code: RetikzStandardErrorCode.PipelineInvariant,
      message: 'Expected Legend item artifacts when shouldCaptureArtifacts is enabled',
      details: { contentKind: node.content.kind },
    });
  }

  const artifactItems = finalItems.map(item => {
    const sampleArtifact = item.sample.artifact;
    if (sampleArtifact === undefined) {
      throw new RetikzStandardError({
        code: RetikzStandardErrorCode.PipelineInvariant,
        message: 'Expected Legend sample artifact when shouldCaptureArtifacts is enabled',
        details: { key: item.measured.authored.key, sourceIndex: item.measured.sourceIndex },
      });
    }
    const geometry = geometryOf(item.label === null ? [item.sample] : [item.sample, item.label]);
    return Object.freeze({
      key: item.measured.authored.key,
      sourceIndex: item.measured.sourceIndex,
      geometry,
      sample: sampleArtifact,
      label: item.label?.artifact ?? null,
    });
  });

  const bodyBounds =
    structuralPlacement.lines.length === 0
      ? null
      : (mergeBoundsRects(structuralPlacement.bounds, ...artifactItems.map(item => item.geometry.allocationBounds)) ??
        structuralPlacement.bounds);

  return {
    children: root.children,
    allocationBounds: allocation,
    artifact: Object.freeze({
      kind: LegendContentKind.Items,
      container: root.container,
      title: root.title ?? null,
      bodyBounds,
      items: artifactItems,
    }),
  };
};
