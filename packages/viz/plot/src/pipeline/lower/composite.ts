import type { CompositeDefinition, LayoutAxisProposal, LayoutChildHandle } from '@retikz/core';
import { defineComposite, LayoutAxisProposalKind, LayoutChildProbeKind } from '@retikz/core';
import type { Datasets } from '@retikz/data';
import { trackLayoutDefinition } from '@retikz/layout';
import { legendDefinition } from '@retikz/standard/presentation';

import type { PlotWarning, PreparedPlotData } from '../../contract';
import type { IRPlot } from '../../schemas';
import { PLOT_NAMESPACE, PlotSchema, PlotType } from '../../schemas';
import { DEFAULT_PLOT_HEIGHT, DEFAULT_PLOT_WIDTH } from '../../shared';
import type { PlotsLoweringOptions } from '../compile';
import { buildPlotWarningSubPath } from '../diagnostics';
import { lowerPlotCandidate } from './lower';

/** Plot 组合节点在 layout 阶段向 compose 阶段传递的内部产物 */
type PlotCompositeOutputInput = Readonly<{
  /** 已完成布局的下沉子图句柄 */
  layout: LayoutChildHandle;
  /** 本次候选封存后的不可变聚合告警列表 */
  warnings: ReadonlyArray<PlotWarning>;
  /** 告警发布时触发的外部回调 */
  onWarning?: PlotsLoweringOptions['onWarning'];
}>;

/** 与 `CompositeChildHandle` 关联的不可变封存诊断记录 */
type SealedCandidateDiagnostics = Readonly<{
  warnings: ReadonlyArray<PlotWarning>;
  onWarning?: PlotsLoweringOptions['onWarning'];
}>;

type PlotCompositeRuntimeInput =
  | PreparedPlotData
  | Readonly<{
      preparedData?: PreparedPlotData;
      resolveLabel?: PlotsLoweringOptions['resolveLabel'];
      hasWarnings?: boolean;
      warnings?: PlotsLoweringOptions['warnings'];
      onWarning?: PlotsLoweringOptions['onWarning'];
    }>;

/** 根据父级 proposal 解析 Plot 单轴的最终下沉尺寸 */
const calculatePlotAxisSize = (intrinsic: number, proposal: LayoutAxisProposal): number => {
  if (proposal.kind === LayoutAxisProposalKind.Exact) return proposal.value;
  if (proposal.kind === LayoutAxisProposalKind.Range) {
    const bounded = Math.max(proposal.min, intrinsic);
    return proposal.max === undefined ? bounded : Math.min(proposal.max, bounded);
  }

  return intrinsic;
};

/**
 * 构造 Plot 与图例的组合节点下沉定义，供 Core 编译选项 `composites` 注入
 * @param datasets 按引用名索引的外部行数据集，经闭包绑定供下沉时读取
 * @param options Plot 编译选项
 * @returns 按顺序包含 Plot、图例与图例正文轨道布局定义的三元组
 */
export const createPlotCompositeDefinitions = (
  datasets: Datasets,
  options: PlotsLoweringOptions = {},
): [
  CompositeDefinition<IRPlot, IRPlot, PlotCompositeOutputInput, typeof PLOT_NAMESPACE, typeof PlotType.Plot>,
  typeof legendDefinition,
  typeof trackLayoutDefinition,
] => {
  const diagnosticsByChild = new WeakMap<object, SealedCandidateDiagnostics>();

  return [
    defineComposite({
      namespace: PLOT_NAMESPACE,
      type: PlotType.Plot,
      schema: PlotSchema,
      prepare: (node: IRPlot) => node,
      layout: (node, request, context) => {
        const intrinsicWidth = node.width ?? options.layout?.width ?? DEFAULT_PLOT_WIDTH;
        const intrinsicHeight = node.height ?? options.layout?.height ?? DEFAULT_PLOT_HEIGHT;
        const width = calculatePlotAxisSize(intrinsicWidth, request.proposal.x);
        const height = calculatePlotAxisSize(intrinsicHeight, request.proposal.y);
        if (request.kind === 'contribution') {
          const { axis } = request;
          return {
            kind: 'contribution',
            contribution: axis === 'x' ? { axis, width } : axis === 'y' ? { axis, height } : { axis, width, height },
          };
        }
        const loweredNode: IRPlot = { ...node, width, height };
        const input = context.runtimeInput as PlotCompositeRuntimeInput | undefined;
        const isEnvelope = input !== undefined && !('marks' in input);
        const effectiveWarnings = isEnvelope && input.hasWarnings ? input.warnings : options.warnings;
        const effectiveOnWarning = (isEnvelope ? input.onWarning : undefined) ?? options.onWarning;
        let pendingDiagnostics: SealedCandidateDiagnostics | undefined;
        const child = context.getOrCreateChild('plot:' + width + ':' + height, () => {
          const candidate = lowerPlotCandidate(
            loweredNode,
            datasets,
            {
              ...options,
              warnings: effectiveWarnings,
              onWarning: effectiveOnWarning,
              resolveLabel: isEnvelope ? (input.resolveLabel ?? options.resolveLabel) : options.resolveLabel,
              textMeasurer: context.measureTextBlock,
            },
            context.theme,
            { preparedData: isEnvelope ? input.preparedData : input, emitWarnings: false },
          );
          pendingDiagnostics = Object.freeze({ warnings: candidate.warnings, onWarning: effectiveOnWarning });
          return candidate.child;
        });
        if (pendingDiagnostics !== undefined) {
          diagnosticsByChild.set(child, pendingDiagnostics);
        }
        const probe = context.tryLayoutChild(child, request.proposal);
        if (probe.kind === LayoutChildProbeKind.Failed) return context.raise(probe.failure);

        const cachedDiagnostics = diagnosticsByChild.get(child);
        return {
          kind: 'layout',
          layout: {
            allocationBounds: { x: 0, y: 0, width, height },
            placements: [{ layout: probe.result }],
            outputInput: {
              layout: probe.result,
              warnings: cachedDiagnostics?.warnings ?? [],
              onWarning: cachedDiagnostics?.onWarning ?? effectiveOnWarning,
            },
          },
        };
      },
      compose: (_, { outputInput }, ctx) => {
        for (const warning of outputInput.warnings) {
          ctx.warn(
            warning.code,
            warning.message,
            buildPlotWarningSubPath(warning),
            outputInput.onWarning === undefined ? undefined : { onPublish: () => outputInput.onWarning!(warning) },
          );
        }
        return { children: [ctx.placeChild(outputInput.layout)] };
      },
    }),
    legendDefinition,
    trackLayoutDefinition,
  ];
};
