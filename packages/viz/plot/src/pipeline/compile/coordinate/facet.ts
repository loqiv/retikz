import type { CssColorValue, IRTextBlock } from '@retikz/core';
import type { DataLineageOptions, DataLineageRun, DataTransformResult, DataView } from '@retikz/data';
import { createDataView } from '@retikz/data';
import type { JsonObject } from '@retikz/foundation';
import type { BoundsRect, NumericRange, Position } from '@retikz/math';

import type { CoordinateAxisLayout, PreparedPlotData } from '../../../contract';
import { extractCoordinateRoleScales } from '../../../contract';
import { RetikzPlotError } from '../../../error';
import type {
  CanonicalPlotGuideTheme,
  CoordinateFrameResolution,
  FacetGrid,
  FacetLabelDimension,
  FacetPanel,
  GridTargetSelector,
  MarkDataView,
  ViewSpacing,
  ViewPolicy,
} from '../../../resolve';
import {
  assertCoordinateGuideBatch,
  assertMarkTargetReferences,
  axisGridSelectorOf,
  buildFacetLabelGroups,
  doesFacetValueMatch,
  expandFacetDimensions,
  facetHeaderLabelStyleOf,
  isAxisGuide,
  isFacetHeaderVisible,
  mergeArrangementSpacing,
  mergeArrangementPolicy,
  mergeViewMargin,
  readParsedCoordinateScaleNames,
  resolveAxisGridApplyTo,
  resolveCoordinateAxes,
  resolveCoordinateAxisDescriptors,
  resolveCoordinateFrame,
  resolveFacetHeaderLabelRotation,
  resolveFacetLabelText,
  resolveFacetPanels,
  resolveViewAxisPolicy,
} from '../../../resolve';
import type {
  IRPlot,
  IRPlotAxisGuide,
  IRPlotGuide,
  IRPlotGuideTextStyle,
  IRPlotMark,
  PlotPartitionScalar,
} from '../../../schemas';
import { AxisGridApplyTo, PlotMark } from '../../../schemas';
import type { DimensionRole } from '../../../shared';
import { DEFAULT_FONT_SIZE } from '../../../shared';
import { assertPreparedPlotDataMatchesScopes, getMarkOutputModel } from '../data-scopes';
import type { CompiledLegend } from '../legend';
import { calculateLegendReserve } from '../legend';
import { assertLinkMarkDeclaration } from '../mark';
import type { CompiledMarkEntry, PlotCompileRuntime } from '../runtime';
import { buildCoordinateResolveContext, compileMarkForView, compileRootLegends } from '../runtime';
import type { ScopedPlacementRanges } from './view';
import {
  arePlacementRangesEqual,
  assertSelectedGridHasTargets,
  calculateLogicalRoleRanges,
  collectDispatchedGridGuides,
  collectMarkPlacementRangesInto,
  extractFrameRoleRanges,
  withAxisGapPreservingExplicitGrid,
} from './view';

/** 分面网格尺寸与标题带几何 */
type FacetGridMetrics = Readonly<{
  maxColumnIndex: number;
  maxRowIndex: number;
  panelGap: number;
  facetLabelsEnabled: boolean;
  rowFacetLevelCount: number;
  columnFacetLevelCount: number;
  facetLabelBandSize: number;
  columnLabelGap: number;
  rowLabelWidth: number;
  columnLabelHeight: number;
  facetArea: BoundsRect;
  panelGridHeight: number;
  panelWidth: number;
  panelHeight: number;
  panelStrideX: number;
  panelStrideY: number;
}>;

/** 单面板在多轮 padding 收敛间保持不变的预计算输入 */
type InputPreparedFacetPanel = Readonly<{
  panel: FacetPanel;
  panelAxisGuides: Array<IRPlotGuide>;
  panelFrameGuides: Array<IRPlotGuide>;
  panelDataView: DataView;
  panelMarkDataViews: Array<MarkDataView>;
  roleMarkDataViews: Record<string, Array<MarkDataView>>;
  panelNode: IRPlot;
}>;

type PreparedFacetPanel = InputPreparedFacetPanel &
  Readonly<{
    frameResolution: CoordinateFrameResolution;
  }>;

/** 编译后的单条分面标题带描述（纯领域几何与文本样式，零 Core `IRScope` 依赖） */
export type CompiledFacetHeader = Readonly<{
  facetId: string;
  dimension: FacetLabelDimension;
  level: number;
  value: PlotPartitionScalar;
  startIndex: number;
  span: number;
  rect: BoundsRect;
  position: Position;
  text: IRTextBlock;
  style: IRPlotGuideTextStyle;
  rotate?: number;
  maxTextWidth: number;
  masterColor: CssColorValue;
}>;

/** 分面面板内单个已编译图元条目 */
export type CompiledFacetMarkEntry = CompiledMarkEntry;

/** 编译后的单个分面面板产物（含收敛坐标帧、轴布局、网格引导、面板偏移与已编译图元） */
export type CompiledFacetPanel = Readonly<{
  panel: FacetPanel;
  frameResolution: CoordinateFrameResolution;
  visibleAxisGuides: ReadonlyArray<IRPlotAxisGuide>;
  visibleAxisLayouts: ReadonlyArray<CoordinateAxisLayout | null>;
  axisFontSize: number;
  gridGuides: ReadonlyArray<IRPlotAxisGuide>;
  explicitGridGuides: ReadonlySet<IRPlotAxisGuide>;
  panelContext: JsonObject;
  translateX: number;
  translateY: number;
  marks: ReadonlyArray<CompiledFacetMarkEntry>;
}>;

/** 分面模式完整编译产物 */
export type CompiledFacetPlan = Readonly<{
  panels: ReadonlyArray<CompiledFacetPanel>;
  headers: ReadonlyArray<CompiledFacetHeader>;
  facetArea: BoundsRect;
  contentSize: Readonly<{ width: number; height: number }>;
}>;

/** 分面编译入口的数据变换与血缘选项 */
export type FacetCompileOptions = Readonly<{
  lineageOptions: DataLineageOptions | undefined;
  preparedData: PreparedPlotData | undefined;
  executeMarkTransform: (
    mark: IRPlotMark,
    markIndex: number,
    dataView: DataView,
    prepared?: DataTransformResult,
  ) => { markDataView: MarkDataView; lineage?: DataLineageRun };
}>;

/** 分面编译完整结果（分离 `CompiledFacetPlan` 与提升至 `CompiledPlotPlan` 的共享字段） */
export type FacetCompileResult = Readonly<{
  facetPlan: CompiledFacetPlan;
  legends: ReadonlyArray<CompiledLegend>;
  markDataViews: Array<MarkDataView>;
  markLineages?: Array<DataLineageRun>;
}>;

const facetHeaderLevelCount = (facet: FacetGrid, dimension: FacetLabelDimension): number =>
  isFacetHeaderVisible(facet, dimension) ? expandFacetDimensions(facet[dimension]).length : 0;

const calculateFacetGridMetrics = (
  runtime: PlotCompileRuntime,
  facet: FacetGrid,
  facetSpacing: ViewSpacing | undefined,
  panels: ReadonlyArray<FacetPanel>,
): FacetGridMetrics => {
  const { width, height, options, legendGuides } = runtime.env;
  const maxColumnIndex = panels.reduce((max, panel) => Math.max(max, panel.columnIndex), 0);
  const maxRowIndex = panels.reduce((max, panel) => Math.max(max, panel.rowIndex), 0);
  const panelGap = facetSpacing?.panelGap ?? 0;
  const rowFacetLevelCount = facetHeaderLevelCount(facet, 'row');
  const columnFacetLevelCount = facetHeaderLevelCount(facet, 'column');
  const facetLabelsEnabled = rowFacetLevelCount > 0 || columnFacetLevelCount > 0;

  const facetLabelBandSize = facetLabelsEnabled
    ? Math.max((options.layout?.fontSize ?? DEFAULT_FONT_SIZE) + 10, 22)
    : 0;
  const facetLabelGap = facetLabelsEnabled ? (facetSpacing?.labelGap ?? facetLabelBandSize) : 0;
  const rowLabelWidth = rowFacetLevelCount > 0 ? rowFacetLevelCount * facetLabelBandSize + facetLabelGap : 0;
  const columnLabelHeight = columnFacetLevelCount > 0 ? columnFacetLevelCount * facetLabelBandSize + facetLabelGap : 0;

  const reserve = calculateLegendReserve(legendGuides);
  const facetArea: BoundsRect = {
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
    throw new RetikzPlotError(`plot: panelGap ${panelGap} leaves no room for ${columnCount}x${rowCount} facet panels`);
  }

  return {
    maxColumnIndex,
    maxRowIndex,
    panelGap,
    facetLabelsEnabled,
    rowFacetLevelCount,
    columnFacetLevelCount,
    facetLabelBandSize,
    columnLabelGap: columnFacetLevelCount > 0 ? facetLabelGap : 0,
    rowLabelWidth,
    columnLabelHeight,
    facetArea,
    panelGridHeight,
    panelWidth,
    panelHeight,
    panelStrideX: panelWidth + panelGap,
    panelStrideY: panelHeight + panelGap,
  };
};

const compileFacetHeader = (
  typography: CanonicalPlotGuideTheme['typography'],
  facet: FacetGrid,
  dimension: FacetLabelDimension,
  level: number,
  { startIndex, span, value, rect }: { startIndex: number; span: number; value: PlotPartitionScalar; rect: BoundsRect },
): CompiledFacetHeader => {
  const localStyle = facetHeaderLabelStyleOf(facet, dimension);
  const style: IRPlotGuideTextStyle = {
    ...typography,
    ...localStyle,
    ...(typography.font !== undefined || localStyle?.font !== undefined
      ? { font: { ...(typography.font ?? {}), ...(localStyle?.font ?? {}) } }
      : {}),
  };
  const rotate = resolveFacetHeaderLabelRotation(facet, dimension);
  const maxTextWidth = style.maxTextWidth ?? Math.max(1, ((rotate ?? 0) === 0 ? rect.width : rect.height) - 8);
  const position: Position = [rect.x + rect.width / 2, rect.y + rect.height / 2];

  return {
    facetId: facet.id,
    dimension,
    level,
    value,
    startIndex,
    span,
    rect,
    position,
    text: resolveFacetLabelText(facet, dimension, level, value),
    style,
    ...(rotate !== undefined ? { rotate } : {}),
    maxTextWidth,
    masterColor: typography.textColor ?? 'currentColor',
  };
};

const compileFacetHeaders = (
  facet: FacetGrid,
  typography: CanonicalPlotGuideTheme['typography'],
  panels: ReadonlyArray<FacetPanel>,
  metrics: FacetGridMetrics,
): Array<CompiledFacetHeader> => {
  if (!metrics.facetLabelsEnabled) return [];

  const {
    facetArea,
    rowLabelWidth,
    panelStrideX,
    panelStrideY,
    panelGridHeight,
    columnLabelGap,
    facetLabelBandSize,
    panelWidth,
    panelHeight,
    panelGap,
    rowFacetLevelCount,
    columnFacetLevelCount,
  } = metrics;

  const headers: Array<CompiledFacetHeader> = [];

  for (let level = columnFacetLevelCount - 1; level >= 0; level -= 1) {
    const bandIndex = columnFacetLevelCount - 1 - level;
    for (const group of buildFacetLabelGroups(panels, 'column', level)) {
      const rect: BoundsRect = {
        x: facetArea.x + rowLabelWidth + group.startIndex * panelStrideX,
        y: facetArea.y + panelGridHeight + columnLabelGap + bandIndex * facetLabelBandSize,
        width: group.span * panelWidth + Math.max(0, group.span - 1) * panelGap,
        height: facetLabelBandSize,
      };
      headers.push(compileFacetHeader(typography, facet, 'column', level, { ...group, rect }));
    }
  }

  for (let level = rowFacetLevelCount - 1; level >= 0; level -= 1) {
    const bandIndex = level;
    for (const group of buildFacetLabelGroups(panels, 'row', level)) {
      const rect: BoundsRect = {
        x: facetArea.x + bandIndex * facetLabelBandSize,
        y: facetArea.y + group.startIndex * panelStrideY,
        width: facetLabelBandSize,
        height: group.span * panelHeight + Math.max(0, group.span - 1) * panelGap,
      };
      headers.push(compileFacetHeader(typography, facet, 'row', level, { ...group, rect }));
    }
  }

  return headers;
};

const shouldKeepOuterSharedAxisForPanel = (
  guide: IRPlotGuide,
  panel: FacetPanel,
  effectivePolicy: ViewPolicy | undefined,
  maxRowIndex: number,
): boolean => {
  if (!isAxisGuide(guide)) return true;

  const axisMode = resolveViewAxisPolicy(effectivePolicy, { hasFacets: true, hasScaffolds: false }, guide.dimension);
  if (axisMode === 'none') return false;
  if (axisMode !== 'outerShared') return true;

  const sharing = effectivePolicy?.scale?.[guide.dimension] ?? 'shared';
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

const doesAxisConsumeFacetPanelLayout = (guide: IRPlotGuide, effectivePolicy: ViewPolicy | undefined): boolean => {
  if (!isAxisGuide(guide)) return true;

  const axisMode = resolveViewAxisPolicy(effectivePolicy, { hasFacets: true, hasScaffolds: false }, guide.dimension);
  if (axisMode !== 'outerShared') return true;

  const sharing = effectivePolicy?.scale?.[guide.dimension] ?? 'shared';
  return sharing === 'independent' ? true : guide.dimension !== 'x';
};

const doesFacetPanelMatchSelector = (selector: GridTargetSelector, panel: FacetPanel): boolean => {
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

const doesAxisGridTargetFacetPanel = (
  guide: IRPlotAxisGuide,
  panel: FacetPanel,
  effectivePolicy: ViewPolicy | undefined,
): boolean => {
  const applyTo = resolveAxisGridApplyTo(guide, effectivePolicy, { hasFacets: true, hasScaffolds: false });
  if (applyTo === null || applyTo === AxisGridApplyTo.None) return false;
  if (applyTo === AxisGridApplyTo.Local || applyTo === AxisGridApplyTo.All) return true;

  const selector = axisGridSelectorOf(guide);
  return selector !== undefined && doesFacetPanelMatchSelector(selector, panel);
};

const convergeFacetFrame = (
  runtime: PlotCompileRuntime,
  panelInput: InputPreparedFacetPanel,
  panelSize: { width: number; height: number },
  {
    panelSpacing,
    sharedFacetViews,
  }: Readonly<{
    panelSpacing: ViewSpacing | undefined;
    sharedFacetViews: Array<MarkDataView>;
  }>,
): CoordinateFrameResolution => {
  const { options, hasPlacementMark, coordinateRegistry, themeTokens } = runtime.env;
  const { panel, panelDataView, panelMarkDataViews, panelFrameGuides, roleMarkDataViews, panelNode } = panelInput;
  const panelId = panel.id;

  const frameContext = (roleRangeOverrides?: Partial<Record<DimensionRole, NumericRange>>) =>
    buildCoordinateResolveContext(runtime, panelNode, panelDataView, panelFrameGuides, {
      width: panelSize.width,
      height: panelSize.height,
      legendReserve: {},
      margin: mergeViewMargin(panelSpacing?.padding, options.layout?.margin, themeTokens),
      labelGap: panelSpacing?.labelGap,
      markDataViews: sharedFacetViews,
      domainPaddingScope: panelId,
      paddingMarkDataViews: panelMarkDataViews,
      roleMarkDataViews,
      ...(roleRangeOverrides === undefined ? {} : { roleRangeOverrides }),
    });

  let resolution = resolveCoordinateFrame(panelNode, frameContext());
  if (!hasPlacementMark) return resolution;

  const panelScaleByName = new Map(panelNode.scales.map(scale => [scale.name, scale] as const));
  const panelScaleNames =
    panelNode.coordinate === undefined
      ? undefined
      : readParsedCoordinateScaleNames(panelNode.coordinate, coordinateRegistry);
  const boundaryRanges = extractFrameRoleRanges(resolution.frame);

  let currentRanges: ScopedPlacementRanges = new Map();
  let finalRoleRangeOverrides: Partial<Record<DimensionRole, NumericRange>> | undefined;
  let didConverge = false;

  for (let pass = 0; pass < 12; pass += 1) {
    const nextByRole: Partial<Record<DimensionRole, NumericRange>> = {};

    for (const view of panelMarkDataViews) {
      collectMarkPlacementRangesInto(nextByRole, runtime, view, {
        plot: panelNode,
        coordinate: panelNode.coordinate,
        scopeId: panelId,
        frame: resolution.frame,
        dimensions: panelSize,
        boundaryRanges,
      });
    }

    const nextRanges: ScopedPlacementRanges =
      Object.keys(nextByRole).length === 0 ? new Map() : new Map([[panelId, nextByRole]]);
    if (arePlacementRangesEqual(currentRanges, nextRanges)) {
      didConverge = true;
      break;
    }

    currentRanges = nextRanges;
    finalRoleRangeOverrides = calculateLogicalRoleRanges(nextByRole, panelScaleNames, panelScaleByName);
    resolution = resolveCoordinateFrame(panelNode, frameContext(finalRoleRangeOverrides));
  }

  if (!didConverge) {
    throw new RetikzPlotError(`plot: position adjustment containment did not converge for facet panel "${panelId}"`);
  }

  return resolution;
};

const compileFacetPanel = (
  runtime: PlotCompileRuntime,
  prepared: PreparedFacetPanel,
  {
    metrics,
    effectivePolicy,
    panelSpacing,
    facetGuides,
    explicitFacetGuides,
  }: Readonly<{
    metrics: FacetGridMetrics;
    effectivePolicy: ViewPolicy | undefined;
    panelSpacing: ViewSpacing | undefined;
    facetGuides: ReadonlyArray<IRPlotGuide>;
    explicitFacetGuides: WeakSet<IRPlotAxisGuide>;
  }>,
): CompiledFacetPanel => {
  const { options } = runtime.env;
  const { panel, panelAxisGuides, panelFrameGuides, panelMarkDataViews, frameResolution } = prepared;
  const { facetArea, rowLabelWidth, panelWidth, panelHeight, panelStrideX, panelStrideY } = metrics;

  const axisFontSize = options.layout?.fontSize ?? DEFAULT_FONT_SIZE;
  const visibleAxisGuides = panelAxisGuides.filter(isAxisGuide);
  assertCoordinateGuideBatch(frameResolution.frame, visibleAxisGuides);

  const frameAxisGuides = panelFrameGuides.filter(isAxisGuide);
  const frameAxisLayoutByGuide = new Map<IRPlotAxisGuide, CoordinateAxisLayout | null>(
    frameAxisGuides.map((guide, index) => [guide, frameResolution.axisLayouts[index] ?? null] as const),
  );
  const missingAxisGuides = visibleAxisGuides.filter(guide => !frameAxisLayoutByGuide.has(guide));
  const missingLayoutByGuide =
    missingAxisGuides.length === 0
      ? undefined
      : new Map<IRPlotAxisGuide, CoordinateAxisLayout | null>(
          resolveCoordinateAxes(frameResolution.frame, frameResolution.guides, {
            axes: resolveCoordinateAxisDescriptors(
              extractCoordinateRoleScales(frameResolution.frame.roles),
              missingAxisGuides,
              frameResolution.axisTicksByRole,
            ),
            logicalRanges: frameResolution.logicalRanges,
            fontSize: axisFontSize,
            ...(panelSpacing?.labelGap !== undefined ? { labelGap: panelSpacing.labelGap } : {}),
            textMeasurer: options.textMeasurer,
          }).map((layout, index) => [missingAxisGuides[index], layout] as const),
        );
  const visibleAxisLayouts = visibleAxisGuides.map(guide =>
    frameAxisLayoutByGuide.has(guide)
      ? (frameAxisLayoutByGuide.get(guide) ?? null)
      : (missingLayoutByGuide?.get(guide) ?? null),
  );

  const { gridGuides, explicitDispatchedGridGuides } = collectDispatchedGridGuides(facetGuides, {
    targets: guide => doesAxisGridTargetFacetPanel(guide, panel, effectivePolicy),
    isExplicit: guide => explicitFacetGuides.has(guide),
  });

  const facetContext: JsonObject = { id: panel.facet.id };
  if (panel.row !== undefined) facetContext.row = panel.row;
  if (panel.column !== undefined) facetContext.column = panel.column;
  const panelContext: JsonObject = { coordinateView: panel.id, facet: facetContext };

  const translateX = facetArea.x + rowLabelWidth + panel.columnIndex * panelStrideX;
  const translateY = facetArea.y + panel.rowIndex * panelStrideY;
  const marks: Array<CompiledFacetMarkEntry> = [];

  for (const view of panelMarkDataViews) {
    const entry = compileMarkForView(
      runtime,
      view,
      frameResolution.frame,
      { width: panelWidth, height: panelHeight },
      frameResolution.projection,
    );
    if (entry !== null) marks.push(entry);
  }

  return {
    panel,
    frameResolution,
    visibleAxisGuides,
    visibleAxisLayouts,
    axisFontSize,
    gridGuides,
    explicitGridGuides: explicitDispatchedGridGuides,
    panelContext,
    translateX,
    translateY,
    marks,
  };
};

/** 执行分面网格的数据分组、面板坐标框架收敛、标题带与图元编译（纯领域，零 Core IR） */
export const compileFacetPlot = (
  runtime: PlotCompileRuntime,
  { lineageOptions, preparedData, executeMarkTransform }: FacetCompileOptions,
): FacetCompileResult => {
  const { env, state } = runtime;
  const { node, rootDataView, allGuides, viewResolution, explicitGridGuides, registries } = env;
  const { markPadding } = state;
  const { facets, coordinateScopes, spacing: viewSpacing, policy: viewPolicy } = viewResolution;
  // `resolveView` 已保证分面视图至多包含 1 个 facet arrangement，且全部 mark 与 axis guide 归属该分面
  const facet = facets[0];

  if (!coordinateScopes.scopes.some(scope => scope.id === coordinateScopes.defaultScope)) {
    throw new RetikzPlotError(`plot: default coordinate view "${coordinateScopes.defaultScope}" is not registered`);
  }

  // 声明级图元目标引用与 Link 静态配置校验在分面入口执行，确保 0 面板空分面也能在编译期报错
  assertMarkTargetReferences(node.marks, node.marks);
  for (let markIndex = 0; markIndex < node.marks.length; markIndex += 1) {
    const mark = node.marks[markIndex];
    if (mark.type === PlotMark.Link) assertLinkMarkDeclaration(mark, markIndex);
  }

  const usedFacetScopeIds = new Set(coordinateScopes.scopes.map(scope => scope.id));
  const panels = resolveFacetPanels(facet, rootDataView.rows, usedFacetScopeIds);
  if (preparedData !== undefined) {
    assertPreparedPlotDataMatchesScopes(node.marks, preparedData, panels);
  }

  const panelMarkResults = panels.map((panel, panelIndex) => {
    const panelDataView = createDataView(panel.rows, rootDataView.model);
    return {
      panelDataView,
      markResults: node.marks.map((mark, markIndex) =>
        executeMarkTransform(mark, markIndex, panelDataView, preparedData?.panels[panelIndex]?.[markIndex]),
      ),
    };
  });

  const sharedFacetMarkDataViews: Array<MarkDataView> = node.marks.map((mark, markIndex) => {
    let rowOffset = 0;
    const scopedDataViews: Array<DataView> = [];
    for (const result of panelMarkResults) {
      const markView = result.markResults[markIndex].markDataView;
      state.panelRowOffsetByView.set(markView, rowOffset);
      rowOffset += markView.dataView.rows.length;
      scopedDataViews.push(markView.dataView);
    }
    const model = scopedDataViews[0]?.model ?? getMarkOutputModel(mark, rootDataView.model, registries);

    return {
      markIndex,
      mark,
      dataView: createDataView(
        scopedDataViews.flatMap(dataView => dataView.rows),
        model,
      ),
    };
  });

  state.facetChannelViews = sharedFacetMarkDataViews;

  const markLineages =
    lineageOptions === undefined
      ? undefined
      : node.marks.map((_mark, markIndex) => ({
          events: panelMarkResults.flatMap(panelResult => panelResult.markResults[markIndex].lineage?.events ?? []),
        }));

  const effectivePolicy = mergeArrangementPolicy(viewPolicy, facet);
  const facetSpacing = mergeArrangementSpacing(viewSpacing, facet);
  const metrics = calculateFacetGridMetrics(runtime, facet, facetSpacing, panels);
  const headers = compileFacetHeaders(facet, env.resolvedTheme.typography, panels, metrics);
  const { guides: facetGuides, explicitGridGuides: explicitFacetGuides } = withAxisGapPreservingExplicitGrid(
    allGuides.filter(isAxisGuide),
    facetSpacing?.axisGap,
    guide => explicitGridGuides.has(guide),
  );

  assertSelectedGridHasTargets(
    facetGuides,
    guide =>
      panels.length > 0 &&
      resolveAxisGridApplyTo(guide, effectivePolicy, { hasFacets: true, hasScaffolds: false }) ===
        AxisGridApplyTo.Selected,
    guide => panels.some(panel => doesAxisGridTargetFacetPanel(guide, panel, effectivePolicy)),
    'target facet panel',
  );

  const panelSize = { width: metrics.panelWidth, height: metrics.panelHeight };
  const preparedPanelInputs: Array<InputPreparedFacetPanel> = panels.map((panel, panelIndex) => {
    const panelAxisGuides = facetGuides.filter(guide =>
      shouldKeepOuterSharedAxisForPanel(guide, panel, effectivePolicy, metrics.maxRowIndex),
    );
    const panelFrameGuides = panelAxisGuides.filter(guide => doesAxisConsumeFacetPanelLayout(guide, effectivePolicy));
    const panelResult = panelMarkResults[panelIndex];
    const panelMarkDataViews = panelResult.markResults.map(markResult => markResult.markDataView);
    const roleMarkDataViews: Record<string, Array<MarkDataView>> = {};

    for (const [role, sharing] of Object.entries(effectivePolicy?.scale ?? {})) {
      if (sharing === 'independent') roleMarkDataViews[role] = panelMarkDataViews;
    }

    const panelNode: IRPlot = {
      ...node,
      coordinate: facet.coordinate,
      view: undefined,
      marks: node.marks,
      guides: panelFrameGuides,
    };

    return {
      panel,
      panelAxisGuides,
      panelFrameGuides,
      panelDataView: panelResult.panelDataView,
      panelMarkDataViews,
      roleMarkDataViews,
      panelNode,
    };
  });

  const buildPanelFrames = (): Array<PreparedFacetPanel> =>
    preparedPanelInputs.map(panelInput => ({
      ...panelInput,
      frameResolution: convergeFacetFrame(runtime, panelInput, panelSize, {
        panelSpacing: facetSpacing,
        sharedFacetViews: sharedFacetMarkDataViews,
      }),
    }));

  let preparedPanels = buildPanelFrames();
  if (markPadding !== undefined) {
    let stable = false;

    for (let pass = 0; pass < 12; pass += 1) {
      if (markPadding.finishLayout()) {
        stable = true;
        break;
      }
      markPadding.beginLayout();
      preparedPanels = buildPanelFrames();
    }

    if (!stable) throw new RetikzPlotError('mark domainPadding facet layout did not converge');
  }

  const compiledPanels = preparedPanels.map(prepared =>
    compileFacetPanel(runtime, prepared, {
      metrics,
      effectivePolicy,
      panelSpacing: facetSpacing,
      facetGuides,
      explicitFacetGuides,
    }),
  );

  const legends = compileRootLegends(runtime, metrics.facetArea, sharedFacetMarkDataViews);

  const facetContentWidth = metrics.rowLabelWidth + metrics.maxColumnIndex * metrics.panelStrideX + metrics.panelWidth;
  const facetContentHeight =
    metrics.maxRowIndex * metrics.panelStrideY + metrics.panelHeight + metrics.columnLabelHeight;

  return {
    facetPlan: {
      panels: compiledPanels,
      headers,
      facetArea: metrics.facetArea,
      contentSize: { width: facetContentWidth, height: facetContentHeight },
    },
    legends,
    markDataViews: sharedFacetMarkDataViews,
    ...(markLineages === undefined ? {} : { markLineages }),
  };
};
