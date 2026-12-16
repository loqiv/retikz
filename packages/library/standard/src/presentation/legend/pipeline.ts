import type {
  CompositeCompileContext,
  CompositeEvaluationResult,
  CompositeSlotTransfer,
  CompositeBoundChild,
} from '@retikz/core';
import { LayoutAxisProposalKind, naturalLayoutProposal } from '@retikz/core';
import type { IRFlexLayoutItem, LayoutProbeChild } from '@retikz/layout';
import {
  LayoutAlignment,
  LayoutAxisSizeKind,
  TrackLayoutTrackScope,
  contentRectOf,
  measureLayoutChild,
  compileFlexLayout,
  createFlexLayout,
  createTrackLayout,
} from '@retikz/layout';
import { mergeBoundsRects } from '@retikz/math';

import { RetikzStandardError, RetikzStandardErrorCode } from '../../_shared';
import { LegendContentKind } from './constants';
import { createLegendRampStructure, translateLegendRampStructure } from './layout';
import {
  alignedContentX,
  finalTitleProbe,
  finishLegendLayout,
  authoredScopePropsOf,
  stripPlacedArtifact,
  paddingAxisSize,
  placeFinalChild,
  calculateLegendAxisSize,
  rootProfile,
  titleAxisProfile,
} from './placement';
import type { CanonicalLegend } from './resolve';
import { resolveLegend } from './resolve';
import type { IRLegend, LegendArtifact, LegendRampArtifact } from './schema';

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
 * @description 离散图例用纵向 Flex 排列标题和 Track 正文；连续图例单独定位色带与刻度。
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

  const content = node.content;
  const children: Array<IRFlexLayoutItem> = [];
  const handles: Array<CompositeBoundChild> = [];
  if (node.title !== undefined) {
    children.push({ kind: 'flex', key: 'title', child: node.title, shrink: 0 });
    handles.push(context.selectSourceChild(['title']));
  }
  if (content.items.length > 0) {
    const transfers: Array<CompositeSlotTransfer> = [];
    const body = createTrackLayout({
      direction: content.direction,
      wrap: content.wrap,
      trackScope: TrackLayoutTrackScope.PerLine,
      tracks: [
        { size: { kind: 'content', mode: 'natural' }, justify: LayoutAlignment.Stretch },
        { size: { kind: 'content', mode: 'natural' }, justify: LayoutAlignment.Start },
      ],
      gap: content.gap,
      slotGap: content.sampleGap,
      alignItems: content.sampleAlign,
      children: content.items.map(({ key, sample, label }, index) => {
        const slots = [sample];
        transfers.push({ from: ['content', 'items', index, 'sample'], to: ['children', index, 'slots', 0] });
        if (label !== undefined) {
          slots.push(label);
          transfers.push({ from: ['content', 'items', index, 'label'], to: ['children', index, 'slots', 1] });
        }
        return { kind: 'track', key, slots };
      }),
    });
    children.push({ kind: 'flex', key: 'body', child: body });
    handles.push(context.transferChild(body, transfers));
  }

  const stack = createFlexLayout({
    direction: 'column',
    alignItems: node.contentAlign,
    size: node.size,
    padding: node.padding,
    overflow: node.overflow,
    gap: node.titleGap,
    children,
  });
  // Flex 通过 children[index].child 取句柄；这里映射回图例作者路径，避免用对象引用识别槽位
  const result = compileFlexLayout(stack, {
    ...context,
    runtimeInput: undefined,
    selectSourceChild: path => handles[Number(path[1])],
  });
  if ('contribution' in result) return result;
  if (!result.children)
    throw new RetikzStandardError({
      code: RetikzStandardErrorCode.PipelineInvariant,
      message: 'Expected Flex layout children for Legend',
      details: { contentKind: content.kind },
    });
  const root = {
    children: [context.createScope(authoredScopePropsOf(node), result.children)],
    allocationBounds: result.allocationBounds,
  };
  const layout = result.artifact;
  if (!layout) return root;
  const title = node.title === undefined ? null : stripPlacedArtifact(layout.items[0]);
  return {
    ...root,
    artifact: {
      kind: LegendContentKind.Items,
      container: layout.container,
      title,
      bodyBounds: layout.items[title === null ? 0 : 1]?.allocationBounds ?? null,
      items: content.items.map(({ key }, sourceIndex) => ({ key, sourceIndex })),
    },
  };
};
