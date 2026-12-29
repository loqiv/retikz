import type { CanonicalTheme, CssColorValue, ResolvedThemeTokens } from '@retikz/core';
import type { DataLineageOptions, DataLineageRun, DataView, Datasets } from '@retikz/data';
import { assertFieldOrders, resolveCategoryDomain } from '@retikz/data';
import type { JsonObject } from '@retikz/foundation';
import type { BoundsRect, NumericRange } from '@retikz/math';

import type {
  AnyChannelDefinition,
  AnyCoordinateDefinition,
  CoordinateFrame,
  MarkChannels,
  PreparedPlotData,
} from '../../contract';
import { getChannelField } from '../../contract';
import { RetikzPlotError } from '../../error';
import { resolveChannelRegistry, resolveCoordinateRegistry } from '../../providers';
import type {
  CanonicalPlotGuideTheme,
  ChannelResolveContext,
  CoordinateProjectionBinding,
  CoordinateResolveContext,
  CoordinateResolveRegistries,
  MarkChannelResolution,
  MarkDataView,
  MarkPaddingContext,
  PlotWarningReporter,
  ViewResolution,
} from '../../resolve';
import {
  assertMarkTargetReferences,
  coordinateScopeIdOf,
  createColorSchemeResolver,
  createMarkPaddingContext,
  expandLabelEntries,
  findCoordinateCellChannel,
  isAxisGuide,
  isLegendGuide,
  markDomainPaddingOf,
  mergeAxisGuideDefaults,
  paletteColorAt,
  resolveAttributeMapping,
  resolveChannelScale,
  resolveMarkChannelResolution,
  resolveMarkInstances,
  resolveMarkOperation,
  resolvePlotAxisGuideTheme,
  resolvePlotGuideTheme,
  resolvePlotTheme,
  resolveView,
  validateCoordinateCellChannelCollisions,
  validateMarkChannelDeclarations,
} from '../../resolve';
import type {
  IRPlot,
  IRPlotAxisGuide,
  IRPlotGuide,
  IRPlotLabelEncoding,
  IRPlotLegendGuide,
  IRPlotMark,
} from '../../schemas';
import { CoordinateViewPlacementKind } from '../../schemas';
import type { DimensionRole } from '../../shared';
import { DEFAULT_FONT_SIZE, DEFAULT_PLOT_HEIGHT, DEFAULT_PLOT_WIDTH } from '../../shared';
import type { PlotWarningCollector } from '../diagnostics';
import { createPlotWarningCollector } from '../diagnostics';
import type { ProvenanceContext } from '../provenance';
import type {
  CompiledFacetMarkEntry,
  CompiledFacetPlan,
  CompiledScopedFrame,
  ScopedFramesCompileContext,
  ScopedPlacementRanges,
} from './coordinate';
import {
  arePlacementRangesEqual,
  collectMarkPlacementRangesInto,
  compileFacetPlot,
  compileScopedFrames,
  extractFrameRoleRanges,
  withAxisGapPreservingExplicitGrid,
} from './coordinate';
import { preparePlotDataScopes } from './data-scopes';
import type { CompiledLegend } from './legend';
import { calculateLegendReserve, collectChannelDescriptors, compileLegends, reserveLegendBands } from './legend';
import type { CompiledMark } from './mark';
import { compileMark } from './mark';
import { executeMarkPlacement } from './placement';
import type { PlotCompileLayoutOptions, PreparedPlotRegistries } from './types';

/** 声明级自定义通道绑定摘要（含 `bind` 返回 `undefined` 与空数据图元，供下沉期声明级 `UnconsumedChannel` 告警检查） */
export type DeclaredCustomChannelSummary = Readonly<{
  channel: string;
  field: string;
  labelIndex?: number;
  isCellProjectionChannel: boolean;
}>;

/** Plot 声明图元摘要（按声明顺序覆盖全部 `node.marks`，供下沉期声明级 `mark.lower` 校验与未消费自定义通道检查） */
export type DeclaredMarkSummary = Readonly<{
  markIndex: number;
  mark: IRPlotMark;
  coordinateScopeId: string;
  coordinateType?: string;
  customChannels: ReadonlyArray<DeclaredCustomChannelSummary>;
  diagnostics?: PlotWarningReporter;
}>;

/** 根作用域单个已编译图元条目（按声明顺序存储，`scopeSortZIndex` 仅用于最终图层排序） */
export type CompiledRootMarkEntry = Readonly<{
  view: MarkDataView;
  coordinateScopeId: string;
  frame: CoordinateFrame;
  scopeContext?: JsonObject;
  compiledMark: CompiledMark;
  channelResolution: MarkChannelResolution;
  diagnostics?: PlotWarningReporter;
  scopeSortZIndex: number;
}>;

/** 非分面根作用域编译产物 */
export type CompiledRootPlan = Readonly<{
  scopedFrames: ReadonlyArray<CompiledScopedFrame>;
  plotArea: BoundsRect;
  defaultFrame: CoordinateFrame | undefined;
  marks: ReadonlyArray<CompiledRootMarkEntry>;
}>;

/** 单次 Plot 候选尺寸的纯领域编译产物（零 Core 场景树 IR、零直接 Core 运行时依赖） */
export type CompiledPlotPlan = Readonly<{
  node: IRPlot;
  width: number;
  height: number;
  options: PlotCompileLayoutOptions;
  viewResolution: ViewResolution;
  rootDataView: DataView;
  rootLineage?: DataLineageRun;
  markLineages?: Array<DataLineageRun>;
  markDataViews: Array<MarkDataView>;
  declaredMarks: ReadonlyArray<DeclaredMarkSummary>;
  provenance: ProvenanceContext | undefined;
  resolvedTheme: CanonicalPlotGuideTheme;
  guideMasterColor: CssColorValue;
  warningCollector: PlotWarningCollector;
  legends: ReadonlyArray<CompiledLegend>;
  mode: Readonly<{ kind: 'root'; root: CompiledRootPlan }> | Readonly<{ kind: 'facet'; facet: CompiledFacetPlan }>;
}>;

type PlotCompileRuntime = {
  readonly node: IRPlot;
  readonly width: number;
  readonly height: number;
  readonly options: PlotCompileLayoutOptions;
  readonly viewResolution: ViewResolution;
  readonly markDataViews: Array<MarkDataView>;
  readonly provenance: ProvenanceContext | undefined;
  readonly coordinateRegistry: ReadonlyMap<string, AnyCoordinateDefinition>;
  readonly registries: PreparedPlotRegistries;
  readonly coordinateRegistries: CoordinateResolveRegistries;
  readonly channelRegistry: ReadonlyMap<string, AnyChannelDefinition>;
  readonly channelCtx: ChannelResolveContext;
  readonly themeTokens: ResolvedThemeTokens;
  readonly resolvedTheme: CanonicalPlotGuideTheme;
  readonly defaultColorPaletteIndices: ReadonlyArray<number>;
  readonly explicitGridGuides: WeakSet<IRPlotAxisGuide>;
  readonly legendGuides: Array<IRPlotLegendGuide>;
  readonly guideMasterColor: CssColorValue;
  readonly warningCollector: PlotWarningCollector;
  readonly hasPlacementMark: boolean;
  markPadding: MarkPaddingContext | undefined;
  readonly markChannelCache: Map<number, MarkChannelResolution>;
  readonly markDiagnosticsCache: Map<number, PlotWarningReporter | undefined>;
  readonly coordinateTypeByScopeId: ReadonlyMap<string, string>;
  readonly defaultCoordinateScopeId: string;
  readonly panelRowOffsetByView: WeakMap<MarkDataView, number>;
  facetChannelViews: ReadonlyArray<MarkDataView> | undefined;
};

/** 按首次出现顺序为默认颜色组与未分组 mark 分配连续色板槽位 */
const assignDefaultColorPaletteIndices = (marks: ReadonlyArray<IRPlotMark>): ReadonlyArray<number> => {
  const indices = new Map<string, number>();
  let nextIndex = 0;

  return marks.map(mark => {
    if (mark.defaultColorIndex !== undefined) return mark.defaultColorIndex;

    const group = mark.defaultColorGroup;
    if (group === undefined) return nextIndex++;

    const existing = indices.get(group);
    if (existing !== undefined) return existing;

    const index = nextIndex++;
    indices.set(group, index);
    return index;
  });
};

const getOrCreateMarkDiagnostics = (
  runtime: PlotCompileRuntime,
  source: MarkDataView,
): PlotWarningReporter | undefined => {
  const view = runtime.facetChannelViews?.[source.markIndex] ?? source;
  if (runtime.markDiagnosticsCache.has(view.markIndex)) return runtime.markDiagnosticsCache.get(view.markIndex);

  const reporter = runtime.warningCollector.forMark(view.markIndex, view.mark, view.dataView.rows);
  runtime.markDiagnosticsCache.set(view.markIndex, reporter);
  return reporter;
};

const getOrCreateMarkChannelResolution = (runtime: PlotCompileRuntime, source: MarkDataView): MarkChannelResolution => {
  const view = runtime.facetChannelViews?.[source.markIndex] ?? source;
  const cached = runtime.markChannelCache.get(view.markIndex);
  if (cached !== undefined) return cached;

  const defaultColor = paletteColorAt(
    runtime.resolvedTheme.palette.categorical,
    runtime.defaultColorPaletteIndices[view.markIndex] ?? view.markIndex,
  );
  const scopeId = coordinateScopeIdOf(view.mark, runtime.defaultCoordinateScopeId);
  const coordinateType = runtime.coordinateTypeByScopeId.get(scopeId);
  const resolved = resolveMarkChannelResolution(view.mark, {
    ...runtime.channelCtx,
    rows: view.dataView.rows,
    model: view.dataView.model,
    defaultColor,
    ...(coordinateType === undefined ? {} : { coordinateType }),
    diagnostics: getOrCreateMarkDiagnostics(runtime, view),
  });
  runtime.markChannelCache.set(view.markIndex, resolved);
  return resolved;
};

const getMarkChannels = (runtime: PlotCompileRuntime, source: MarkDataView): MarkChannels =>
  getOrCreateMarkChannelResolution(runtime, source).channels;

const coordinateResolveContextOf = (
  runtime: PlotCompileRuntime,
  source: IRPlot,
  frameDataView: DataView,
  guides: Array<IRPlotGuide>,
  overrides: Partial<CoordinateResolveContext> = {},
): CoordinateResolveContext => ({
  coordinate: 'coordinate' in source ? source.coordinate : undefined,
  positionScalePolicies: runtime.options.definitions?.positionScalePolicies,
  markPadding: runtime.markPadding,
  rows: frameDataView.rows,
  model: frameDataView.model,
  width: runtime.width,
  height: runtime.height,
  fontSize: runtime.options.layout?.fontSize ?? DEFAULT_FONT_SIZE,
  margin: runtime.options.layout?.margin,
  textMeasurer: runtime.options.textMeasurer,
  themeTokens: runtime.themeTokens,
  registries: runtime.coordinateRegistries,
  legendReserve: calculateLegendReserve(guides.filter(isLegendGuide)),
  ...overrides,
});

const calculateScopedPlacementRanges = (
  runtime: PlotCompileRuntime,
  scopedFrames: ReadonlyArray<CompiledScopedFrame>,
  boundaryRangesByScope: ScopedPlacementRanges,
): Map<string, Partial<Record<DimensionRole, NumericRange>>> => {
  const { node, width, height, options, viewResolution, markDataViews, markPadding } = runtime;
  const { coordinateScopes } = viewResolution;
  const frameByScope = new Map(scopedFrames.map(scopeFrame => [scopeFrame.scopeId, scopeFrame.frame] as const));
  const rangesByScope = new Map<string, Partial<Record<DimensionRole, NumericRange>>>();

  for (const view of markDataViews) {
    const scopeId = coordinateScopeIdOf(view.mark, coordinateScopes.defaultScope);
    const frame = frameByScope.get(scopeId);
    if (frame === undefined) continue;

    const scopeRanges = rangesByScope.get(scopeId) ?? {};
    const coordinateScope = coordinateScopes.scopes.find(scope => scope.id === scopeId);
    const collected = collectMarkPlacementRangesInto(scopeRanges, view, {
      plot: node,
      coordinate: coordinateScope?.coordinate,
      scopeId,
      frame,
      dimensions: { width, height },
      boundaryRanges: boundaryRangesByScope.get(scopeId),
      markPadding,
      markRegistry: runtime.registries.marks,
      coordinateRegistry: runtime.coordinateRegistry,
      scaleRegistry: runtime.registries.scales,
      adjustmentRegistry: runtime.registries.adjustments,
      positionScalePolicies: options.definitions?.positionScalePolicies,
      themeTokens: runtime.themeTokens,
      getChannels: source => getMarkChannels(runtime, source),
    });
    if (collected) rangesByScope.set(scopeId, scopeRanges);
  }

  return rangesByScope;
};

/** 迭代收敛非分面场景下的 mark domainPadding 与 placement containment 范围 */
const convergeScopedFrames = (runtime: PlotCompileRuntime, scopedFramesContext: ScopedFramesCompileContext) => {
  const { warningCollector, markPadding, hasPlacementMark } = runtime;
  let resolution = warningCollector.runMuted(() => compileScopedFrames(scopedFramesContext));

  if (markPadding !== undefined || hasPlacementMark) {
    const boundaryRangesByScope: ScopedPlacementRanges = hasPlacementMark
      ? new Map(resolution.scopedFrames.map(({ scopeId, frame }) => [scopeId, extractFrameRoleRanges(frame)]))
      : new Map();
    let placementRangesByScope: ScopedPlacementRanges = new Map();
    let stable = false;

    for (let pass = 0; pass < 12; pass += 1) {
      const paddingStable =
        markPadding === undefined ? true : warningCollector.runMuted(() => markPadding.finishLayout());
      if (!paddingStable && hasPlacementMark) {
        // 不可变帧刷新：用最新共享 padding 重建帧，确保本轮 placement containment 基于最新尺度测量
        markPadding!.beginLayout();
        resolution = warningCollector.runMuted(() =>
          compileScopedFrames({
            ...scopedFramesContext,
            placementRoleRangeOverridesByScope: placementRangesByScope,
          }),
        );
      }
      const nextRanges = hasPlacementMark
        ? warningCollector.runMuted(() =>
            calculateScopedPlacementRanges(runtime, resolution.scopedFrames, boundaryRangesByScope),
          )
        : new Map();
      const placementStable = arePlacementRangesEqual(placementRangesByScope, nextRanges);
      if (paddingStable && placementStable) {
        stable = true;
        break;
      }
      if (pass === 11) break;

      placementRangesByScope = nextRanges;
      if (!hasPlacementMark || !placementStable) {
        markPadding?.beginLayout();
        resolution = warningCollector.runMuted(() =>
          compileScopedFrames({
            ...scopedFramesContext,
            placementRoleRangeOverridesByScope: placementRangesByScope,
          }),
        );
      }
    }

    if (!stable) {
      throw new RetikzPlotError(
        markPadding !== undefined
          ? 'mark domainPadding shared layout did not converge'
          : 'plot: position adjustment containment did not converge',
      );
    }
  }

  return resolution;
};

const compileMarkForView = (
  runtime: PlotCompileRuntime,
  view: MarkDataView,
  frame: CoordinateFrame,
  dimensions: { width: number; height: number },
  coordinateProjection?: CoordinateProjectionBinding,
): CompiledFacetMarkEntry | null => {
  const { dataView, mark, markIndex } = view;
  const operationResolution = resolveMarkOperation(mark, { registry: runtime.registries.marks });
  const channelResolution = getOrCreateMarkChannelResolution(runtime, view);
  const markChannels = channelResolution.channels;
  const diagnostics = getOrCreateMarkDiagnostics(runtime, view);
  const positions = executeMarkPlacement(operationResolution, dataView.rows, {
    frame,
    channels: markChannels,
    dimensions,
    registry: runtime.registries.adjustments,
  });
  const compiledMark = compileMark(
    operationResolution.operation,
    resolveMarkInstances(operationResolution.operation, dataView.rows),
    frame,
    markChannels,
    {
      markIndex,
      ...(runtime.provenance?.plotId !== undefined ? { seriesIdPlotId: runtime.provenance.plotId } : {}),
      ...(positions !== undefined ? { positions } : {}),
      diagnostics,
      rowIndexOffset: runtime.panelRowOffsetByView.get(view) ?? 0,
      ...(coordinateProjection !== undefined ? { coordinateProjection } : {}),
    },
  );
  if (compiledMark === null) return null;

  return {
    view,
    compiledMark,
    channelResolution,
    ...(diagnostics === undefined ? {} : { diagnostics }),
  };
};

const compileRootLegends = (
  runtime: PlotCompileRuntime,
  area: BoundsRect,
  views: Array<MarkDataView>,
): Array<CompiledLegend> => {
  if (runtime.legendGuides.length === 0) return [];
  return compileLegends(
    runtime.node,
    collectChannelDescriptors(runtime.channelCtx.defaultColor, views, view => getMarkChannels(runtime, view)),
    runtime.legendGuides,
    {
      fontSize: runtime.options.layout?.fontSize ?? DEFAULT_FONT_SIZE,
      bands: reserveLegendBands(runtime.legendGuides, runtime.width, runtime.height, area),
      scaleRegistry: runtime.registries.scales,
      resolvedTheme: runtime.resolvedTheme,
    },
  );
};

/** 收集 Plot 全部声明图元的下沉前置摘要，保证空数据、0 面板分面或 `bind` 返回 `undefined` 时仍可执行声明级校验与告警 */
const collectDeclaredMarkSummaries = (runtime: PlotCompileRuntime): ReadonlyArray<DeclaredMarkSummary> =>
  runtime.node.marks.map((mark, markIndex): DeclaredMarkSummary => {
    const coordinateScopeId = coordinateScopeIdOf(mark, runtime.defaultCoordinateScopeId);
    const coordinateType = runtime.coordinateTypeByScopeId.get(coordinateScopeId);
    validateMarkChannelDeclarations(mark, runtime.channelRegistry, runtime.coordinateRegistry, coordinateType);
    const customChannels: Array<DeclaredCustomChannelSummary> = [];

    if (mark.encodings?.channels !== undefined) {
      for (const [channel, binding] of Object.entries(mark.encodings.channels)) {
        const cellChannel = findCoordinateCellChannel(runtime.coordinateRegistry, channel);
        const isCellProjectionChannel =
          cellChannel !== undefined && (coordinateType === undefined || cellChannel.ownerCoordinate === coordinateType);
        customChannels.push({
          channel,
          field: getChannelField(binding),
          isCellProjectionChannel,
        });
      }
    }

    for (const [labelIndex, label] of expandLabelEntries<IRPlotLabelEncoding>(mark.encodings?.label).entries()) {
      if (!('channels' in label) || label.channels === undefined) continue;
      for (const [channel, binding] of Object.entries(label.channels)) {
        customChannels.push({
          channel,
          field: getChannelField(binding),
          labelIndex,
          isCellProjectionChannel: false,
        });
      }
    }

    const diagnostics =
      runtime.markDiagnosticsCache.get(markIndex) ?? runtime.warningCollector.forMark(markIndex, mark, []);

    return {
      markIndex,
      mark,
      coordinateScopeId,
      ...(coordinateType === undefined ? {} : { coordinateType }),
      customChannels,
      ...(diagnostics === undefined ? {} : { diagnostics }),
    };
  });

/**
 * 将单个 Plot IR 与数据集编译为纯领域 `CompiledPlotPlan`（完成数据准备、主题/坐标/留白/位置调整收敛、图元几何投影与图例编译，不构造 Core 场景树 IR）
 * @param plotSource Plot IR 根节点
 * @param datasets 外部行数据集映射表
 * @param options 布局、扩展定义与诊断编译选项
 * @param effectiveTheme 宿主生效主题
 * @param context 可选血缘采集或已准备数据上下文
 * @returns 渲染后端无关的 `CompiledPlotPlan`
 */
export const compilePlotCandidate = (
  plotSource: IRPlot,
  datasets: Datasets,
  options: PlotCompileLayoutOptions,
  effectiveTheme: CanonicalTheme,
  {
    lineageOptions,
    preparedData,
  }: Readonly<{
    lineageOptions?: DataLineageOptions;
    preparedData?: PreparedPlotData;
  }> = {},
): CompiledPlotPlan => {
  const warningCollector = createPlotWarningCollector(options.warnings);

  const node = plotSource;
  const width = node.width ?? options.layout?.width ?? DEFAULT_PLOT_WIDTH;
  const height = node.height ?? options.layout?.height ?? DEFAULT_PLOT_HEIGHT;

  if (!Number.isFinite(width) || width <= 0) {
    throw new RetikzPlotError(`plot: width must be a positive finite number, got ${width}`);
  }
  if (!Number.isFinite(height) || height <= 0) {
    throw new RetikzPlotError(`plot: height must be a positive finite number, got ${height}`);
  }

  const viewResolution = resolveView(node);
  const { coordinateScopes, layout: viewLayout, facets: viewFacets } = viewResolution;
  const { rootDataView, rootTransformResult, rootMarkResults, executeMarkTransform, provenance, registries } =
    preparePlotDataScopes(node, datasets, options, {
      lineageOptions,
      preparedData,
      skipRootMarks: viewFacets.length > 0,
    });
  const {
    scales: scaleRegistry,
    fieldOrders: fieldOrderRegistry,
    marks: markRegistry,
    adjustments: adjustmentRegistry,
  } = registries;
  const colorSchemeResolver = createColorSchemeResolver(options.colorSchemes);
  const rootMarkDataViews = rootMarkResults.map(result => result.markDataView);

  const themeResolution = resolvePlotTheme(
    effectiveTheme,
    { defaultPlot: node.defaultPlot, plotRules: node.plotRules },
    options.definitions?.plotThemeDefinitions,
  );
  const resolvedTheme = resolvePlotGuideTheme(themeResolution);
  const explicitGridGuides = new WeakSet<IRPlotAxisGuide>();
  const allGuides: Array<IRPlotGuide> = (node.guides ?? []).map(guide => {
    if (!isAxisGuide(guide)) return guide;
    const merged = mergeAxisGuideDefaults(resolvePlotAxisGuideTheme(themeResolution, guide.dimension), guide);
    if (guide.grid !== undefined && guide.grid !== false) explicitGridGuides.add(merged);
    return merged;
  });
  const { guides: allGuidesWithViewGap } = withAxisGapPreservingExplicitGrid(
    allGuides,
    viewLayout?.axisGap,
    guide => explicitGridGuides.has(guide),
    explicitGridGuides,
  );

  assertFieldOrders(rootDataView.model, fieldOrderRegistry);
  const coordinateRegistry = resolveCoordinateRegistry(options.definitions?.coordinates);
  const coordinateRegistries: CoordinateResolveRegistries = {
    coordinates: coordinateRegistry,
    fieldOrders: fieldOrderRegistry,
    scales: scaleRegistry,
  };
  const channelRegistry = resolveChannelRegistry(options.definitions?.channels);
  validateCoordinateCellChannelCollisions(channelRegistry, coordinateRegistry);
  const channelCtx: ChannelResolveContext = {
    resolveScaleMapping: (operation, context = {}) => resolveAttributeMapping(operation, context, scaleRegistry),
    plot: node,
    rows: rootDataView.rows,
    model: rootDataView.model,
    registries: { channels: channelRegistry, marks: markRegistry, coordinates: coordinateRegistry },
    defaultColor: paletteColorAt(resolvedTheme.palette.categorical, 0),
    resolveChannelScale: (operation, values, context) =>
      resolveChannelScale(operation, values, context, { registry: scaleRegistry }),
    resolveCategoryDomain: (values, order) => resolveCategoryDomain(values, order, fieldOrderRegistry),
    resolveColorScheme: colorSchemeResolver,
    palette: resolvedTheme.palette,
    ...(options.resolveLabel === undefined ? {} : { resolveLabel: options.resolveLabel }),
  };

  const hasPlacementMark = node.marks.some(mark => {
    const operationResolution = resolveMarkOperation(mark, { registry: markRegistry });
    return (
      operationResolution.operation.properties !== undefined &&
      'placement' in operationResolution.operation.properties &&
      operationResolution.operation.properties.placement !== undefined
    );
  });

  const needsMarkPadding =
    node.scales.some(scale => markDomainPaddingOf(scale) !== undefined) ||
    node.marks.some(mark =>
      mark.type === 'point'
        ? mark.properties?.autoPadding !== false
        : mark.properties !== undefined &&
          'autoPadding' in mark.properties &&
          mark.properties.autoPadding !== false &&
          mark.properties.autoPadding !== undefined,
    );

  const runtime: PlotCompileRuntime = {
    node,
    width,
    height,
    options,
    viewResolution,
    markDataViews: rootMarkDataViews,
    provenance,
    coordinateRegistry,
    registries,
    coordinateRegistries,
    channelRegistry,
    channelCtx,
    themeTokens: effectiveTheme.tokens,
    resolvedTheme,
    defaultColorPaletteIndices: assignDefaultColorPaletteIndices(node.marks),
    explicitGridGuides,
    legendGuides: allGuides.filter(isLegendGuide),
    guideMasterColor: resolvedTheme.typography.textColor ?? 'currentColor',
    warningCollector,
    hasPlacementMark,
    markPadding: undefined,
    markChannelCache: new Map(),
    markDiagnosticsCache: new Map(),
    coordinateTypeByScopeId: new Map(coordinateScopes.scopes.map(scope => [scope.id, scope.coordinate.type] as const)),
    defaultCoordinateScopeId: coordinateScopes.defaultScope,
    panelRowOffsetByView: new WeakMap(),
    facetChannelViews: undefined,
  };

  const markPadding = needsMarkPadding
    ? createMarkPaddingContext({
        markRegistry,
        getMarkChannels: view => getMarkChannels(runtime, view),
        place: (view, frame, dimensions) =>
          executeMarkPlacement(resolveMarkOperation(view.mark, { registry: markRegistry }), view.dataView.rows, {
            frame,
            channels: getMarkChannels(runtime, view),
            dimensions,
            registry: adjustmentRegistry,
          }),
      })
    : undefined;
  runtime.markPadding = markPadding;

  if (viewFacets.length > 0) {
    const facetPlan = compileFacetPlot({
      runtime,
      rootDataView,
      allGuides,
      lineageOptions,
      preparedData,
      executeMarkTransform,
      setFacetChannelViews: views => {
        runtime.facetChannelViews = views;
      },
      setPanelRowOffset: (view, rowOffset) => {
        runtime.panelRowOffsetByView.set(view, rowOffset);
      },
      getMarkChannels: view => getMarkChannels(runtime, view),
      buildCoordinateContext: (source, frameDataView, guides, overrides) =>
        coordinateResolveContextOf(runtime, source, frameDataView, guides, overrides),
      compileMarkEntry: (view, frame, dimensions, coordinateProjection) =>
        compileMarkForView(runtime, view, frame, dimensions, coordinateProjection),
      compileRootLegends: (area, views) => compileRootLegends(runtime, area, views),
    });

    return {
      node,
      width,
      height,
      options,
      viewResolution,
      rootDataView,
      rootLineage: rootTransformResult.lineage,
      ...(facetPlan.markLineages === undefined ? {} : { markLineages: facetPlan.markLineages }),
      markDataViews: facetPlan.markDataViews,
      declaredMarks: collectDeclaredMarkSummaries(runtime),
      provenance,
      resolvedTheme,
      guideMasterColor: runtime.guideMasterColor,
      warningCollector,
      legends: facetPlan.legends,
      mode: { kind: 'facet', facet: facetPlan },
    };
  }

  const scopedFramesContext: ScopedFramesCompileContext = {
    buildCoordinateContext: (source, frameDataView, guides, overrides) =>
      coordinateResolveContextOf(runtime, source, frameDataView, guides, overrides),
    coordinateRegistry,
    node,
    dataView: rootDataView,
    width,
    height,
    options,
    themeTokens: runtime.themeTokens,
    markDataViews: rootMarkDataViews,
    viewResolution,
    allGuides,
    allGuidesWithViewGap,
    provenance,
    shouldRejectGrid: guide => runtime.explicitGridGuides.has(guide),
  };

  const { scopeById, scopedFrames, plotArea } = convergeScopedFrames(runtime, scopedFramesContext);
  const scopedFrameById = new Map(scopedFrames.map(scopeFrame => [scopeFrame.scopeId, scopeFrame] as const));

  // 声明级图元目标引用校验在空数据场景下也必须于编译期执行
  for (const scope of coordinateScopes.scopes) {
    assertMarkTargetReferences(
      node.marks.filter(mark => coordinateScopeIdOf(mark, coordinateScopes.defaultScope) === scope.id),
      node.marks,
    );
  }

  const scopeOrderById = new Map(coordinateScopes.scopes.map((scope, index) => [scope.id, index] as const));
  const compiledMarks: Array<CompiledRootMarkEntry> = [];

  for (const view of rootMarkDataViews) {
    const { mark, markIndex } = view;
    const coordinateScopeId = coordinateScopeIdOf(mark, coordinateScopes.defaultScope);
    const scopeFrame = scopedFrameById.get(coordinateScopeId);
    if (scopeFrame === undefined) {
      throw new RetikzPlotError(`plot: coordinateView "${coordinateScopeId}" is not registered`);
    }

    const scope = scopeById.get(coordinateScopeId);
    const compiledEntry = compileMarkForView(runtime, view, scopeFrame.frame, { width, height }, scopeFrame.projection);
    if (compiledEntry === null) continue;

    const declarationOrder = scopeOrderById.get(coordinateScopeId) ?? markIndex;
    const scopeSortZIndex =
      scope?.placement?.kind === CoordinateViewPlacementKind.Overlay
        ? (scope.placement.zIndex ?? declarationOrder)
        : declarationOrder;

    compiledMarks.push({
      view,
      coordinateScopeId,
      frame: scopeFrame.frame,
      scopeContext: scopeFrame.scopeContext,
      compiledMark: compiledEntry.compiledMark,
      channelResolution: compiledEntry.channelResolution,
      ...(compiledEntry.diagnostics === undefined ? {} : { diagnostics: compiledEntry.diagnostics }),
      scopeSortZIndex,
    });
  }

  const legends = compileRootLegends(runtime, plotArea, rootMarkDataViews);

  return {
    node,
    width,
    height,
    options,
    viewResolution,
    rootDataView,
    rootLineage: rootTransformResult.lineage,
    ...(lineageOptions !== undefined
      ? { markLineages: rootMarkResults.map(result => result.lineage ?? { events: [] }) }
      : {}),
    markDataViews: rootMarkDataViews,
    declaredMarks: collectDeclaredMarkSummaries(runtime),
    provenance,
    resolvedTheme,
    guideMasterColor: runtime.guideMasterColor,
    warningCollector,
    legends,
    mode: {
      kind: 'root',
      root: {
        scopedFrames,
        plotArea,
        defaultFrame: scopedFrameById.get(coordinateScopes.defaultScope)?.frame,
        marks: compiledMarks,
      },
    },
  };
};
