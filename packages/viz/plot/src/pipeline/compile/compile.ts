import type { CanonicalTheme, CssColorValue } from '@retikz/core';
import type { DataLineageOptions, DataLineageRun, DataView, Datasets } from '@retikz/data';
import { assertFieldOrders, resolveCategoryDomain } from '@retikz/data';
import type { JsonObject } from '@retikz/foundation';
import type { BoundsRect, NumericRange } from '@retikz/math';

import type { CoordinateFrame, PreparedPlotData } from '../../contract';
import { getChannelField } from '../../contract';
import { RetikzPlotError } from '../../error';
import { resolveChannelRegistry, resolveCoordinateRegistry } from '../../providers';
import type {
  CanonicalPlotGuideTheme,
  ChannelResolveContext,
  CoordinateResolveRegistries,
  CoordinateScopeRegistryEntry,
  MarkDataView,
  ViewResolution,
} from '../../resolve';
import {
  assertMarkChannelDeclarations,
  assertMarkTargetReferences,
  coordinateScopeIdOf,
  createMarkPaddingState,
  expandLabelEntries,
  findCoordinateCellChannel,
  isAxisGuide,
  isLegendGuide,
  makeColorSchemeResolver,
  markDomainPaddingOf,
  mergeAxisGuideDefaults,
  paletteColorAt,
  resolveAttributeMapping,
  resolveChannelScale,
  resolveMarkOperation,
  resolvePlotAxisGuideTheme,
  resolvePlotGuideTheme,
  resolvePlotTheme,
  resolveView,
  validateCoordinateCellChannelCollisions,
} from '../../resolve';
import type { IRPlot, IRPlotAxisGuide, IRPlotGuide, IRPlotLabelEncoding, IRPlotMark } from '../../schemas';
import { CoordinateViewPlacementKind } from '../../schemas';
import type { DimensionRole } from '../../shared';
import { DEFAULT_PLOT_HEIGHT, DEFAULT_PLOT_WIDTH } from '../../shared';
import type { PlotWarningSnapshot } from '../diagnostics';
import { createPlotWarningCollector } from '../diagnostics';
import type { ProvenanceContext } from '../provenance';
import type { CompiledFacetPlan, CompiledScopedFrame, ScopedPlacementRanges } from './coordinate';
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
import { executeMarkPlacement } from './placement';
import type { CompiledMarkEntry, PlotCompileEnv, PlotCompileRuntime, PlotCompileState } from './runtime';
import { compileMarkForView, compileRootLegends, getOrCreateMarkChannels } from './runtime';
import type { PlotCompileLayoutOptions } from './types';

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
  customChannels: ReadonlyArray<DeclaredCustomChannelSummary>;
}>;

/** 根作用域单个已编译图元条目（按声明顺序存储，`scopeSortZIndex` 仅用于最终图层排序） */
export type CompiledRootMarkEntry = CompiledMarkEntry &
  Readonly<{
    coordinateScopeId: string;
    frame: CoordinateFrame;
    scopeContext?: JsonObject;
    scopeSortZIndex: number;
  }>;

/** 非分面根作用域编译产物 */
export type CompiledRootPlan = Readonly<{
  scopedFrames: ReadonlyArray<CompiledScopedFrame>;
  plotArea: BoundsRect;
  defaultFrame: CoordinateFrame | undefined;
  marks: ReadonlyArray<CompiledRootMarkEntry>;
}>;

/** 单次 Plot 候选尺寸的纯领域编译产物（零 Core 场景树 IR、零直接 Core 运行时依赖与可变收集器） */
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
  compileWarnings: PlotWarningSnapshot;
  legends: ReadonlyArray<CompiledLegend>;
  mode: Readonly<{ kind: 'root'; root: CompiledRootPlan }> | Readonly<{ kind: 'facet'; facet: CompiledFacetPlan }>;
}>;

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

const calculateScopedPlacementRanges = (
  runtime: PlotCompileRuntime,
  markDataViews: ReadonlyArray<MarkDataView>,
  scopeById: ReadonlyMap<string, CoordinateScopeRegistryEntry>,
  scopedFrames: ReadonlyArray<CompiledScopedFrame>,
  boundaryRangesByScope: ScopedPlacementRanges,
): Map<string, Partial<Record<DimensionRole, NumericRange>>> => {
  const { node, width, height, viewResolution } = runtime.env;
  const { coordinateScopes } = viewResolution;
  const frameByScope = new Map(scopedFrames.map(scopeFrame => [scopeFrame.scopeId, scopeFrame.frame] as const));
  const rangesByScope = new Map<string, Partial<Record<DimensionRole, NumericRange>>>();

  for (const view of markDataViews) {
    const scopeId = coordinateScopeIdOf(view.mark, coordinateScopes.defaultScope);
    const frame = frameByScope.get(scopeId);
    if (frame === undefined) continue;

    const scopeRanges = rangesByScope.get(scopeId) ?? {};
    const collected = collectMarkPlacementRangesInto(scopeRanges, runtime, view, {
      plot: node,
      coordinate: scopeById.get(scopeId)?.coordinate,
      scopeId,
      frame,
      dimensions: { width, height },
      boundaryRanges: boundaryRangesByScope.get(scopeId),
    });
    if (collected) rangesByScope.set(scopeId, scopeRanges);
  }

  return rangesByScope;
};

/** 迭代收敛非分面场景下的 mark domainPadding 与 placement containment 范围 */
const convergeScopedFrames = (runtime: PlotCompileRuntime, markDataViews: ReadonlyArray<MarkDataView>) => {
  const { hasPlacementMark } = runtime.env;
  const { markPadding } = runtime.state;
  let resolution = compileScopedFrames(runtime, markDataViews);

  if (markPadding !== undefined || hasPlacementMark) {
    const boundaryRangesByScope: ScopedPlacementRanges = hasPlacementMark
      ? new Map(resolution.scopedFrames.map(({ scopeId, frame }) => [scopeId, extractFrameRoleRanges(frame)]))
      : new Map();
    let placementRangesByScope: ScopedPlacementRanges = new Map();
    let stable = false;

    for (let pass = 0; pass < 12; pass += 1) {
      const paddingStable = markPadding === undefined ? true : markPadding.finishLayout();
      if (!paddingStable && hasPlacementMark) {
        // 不可变帧刷新：用最新共享 padding 重建帧，确保本轮 placement containment 基于最新尺度测量
        markPadding!.beginLayout();
        resolution = compileScopedFrames(runtime, markDataViews, placementRangesByScope);
      }
      const nextRanges = hasPlacementMark
        ? calculateScopedPlacementRanges(
            runtime,
            markDataViews,
            resolution.scopeById,
            resolution.scopedFrames,
            boundaryRangesByScope,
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
        resolution = compileScopedFrames(runtime, markDataViews, placementRangesByScope);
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

/** 收集 Plot 全部声明图元的下沉前置摘要，保证空数据、0 面板分面或 `bind` 返回 `undefined` 时仍可执行声明级校验与告警 */
const collectDeclaredMarkSummaries = (env: PlotCompileEnv): ReadonlyArray<DeclaredMarkSummary> =>
  env.node.marks.map((mark, markIndex): DeclaredMarkSummary => {
    const coordinateScopeId = coordinateScopeIdOf(mark, env.defaultCoordinateScopeId);
    const coordinateType = env.coordinateTypeByScopeId.get(coordinateScopeId);
    assertMarkChannelDeclarations(mark, env.channelRegistry, env.coordinateRegistry, coordinateType);
    const customChannels: Array<DeclaredCustomChannelSummary> = [];

    if (mark.encodings?.channels !== undefined) {
      for (const [channel, binding] of Object.entries(mark.encodings.channels)) {
        const cellChannel = findCoordinateCellChannel(env.coordinateRegistry, channel);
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

    return {
      markIndex,
      mark,
      customChannels,
    };
  });

/** 统一收口并封存 `CompiledPlotPlan`（根作用域与分面模式共用，确保诊断封存与声明摘要口径唯一） */
const finalizeCompiledPlotPlan = (
  runtime: PlotCompileRuntime,
  {
    rootLineage,
    markLineages,
    markDataViews,
    legends,
    mode,
  }: Readonly<{
    rootLineage?: DataLineageRun;
    markLineages?: Array<DataLineageRun>;
    markDataViews: Array<MarkDataView>;
    legends: ReadonlyArray<CompiledLegend>;
    mode: CompiledPlotPlan['mode'];
  }>,
): CompiledPlotPlan => {
  const { env, state } = runtime;
  const declaredMarks = collectDeclaredMarkSummaries(env);
  state.warningCollector.seal();

  return {
    node: env.node,
    width: env.width,
    height: env.height,
    options: env.options,
    viewResolution: env.viewResolution,
    rootDataView: env.rootDataView,
    ...(rootLineage === undefined ? {} : { rootLineage }),
    ...(markLineages === undefined ? {} : { markLineages }),
    markDataViews,
    declaredMarks,
    provenance: env.provenance,
    resolvedTheme: env.resolvedTheme,
    guideMasterColor: env.guideMasterColor,
    compileWarnings: state.warningCollector.snapshot(),
    legends,
    mode,
  };
};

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
  const { coordinateScopes, spacing: viewSpacing, facets: viewFacets } = viewResolution;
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
  const colorSchemeResolver = makeColorSchemeResolver(options.colorSchemes);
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
    viewSpacing?.axisGap,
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
  const channelContext: ChannelResolveContext = {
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

  const env: PlotCompileEnv = {
    node,
    width,
    height,
    options,
    viewResolution,
    rootDataView,
    provenance,
    coordinateRegistry,
    registries,
    coordinateRegistries,
    channelRegistry,
    channelContext,
    themeTokens: effectiveTheme.tokens,
    resolvedTheme,
    defaultColorPaletteIndices: assignDefaultColorPaletteIndices(node.marks),
    allGuides,
    allGuidesWithViewGap,
    explicitGridGuides,
    legendGuides: allGuides.filter(isLegendGuide),
    guideMasterColor: resolvedTheme.typography.textColor ?? 'currentColor',
    hasPlacementMark,
    coordinateTypeByScopeId: new Map(coordinateScopes.scopes.map(scope => [scope.id, scope.coordinate.type] as const)),
    defaultCoordinateScopeId: coordinateScopes.defaultScope,
  };

  const state: PlotCompileState = {
    warningCollector: createPlotWarningCollector(options.warnings),
    markPadding: undefined,
    markChannelCache: new Map(),
    markDiagnosticsCache: new Map(),
    panelRowOffsetByView: new WeakMap(),
    facetChannelViews: undefined,
  };

  const runtime: PlotCompileRuntime = { env, state };
  if (needsMarkPadding) {
    state.markPadding = createMarkPaddingState({
      markRegistry,
      getMarkChannels: view => getOrCreateMarkChannels(runtime, view),
      place: (view, frame, dimensions) =>
        executeMarkPlacement(resolveMarkOperation(view.mark, { registry: markRegistry }), view.dataView.rows, {
          frame,
          channels: getOrCreateMarkChannels(runtime, view),
          dimensions,
          registry: adjustmentRegistry,
        }),
    });
  }

  if (viewFacets.length > 0) {
    const { facetPlan, legends, markDataViews, markLineages } = compileFacetPlot(runtime, {
      lineageOptions,
      preparedData,
      executeMarkTransform,
    });

    return finalizeCompiledPlotPlan(runtime, {
      rootLineage: rootTransformResult.lineage,
      markLineages,
      markDataViews,
      legends,
      mode: { kind: 'facet', facet: facetPlan },
    });
  }

  const { scopeById, scopedFrames, plotArea } = convergeScopedFrames(runtime, rootMarkDataViews);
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
      ...compiledEntry,
      coordinateScopeId,
      frame: scopeFrame.frame,
      scopeContext: scopeFrame.scopeContext,
      scopeSortZIndex,
    });
  }

  const legends = compileRootLegends(runtime, plotArea, rootMarkDataViews);

  return finalizeCompiledPlotPlan(runtime, {
    rootLineage: rootTransformResult.lineage,
    ...(lineageOptions !== undefined
      ? { markLineages: rootMarkResults.map(result => result.lineage ?? { events: [] }) }
      : {}),
    markDataViews: rootMarkDataViews,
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
  });
};
