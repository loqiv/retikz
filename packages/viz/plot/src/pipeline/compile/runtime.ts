import type { CssColorValue, IRTextBlock, CanonicalThemeTokens } from '@retikz/core';
import type { DataRecord, DataView } from '@retikz/data';
import { readFieldPath } from '@retikz/data';
import type { BoundsRect } from '@retikz/math';

import type {
  AnyChannelDefinition,
  AnyCoordinateDefinition,
  ChannelValueEvaluator,
  CoordinateFrame,
  MarkChannels,
} from '../../contract';
import type {
  CanonicalPlotGuideTheme,
  ChannelResolveContext,
  CoordinateProjectionBinding,
  CoordinateResolveContext,
  CoordinateResolveRegistries,
  MarkChannelResolution,
  MarkDataView,
  MarkPaddingState,
  PlotWarningReporter,
  TextChannelDiagnosticBinding,
  ViewResolution,
} from '../../resolve';
import {
  coordinateScopeIdOf,
  isLegendGuide,
  paletteColorAt,
  reportChannelRowFailure,
  resolveMarkChannelResolution,
  resolveMarkInstances,
  resolveMarkOperation,
} from '../../resolve';
import type { IRPlot, IRPlotAxisGuide, IRPlotGuide, IRPlotLegendGuide } from '../../schemas';
import { DEFAULT_FONT_SIZE } from '../../shared';
import type { PlotWarningCollector } from '../diagnostics';
import type { ProvenanceContext } from '../provenance';
import type { CompiledLegend } from './legend';
import { calculateLegendReserve, collectChannelDescriptors, compileLegends, reserveLegendBands } from './legend';
import type { CompiledMark } from './mark';
import { compileMark } from './mark';
import { executeMarkPlacement } from './placement';
import type { PlotCompileLayoutOptions, PreparedPlotRegistries } from './types';

/** 单个已编译图元的基础产物（根作用域与分面面板共享） */
export type CompiledMarkEntry = Readonly<{
  view: MarkDataView;
  compiledMark: CompiledMark;
  channelResolution: MarkChannelResolution;
}>;

/** 单次 Plot 编译周期内恒定不变的只读环境（L0/L1） */
export type PlotCompileEnv = Readonly<{
  node: IRPlot;
  width: number;
  height: number;
  options: PlotCompileLayoutOptions;
  viewResolution: ViewResolution;
  rootDataView: DataView;
  provenance: ProvenanceContext | undefined;
  coordinateRegistry: ReadonlyMap<string, AnyCoordinateDefinition>;
  registries: PreparedPlotRegistries;
  coordinateRegistries: CoordinateResolveRegistries;
  channelRegistry: ReadonlyMap<string, AnyChannelDefinition>;
  channelContext: ChannelResolveContext;
  themeTokens: CanonicalThemeTokens;
  resolvedTheme: CanonicalPlotGuideTheme;
  defaultColorPaletteIndices: ReadonlyArray<number>;
  allGuides: ReadonlyArray<IRPlotGuide>;
  allGuidesWithViewGap: ReadonlyArray<IRPlotGuide>;
  explicitGridGuides: WeakSet<IRPlotAxisGuide>;
  legendGuides: ReadonlyArray<IRPlotLegendGuide>;
  guideMasterColor: CssColorValue;
  hasPlacementMark: boolean;
  coordinateTypeByScopeId: ReadonlyMap<string, string>;
  defaultCoordinateScopeId: string;
}>;

/** 单次 Plot 编译事务内累积的可变缓存与收集状态（L3） */
export type PlotCompileState = {
  readonly warningCollector: PlotWarningCollector;
  markPadding: MarkPaddingState | undefined;
  readonly markChannelCache: Map<number, MarkChannelResolution>;
  readonly markDiagnosticsCache: Map<number, PlotWarningReporter | undefined>;
  readonly panelRowOffsetByView: WeakMap<MarkDataView, number>;
  facetChannelViews: ReadonlyArray<MarkDataView> | undefined;
};

/** 编译管线跨模块共享的 `env + state` 运行时句柄 */
export type PlotCompileRuntime = Readonly<{
  env: PlotCompileEnv;
  state: PlotCompileState;
}>;

/** 按图元索引懒创建并缓存当前编译事务的行级诊断上报器 */
export const getOrCreateMarkDiagnostics = (
  runtime: PlotCompileRuntime,
  source: MarkDataView,
): PlotWarningReporter | undefined => {
  const { state } = runtime;
  const view = state.facetChannelViews?.[source.markIndex] ?? source;
  if (state.markDiagnosticsCache.has(view.markIndex)) return state.markDiagnosticsCache.get(view.markIndex);

  const reporter = state.warningCollector.forMark(view.markIndex, view.mark, view.dataView.rows);
  state.markDiagnosticsCache.set(view.markIndex, reporter);
  return reporter;
};

/** 按图元索引懒解析并缓存纯领域视觉通道与标签通道求值器 */
export const getOrCreateMarkChannelResolution = (
  runtime: PlotCompileRuntime,
  source: MarkDataView,
): MarkChannelResolution => {
  const { env, state } = runtime;
  const view = state.facetChannelViews?.[source.markIndex] ?? source;
  const cached = state.markChannelCache.get(view.markIndex);
  if (cached !== undefined) return cached;

  const defaultColor = paletteColorAt(
    env.resolvedTheme.palette.categorical,
    env.defaultColorPaletteIndices[view.markIndex] ?? view.markIndex,
  );
  const scopeId = coordinateScopeIdOf(view.mark, env.defaultCoordinateScopeId);
  const coordinateType = env.coordinateTypeByScopeId.get(scopeId);
  const resolved = resolveMarkChannelResolution(view.mark, {
    ...env.channelContext,
    rows: view.dataView.rows,
    model: view.dataView.model,
    defaultColor,
    ...(coordinateType === undefined ? {} : { coordinateType }),
  });
  state.markChannelCache.set(view.markIndex, resolved);
  return resolved;
};

/** 懒解析并读取指定图元视图对应的纯语义通道集合 */
export const getOrCreateMarkChannels = (runtime: PlotCompileRuntime, source: MarkDataView): MarkChannels =>
  getOrCreateMarkChannelResolution(runtime, source).channels;

/** 为正式屏幕空间位置调整构造带显式行号诊断上报的 `MarkChannels` 视图（探测阶段保持纯求值不调用此包装） */
const buildDiagnosticMarkChannels = (
  resolution: MarkChannelResolution,
  diagnostics: PlotWarningReporter,
  rows: ReadonlyArray<DataRecord>,
  rowIndexOffset: number,
): MarkChannels => {
  const { channels, channelFields, textDiagnostic, labelTextDiagnostics } = resolution;
  let rowIndexByRecord: Map<DataRecord, number> | undefined;
  const lookupRowIndex = (row: DataRecord): number | undefined => {
    if (rowIndexByRecord === undefined) {
      rowIndexByRecord = new Map();
      for (let index = 0; index < rows.length; index += 1) {
        const record = rows[index];
        if (!rowIndexByRecord.has(record)) rowIndexByRecord.set(record, rowIndexOffset + index);
      }
    }
    return rowIndexByRecord.get(row);
  };

  const wrapTextDiagnostic =
    (binding: TextChannelDiagnosticBinding, channel: string, labelIndex?: number): ChannelValueEvaluator<IRTextBlock> =>
    row => {
      const evaluated = binding.evaluateField(row);
      if (evaluated !== undefined) return evaluated;
      const rowIndex = lookupRowIndex(row);
      reportChannelRowFailure(diagnostics, {
        channel,
        ...(labelIndex === undefined ? {} : { labelIndex }),
        field: binding.field,
        row,
        ...(rowIndex === undefined ? {} : { rowIndex }),
        raw: readFieldPath(row, binding.field),
      });
      return binding.fixedText;
    };

  const sourceValues = channels.values;
  let values: Record<string, ChannelValueEvaluator> | undefined;
  if (sourceValues !== undefined) {
    values = {};
    for (const [channelName, evaluator] of Object.entries(sourceValues)) {
      if (evaluator === undefined) continue;
      const field = channelFields?.[channelName];
      values[channelName] = row => {
        const value = evaluator(row);
        if (value === undefined) {
          const rowIndex = lookupRowIndex(row);
          reportChannelRowFailure(diagnostics, {
            channel: channelName,
            ...(field === undefined ? {} : { field }),
            row,
            ...(rowIndex === undefined ? {} : { rowIndex }),
            raw: field === undefined ? undefined : readFieldPath(row, field),
          });
        }
        return value;
      };
    }
  }

  let labelTexts = channels.labelTexts;
  if (labelTextDiagnostics !== undefined && labelTexts !== undefined) {
    const wrappedLabels = { ...labelTexts };
    for (const [indexKey, binding] of Object.entries(labelTextDiagnostics)) {
      const labelIndex = Number(indexKey);
      wrappedLabels[labelIndex] = wrapTextDiagnostic(binding, 'label.text', labelIndex);
    }
    labelTexts = wrappedLabels;
  }

  return {
    ...channels,
    ...(values === undefined ? {} : { values }),
    ...(textDiagnostic === undefined ? {} : { text: wrapTextDiagnostic(textDiagnostic, 'text') }),
    ...(labelTexts === undefined ? {} : { labelTexts }),
  };
};

/** 组装单次坐标帧解析所需的窄上下文 */
export const buildCoordinateResolveContext = (
  runtime: PlotCompileRuntime,
  source: IRPlot,
  frameDataView: DataView,
  guides: ReadonlyArray<IRPlotGuide>,
  overrides: Partial<CoordinateResolveContext> = {},
): CoordinateResolveContext => {
  const { env, state } = runtime;
  return {
    coordinate: 'coordinate' in source ? source.coordinate : undefined,
    positionScaleDescriptors: env.options.definitions?.positionScaleDescriptors,
    markPadding: state.markPadding,
    rows: frameDataView.rows,
    model: frameDataView.model,
    width: env.width,
    height: env.height,
    fontSize: env.options.layout?.fontSize ?? DEFAULT_FONT_SIZE,
    margin: env.options.layout?.margin,
    textMeasurer: env.options.textMeasurer,
    themeTokens: env.themeTokens,
    registries: env.coordinateRegistries,
    legendReserve: calculateLegendReserve(guides.filter(isLegendGuide)),
    ...overrides,
  };
};

/** 编译单个图元视图为纯领域几何条目 */
export const compileMarkForView = (
  runtime: PlotCompileRuntime,
  view: MarkDataView,
  frame: CoordinateFrame,
  dimensions: { width: number; height: number },
  coordinateProjection?: CoordinateProjectionBinding,
): CompiledMarkEntry | null => {
  const { env, state } = runtime;
  const { dataView, mark, markIndex } = view;
  const operationResolution = resolveMarkOperation(mark, { registry: env.registries.marks });
  const channelResolution = getOrCreateMarkChannelResolution(runtime, view);
  const markChannels = channelResolution.channels;
  const diagnostics = getOrCreateMarkDiagnostics(runtime, view);
  const rowIndexOffset = state.panelRowOffsetByView.get(view) ?? 0;
  const hasPlacement =
    operationResolution.operation.properties !== undefined &&
    'placement' in operationResolution.operation.properties &&
    operationResolution.operation.properties.placement !== undefined;
  const placementChannels =
    hasPlacement && diagnostics !== undefined
      ? buildDiagnosticMarkChannels(channelResolution, diagnostics, dataView.rows, rowIndexOffset)
      : markChannels;
  const positions = executeMarkPlacement(operationResolution, dataView.rows, {
    frame,
    channels: placementChannels,
    dimensions,
    registry: env.registries.adjustments,
  });
  const compiledMark = compileMark(
    operationResolution.operation,
    resolveMarkInstances(operationResolution.operation, dataView.rows),
    frame,
    markChannels,
    {
      markIndex,
      ...(env.provenance?.plotId !== undefined ? { seriesIdPlotId: env.provenance.plotId } : {}),
      ...(positions !== undefined ? { positions } : {}),
      diagnostics,
      rowIndexOffset,
      ...(coordinateProjection !== undefined ? { coordinateProjection } : {}),
    },
  );
  if (compiledMark === null) return null;

  return { view, compiledMark, channelResolution };
};

/** 在给定绘图区外围预留带编译全部图例 */
export const compileRootLegends = (
  runtime: PlotCompileRuntime,
  area: BoundsRect,
  views: ReadonlyArray<MarkDataView>,
): Array<CompiledLegend> => {
  const { env } = runtime;
  if (env.legendGuides.length === 0) return [];
  return compileLegends(
    env.node,
    collectChannelDescriptors(env.channelContext.defaultColor, views, view => getOrCreateMarkChannels(runtime, view)),
    env.legendGuides,
    {
      fontSize: env.options.layout?.fontSize ?? DEFAULT_FONT_SIZE,
      bands: reserveLegendBands(env.legendGuides, env.width, env.height, area),
      scaleRegistry: env.registries.scales,
      resolvedTheme: env.resolvedTheme,
    },
  );
};
