import type {
  CanonicalTheme,
  CompositeDefinition,
  IRChild,
  IRNode,
  IRScope,
  LayoutAxisProposal,
  LayoutChildHandle,
} from '@retikz/core';
import {
  categoricalColorAt,
  DEFAULT_CANONICAL_THEME,
  defineComposite,
  LayoutAxisProposalKind,
  LayoutChildProbeKind,
} from '@retikz/core';
import type {
  DataLineageOptions,
  DataLineageRun,
  DataView,
  Datasets,
  FieldOrderDefinition,
  ScaleDefinition,
} from '@retikz/data';
import { assertFieldOrders, resolveCategoryDomain } from '@retikz/data';
import type { JsonObject } from '@retikz/foundation';
import { trackLayoutDefinition } from '@retikz/layout';
import type { BoundsRect, NumericRange, Vector2 } from '@retikz/math';
import { legendDefinition } from '@retikz/standard/presentation';

import type {
  AnyChannelDefinition,
  AnyCoordinateDefinition,
  AnyPositionAdjustmentDefinition,
  CoordinateFrame,
  DatumIdRegistrar,
  DimensionRole,
  MarkChannels,
  PlotWarning,
  PlotWarningReporter,
  PreparedPlotData,
  ProvenanceContext,
} from '../../contract';
import { buildRootMeta, isDimensionRole } from '../../contract';
import { RetikzPlotError } from '../../error';
import type { AnyMarkDefinition } from '../../providers';
import { createColorSchemeResolver, resolveChannelRegistry, resolveCoordinateRegistry } from '../../providers';
import type {
  CanonicalPlotGuideTheme,
  ChannelResolveContext,
  CoordinateResolveContext,
  MarkChannelResolution,
  MarkDataView,
  MarkPaddingContext,
  MarkTargetResolution,
  ViewResolution,
} from '../../resolve';
import {
  coordinateScopeIdOf,
  createMarkPaddingContext,
  isAxisGuide,
  isLegendGuide,
  markDomainPaddingOf,
  mergeAxisGuideDefaults,
  resolveAttributeMapping,
  resolveChannelScale,
  resolveGuideTicks,
  resolveMarkChannelResolution,
  resolveMarkInstances,
  resolveMarkOperation,
  resolveMarkTargets,
  resolvePlotAxisGuideTheme,
  resolvePlotGuideTheme,
  resolvePlotTheme,
  resolveView,
  sampleVisibleGuideTicks,
  withAxisGapOffsets,
} from '../../resolve';
import type { IRPlot, IRPlotAxisGuide, IRPlotGuide, IRPlotLegendGuide, IRPlotMark } from '../../schemas';
import {
  CoordinateViewPlacementKind,
  PLOT_NAMESPACE,
  PlotLayerZIndex,
  PlotMark,
  PlotSchema,
  PlotType,
} from '../../schemas';
import { DEFAULT_FONT_SIZE, DEFAULT_PLOT_HEIGHT, DEFAULT_PLOT_WIDTH } from '../../shared';
import { createAnchorRegistry } from '../anchors';
import type { PlotWarningCollector } from '../diagnostics';
import { createPlotWarningCollector, buildPlotWarningSubPath } from '../diagnostics';
import type { AnchorRegistry, MarkChannelDeliveries } from '../mark';
import { bindMarkChannelDeliveries, lowerMark } from '../mark';
import { calculateMarkPlacementRangeOverrides, resolveMarkPlacement } from '../placement';
import { createDatumIdRegistrar } from '../provenance';
import { preparePlotDataScopes } from './data-scopes';
import { lowerFacetPlot } from './facet';
import type { ScopedFramesResolveContext } from './frame';
import { emitScopedAxisLayers, emitScopedGridLayers, resolveScopedFrames } from './frame';
import { buildLegendLayers, calculateLegendReserve, collectChannelDescriptors, reserveLegendBands } from './legend';
import type { PlotLayoutOptions, PlotsLoweringOptions } from './types';
import type { ScopedPlacementRanges } from './view';
import {
  arePlacementRangesEqual,
  assertPlacementRangeCompatible,
  inspectRenderedPathLayer,
  intersectContainmentRanges,
  buildPlotAreaBorderNode,
  buildPlotBackgroundNode,
  hasPlotArea,
  withGuideMasterColor,
  withScopeContext,
} from './view';

/** Plot 组合节点在 layout 阶段向 compose 阶段传递的内部产物 */
type PlotCompositeOutputInput = Readonly<{
  /** 已完成布局的下沉子图句柄 */
  layout: LayoutChildHandle;
  /** 本次下沉采集到的聚合告警列表 */
  warnings: ReadonlyArray<PlotWarning>;
  /** 告警发布时触发的外部回调 */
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

type PlotLoweringRuntime = {
  readonly node: IRPlot;
  readonly width: number;
  readonly height: number;
  readonly options: PlotLayoutOptions;
  readonly viewResolution: ViewResolution;
  readonly rootDataView: DataView;
  readonly markDataViews: Array<MarkDataView>;
  readonly provenance: ProvenanceContext | undefined;
  readonly coordinateRegistry: ReadonlyMap<string, AnyCoordinateDefinition>;
  readonly scaleRegistry: ReadonlyMap<string, ScaleDefinition>;
  readonly fieldOrderRegistry: ReadonlyMap<string, FieldOrderDefinition>;
  readonly markRegistry: Readonly<Record<PlotMark, AnyMarkDefinition>>;
  readonly positionAdjustmentRegistry: ReadonlyMap<string, AnyPositionAdjustmentDefinition>;
  readonly coordinateRegistries: {
    coordinates: ReadonlyMap<string, AnyCoordinateDefinition>;
    marks: Readonly<Record<PlotMark, AnyMarkDefinition>>;
    fieldOrders: ReadonlyMap<string, FieldOrderDefinition>;
    scales: ReadonlyMap<string, ScaleDefinition>;
  };
  readonly channelRegistry: ReadonlyMap<string, AnyChannelDefinition>;
  readonly channelCtx: ChannelResolveContext;
  readonly resolvedTheme: CanonicalPlotGuideTheme;
  readonly defaultColorPaletteIndices: ReadonlyArray<number>;
  readonly explicitGridGuides: WeakSet<IRPlotAxisGuide>;
  readonly legendGuides: Array<IRPlotLegendGuide>;
  readonly guideMasterColor: string;
  readonly warningCollector: PlotWarningCollector;
  readonly hasPlacementMark: boolean;
  markPadding: MarkPaddingContext | undefined;
  readonly registerDatumId: DatumIdRegistrar | undefined;
  readonly markChannelCache: Map<number, MarkChannelResolution & { deliveries?: MarkChannelDeliveries }>;
  readonly markDiagnosticsCache: Map<number, PlotWarningReporter | undefined>;
  readonly coordinateTypeByScopeId: ReadonlyMap<string, string>;
  readonly defaultCoordinateScopeId: string;
  readonly panelRowOffsetByView: WeakMap<MarkDataView, number>;
  facetChannelViews: ReadonlyArray<MarkDataView> | undefined;
};

/** 下沉阶段保留的结构化作用域视图，供无独立 datum Node 的图元执行上下文锚点定位 */
export type PlotStructuralScope = Readonly<{
  /** 该作用域对应图元的实际数据视图 */
  markDataView: MarkDataView;
  /** 该作用域对应的运行时坐标帧 */
  frame: CoordinateFrame;
  /** 该作用域下沉到根坐标系的平移偏移 */
  offset: Vector2;
  /** 该作用域已解析的图元通道（供区间定位复用伴生投影通道解析结果） */
  channels?: MarkChannels;
  /** 该作用域携带的布局上下文元数据 */
  scopeContext?: JsonObject;
  /** 对于带 series 编码的已绘制 path 图层，记录实际下沉产出的系列集合，过滤未绘出的单点系列 */
  renderedSeries?: ReadonlySet<string | number>;
}>;

/** Plot 数据阶段的一次性解析产物，供场景下沉与运行时附属结果共用 */
export type PlotDataArtifact = {
  /** 根级变换后的数据视图 */
  rootDataView: DataView;
  /** 根作用域内各图元完成局部变换后的数据视图 */
  rootMarkDataViews: Array<MarkDataView>;
  /** 根级变换的数据追溯；仅在追溯入口生成 */
  rootLineage?: DataLineageRun;
  /** 与实际 markDataViews 同序的图元局部数据追溯；仅在追溯入口生成 */
  markLineages?: Array<DataLineageRun>;
  /** 基于 rootDataView 生成的规范化多视图解析结果 */
  viewResolution: ViewResolution;
  /** 本次场景下沉实际消费的图元数据视图 */
  markDataViews: Array<MarkDataView>;
  /** 本次场景下沉实际解析的坐标框架，以坐标作用域标识索引 */
  frameByCoordinateScopeId: ReadonlyMap<string, CoordinateFrame>;
  /** 各作用域下沉时对应的图元数据视图、坐标帧与屏幕平移偏移 */
  structuralScopes: Array<PlotStructuralScope>;
};

/** Plot 下沉与数据产物的一次性运行结果 */
export type PlotDataArtifactLowerResult = {
  /** 下沉得到的Core IR */
  child: IRChild;
  /** 本次下沉实际消费的数据产物 */
  dataArtifact: PlotDataArtifact;
  /** 本次下沉中已启用的聚合告警列表；全部关闭或无异常时为空数组 */
  readonly warnings: ReadonlyArray<PlotWarning>;
};

const collectFrameRoleRanges = (
  frames: ReadonlyMap<string, CoordinateFrame>,
): Map<string, Partial<Record<DimensionRole, NumericRange>>> =>
  new Map(
    [...frames].map(([scopeId, frame]) => [
      scopeId,
      Object.fromEntries(
        frame.roles.flatMap(role => {
          const range = frame.roleScales?.[role]?.range();
          return range === undefined ? [] : [[role, range]];
        }),
      ),
    ]),
  );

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

const withLayerZIndex = (child: IRChild, zIndex: number): IRChild =>
  child.type === 'coordinate' ? child : { ...child, zIndex };

/** 根据父级 proposal 解析 Plot 单轴的最终 lowering 尺寸 */
const calculatePlotAxisSize = (intrinsic: number, proposal: LayoutAxisProposal): number => {
  if (proposal.kind === LayoutAxisProposalKind.Exact) return proposal.value;
  if (proposal.kind === LayoutAxisProposalKind.Range) {
    const bounded = Math.max(proposal.min, intrinsic);
    return proposal.max === undefined ? bounded : Math.min(proposal.max, bounded);
  }

  return intrinsic;
};

const getOrCreateMarkDiagnostics = (
  runtime: PlotLoweringRuntime,
  source: MarkDataView,
): PlotWarningReporter | undefined => {
  const view = runtime.facetChannelViews?.[source.markIndex] ?? source;
  if (runtime.markDiagnosticsCache.has(view.markIndex)) return runtime.markDiagnosticsCache.get(view.markIndex);

  const reporter = runtime.warningCollector.forMark(view.markIndex, view.mark, view.dataView.rows);
  runtime.markDiagnosticsCache.set(view.markIndex, reporter);
  return reporter;
};

const resolveCachedMarkChannelResolution = (
  runtime: PlotLoweringRuntime,
  source: MarkDataView,
): MarkChannelResolution & { deliveries?: MarkChannelDeliveries } => {
  const view = runtime.facetChannelViews?.[source.markIndex] ?? source;
  const cached = runtime.markChannelCache.get(view.markIndex);
  if (cached !== undefined) return cached;

  const defaultColor = categoricalColorAt(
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

const resolveCachedMarkChannels = (runtime: PlotLoweringRuntime, source: MarkDataView): MarkChannels =>
  resolveCachedMarkChannelResolution(runtime, source).channels;

const coordinateResolveContextOf = (
  runtime: PlotLoweringRuntime,
  source: IRPlot,
  frameDataView: DataView,
  guides: Array<IRPlotGuide>,
  overrides: Partial<CoordinateResolveContext> = {},
): CoordinateResolveContext => ({
  coordinate: source.coordinate,
  positionScalePolicies: runtime.options.definitions?.positionScalePolicies,
  markPadding: runtime.markPadding,
  rows: frameDataView.rows,
  model: frameDataView.model,
  width: runtime.width,
  height: runtime.height,
  fontSize: runtime.options.layout?.fontSize ?? DEFAULT_FONT_SIZE,
  margin: runtime.options.layout?.margin,
  textMeasurer: runtime.options.textMeasurer,
  registries: runtime.coordinateRegistries,
  legendReserve: calculateLegendReserve(guides.filter(isLegendGuide)),
  resolveGuideTicks,
  sampleVisibleGuideTicks,
  ...overrides,
});

const calculateScopedPlacementRanges = (
  runtime: PlotLoweringRuntime,
  frames: ReadonlyMap<string, CoordinateFrame>,
  boundaryRangesByScope: ScopedPlacementRanges,
): Map<string, Partial<Record<DimensionRole, NumericRange>>> => {
  const { node, width, height, options, viewResolution, markDataViews, markPadding } = runtime;
  const { coordinateScopes } = viewResolution;
  const rangesByScope = new Map<string, Partial<Record<DimensionRole, NumericRange>>>();

  for (const view of markDataViews) {
    const { dataView, mark } = view;
    const scopeId = coordinateScopeIdOf(mark, coordinateScopes.defaultScope);
    const frame = frames.get(scopeId);
    if (frame === undefined) continue;

    const operationResolution = resolveMarkOperation(mark, { registry: runtime.markRegistry });
    if (
      !operationResolution.operation.properties ||
      !('placement' in operationResolution.operation.properties) ||
      operationResolution.operation.properties.placement === undefined
    ) {
      continue;
    }

    const markChannels = resolveCachedMarkChannels(runtime, view);
    const markRanges = calculateMarkPlacementRangeOverrides(
      operationResolution,
      dataView.rows,
      {
        frame,
        channels: markChannels,
        dimensions: { width, height },
        registry: runtime.positionAdjustmentRegistry,
      },
      {
        boundaryRanges: boundaryRangesByScope.get(scopeId),
        protectedRoles: frame.roles.filter(role => markPadding?.protects(frame.roleScales?.[role], mark)),
      },
    );
    if (markRanges === undefined) continue;

    const scopeRanges = rangesByScope.get(scopeId) ?? {};
    const coordinateScope = coordinateScopes.scopes.find(scope => scope.id === scopeId);

    for (const [role, candidateRange] of Object.entries(markRanges)) {
      if (!isDimensionRole(role)) continue;
      if (coordinateScope !== undefined) {
        assertPlacementRangeCompatible(
          node,
          coordinateScope.coordinate,
          role,
          { candidateRange, boundaryRange: boundaryRangesByScope.get(scopeId)?.[role] },
          {
            coordinateRegistry: runtime.coordinateRegistry,
            scaleRegistry: runtime.scaleRegistry,
            positionScalePolicies: options.definitions?.positionScalePolicies,
          },
        );
      }

      const currentRange = scopeRanges[role];
      scopeRanges[role] =
        currentRange === undefined
          ? candidateRange
          : intersectContainmentRanges(currentRange, candidateRange, role, scopeId);
    }

    rangesByScope.set(scopeId, scopeRanges);
  }

  return rangesByScope;
};

/** 迭代收敛非分面场景下的 mark domainPadding 与 placement containment 范围 */
const convergeScopedFrames = (runtime: PlotLoweringRuntime, scopedFramesContext: ScopedFramesResolveContext) => {
  const { warningCollector, markPadding, hasPlacementMark } = runtime;
  let resolution = warningCollector.runMuted(() => resolveScopedFrames(scopedFramesContext));

  if (markPadding !== undefined) {
    const boundaryRangesByScope = hasPlacementMark ? collectFrameRoleRanges(resolution.frameByScope) : new Map();
    let placementRangesByScope: ScopedPlacementRanges = new Map();
    let stable = false;

    for (let pass = 0; pass < 12; pass += 1) {
      const paddingStable = markPadding.finishLayout();
      const nextRanges = hasPlacementMark
        ? warningCollector.runMuted(() =>
            calculateScopedPlacementRanges(runtime, resolution.frameByScope, boundaryRangesByScope),
          )
        : new Map();
      const placementStable = arePlacementRangesEqual(placementRangesByScope, nextRanges);
      if (paddingStable && placementStable) {
        stable = true;
        break;
      }

      placementRangesByScope = nextRanges;
      markPadding.beginLayout();
      resolution = warningCollector.runMuted(() =>
        resolveScopedFrames({
          ...scopedFramesContext,
          placementRoleRangeOverridesByScope: placementRangesByScope,
        }),
      );
    }

    if (!stable) throw new RetikzPlotError('mark domainPadding shared layout did not converge');
    return {
      ...resolution,
      axisLayers: emitScopedAxisLayers(resolution.scopedFrames),
      gridLayers: emitScopedGridLayers(resolution.scopedFrames),
    };
  }

  if (hasPlacementMark) {
    const boundaryRangesByScope = collectFrameRoleRanges(resolution.frameByScope);
    let placementRangesByScope: ScopedPlacementRanges = new Map();
    let didPlacementConverge = false;

    for (let pass = 0; pass < 12; pass += 1) {
      const nextRanges = warningCollector.runMuted(() =>
        calculateScopedPlacementRanges(runtime, resolution.frameByScope, boundaryRangesByScope),
      );
      if (arePlacementRangesEqual(placementRangesByScope, nextRanges)) {
        didPlacementConverge = true;
        break;
      }

      placementRangesByScope = nextRanges;
      resolution = warningCollector.runMuted(() =>
        resolveScopedFrames({
          ...scopedFramesContext,
          placementRoleRangeOverridesByScope: placementRangesByScope,
        }),
      );
    }

    if (!didPlacementConverge) {
      throw new RetikzPlotError('plot: position adjustment containment did not converge');
    }
  }

  return {
    ...resolution,
    axisLayers: emitScopedAxisLayers(resolution.scopedFrames),
    gridLayers: emitScopedGridLayers(resolution.scopedFrames),
  };
};

/** 按当前视图的数据与 frame 下沉 mark；根与分面分别提供各自的身份与引用表 */
const lowerMarkLayer = (
  runtime: PlotLoweringRuntime,
  view: MarkDataView,
  frame: CoordinateFrame,
  dimensions: { width: number; height: number },
  {
    anchors,
    targets,
    scopeContext,
  }: { anchors: AnchorRegistry; targets: MarkTargetResolution | undefined; scopeContext?: JsonObject },
): IRChild | null => {
  const { dataView, mark, markIndex } = view;
  const operationResolution = resolveMarkOperation(mark, { registry: runtime.markRegistry });
  const channelEntry = resolveCachedMarkChannelResolution(runtime, view);
  const markChannels = channelEntry.channels;
  channelEntry.deliveries ??= bindMarkChannelDeliveries(channelEntry.bindings);
  const deliveries = channelEntry.deliveries;
  const positions = resolveMarkPlacement(operationResolution, dataView.rows, {
    frame,
    channels: markChannels,
    dimensions,
    registry: runtime.positionAdjustmentRegistry,
  });
  const layer = lowerMark(
    operationResolution.operation,
    resolveMarkInstances(operationResolution, dataView.rows),
    frame,
    markChannels,
    {
      markIndex,
      plotId: runtime.node.id,
      ...(runtime.provenance !== undefined
        ? { provenance: { context: runtime.provenance, markIndex, registerDatumId: runtime.registerDatumId } }
        : {}),
      anchors,
      targets,
      ...(positions !== undefined ? { positions } : {}),
      deliveries,
      diagnostics: getOrCreateMarkDiagnostics(runtime, view),
      rowIndexOffset: runtime.panelRowOffsetByView.get(view) ?? 0,
    },
  );
  if (layer === null) return null;

  const scopedLayer = scopeContext === undefined ? layer : withScopeContext(layer, scopeContext);
  return withLayerZIndex(scopedLayer, mark.zIndex ?? PlotLayerZIndex.Mark);
};

const lowerRootLegends = (
  runtime: PlotLoweringRuntime,
  area: BoundsRect,
  views: Array<MarkDataView>,
): Array<IRScope> => {
  if (runtime.legendGuides.length === 0) return [];
  return buildLegendLayers(
    runtime.node,
    collectChannelDescriptors(runtime.node, runtime.channelCtx, views, view =>
      resolveCachedMarkChannels(runtime, view),
    ),
    runtime.legendGuides,
    {
      fontSize: runtime.options.layout?.fontSize ?? DEFAULT_FONT_SIZE,
      bands: reserveLegendBands(runtime.legendGuides, runtime.width, runtime.height, area),
      channelRegistry: runtime.channelRegistry,
      scaleRegistry: runtime.scaleRegistry,
      resolvedTheme: runtime.resolvedTheme,
    },
  ).map(layer => withGuideMasterColor(layer, runtime.guideMasterColor));
};

/** 解析并下沉 Plot IR 根节点为带 localNamespace 的 Core IR，同时返回可复用数据产物；启用溯源时写入来源元数据与带 plotId 前缀的内部 ID */
export const lowerPlotWithDataArtifact = (
  plotSource: IRPlot,
  datasets: Datasets,
  options: PlotLayoutOptions,
  effectiveTheme: CanonicalTheme = DEFAULT_CANONICAL_THEME,
  {
    lineageOptions,
    preparedData,
    emitWarnings = true,
  }: { lineageOptions?: DataLineageOptions; preparedData?: PreparedPlotData; emitWarnings?: boolean } = {},
): PlotDataArtifactLowerResult => {
  const warningCollector = createPlotWarningCollector(options.warnings);
  const finalizeLowerResult = (child: IRChild, dataArtifact: PlotDataArtifact): PlotDataArtifactLowerResult => {
    const warnings = warningCollector.flush();
    if (emitWarnings && options.onWarning !== undefined) {
      for (const warning of warnings) options.onWarning(warning);
    }
    return { child, dataArtifact, warnings };
  };

  // 自描述尺寸：节点自带 width/height 优先（组合时各面板本性尺寸），缺省回退全局选项、再回退默认
  const node = plotSource;
  const width = node.width ?? options.layout?.width ?? DEFAULT_PLOT_WIDTH;
  const height = node.height ?? options.layout?.height ?? DEFAULT_PLOT_HEIGHT;

  // 绘图区尺寸是 scale range / 投影的单一来源；非有限或非正数会一路污染出 cx="NaN" 等坏坐标——入口抛清晰错误
  if (!Number.isFinite(width) || width <= 0) {
    throw new RetikzPlotError(`plot: width must be a positive finite number, got ${width}`);
  }
  if (!Number.isFinite(height) || height <= 0) {
    throw new RetikzPlotError(`plot: height must be a positive finite number, got ${height}`);
  }

  const viewResolution = resolveView(node);
  const {
    coordinateScopes,
    layout: viewLayout,
    policy: viewPolicy,
    facets: viewFacets,
    scaffolds: viewScaffolds,
    policyContext: viewPolicyContext,
  } = viewResolution;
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
    positionAdjustments: positionAdjustmentRegistry,
  } = registries;
  const resolveColorScheme = createColorSchemeResolver(options.colorSchemes);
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
  const allGuidesWithViewGap = withAxisGapOffsets(allGuides, viewLayout?.axisGap);
  allGuidesWithViewGap.forEach((guide, index) => {
    const source = allGuides[index];
    if (isAxisGuide(guide) && isAxisGuide(source) && explicitGridGuides.has(source)) {
      explicitGridGuides.add(guide);
    }
  });

  assertFieldOrders(rootDataView.model, fieldOrderRegistry);
  const coordinateRegistry = resolveCoordinateRegistry(options.definitions?.coordinates);
  const coordinateRegistries = {
    coordinates: coordinateRegistry,
    marks: markRegistry,
    fieldOrders: fieldOrderRegistry,
    scales: scaleRegistry,
  };
  const channelRegistry = resolveChannelRegistry({
    custom: options.definitions?.channels,
    coordinates: coordinateRegistry,
  });
  const channelCtx: ChannelResolveContext = {
    resolveScaleMapping: (operation, context = {}) =>
      resolveAttributeMapping(operation, context, { registry: scaleRegistry }),
    plot: node,
    rows: rootDataView.rows,
    model: rootDataView.model,
    registries: { channels: channelRegistry, marks: markRegistry },
    defaultColor: categoricalColorAt(resolvedTheme.palette.categorical, 0),
    resolveChannelScale: (operation, values, context) =>
      resolveChannelScale(operation, values, context, { registry: scaleRegistry }),
    resolveCategoryDomain: (values, order) => resolveCategoryDomain(values, order, fieldOrderRegistry),
    resolveColorScheme,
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

  // Plot 级 datum ID 登记器：同时配置 datumIdField 与 plotId 时创建并在所有图元间共享
  const registerDatumId: DatumIdRegistrar | undefined =
    provenance && provenance.datumIdField !== undefined && provenance.plotId !== undefined
      ? createDatumIdRegistrar(provenance.datumIdField, provenance.plotId)
      : undefined;

  const runtime: PlotLoweringRuntime = {
    node,
    width,
    height,
    options,
    viewResolution,
    rootDataView,
    markDataViews: rootMarkDataViews,
    provenance,
    coordinateRegistry,
    scaleRegistry,
    fieldOrderRegistry,
    markRegistry,
    positionAdjustmentRegistry,
    coordinateRegistries,
    channelRegistry,
    channelCtx,
    resolvedTheme,
    defaultColorPaletteIndices: assignDefaultColorPaletteIndices(node.marks),
    explicitGridGuides,
    legendGuides: allGuides.filter(isLegendGuide),
    guideMasterColor: resolvedTheme.typography.textColor ?? 'currentColor',
    warningCollector,
    hasPlacementMark,
    markPadding: undefined,
    registerDatumId,
    markChannelCache: new Map(),
    markDiagnosticsCache: new Map(),
    coordinateTypeByScopeId: new Map(coordinateScopes.scopes.map(scope => [scope.id, scope.coordinate.type] as const)),
    defaultCoordinateScopeId: coordinateScopes.defaultScope,
    panelRowOffsetByView: new WeakMap(),
    facetChannelViews: undefined,
  };

  const markPadding = needsMarkPadding
    ? createMarkPaddingContext(
        channelCtx,
        (view, frame) =>
          resolveMarkPlacement(resolveMarkOperation(view.mark, { registry: markRegistry }), view.dataView.rows, {
            frame,
            channels: resolveCachedMarkChannels(runtime, view),
            dimensions: { width, height },
            registry: positionAdjustmentRegistry,
          }),
        view => resolveCachedMarkChannels(runtime, view),
      )
    : undefined;
  runtime.markPadding = markPadding;

  if (viewFacets.length > 0) {
    const facetOutput = lowerFacetPlot({
      node,
      width,
      height,
      options,
      rootDataView,
      facets: viewFacets,
      coordinateScopes,
      viewLayout,
      viewPolicy,
      allGuides,
      legendGuides: runtime.legendGuides,
      resolvedTheme,
      provenance,
      shouldRejectGrid: guide => runtime.explicitGridGuides.has(guide),
      lineageOptions,
      preparedData,
      hasPlacementMark,
      markPadding,
      warningCollector,
      coordinateRegistry,
      scaleRegistry,
      registries,
      positionAdjustmentRegistry,
      executeMarkTransform,
      setFacetChannelViews: views => {
        runtime.facetChannelViews = views;
      },
      setPanelRowOffset: (view, rowOffset) => {
        runtime.panelRowOffsetByView.set(view, rowOffset);
      },
      resolveCachedMarkChannels: view => resolveCachedMarkChannels(runtime, view),
      buildCoordinateContext: (source, frameDataView, guides, overrides) =>
        coordinateResolveContextOf(runtime, source, frameDataView, guides, overrides),
      lowerMarkLayer: (view, frame, dimensions, target) => lowerMarkLayer(runtime, view, frame, dimensions, target),
      lowerRootLegends: (area, views) => lowerRootLegends(runtime, area, views),
    });

    return finalizeLowerResult(facetOutput.child, {
      rootDataView,
      rootMarkDataViews,
      rootLineage: rootTransformResult.lineage,
      ...(facetOutput.markLineages === undefined ? {} : { markLineages: facetOutput.markLineages }),
      viewResolution,
      markDataViews: facetOutput.markDataViews,
      frameByCoordinateScopeId: facetOutput.frameByScope,
      structuralScopes: facetOutput.structuralScopes,
    });
  }

  const scopedFramesContext: ScopedFramesResolveContext = {
    buildCoordinateContext: (source, frameDataView, guides, overrides) =>
      coordinateResolveContextOf(runtime, source, frameDataView, guides, overrides),
    coordinateRegistry,
    node,
    dataView: rootDataView,
    width,
    height,
    options,
    markDataViews: rootMarkDataViews,
    viewLayout,
    viewPolicy,
    viewFacets,
    viewScaffolds,
    viewPolicyContext,
    coordinateScopes,
    allGuides,
    allGuidesWithViewGap,
    provenance,
    shouldRejectGrid: guide => runtime.explicitGridGuides.has(guide),
  };

  const { scopeById, scopeContextOf, frameByScope, gridLayers, axisLayers, plotArea } = convergeScopedFrames(
    runtime,
    scopedFramesContext,
  );
  const structuralScopes: Array<PlotStructuralScope> = [];
  const dataArtifact: PlotDataArtifact = {
    rootDataView,
    rootMarkDataViews,
    rootLineage: rootTransformResult.lineage,
    ...(lineageOptions !== undefined
      ? { markLineages: rootMarkResults.map(result => result.lineage ?? { events: [] }) }
      : {}),
    viewResolution,
    markDataViews: rootMarkDataViews,
    frameByCoordinateScopeId: frameByScope,
    structuralScopes,
  };

  const anchorRegistry = createAnchorRegistry({ plotId: node.id, generators: options.anchorIdGenerators });
  const scopeOrderById = new Map(coordinateScopes.scopes.map((scope, index) => [scope.id, index] as const));
  const targetsByScope = new Map(
    coordinateScopes.scopes.map(scope => [
      scope.id,
      resolveMarkTargets(
        node.marks.filter(mark => coordinateScopeIdOf(mark, coordinateScopes.defaultScope) === scope.id),
        node.marks,
      ),
    ]),
  );

  const markLayerEntries = rootMarkDataViews
    .map(view => {
      const { mark, markIndex } = view;
      const coordinateScopeId = coordinateScopeIdOf(mark, coordinateScopes.defaultScope);
      const frame = frameByScope.get(coordinateScopeId);
      if (frame === undefined) {
        throw new RetikzPlotError(`plot: coordinateView "${coordinateScopeId}" is not registered`);
      }

      const scope = scopeById.get(coordinateScopeId);
      const scopeContext = scope === undefined ? undefined : scopeContextOf(scope);
      const semanticLayer = lowerMarkLayer(
        runtime,
        view,
        frame,
        { width, height },
        {
          anchors: anchorRegistry,
          targets: targetsByScope.get(coordinateScopeId),
          scopeContext,
        },
      );
      if (semanticLayer === null) return null;

      if (mark.type === PlotMark.Path) {
        const renderedSeries = new Set<string | number>();
        if (inspectRenderedPathLayer(semanticLayer, renderedSeries)) {
          structuralScopes.push({
            markDataView: view,
            frame,
            offset: [0, 0],
            ...(scopeContext === undefined ? {} : { scopeContext }),
            ...(provenance !== undefined && mark.encodings.series !== undefined ? { renderedSeries } : {}),
          });
        }
      } else if (mark.type !== PlotMark.Link) {
        structuralScopes.push({
          markDataView: view,
          frame,
          offset: [0, 0],
          channels: resolveCachedMarkChannels(runtime, view),
          ...(scopeContext === undefined ? {} : { scopeContext }),
        });
      }

      const declarationOrder = scopeOrderById.get(coordinateScopeId) ?? markIndex;
      const zIndex =
        scope?.placement?.kind === CoordinateViewPlacementKind.Overlay
          ? (scope.placement.zIndex ?? declarationOrder)
          : declarationOrder;

      return { layer: semanticLayer, markIndex, zIndex };
    })
    .filter((entry): entry is { layer: IRChild; markIndex: number; zIndex: number } => entry !== null);

  const markLayers: Array<IRChild> = markLayerEntries
    .sort((a, b) => a.zIndex - b.zIndex || a.markIndex - b.markIndex)
    .map(entry => entry.layer);

  // z-order：背景 → 网格层 → marks → 边框 → 轴层 → legend
  const defaultFrame = frameByScope.get(coordinateScopes.defaultScope);
  const { guideMasterColor } = runtime;
  const backgroundNode = buildPlotBackgroundNode(
    plotArea,
    defaultFrame,
    resolvedTheme.plotArea?.fill,
    guideMasterColor,
  );
  const borderNode = buildPlotAreaBorderNode(plotArea, defaultFrame, resolvedTheme.plotArea?.border, guideMasterColor);
  const children: Array<IRChild> = [
    ...(backgroundNode ? [backgroundNode] : []),
    ...gridLayers.map(layer => withGuideMasterColor(layer, guideMasterColor)),
    ...markLayers,
    ...(borderNode ? [borderNode] : []),
    ...axisLayers.map(layer => withGuideMasterColor(layer, guideMasterColor)),
    ...lowerRootLegends(runtime, plotArea, rootMarkDataViews),
  ];

  // 无 id：根即为 localNamespace 内容作用域（启用溯源时附带 provenance meta）
  if (node.id === undefined) {
    const base: IRScope = { type: 'scope', localNamespace: true, children };
    const child = provenance ? { ...base, meta: buildRootMeta(provenance.dataReference) } : base;
    return finalizeLowerResult(child, dataArtifact);
  }

  // 有 id：外层面板作用域注册面板边界框，内层 localNamespace 作用域封装内部 datum/series ID 与 provenance meta
  const inner: IRScope = { type: 'scope', localNamespace: true, children };
  const innerContent: IRScope = provenance ? { ...inner, meta: buildRootMeta(provenance.dataReference) } : inner;
  if (!hasPlotArea(defaultFrame)) {
    return finalizeLowerResult({ type: 'scope', id: node.id, children: [innerContent] }, dataArtifact);
  }

  // plotArea 精确矩形 carrier：几何 = 扣除轴 / legend 后的绘图区；opacity 0 不可见，仅登记 bbox 锚
  const plotAreaCarrier: IRNode = {
    type: 'node',
    id: `${node.id}.plotArea`,
    position: [plotArea.x + plotArea.width / 2, plotArea.y + plotArea.height / 2],
    shape: 'rectangle',
    style: { opacity: 0 },
    layout: { minimumSize: { width: plotArea.width, height: plotArea.height }, padding: 0 },
  };

  return finalizeLowerResult({ type: 'scope', id: node.id, children: [innerContent, plotAreaCarrier] }, dataArtifact);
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
  const warningsByChild = new WeakMap<
    object,
    Readonly<{ warnings: ReadonlyArray<PlotWarning>; onWarning?: PlotsLoweringOptions['onWarning'] }>
  >();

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
        let pendingWarnings: ReadonlyArray<PlotWarning> | undefined;
        const child = context.getOrCreateChild('plot:' + width + ':' + height, () => {
          const result = lowerPlotWithDataArtifact(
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
          pendingWarnings = result.warnings;
          return result.child;
        });
        if (pendingWarnings !== undefined) {
          warningsByChild.set(child, { warnings: pendingWarnings, onWarning: effectiveOnWarning });
        }
        const probe = context.tryLayoutChild(child, request.proposal);
        if (probe.kind === LayoutChildProbeKind.Failed) return context.raise(probe.failure);

        const cachedDiagnostics = warningsByChild.get(child);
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
