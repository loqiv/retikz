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
  defineComposite,
  LayoutAxisProposalKind,
  LayoutChildProbeKind,
  DEFAULT_CANONICAL_THEME,
} from '@retikz/core';
import type { DataLineageOptions, DataLineageRun, DataView, Datasets, ScaleDefinition } from '@retikz/data';
import { assertFieldOrders, createDataView, resolveCategoryDomain } from '@retikz/data';
import type { JsonObject } from '@retikz/foundation';
import { trackLayoutDefinition } from '@retikz/layout';
import type { BoundsRect, Position, Vector2 } from '@retikz/math';
import { legendDefinition } from '@retikz/standard/presentation';

import type {
  AnchorRegistry,
  AnyChannelDefinition,
  AnyCoordinateDefinition,
  CoordinateFrame,
  DatumIdRegistrar,
  DimensionRole,
  MarkChannels,
  MarkTargetResolution,
  PlotWarning,
  PlotWarningReporter,
  PreparedPlotData,
} from '../../contract';
import { PositionScaleContinuity, readCoordinateScaleNames, rootMeta, slug } from '../../contract';
import { RetikzPlotError } from '../../error';
import {
  bindPositionFields,
  isPolarCoordinateFrame,
  resolveCoordinateRegistry,
  lowerMark,
  createColorSchemeResolver,
  resolveChannelRegistry,
} from '../../providers';
import { resolveGuideTicks, resolveMarkInstances, resolveMarkTargets, sampleVisibleGuideTicks } from '../../resolve';
import type { ChannelResolveContext } from '../../resolve/channel';
import { resolveMarkChannels } from '../../resolve/channel';
import type { CoordinateFrameResolution, CoordinateResolveContext } from '../../resolve/coordinate';
import { requireCoordinateDefinition, resolveCoordinateFrame } from '../../resolve/coordinate';
import { resolveMarkOperation } from '../../resolve/mark';
import {
  createMarkPaddingContext,
  markDomainPaddingOf,
  resolveAttributeMapping,
  resolveChannelScale,
  resolvePositionScaleContinuity,
} from '../../resolve/scale';
import {
  mergeAxisGuideDefaults,
  resolvePlotAxisGuideTheme,
  resolvePlotGuideTheme,
  resolvePlotTheme,
} from '../../resolve/theme';
import type {
  CoordinateArrangement,
  FacetGrid,
  FacetLabelDimension,
  FacetPanel,
  FacetScalar,
  GridTargetSelector,
  ViewLayout,
  ViewResolution,
  ViewResolve,
} from '../../resolve/view';
import {
  axisGridApplyToOf,
  axisGridSelectorOf,
  buildFacetLabelGroups,
  coordinateScopeIdOf,
  facetDimensionsOf,
  facetHeaderLabelRotateOf,
  facetHeaderLabelStyleOf,
  facetLabelTextOf,
  isAxisGuide,
  isFacetHeaderVisible,
  isLegendGuide,
  mergeArrangementLayout,
  mergeArrangementPolicy,
  mergeViewMargin,
  resolveFacetPanels,
  resolveView,
  doesFacetValueMatch,
  doesItemMatchFacet,
  viewAxisPolicyOf,
  withAxisGapOffsets,
} from '../../resolve/view';
import type {
  IRPlot,
  IRPlotAreaDefaults,
  IRPlotAxisGuide,
  IRPlotCoordinateOperation,
  IRPlotGuide,
  IRPlotMark,
} from '../../schemas';
import {
  AxisGridApplyTo,
  CoordinateViewPlacementKind,
  PLOT_NAMESPACE,
  PlotLayerZIndex,
  PlotSchema,
  PlotType,
} from '../../schemas';
import { DEFAULT_FONT_SIZE, DEFAULT_PLOT_HEIGHT, DEFAULT_PLOT_WIDTH } from '../../shared';
import { createAnchorRegistry } from '../anchors';
import { createPlotWarningCollector, resolvePlotWarningSubPath } from '../diagnostics';
import { lowerCustomAxis, lowerGuide } from '../guide';
import { resolveMarkPlacement, calculateMarkPlacementRangeOverrides } from '../placement';
import { createDatumIdRegistrar } from '../provenance';
import { assertPreparedPlotDataMatchesScopes, preparePlotDataScopes, resolveMarkOutputModel } from './data-scopes';
import { resolveScopedFrames } from './frame';
import { lowerFrameGridLayers } from './grid';
import { buildLegendLayers, collectChannelDescriptors, legendReserveOf, reserveLegendBands } from './legend';
import type { PlotsLoweringOptions, PlotLayoutOptions, MarkDataView } from './types';
import {
  intersectContainmentRanges,
  logicalRoleRangesOf,
  withEnabledAxisGrid,
  withoutAxisGrid,
  withScopeContext,
} from './view';

type ScopedPlacementRanges = ReadonlyMap<string, Partial<Record<DimensionRole, readonly [number, number]>>>;

type PlotCompositeOutputInput = Readonly<{
  layout: LayoutChildHandle;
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

const frameRoleRangesOf = (
  frames: ReadonlyMap<string, CoordinateFrame>,
): Map<string, Partial<Record<DimensionRole, readonly [number, number]>>> =>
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

const arePlacementRangesEqual = (left: ScopedPlacementRanges, right: ScopedPlacementRanges): boolean => {
  if (left.size !== right.size) return false;

  for (const [scopeId, leftByRole] of left) {
    const rightByRole = right.get(scopeId);
    if (rightByRole === undefined) return false;

    const roles = Object.keys(leftByRole);
    if (roles.length !== Object.keys(rightByRole).length) return false;

    for (const role of roles) {
      const leftRange = leftByRole[role];
      const rightRange = rightByRole[role];
      if (
        leftRange === undefined ||
        rightRange === undefined ||
        Math.abs(leftRange[0] - rightRange[0]) > 1e-6 ||
        Math.abs(leftRange[1] - rightRange[1]) > 1e-6
      ) {
        return false;
      }
    }
  }

  return true;
};

/** 判断坐标帧是否具有可承载背景与区域锚点的二维绘图区 */
const supportsPlotArea = (frame: CoordinateFrame | undefined): boolean =>
  frame !== undefined && frame.supportsPlotArea !== false;

const areRangesEqual = (left: readonly [number, number], right: readonly [number, number]): boolean =>
  Math.abs(left[0] - right[0]) <= 1e-6 && Math.abs(left[1] - right[1]) <= 1e-6;

/** 显式 continuous range 不允许被 placement containment 静默收窄 */
const assertPlacementRangeCompatible = (
  plot: IRPlot,
  coordinate: IRPlotCoordinateOperation,
  role: DimensionRole,
  {
    candidateRange,
    boundaryRange,
  }: { candidateRange: readonly [number, number]; boundaryRange: readonly [number, number] | undefined },
  {
    coordinateRegistry,
    scaleRegistry,
    channels,
  }: {
    coordinateRegistry: ReadonlyMap<string, AnyCoordinateDefinition>;
    scaleRegistry: ReadonlyMap<string, ScaleDefinition>;
    channels: ReadonlyArray<AnyChannelDefinition> | undefined;
  },
): void => {
  if (boundaryRange === undefined || areRangesEqual(candidateRange, boundaryRange)) return;

  const definition = requireCoordinateDefinition(coordinate, coordinateRegistry);
  const parsedCoordinate = definition.schema.parse(coordinate) as IRPlotCoordinateOperation;
  const scaleName = readCoordinateScaleNames(definition, parsedCoordinate)[role];
  if (scaleName === undefined) return;

  const scaleOperation = plot.scales.find(operation => operation.name === scaleName);
  if (scaleOperation === undefined) return;

  const authoredRange = (scaleOperation as Record<string, unknown>).range;
  if (
    !Array.isArray(authoredRange) ||
    authoredRange.length !== 2 ||
    !authoredRange.every(value => typeof value === 'number') ||
    resolvePositionScaleContinuity(scaleOperation, { registry: scaleRegistry, channels, role }) !==
      PositionScaleContinuity.Continuous
  ) {
    return;
  }

  throw new RetikzPlotError(
    `plot: explicit range of scale "${scaleName}" for role "${role}" cannot satisfy position adjustment containment`,
  );
};

/** 按首次出现顺序为默认颜色组与未分组 mark 分配连续色板槽位 */
const defaultColorPaletteIndicesOf = (marks: ReadonlyArray<IRPlotMark>): ReadonlyArray<number> => {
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

/** 按坐标帧取得绘图区表面的实际几何 */
const plotAreaGeometryOf = (plotArea: BoundsRect, frame: CoordinateFrame | undefined) =>
  frame !== undefined && isPolarCoordinateFrame(frame)
    ? { position: frame.center, shape: 'circle' as const, minimumSize: frame.outerRadius * 2 }
    : {
        position: [plotArea.x + plotArea.width / 2, plotArea.y + plotArea.height / 2] as Position,
        shape: 'rectangle' as const,
        minimumSize: { width: plotArea.width, height: plotArea.height },
      };

/** 按坐标帧的实际绘图区几何生成背景节点 */
const plotBackgroundNode = (
  plotArea: BoundsRect,
  frame: CoordinateFrame | undefined,
  fill: NonNullable<IRNode['style']>['fill'] | undefined,
  masterColor: string,
): IRNode | null => {
  if (!supportsPlotArea(frame) || fill === undefined || fill === 'none') return null;

  const geometry = plotAreaGeometryOf(plotArea, frame);

  return {
    type: 'node',
    position: geometry.position,
    shape: geometry.shape,
    zIndex: PlotLayerZIndex.Background,
    style: { strokeWidth: 0, color: masterColor, fill },
    layout: { minimumSize: geometry.minimumSize, padding: 0 },
  };
};

/** 在数据图元之上按实际绘图区几何绘制边框 */
const plotAreaBorderNode = (
  plotArea: BoundsRect,
  frame: CoordinateFrame | undefined,
  border: IRPlotAreaDefaults['border'],
  masterColor: string,
): IRNode | null => {
  if (!supportsPlotArea(frame) || border === undefined || border === false) return null;

  const geometry = plotAreaGeometryOf(plotArea, frame);

  return {
    type: 'node',
    position: geometry.position,
    shape: geometry.shape,
    zIndex: PlotLayerZIndex.Axis,
    style: {
      color: masterColor,
      fill: 'none',
      stroke: border.stroke ?? 'currentColor',
      strokeWidth: border.strokeWidth ?? 1,
      opacity: border.opacity ?? 1,
    },
    layout: { minimumSize: geometry.minimumSize, padding: 0 },
  };
};

/** 只把 Plot typography 主色投影到 presentation guide 图层，不污染数据 mark 图层 */
const withGuideMasterColor = (layer: IRScope, masterColor: string): IRScope =>
  layer.defaults?.style?.color === undefined
    ? {
        ...layer,
        defaults: { ...layer.defaults, style: { ...layer.defaults?.style, color: masterColor } },
      }
    : layer;

const withLayerZIndex = (child: IRChild, zIndex: number): IRChild =>
  child.type === 'coordinate' ? child : { ...child, zIndex };

/** 把复制进 facet panel 的 guide 图层收进 panel-local identity，避免各 panel 复用同一顶层 scope id */
const withFacetGuideContext = (
  layer: IRScope,
  context: JsonObject,
  plotId: string | undefined,
  panelId: string,
): IRScope => {
  const scoped = withScopeContext(layer, context);
  if (plotId === undefined || scoped.id === undefined) return scoped;

  const plotPrefix = `${plotId}.`;
  const localId = scoped.id.startsWith(plotPrefix) ? scoped.id.slice(plotPrefix.length) : scoped.id;

  return { ...scoped, id: `${plotId}.view.${slug(panelId)}.${localId}` };
};

/** 根据父级 proposal 解析 Plot 单轴的最终 lowering 尺寸 */
const calculatePlotAxisSize = (intrinsic: number, proposal: LayoutAxisProposal): number => {
  if (proposal.kind === LayoutAxisProposalKind.Exact) return proposal.value;
  if (proposal.kind === LayoutAxisProposalKind.Range) {
    const bounded = Math.max(proposal.min, intrinsic);
    return proposal.max === undefined ? bounded : Math.min(proposal.max, bounded);
  }

  return intrinsic;
};

/** 下沉阶段保留的结构化作用域视图，供无独立 datum Node 的图元执行上下文锚点定位 */
export type PlotStructuralScope = Readonly<{
  /** 该作用域对应图元的实际数据视图 */
  markDataView: MarkDataView;
  /** 该作用域对应的运行时坐标帧 */
  frame: CoordinateFrame;
  /** 该作用域下沉到根坐标系的平移偏移 */
  offset: Vector2;
  /** 该作用域携带的布局上下文元数据 */
  scopeContext?: JsonObject;
  /** 对于带 series 编码的已绘制 path 图层，记录实际下沉产出的系列集合，过滤未绘出的单点系列 */
  renderedSeries?: ReadonlySet<string | number>;
}>;

/** 检查已下沉图层中的 IRPath 信息，区分是否含逐行 datum 路径并收集实际绘出的 series 键 */
const inspectRenderedPathLayer = (
  child: IRChild,
  renderedSeries: Set<string | number>,
  inheritedSeries?: string | number,
): { hasPath: boolean; hasDatumPath: boolean } => {
  if (child.type === 'path') {
    const meta = (child as { meta?: JsonObject }).meta;
    const series = typeof meta?.series === 'string' || typeof meta?.series === 'number' ? meta.series : inheritedSeries;
    if (series !== undefined) renderedSeries.add(series);
    const hasDatumPath = typeof meta?.transformedIndex === 'number' && Number.isInteger(meta.transformedIndex);
    return { hasPath: true, hasDatumPath };
  }
  if (child.type !== 'scope') return { hasPath: false, hasDatumPath: false };
  const scope = child as IRScope;
  const scopeSeries = scope.meta?.series;
  const nextSeries = typeof scopeSeries === 'string' || typeof scopeSeries === 'number' ? scopeSeries : inheritedSeries;
  let hasPath = false;
  let hasDatumPath = false;
  for (const item of scope.children) {
    const result = inspectRenderedPathLayer(item, renderedSeries, nextSeries);
    if (result.hasPath) hasPath = true;
    if (result.hasDatumPath) hasDatumPath = true;
  }
  return { hasPath, hasDatumPath };
};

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
  const node = bindPositionFields(plotSource, options.definitions?.channels);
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
    resolve: viewResolve,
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
  const markDataViews: Array<MarkDataView> = rootMarkDataViews;

  const themeResolution = resolvePlotTheme(
    effectiveTheme,
    {
      defaultPlot: node.defaultPlot,
      plotRules: node.plotRules,
    },
    options.definitions?.plotThemeDefinitions,
  );
  const resolvedTheme = resolvePlotGuideTheme(themeResolution);
  const defaultColorPaletteIndices = defaultColorPaletteIndicesOf(node.marks);
  const explicitGridAxisKeyOf = (guide: IRPlotAxisGuide): string =>
    `${guide.coordinateView ?? ''}::${guide.dimension}::${guide.id ?? ''}`;
  const explicitGridAxisKeys = new Set<string>(
    (node.guides ?? [])
      .filter(
        (guide): guide is IRPlotAxisGuide => isAxisGuide(guide) && guide.grid !== undefined && guide.grid !== false,
      )
      .map(explicitGridAxisKeyOf),
  );
  const themedGuides: Array<IRPlotGuide> = (node.guides ?? []).map(guide => {
    if (!isAxisGuide(guide)) return guide;
    return mergeAxisGuideDefaults(resolvePlotAxisGuideTheme(themeResolution, guide.dimension), guide);
  });
  const allGuides: Array<IRPlotGuide> = themedGuides;
  const allGuidesWithViewGap = withAxisGapOffsets(allGuides, viewLayout?.axisGap);

  assertFieldOrders(rootDataView.model, fieldOrderRegistry);
  const coordinateRegistry = resolveCoordinateRegistry(options.definitions?.coordinates);
  const coordinateRegistries = {
    coordinates: coordinateRegistry,
    marks: markRegistry,
    fieldOrders: fieldOrderRegistry,
    scales: scaleRegistry,
  };
  const coordinateResolveContextOf = (
    source: IRPlot,
    frameDataView: DataView,
    guides: Array<IRPlotGuide>,
    overrides: Partial<CoordinateResolveContext> = {},
  ): CoordinateResolveContext => ({
    coordinate: source.coordinate,
    channels: options.definitions?.channels,
    markPadding,
    rows: frameDataView.rows,
    model: frameDataView.model,
    width,
    height,
    fontSize: options.layout?.fontSize ?? DEFAULT_FONT_SIZE,
    margin: options.layout?.margin,
    textMeasurer: options.textMeasurer,
    provenance,
    registries: coordinateRegistries,
    legendReserve: legendReserveOf(guides.filter(isLegendGuide)),
    lowerGuide: (guide, ctx, guideProvenance) =>
      lowerGuide(guide, { ...ctx, textMeasurer: options.textMeasurer }, guideProvenance),
    lowerCustomAxis: (frame, guide, fontSize, guideProvenance) =>
      lowerCustomAxis(
        frame,
        guide,
        fontSize,
        guideProvenance,
        options.textMeasurer,
        explicitGridAxisKeys.has(explicitGridAxisKeyOf(guide)),
      ),
    resolveGuideTicks,
    sampleVisibleGuideTicks,
    ...overrides,
  });

  // 通道注册表：先注册内置定义再合并自定义定义，统一解析 mark、node 与 path 通道
  const channelRegistry = resolveChannelRegistry({
    custom: options.definitions?.channels,
    resolveLabel: options.resolveLabel,
  });
  const channelCtx: ChannelResolveContext = {
    resolveScaleMapping: (operation, context = {}) =>
      resolveAttributeMapping(operation, context, { registry: scaleRegistry }),
    node,
    rows: rootDataView.rows,
    model: rootDataView.model,
    registries: {
      channels: channelRegistry,
      marks: markRegistry,
    },
    defaultColor: categoricalColorAt(resolvedTheme.palette.series, 0),
    resolveChannelScale: (operation, values, context) =>
      resolveChannelScale(operation, values, context, { registry: scaleRegistry }),
    resolveCategoryDomain: (values, order) => resolveCategoryDomain(values, order, fieldOrderRegistry),
    resolveColorScheme,
    palette: resolvedTheme.palette,
  };

  // 按图元声明槽（markIndex）缓存通道与诊断上报器，避免复用同一 mark 对象与 rows 数组时发生跨槽串用
  const markChannelCache = new Map<number, MarkChannels>();
  let facetChannelViews: ReadonlyArray<MarkDataView> | undefined;
  const panelRowOffsetByView = new WeakMap<MarkDataView, number>();
  const markDiagnosticsCache = new Map<number, PlotWarningReporter | undefined>();
  const markDiagnosticsOf = (source: MarkDataView): PlotWarningReporter | undefined => {
    const view = facetChannelViews?.[source.markIndex] ?? source;
    if (markDiagnosticsCache.has(view.markIndex)) return markDiagnosticsCache.get(view.markIndex);
    const reporter = warningCollector.forMark(view.markIndex, view.mark, view.dataView.rows);
    markDiagnosticsCache.set(view.markIndex, reporter);
    return reporter;
  };
  const resolveCachedMarkChannels = (source: MarkDataView): MarkChannels => {
    const view = facetChannelViews?.[source.markIndex] ?? source;
    const cached = markChannelCache.get(view.markIndex);
    if (cached !== undefined) return cached;

    const defaultColor = categoricalColorAt(
      resolvedTheme.palette.series,
      defaultColorPaletteIndices[view.markIndex] ?? view.markIndex,
    );
    const resolved = resolveMarkChannels(view.mark, {
      ...channelCtx,
      rows: view.dataView.rows,
      model: view.dataView.model,
      defaultColor,
      diagnostics: markDiagnosticsOf(view),
    });
    markChannelCache.set(view.markIndex, resolved);
    return resolved;
  };

  const hasPlacementMark = node.marks.some(mark => {
    const operationResolution = resolveMarkOperation(mark, { registry: markRegistry });
    return (
      operationResolution.operation.properties !== undefined &&
      'placement' in operationResolution.operation.properties &&
      operationResolution.operation.properties.placement !== undefined
    );
  });

  const markPadding =
    node.scales.some(scale => markDomainPaddingOf(scale) !== undefined) ||
    node.marks.some(mark =>
      mark.type === 'point'
        ? mark.properties?.autoPadding !== false
        : mark.properties !== undefined &&
          'autoPadding' in mark.properties &&
          mark.properties.autoPadding !== false &&
          mark.properties.autoPadding !== undefined,
    )
      ? createMarkPaddingContext(
          channelCtx,
          (view, frame) =>
            resolveMarkPlacement(resolveMarkOperation(view.mark, { registry: markRegistry }), view.dataView.rows, {
              frame,
              channels: resolveCachedMarkChannels(view),
              dimensions: { width, height },
              registry: positionAdjustmentRegistry,
            }),
          view => resolveCachedMarkChannels(view),
        )
      : undefined;

  const scopedFramesContext = {
    buildCoordinateContext: coordinateResolveContextOf,
    coordinateRegistry,
    node,
    dataView: rootDataView,
    width,
    height,
    options,
    markDataViews,
    viewLayout,
    viewResolve,
    viewFacets,
    viewScaffolds,
    viewPolicyContext,
    coordinateScopes,
    allGuides,
    allGuidesWithViewGap,
    provenance,
  };

  const calculateScopedPlacementRanges = (
    frames: ReadonlyMap<string, CoordinateFrame>,
    boundaryRangesByScope: ScopedPlacementRanges,
  ): Map<string, Partial<Record<DimensionRole, readonly [number, number]>>> => {
    const rangesByScope = new Map<string, Partial<Record<DimensionRole, readonly [number, number]>>>();

    for (const view of markDataViews) {
      const { dataView, mark } = view;
      const scopeId = coordinateScopeIdOf(mark, coordinateScopes.defaultScope);
      const frame = frames.get(scopeId);
      if (frame === undefined) continue;

      const operationResolution = resolveMarkOperation(mark, { registry: markRegistry });
      if (
        !operationResolution.operation.properties ||
        !('placement' in operationResolution.operation.properties) ||
        operationResolution.operation.properties.placement === undefined
      )
        continue;
      const markChannels = resolveCachedMarkChannels(view);
      const markRanges = calculateMarkPlacementRangeOverrides(
        operationResolution,
        dataView.rows,
        { frame, channels: markChannels, dimensions: { width, height }, registry: positionAdjustmentRegistry },
        {
          boundaryRanges: boundaryRangesByScope.get(scopeId),
          protectedRoles: frame.roles.filter(role => markPadding?.protects(frame.roleScales?.[role], mark)),
        },
      );
      if (markRanges === undefined) continue;

      const scopeRanges = rangesByScope.get(scopeId) ?? {};
      const coordinateScope = coordinateScopes.scopes.find(scope => scope.id === scopeId);

      for (const [role, candidateRange] of Object.entries(markRanges)) {
        if (candidateRange === undefined) continue;
        if (coordinateScope !== undefined) {
          assertPlacementRangeCompatible(
            node,
            coordinateScope.coordinate,
            role,
            { candidateRange, boundaryRange: boundaryRangesByScope.get(scopeId)?.[role] },
            { coordinateRegistry, scaleRegistry, channels: options.definitions?.channels },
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

  const facets = viewFacets;
  const arrangementLayoutOf = (arrangement: CoordinateArrangement | undefined): ViewLayout | undefined =>
    mergeArrangementLayout(viewLayout, arrangement);
  const arrangementResolveOf = (arrangement: CoordinateArrangement | undefined): ViewResolve | undefined =>
    mergeArrangementPolicy(viewResolve, arrangement);

  // Plot 级 datum ID 登记器：同时配置 datumIdField 与 plotId 时创建并在所有图元间共享，
  // 若两个携带数据的图元生成相同的 `<plotId>.datum.<value>` 则立即报错
  const registerDatumId: DatumIdRegistrar | undefined =
    provenance && provenance.datumIdField !== undefined && provenance.plotId !== undefined
      ? createDatumIdRegistrar(provenance.datumIdField, provenance.plotId)
      : undefined;
  // 按当前视图的数据与 frame 下沉 mark；根与分面分别提供各自的身份与引用表
  const lowerMarkLayer = (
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
    const operationResolution = resolveMarkOperation(mark, { registry: markRegistry });
    const markChannels = resolveCachedMarkChannels(view);
    const positions = resolveMarkPlacement(operationResolution, dataView.rows, {
      frame,
      channels: markChannels,
      dimensions,
      registry: positionAdjustmentRegistry,
    });
    const layer = lowerMark(
      operationResolution,
      resolveMarkInstances(operationResolution, dataView.rows),
      frame,
      markChannels,
      {
        markIndex,
        plotId: node.id,
        ...(provenance !== undefined ? { provenance: { context: provenance, markIndex, registerDatumId } } : {}),
        anchors,
        targets,
        ...(positions !== undefined ? { positions } : {}),
        diagnostics: markDiagnosticsOf(view),
        rowIndexOffset: panelRowOffsetByView.get(view) ?? 0,
      },
    );
    if (layer === null) return null;

    const scopedLayer = scopeContext === undefined ? layer : withScopeContext(layer, scopeContext);
    return withLayerZIndex(scopedLayer, mark.zIndex ?? PlotLayerZIndex.Mark);
  };

  const anchorRegistry = createAnchorRegistry({ plotId: node.id, generators: options.anchorIdGenerators });

  const legendGuides = allGuides.filter(isLegendGuide);
  const guideMasterColor = resolvedTheme.typography.textColor ?? 'currentColor';
  const lowerRootLegends = (area: BoundsRect, views: Array<MarkDataView>): Array<IRScope> => {
    if (legendGuides.length === 0) return [];
    return buildLegendLayers(
      node,
      collectChannelDescriptors(node, channelCtx, views, view => resolveCachedMarkChannels(view)),
      legendGuides,
      {
        fontSize: options.layout?.fontSize ?? DEFAULT_FONT_SIZE,
        bands: reserveLegendBands(legendGuides, width, height, area),
        channelRegistry,
        scaleRegistry,
        resolvedTheme,
      },
    ).map(layer => withGuideMasterColor(layer, guideMasterColor));
  };

  if (facets.length > 0) {
    const frameByScope = new Map<string, CoordinateFrame>();
    const structuralScopes: Array<PlotStructuralScope> = [];
    const dataArtifact: PlotDataArtifact = {
      rootDataView,
      rootMarkDataViews,
      rootLineage: rootTransformResult.lineage,
      viewResolution,
      markDataViews,
      frameByCoordinateScopeId: frameByScope,
      structuralScopes,
    };
    if (!coordinateScopes.scopes.some(scope => scope.id === coordinateScopes.defaultScope)) {
      throw new RetikzPlotError(`plot: default coordinate view "${coordinateScopes.defaultScope}" is not registered`);
    }

    const templateOf = (facet: FacetGrid) => {
      const scope = coordinateScopes.scopes.find(item => item.id === facet.view);
      if (!scope) throw new RetikzPlotError(`plot: unknown facet view "${facet.view}"`);
      return scope;
    };
    const matchesFacet = (item: { coordinateView?: string }, facet: FacetGrid) => doesItemMatchFacet(item, facet);
    const usedFacetScopeIds = new Set(coordinateScopes.scopes.map(scope => scope.id));
    const panels = facets.flatMap(facet => resolveFacetPanels(facet, rootDataView.rows, usedFacetScopeIds));
    if (preparedData !== undefined) {
      assertPreparedPlotDataMatchesScopes(node, preparedData, panels, registries.marks);
    }

    const panelMarkResults = panels.map((panel, panelIndex) => {
      const panelDataView = createDataView(panel.rows, rootDataView.model);
      return {
        panelDataView,
        markResults: node.marks.map((mark, markIndex) =>
          matchesFacet(mark, panel.facet)
            ? executeMarkTransform(mark, markIndex, panelDataView, preparedData?.panels[panelIndex]?.[markIndex])
            : undefined,
        ),
      };
    });
    const sharedFacetMarkDataViews: Array<MarkDataView> = node.marks.map((mark, markIndex) => {
      let rowOffset = 0;
      const scopedDataViews: Array<DataView> = [];
      for (const [index, result] of panelMarkResults.entries()) {
        if (!matchesFacet(mark, panels[index].facet)) continue;
        const markResult = result.markResults[markIndex];
        if (markResult === undefined) continue;
        const markView = markResult.markDataView;
        panelRowOffsetByView.set(markView, rowOffset);
        rowOffset += markView.dataView.rows.length;
        scopedDataViews.push(markView.dataView);
      }
      const model = scopedDataViews[0]?.model ?? resolveMarkOutputModel(mark, rootDataView.model, registries);

      return {
        markIndex,
        mark,
        dataView: createDataView(
          scopedDataViews.flatMap(dataView => dataView.rows),
          model,
        ),
      };
    });

    const sharedViewsByFacet = new Map(
      facets.map(facet => [facet, sharedFacetMarkDataViews.filter(view => matchesFacet(view.mark, facet))]),
    );
    facetChannelViews = sharedFacetMarkDataViews;
    dataArtifact.markDataViews = sharedFacetMarkDataViews;
    if (lineageOptions !== undefined) {
      dataArtifact.markLineages = node.marks.map((_mark, markIndex) => ({
        events: panelMarkResults.flatMap(panelResult => panelResult.markResults[markIndex]?.lineage?.events ?? []),
      }));
    }

    const maxColumnIndex = panels.reduce((max, panel) => Math.max(max, panel.columnIndex), 0);
    const maxRowIndex = panels.reduce((max, panel) => Math.max(max, panel.rowIndex), 0);
    const facetLayout = arrangementLayoutOf(facets[0]);
    const panelGap = facetLayout?.panelGap ?? 0;
    const facetLabelsEnabled = facets.some(
      facet => isFacetHeaderVisible(facet, 'row') || isFacetHeaderVisible(facet, 'column'),
    );
    const rowFacetLevelCount = facetLabelsEnabled
      ? Math.max(
          0,
          ...facets.map(facet => (isFacetHeaderVisible(facet, 'row') ? facetDimensionsOf(facet.row).length : 0)),
        )
      : 0;
    const columnFacetLevelCount = facetLabelsEnabled
      ? Math.max(
          0,
          ...facets.map(facet => (isFacetHeaderVisible(facet, 'column') ? facetDimensionsOf(facet.column).length : 0)),
        )
      : 0;

    const facetLabelBandSize =
      facetLabelsEnabled && (rowFacetLevelCount > 0 || columnFacetLevelCount > 0)
        ? Math.max((options.layout?.fontSize ?? DEFAULT_FONT_SIZE) + 10, 22)
        : 0;
    const facetLabelGap = facetLabelsEnabled ? (facetLayout?.labelGap ?? facetLabelBandSize) : 0;
    const rowLabelGap = rowFacetLevelCount > 0 ? facetLabelGap : 0;
    const columnLabelGap = columnFacetLevelCount > 0 ? facetLabelGap : 0;
    const rowLabelWidth = rowFacetLevelCount * facetLabelBandSize + rowLabelGap;
    const columnLabelHeight = columnFacetLevelCount * facetLabelBandSize + columnLabelGap;

    const reserve = legendReserveOf(legendGuides);
    const facetArea = {
      x: reserve.left ?? 0,
      y: reserve.top ?? 0,
      width: width - (reserve.left ?? 0) - (reserve.right ?? 0),
      height: height - (reserve.top ?? 0) - (reserve.bottom ?? 0),
    };
    const panelGridWidth = facetArea.width - rowLabelWidth;
    const panelGridHeight = facetArea.height - columnLabelHeight;
    const columnCount = maxColumnIndex + 1;
    const rowCount = maxRowIndex + 1;
    const panelWidth = (panelGridWidth - Math.max(0, columnCount - 1) * panelGap) / columnCount;
    const panelHeight = (panelGridHeight - Math.max(0, rowCount - 1) * panelGap) / rowCount;
    if (panelWidth <= 0 || panelHeight <= 0) {
      throw new RetikzPlotError(
        `plot: panelGap ${panelGap} leaves no room for ${columnCount}x${rowCount} facet panels`,
      );
    }

    const panelStrideX = panelWidth + panelGap;
    const panelStrideY = panelHeight + panelGap;

    const buildFacetLabelScope = (
      facet: FacetGrid,
      dimension: FacetLabelDimension,
      level: number,
      { startIndex, span, value }: { startIndex: number; span: number; value: FacetScalar },
      rect: BoundsRect,
    ): IRScope => {
      const localStyle = facetHeaderLabelStyleOf(facet, dimension);
      const style = {
        ...resolvedTheme.typography,
        ...localStyle,
        ...(resolvedTheme.typography.font !== undefined || localStyle?.font !== undefined
          ? { font: { ...(resolvedTheme.typography.font ?? {}), ...(localStyle?.font ?? {}) } }
          : {}),
      };
      const { textAlign, lineHeight, textWrap, textOverflow, maxTextWidth: authoredMaxTextWidth, ...nodeStyle } = style;
      const rotate = facetHeaderLabelRotateOf(facet, dimension);
      const maxTextWidth = authoredMaxTextWidth ?? Math.max(1, ((rotate ?? 0) === 0 ? rect.width : rect.height) - 8);
      const position: Position = [rect.x + rect.width / 2, rect.y + rect.height / 2];

      return {
        type: 'scope',
        zIndex: PlotLayerZIndex.FacetLabel,
        meta: {
          source: 'plot',
          layer: 'facetLabel',
          facet: facet.id,
          dimension,
          level,
          value,
          startIndex,
          span,
        },
        children: [
          {
            type: 'node',
            position,
            text: facetLabelTextOf(facet, dimension, level, value),
            style: nodeStyle,
            ...(rotate !== undefined ? { rotate } : {}),
            layout: {
              ...(textAlign === undefined ? {} : { textAlign }),
              ...(textWrap === undefined ? {} : { textWrap }),
              ...(textOverflow === undefined ? {} : { textOverflow }),
              ...(lineHeight === undefined ? {} : { lineHeight }),
              maxTextWidth,
            },
          },
        ],

        defaults: {
          style: { color: resolvedTheme.typography.textColor ?? 'currentColor' },
          node: {
            style: { fill: 'none', stroke: 'none' },
            layout: { padding: 0 },
          },
        },
      };
    };

    const facetLabelScopes: Array<IRScope> = facetLabelsEnabled
      ? facets.flatMap(facet => {
          const facetPanels = panels.filter(panel => panel.facet.id === facet.id);
          const rowLevels = isFacetHeaderVisible(facet, 'row') ? facetDimensionsOf(facet.row).length : 0;
          const columnLevels = isFacetHeaderVisible(facet, 'column') ? facetDimensionsOf(facet.column).length : 0;
          const labels: Array<IRScope> = [];

          for (let level = columnLevels - 1; level >= 0; level -= 1) {
            const bandIndex = columnLevels - 1 - level;

            for (const group of buildFacetLabelGroups(facetPanels, 'column', level)) {
              const rect: BoundsRect = {
                x: facetArea.x + rowLabelWidth + group.startIndex * panelStrideX,
                y: facetArea.y + panelGridHeight + columnLabelGap + bandIndex * facetLabelBandSize,
                width: group.span * panelWidth + Math.max(0, group.span - 1) * panelGap,
                height: facetLabelBandSize,
              };
              labels.push(buildFacetLabelScope(facet, 'column', level, group, rect));
            }
          }

          for (let level = rowLevels - 1; level >= 0; level -= 1) {
            const bandIndex = rowFacetLevelCount - rowLevels + level;

            for (const group of buildFacetLabelGroups(facetPanels, 'row', level)) {
              const rect: BoundsRect = {
                x: facetArea.x + bandIndex * facetLabelBandSize,
                y: facetArea.y + group.startIndex * panelStrideY,
                width: facetLabelBandSize,
                height: group.span * panelHeight + Math.max(0, group.span - 1) * panelGap,
              };
              labels.push(buildFacetLabelScope(facet, 'row', level, group, rect));
            }
          }

          return labels;
        })
      : [];
    const facetGuides = withAxisGapOffsets(
      allGuides.filter(guide => isAxisGuide(guide) && facets.some(facet => matchesFacet(guide, facet))),
      facetLayout?.axisGap,
    );

    const keepOuterSharedAxisForPanel = (guide: IRPlotGuide, panel: FacetPanel): boolean => {
      const resolve = arrangementResolveOf(panel.facet);
      if (!isAxisGuide(guide)) return true;
      if (!matchesFacet(guide, panel.facet)) return false;

      const policy = viewAxisPolicyOf(resolve, { hasFacets: true, hasScaffolds: false }, guide.dimension);
      if (policy === 'none') return false;
      if (policy !== 'outerShared') {
        return true;
      }

      const sharing = resolve?.scale?.[guide.dimension] ?? 'shared';
      if (sharing === 'independent') return true;
      switch (guide.dimension) {
        case 'x':
          return panel.rowIndex === maxRowIndex;
        case 'y':
          return panel.columnIndex === 0;
        default:
          return panel.rowIndex === 0 && panel.columnIndex === 0;
      }
    };

    const axisConsumesFacetPanelLayout = (guide: IRPlotGuide, panel: FacetPanel): boolean => {
      if (!isAxisGuide(guide)) return true;

      const resolve = arrangementResolveOf(panel.facet);
      const policy = viewAxisPolicyOf(resolve, { hasFacets: true, hasScaffolds: false }, guide.dimension);
      if (policy !== 'outerShared') return true;

      const sharing = resolve?.scale?.[guide.dimension] ?? 'shared';
      return sharing === 'independent' ? true : guide.dimension !== 'x';
    };

    const selectorMatchesFacetPanel = (selector: GridTargetSelector, panel: FacetPanel): boolean => {
      if (selector.view !== undefined) {
        const views = Array.isArray(selector.view) ? selector.view : [selector.view];
        if (views.includes(panel.id)) return true;
      }

      if (selector.facet === undefined) return false;

      const facetMatches = selector.facet.arrangement === undefined || selector.facet.arrangement === panel.facet.id;
      const rowMatches = doesFacetValueMatch(panel.row, selector.facet.row);
      const columnMatches = doesFacetValueMatch(panel.column, selector.facet.column);

      return facetMatches && rowMatches && columnMatches;
    };

    const axisGridTargetsFacetPanel = (guide: IRPlotAxisGuide, panel: FacetPanel): boolean => {
      if (!matchesFacet(guide, panel.facet)) return false;
      const applyTo = axisGridApplyToOf(guide, arrangementResolveOf(panel.facet), {
        hasFacets: true,
        hasScaffolds: false,
      });
      if (applyTo === null) return false;
      if (applyTo === AxisGridApplyTo.None) return false;
      if (applyTo === AxisGridApplyTo.Local || applyTo === AxisGridApplyTo.All) return true;

      const selector = axisGridSelectorOf(guide);

      return selector !== undefined && selectorMatchesFacetPanel(selector, panel);
    };

    const facetAxisGuidesForPanel = (panel: FacetPanel): Array<IRPlotGuide> =>
      withoutAxisGrid(facetGuides.filter(guide => keepOuterSharedAxisForPanel(guide, panel)));
    const facetFrameGuidesForPanel = (panel: FacetPanel): Array<IRPlotGuide> =>
      withoutAxisGrid(
        facetGuides.filter(
          guide => keepOuterSharedAxisForPanel(guide, panel) && axisConsumesFacetPanelLayout(guide, panel),
        ),
      );
    const facetGridGuidesForPanel = (panel: FacetPanel): Array<IRPlotAxisGuide> =>
      facetGuides.flatMap(guide =>
        isAxisGuide(guide) && axisGridTargetsFacetPanel(guide, panel) ? [withEnabledAxisGrid(guide, undefined)] : [],
      );

    for (const guide of facetGuides) {
      if (!isAxisGuide(guide)) continue;

      const hasSelectedTarget = panels.some(
        panel =>
          matchesFacet(guide, panel.facet) &&
          axisGridApplyToOf(guide, arrangementResolveOf(panel.facet), {
            hasFacets: true,
            hasScaffolds: false,
          }) === AxisGridApplyTo.Selected,
      );
      if (!hasSelectedTarget) continue;

      const count = panels.filter(panel => axisGridTargetsFacetPanel(guide, panel)).length;
      if (count === 0) {
        throw new RetikzPlotError(
          `plot: axis grid selector for dimension "${guide.dimension}" matches no target facet panel`,
        );
      }
    }

    const resolveFacetFrameWithPlacement = (
      panel: FacetPanel,
      panelNode: IRPlot,
      {
        panelDataView,
        panelMarkDataViews,
        panelFrameGuides,
        panelLayout,
        roleMarkDataViews,
      }: {
        panelDataView: DataView;
        panelMarkDataViews: Array<MarkDataView>;
        panelFrameGuides: Array<IRPlotGuide>;
        panelLayout: ViewLayout | undefined;
        roleMarkDataViews: Record<string, Array<MarkDataView>>;
      },
    ): {
      resolution: CoordinateFrameResolution;
      roleRangeOverrides: Partial<Record<DimensionRole, readonly [number, number]>> | undefined;
    } => {
      const frameContext = (roleRangeOverrides?: Partial<Record<DimensionRole, readonly [number, number]>>) =>
        coordinateResolveContextOf(panelNode, panelDataView, panelFrameGuides, {
          width: panelWidth,
          height: panelHeight,
          legendReserve: {},
          margin: mergeViewMargin(panelLayout?.padding, options.layout?.margin),
          labelGap: panelLayout?.labelGap,
          markDataViews: sharedViewsByFacet.get(panel.facet),
          domainPaddingScope: panel.id,
          paddingMarkDataViews: panelMarkDataViews,
          roleMarkDataViews,
          ...(roleRangeOverrides === undefined ? {} : { roleRangeOverrides, guideRoleRangeOverrides: {} }),
        });
      let resolution = resolveCoordinateFrame(panelNode, frameContext());
      if (!hasPlacementMark) return { resolution, roleRangeOverrides: undefined };

      const panelScaleByName = new Map(panelNode.scales.map(scale => [scale.name, scale] as const));
      const panelScaleNames =
        panelNode.coordinate === undefined
          ? undefined
          : readCoordinateScaleNames(
              requireCoordinateDefinition(panelNode.coordinate, coordinateRegistry),
              panelNode.coordinate,
            );
      const boundaryRanges = Object.fromEntries(
        resolution.frame.roles.flatMap(role => {
          const range = resolution.frame.roleScales?.[role]?.range();
          return range === undefined ? [] : [[role, range]];
        }),
      ) as Partial<Record<DimensionRole, readonly [number, number]>>;
      let currentRanges: ScopedPlacementRanges = new Map();
      let finalRoleRangeOverrides: Partial<Record<DimensionRole, readonly [number, number]>> | undefined;
      let didConverge = false;

      for (let pass = 0; pass < 12; pass += 1) {
        const nextByRole: Partial<Record<DimensionRole, readonly [number, number]>> = {};

        for (const view of panelMarkDataViews) {
          const { dataView, mark } = view;
          const operationResolution = resolveMarkOperation(mark, { registry: markRegistry });
          if (
            !operationResolution.operation.properties ||
            !('placement' in operationResolution.operation.properties) ||
            operationResolution.operation.properties.placement === undefined
          )
            continue;
          const markChannels = resolveCachedMarkChannels(view);
          const markRanges = calculateMarkPlacementRangeOverrides(
            operationResolution,
            dataView.rows,
            {
              frame: resolution.frame,
              channels: markChannels,
              dimensions: { width: panelWidth, height: panelHeight },
              registry: positionAdjustmentRegistry,
            },
            {
              boundaryRanges,
              protectedRoles: resolution.frame.roles.filter(role =>
                markPadding?.protects(resolution.frame.roleScales?.[role], mark),
              ),
            },
          );
          if (markRanges === undefined) continue;

          for (const [role, candidateRange] of Object.entries(markRanges)) {
            if (candidateRange === undefined) continue;
            if (panelNode.coordinate !== undefined) {
              assertPlacementRangeCompatible(
                panelNode,
                panelNode.coordinate,
                role,
                { candidateRange, boundaryRange: boundaryRanges[role] },
                { coordinateRegistry, scaleRegistry, channels: options.definitions?.channels },
              );
            }

            const currentRange = nextByRole[role];
            nextByRole[role] =
              currentRange === undefined
                ? candidateRange
                : intersectContainmentRanges(currentRange, candidateRange, role, panel.id);
          }
        }

        const nextRanges: ScopedPlacementRanges =
          Object.keys(nextByRole).length === 0 ? new Map() : new Map([[panel.id, nextByRole]]);
        if (arePlacementRangesEqual(currentRanges, nextRanges)) {
          didConverge = true;
          break;
        }

        currentRanges = nextRanges;
        finalRoleRangeOverrides = logicalRoleRangesOf(nextByRole, panelScaleNames, panelScaleByName);
        resolution = resolveCoordinateFrame(panelNode, frameContext(finalRoleRangeOverrides));
      }

      if (!didConverge) {
        throw new RetikzPlotError(
          `plot: position adjustment containment did not converge for facet panel "${panel.id}"`,
        );
      }

      return { resolution, roleRangeOverrides: finalRoleRangeOverrides };
    };

    const resolvePanelFrames = () =>
      panels.map((panel, panelIndex) => {
        const panelAxisGuides = facetAxisGuidesForPanel(panel);
        const panelFrameGuides = facetFrameGuidesForPanel(panel);
        const panelResult = panelMarkResults[panelIndex];
        const panelDataView = panelResult.panelDataView;
        const panelMarkDataViews = panelResult.markResults
          .flatMap(markResult => (markResult === undefined ? [] : [markResult.markDataView]))
          .filter(view => matchesFacet(view.mark, panel.facet));
        const roleMarkDataViews: Record<string, Array<MarkDataView>> = {};

        for (const [role, sharing] of Object.entries(arrangementResolveOf(panel.facet)?.scale ?? {})) {
          if (sharing === 'independent') roleMarkDataViews[role] = panelMarkDataViews;
        }

        const panelNode: IRPlot = {
          ...node,
          coordinate: panel.facet.coordinate ?? templateOf(panel.facet).coordinate,
          view: undefined,
          marks: panelMarkDataViews.map(view => view.mark),
          guides: panelFrameGuides,
        };
        const panelLayout = arrangementLayoutOf(panel.facet);
        const { resolution: frameResolution, roleRangeOverrides } = resolveFacetFrameWithPlacement(panel, panelNode, {
          panelDataView,
          panelMarkDataViews,
          panelFrameGuides,
          panelLayout,
          roleMarkDataViews,
        });

        return {
          panel,
          panelAxisGuides,
          panelFrameGuides,
          panelDataView,
          panelMarkDataViews,
          roleMarkDataViews,
          panelNode,
          panelLayout,
          frameResolution,
          roleRangeOverrides,
        };
      });

    let preparedPanels = warningCollector.runMuted(() => resolvePanelFrames());
    if (markPadding !== undefined) {
      let stable = false;

      for (let pass = 0; pass < 12; pass += 1) {
        if (markPadding.finishLayout()) {
          stable = true;
          break;
        }
        markPadding.beginLayout();
        preparedPanels = warningCollector.runMuted(() => resolvePanelFrames());
      }

      if (!stable) throw new RetikzPlotError('mark domainPadding facet layout did not converge');
    }

    const panelScopes: Array<IRScope> = preparedPanels.map(
      ({
        panel,
        panelAxisGuides,
        panelFrameGuides,
        panelDataView,
        panelMarkDataViews,
        roleMarkDataViews,
        panelNode,
        panelLayout,
        frameResolution,
        roleRangeOverrides,
      }) => {
        frameByScope.set(panel.id, frameResolution.frame);
        const placementOverrides =
          roleRangeOverrides === undefined ? {} : { roleRangeOverrides, guideRoleRangeOverrides: {} };
        const axisResolution =
          panelAxisGuides.length === panelFrameGuides.length
            ? frameResolution
            : resolveCoordinateFrame(
                { ...panelNode, guides: panelAxisGuides },
                coordinateResolveContextOf({ ...panelNode, guides: panelAxisGuides }, panelDataView, panelAxisGuides, {
                  width: panelWidth,
                  height: panelHeight,
                  margin: mergeViewMargin(panelLayout?.padding, options.layout?.margin),
                  labelGap: panelLayout?.labelGap,
                  plotAreaOverride: frameResolution.plotArea,
                  markDataViews: sharedViewsByFacet.get(panel.facet),
                  domainPaddingScope: panel.id,
                  paddingMarkDataViews: panelMarkDataViews,
                  roleMarkDataViews,
                  ...placementOverrides,
                }),
              );

        const panelGridGuides = facetGridGuidesForPanel(panel);
        const directGridLayers =
          panelGridGuides.length > 0
            ? lowerFrameGridLayers({
                frame: frameResolution.frame,
                gridGuides: panelGridGuides,
                provenance,
                hasPlacementOverride: hasPlacementMark,
                marks: panelNode.marks,
              })
            : [];
        const panelGridLayers =
          directGridLayers ??
          resolveCoordinateFrame(
            { ...panelNode, guides: panelGridGuides },
            coordinateResolveContextOf({ ...panelNode, guides: panelGridGuides }, panelDataView, panelGridGuides, {
              width: panelWidth,
              height: panelHeight,
              margin: mergeViewMargin(panelLayout?.padding, options.layout?.margin),
              labelGap: panelLayout?.labelGap,
              plotAreaOverride: frameResolution.plotArea,
              markDataViews: sharedViewsByFacet.get(panel.facet),
              domainPaddingScope: panel.id,
              paddingMarkDataViews: panelMarkDataViews,
              roleMarkDataViews,
              ...placementOverrides,
            }),
          ).gridLayers;

        const facetContext: JsonObject = { id: panel.facet.id };
        if (panel.row !== undefined) facetContext.row = panel.row;
        if (panel.column !== undefined) facetContext.column = panel.column;
        const panelContext: JsonObject = { coordinateView: panel.id, facet: facetContext };

        const backgroundNode = plotBackgroundNode(
          frameResolution.plotArea,
          frameResolution.frame,
          resolvedTheme.plotArea?.fill,
          resolvedTheme.typography.textColor ?? 'currentColor',
        );
        const borderNode = plotAreaBorderNode(
          frameResolution.plotArea,
          frameResolution.frame,
          resolvedTheme.plotArea?.border,
          resolvedTheme.typography.textColor ?? 'currentColor',
        );

        const translateX = facetArea.x + rowLabelWidth + panel.columnIndex * panelStrideX;
        const translateY = facetArea.y + panel.rowIndex * panelStrideY;
        const panelAnchors = createAnchorRegistry({ plotId: node.id, generators: options.anchorIdGenerators });
        const panelTargets = resolveMarkTargets(panelNode.marks, node.marks);
        const markLayers: Array<IRChild> = [];
        for (const view of panelMarkDataViews) {
          const layer = lowerMarkLayer(
            view,
            frameResolution.frame,
            { width: panelWidth, height: panelHeight },
            { anchors: panelAnchors, targets: panelTargets, scopeContext: panelContext },
          );
          if (layer === null) continue;
          markLayers.push(layer);
          if (view.mark.type === 'path') {
            const renderedSeries = new Set<string | number>();
            const inspection = inspectRenderedPathLayer(layer, renderedSeries);
            if (!inspection.hasPath || inspection.hasDatumPath) continue;
            structuralScopes.push({
              markDataView: view,
              frame: frameResolution.frame,
              offset: [translateX, translateY],
              scopeContext: panelContext,
              ...(provenance !== undefined && view.mark.encodings.series !== undefined ? { renderedSeries } : {}),
            });
          } else {
            structuralScopes.push({
              markDataView: view,
              frame: frameResolution.frame,
              offset: [translateX, translateY],
              scopeContext: panelContext,
            });
          }
        }

        const meta: JsonObject = { source: 'plot', layer: 'facetPanel', facet: panel.facet.id };
        if (panel.row !== undefined) meta.row = panel.row;
        if (panel.column !== undefined) meta.column = panel.column;

        const base: IRScope = {
          type: 'scope',
          id: panel.id,
          localNamespace: true,
          meta,
          children: [
            ...(backgroundNode ? [backgroundNode] : []),
            ...panelGridLayers.map(layer =>
              withGuideMasterColor(
                withFacetGuideContext(layer, panelContext, node.id, panel.id),
                resolvedTheme.typography.textColor ?? 'currentColor',
              ),
            ),
            ...markLayers,
            ...(borderNode ? [borderNode] : []),
            ...axisResolution.axisLayers.map(layer =>
              withGuideMasterColor(
                withFacetGuideContext(layer, panelContext, node.id, panel.id),
                resolvedTheme.typography.textColor ?? 'currentColor',
              ),
            ),
          ],
        };

        if (translateX === 0 && translateY === 0) return base;

        return {
          ...base,
          transforms: [
            {
              kind: 'translate',
              x: translateX,
              y: translateY,
            },
          ],
        };
      },
    );

    const children: Array<IRChild> = [
      ...panelScopes,
      ...facetLabelScopes,
      ...lowerRootLegends(
        facetArea,
        sharedFacetMarkDataViews.filter(view => facets.some(facet => matchesFacet(view.mark, facet))),
      ),
    ];
    if (node.id === undefined) {
      const base: IRScope = { type: 'scope', localNamespace: true, children };
      const child = provenance ? { ...base, meta: rootMeta(provenance.dataReference) } : base;
      return finalizeLowerResult(child, dataArtifact);
    }

    const inner: IRScope = { type: 'scope', localNamespace: true, children };
    const innerContent: IRScope = provenance ? { ...inner, meta: rootMeta(provenance.dataReference) } : inner;
    const facetContentWidth = rowLabelWidth + maxColumnIndex * panelStrideX + panelWidth;
    const facetContentHeight = maxRowIndex * panelStrideY + panelHeight + columnLabelHeight;
    const plotAreaCarrier: IRNode = {
      type: 'node',
      id: `${node.id}.plotArea`,
      position: [facetArea.x + facetContentWidth / 2, facetArea.y + facetContentHeight / 2],
      shape: 'rectangle',
      style: { opacity: 0 },
      layout: { minimumSize: { width: facetContentWidth, height: facetContentHeight }, padding: 0 },
    };

    return finalizeLowerResult({ type: 'scope', id: node.id, children: [innerContent, plotAreaCarrier] }, dataArtifact);
  }

  let scopedFramesResolution = warningCollector.runMuted(() => resolveScopedFrames(scopedFramesContext));
  if (markPadding !== undefined) {
    const boundaryRangesByScope = hasPlacementMark ? frameRoleRangesOf(scopedFramesResolution.frameByScope) : new Map();
    let placementRangesByScope: ScopedPlacementRanges = new Map();
    let stable = false;

    for (let pass = 0; pass < 12; pass += 1) {
      const paddingStable = markPadding.finishLayout();
      const nextRanges = hasPlacementMark
        ? warningCollector.runMuted(() =>
            calculateScopedPlacementRanges(scopedFramesResolution.frameByScope, boundaryRangesByScope),
          )
        : new Map();
      const placementStable = arePlacementRangesEqual(placementRangesByScope, nextRanges);
      if (paddingStable && placementStable) {
        stable = true;
        break;
      }

      placementRangesByScope = nextRanges;
      markPadding.beginLayout();
      scopedFramesResolution = warningCollector.runMuted(() =>
        resolveScopedFrames({
          ...scopedFramesContext,
          placementRoleRangeOverridesByScope: placementRangesByScope,
        }),
      );
    }

    if (!stable) throw new RetikzPlotError('mark domainPadding shared layout did not converge');
  } else if (hasPlacementMark) {
    const boundaryRangesByScope = frameRoleRangesOf(scopedFramesResolution.frameByScope);
    let placementRangesByScope: ScopedPlacementRanges = new Map();
    let didPlacementConverge = false;

    for (let pass = 0; pass < 12; pass += 1) {
      const nextRanges = warningCollector.runMuted(() =>
        calculateScopedPlacementRanges(scopedFramesResolution.frameByScope, boundaryRangesByScope),
      );
      if (arePlacementRangesEqual(placementRangesByScope, nextRanges)) {
        didPlacementConverge = true;
        break;
      }

      placementRangesByScope = nextRanges;
      scopedFramesResolution = warningCollector.runMuted(() =>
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

  const { scopeById, scopeContextOf, frameByScope, gridLayers, axisLayers, plotArea } = scopedFramesResolution;
  const structuralScopes: Array<PlotStructuralScope> = [];
  const dataArtifact: PlotDataArtifact = {
    rootDataView,
    rootMarkDataViews,
    rootLineage: rootTransformResult.lineage,
    ...(lineageOptions !== undefined
      ? { markLineages: rootMarkResults.map(result => result.lineage ?? { events: [] }) }
      : {}),
    viewResolution,
    markDataViews,
    frameByCoordinateScopeId: frameByScope,
    structuralScopes,
  };

  // 每个 mark 下沉成一个图层 Scope（样式上提到 nodeDefault/pathDefault）；空图层（无可绘制点）丢弃
  // provenance 开 → 传 markProvenance（plotId / markIndex / datum 开关 + 共享 registerDatumId），各层 / datum 绑 id + 来源 meta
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
  const markLayerEntries = markDataViews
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
      if (mark.type === 'path') {
        const renderedSeries = new Set<string | number>();
        const inspection = inspectRenderedPathLayer(semanticLayer, renderedSeries);
        if (inspection.hasPath && !inspection.hasDatumPath) {
          structuralScopes.push({
            markDataView: view,
            frame,
            offset: [0, 0],
            ...(scopeContext === undefined ? {} : { scopeContext }),
            ...(provenance !== undefined && mark.encodings.series !== undefined ? { renderedSeries } : {}),
          });
        }
      } else {
        structuralScopes.push({
          markDataView: view,
          frame,
          offset: [0, 0],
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

  // z-order：所有网格层 → marks → 所有轴层 → legend
  const defaultFrame = frameByScope.get(coordinateScopes.defaultScope);
  const backgroundNode = plotBackgroundNode(plotArea, defaultFrame, resolvedTheme.plotArea?.fill, guideMasterColor);
  const borderNode = plotAreaBorderNode(plotArea, defaultFrame, resolvedTheme.plotArea?.border, guideMasterColor);
  const children: Array<IRChild> = [
    ...(backgroundNode ? [backgroundNode] : []),
    ...gridLayers.map(layer => withGuideMasterColor(layer, guideMasterColor)),
    ...markLayers,
    ...(borderNode ? [borderNode] : []),
    ...axisLayers.map(layer => withGuideMasterColor(layer, guideMasterColor)),
    ...lowerRootLegends(plotArea, rootMarkDataViews),
  ];

  // 无 id：根即为 localNamespace 内容作用域（启用溯源时附带 provenance meta）
  if (node.id === undefined) {
    const base: IRScope = { type: 'scope', localNamespace: true, children };
    const child = provenance ? { ...base, meta: rootMeta(provenance.dataReference) } : base;
    return finalizeLowerResult(child, dataArtifact);
  }

  // 有 id：外层面板作用域注册面板边界框，内层 localNamespace 作用域封装内部 datum/series ID 与 provenance meta，
  // 并附带二维坐标的不可见 plotArea 载体，使面板 `<plotId>` 与 `<plotId>.plotArea` 对外部兄弟节点可锚定
  const inner: IRScope = { type: 'scope', localNamespace: true, children };
  const innerContent: IRScope = provenance ? { ...inner, meta: rootMeta(provenance.dataReference) } : inner;
  if (!supportsPlotArea(defaultFrame)) {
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
            resolvePlotWarningSubPath(warning),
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
