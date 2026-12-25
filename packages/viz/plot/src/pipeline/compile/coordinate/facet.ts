import type { IRTextBlock } from '@retikz/core';
import type { DataLineageOptions, DataLineageRun, DataTransformResult, DataView, ScaleDefinition } from '@retikz/data';
import { createDataView } from '@retikz/data';
import type { JsonObject } from '@retikz/foundation';
import type { BoundsRect, NumericRange, Position } from '@retikz/math';

import type {
  AnyCoordinateDefinition,
  AnyPositionAdjustmentDefinition,
  CoordinateAxisLayout,
  CoordinateFrame,
  MarkChannels,
  PlotWarningReporter,
  PreparedPlotData,
} from '../../../contract';
import { readCoordinateScaleNames } from '../../../contract';
import { RetikzPlotError } from '../../../error';
import type {
  CanonicalPlotGuideTheme,
  CoordinateFrameResolution,
  CoordinateProjectionBinding,
  CoordinateResolveContext,
  CoordinateScopeRegistry,
  FacetGrid,
  FacetLabelDimension,
  FacetPanel,
  GridTargetSelector,
  MarkChannelResolution,
  MarkDataView,
  MarkPaddingContext,
  ViewLayout,
  ViewPolicy,
} from '../../../resolve';
import {
  assertMarkTargetReferences,
  axisGridSelectorOf,
  buildFacetLabelGroups,
  doesFacetValueMatch,
  doesItemMatchFacet,
  expandFacetDimensions,
  facetHeaderLabelStyleOf,
  isAxisGuide,
  isFacetHeaderVisible,
  mergeArrangementLayout,
  mergeArrangementPolicy,
  mergeViewMargin,
  requireCoordinateDefinition,
  resolveAxisGridApplyTo,
  resolveCoordinateAxes,
  resolveCoordinateAxisInputs,
  resolveCoordinateFrame,
  resolveFacetHeaderLabelRotation,
  resolveFacetLabelText,
  resolveFacetPanels,
  resolveViewAxisPolicy,
  validateCoordinateGuideBatch,
  withAxisGapOffsets,
} from '../../../resolve';
import type {
  IRPlot,
  IRPlotAxisGuide,
  IRPlotGuide,
  IRPlotGuideTextStyle,
  IRPlotLegendGuide,
  IRPlotMark,
  PlotPartitionScalar,
} from '../../../schemas';
import { AxisGridApplyTo } from '../../../schemas';
import type { DimensionRole } from '../../../shared';
import { DEFAULT_FONT_SIZE } from '../../../shared';
import type { PlotWarningCollector } from '../../diagnostics';
import type { ProvenanceContext } from '../../provenance';
import { assertPreparedPlotDataMatchesScopes, getMarkOutputModel } from '../data-scopes';
import type { CompiledLegend } from '../legend';
import { calculateLegendReserve } from '../legend';
import type { CompiledMark } from '../mark';
import type { PlotLayoutOptions, PreparedPlotRegistries } from '../types';
import type { ScopedPlacementRanges } from './view';
import {
  arePlacementRangesEqual,
  calculateLogicalRoleRanges,
  collectDispatchedGridGuides,
  collectMarkPlacementRangesInto,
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

type PreparedFacetPanel = Readonly<{
  panel: FacetPanel;
  panelAxisGuides: Array<IRPlotGuide>;
  panelFrameGuides: Array<IRPlotGuide>;
  panelMarkDataViews: Array<MarkDataView>;
  panelNode: IRPlot;
  panelLayout: ViewLayout | undefined;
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
  masterColor: string;
}>;

/** 分面面板内单个已编译图元条目 */
export type CompiledFacetMarkEntry = Readonly<{
  view: MarkDataView;
  compiledMark: CompiledMark;
  channelResolution: MarkChannelResolution;
  diagnostics?: PlotWarningReporter;
}>;

/** 编译后的单个分面面板产物（含收敛坐标帧、轴布局、网格引导、面板偏移与已编译图元） */
export type CompiledFacetPanel = Readonly<{
  panel: FacetPanel;
  panelMarks: ReadonlyArray<IRPlotMark>;
  frameResolution: CoordinateFrameResolution;
  visibleAxisGuides: ReadonlyArray<IRPlotAxisGuide>;
  visibleAxisLayouts: ReadonlyArray<CoordinateAxisLayout | null>;
  axisFontSize: number;
  gridGuides: ReadonlyArray<IRPlotAxisGuide>;
  explicitGridGuides: ReadonlySet<IRPlotAxisGuide>;
  hasExplicitGridFilter: boolean;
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
  legends: ReadonlyArray<CompiledLegend>;
  markDataViews: Array<MarkDataView>;
  markLineages?: Array<DataLineageRun>;
  frameByScope: Map<string, CoordinateFrame>;
}>;

/** 分面编译阶段需要的运行时依赖与回调 */
export type FacetCompileInput = Readonly<{
  node: IRPlot;
  width: number;
  height: number;
  options: PlotLayoutOptions;
  rootDataView: DataView;
  facets: ReadonlyArray<FacetGrid>;
  coordinateScopes: CoordinateScopeRegistry;
  viewLayout: ViewLayout | undefined;
  viewPolicy: ViewPolicy | undefined;
  allGuides: ReadonlyArray<IRPlotGuide>;
  legendGuides: Array<IRPlotLegendGuide>;
  resolvedTheme: CanonicalPlotGuideTheme;
  provenance: ProvenanceContext | undefined;
  shouldRejectGrid?: (guide: IRPlotAxisGuide) => boolean;
  lineageOptions: DataLineageOptions | undefined;
  preparedData: PreparedPlotData | undefined;
  hasPlacementMark: boolean;
  markPadding: MarkPaddingContext | undefined;
  warningCollector: PlotWarningCollector;
  coordinateRegistry: ReadonlyMap<string, AnyCoordinateDefinition>;
  scaleRegistry: ReadonlyMap<string, ScaleDefinition>;
  registries: PreparedPlotRegistries;
  positionAdjustmentRegistry: ReadonlyMap<string, AnyPositionAdjustmentDefinition>;
  executeMarkTransform: (
    mark: IRPlotMark,
    markIndex: number,
    dataView: DataView,
    prepared?: DataTransformResult,
  ) => { markDataView: MarkDataView; lineage?: DataLineageRun };
  setFacetChannelViews: (views: ReadonlyArray<MarkDataView>) => void;
  setPanelRowOffset: (view: MarkDataView, rowOffset: number) => void;
  getMarkChannels: (source: MarkDataView) => MarkChannels;
  buildCoordinateContext: (
    source: IRPlot,
    frameDataView: DataView,
    guides: Array<IRPlotGuide>,
    overrides?: Partial<CoordinateResolveContext>,
  ) => CoordinateResolveContext;
  compileMarkEntry: (
    view: MarkDataView,
    frame: CoordinateFrame,
    dimensions: { width: number; height: number },
    coordinateProjection?: CoordinateProjectionBinding,
  ) => CompiledFacetMarkEntry | null;
  compileRootLegends: (area: BoundsRect, views: Array<MarkDataView>) => ReadonlyArray<CompiledLegend>;
}>;

const calculateFacetGridMetrics = (input: FacetCompileInput, panels: ReadonlyArray<FacetPanel>): FacetGridMetrics => {
  const { facets, width, height, options, viewLayout, legendGuides } = input;
  const maxColumnIndex = panels.reduce((max, panel) => Math.max(max, panel.columnIndex), 0);
  const maxRowIndex = panels.reduce((max, panel) => Math.max(max, panel.rowIndex), 0);
  const facetLayout = mergeArrangementLayout(viewLayout, facets[0]);
  const panelGap = facetLayout?.panelGap ?? 0;
  const facetLabelsEnabled = facets.some(
    facet => isFacetHeaderVisible(facet, 'row') || isFacetHeaderVisible(facet, 'column'),
  );
  const rowFacetLevelCount = facetLabelsEnabled
    ? Math.max(
        0,
        ...facets.map(facet => (isFacetHeaderVisible(facet, 'row') ? expandFacetDimensions(facet.row).length : 0)),
      )
    : 0;
  const columnFacetLevelCount = facetLabelsEnabled
    ? Math.max(
        0,
        ...facets.map(facet =>
          isFacetHeaderVisible(facet, 'column') ? expandFacetDimensions(facet.column).length : 0,
        ),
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
    columnLabelGap,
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
  resolvedTheme: CanonicalPlotGuideTheme,
  facet: FacetGrid,
  dimension: FacetLabelDimension,
  level: number,
  { startIndex, span, value, rect }: { startIndex: number; span: number; value: PlotPartitionScalar; rect: BoundsRect },
): CompiledFacetHeader => {
  const localStyle = facetHeaderLabelStyleOf(facet, dimension);
  const style: IRPlotGuideTextStyle = {
    ...resolvedTheme.typography,
    ...localStyle,
    ...(resolvedTheme.typography.font !== undefined || localStyle?.font !== undefined
      ? { font: { ...(resolvedTheme.typography.font ?? {}), ...(localStyle?.font ?? {}) } }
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
    masterColor: resolvedTheme.typography.textColor ?? 'currentColor',
  };
};

const compileFacetHeaders = (
  input: FacetCompileInput,
  panels: ReadonlyArray<FacetPanel>,
  metrics: FacetGridMetrics,
): Array<CompiledFacetHeader> => {
  if (!metrics.facetLabelsEnabled) return [];

  const { facets, resolvedTheme } = input;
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
  } = metrics;

  return facets.flatMap(facet => {
    const facetPanels = panels.filter(panel => panel.facet.id === facet.id);
    const rowLevels = isFacetHeaderVisible(facet, 'row') ? expandFacetDimensions(facet.row).length : 0;
    const columnLevels = isFacetHeaderVisible(facet, 'column') ? expandFacetDimensions(facet.column).length : 0;
    const headers: Array<CompiledFacetHeader> = [];

    for (let level = columnLevels - 1; level >= 0; level -= 1) {
      const bandIndex = columnLevels - 1 - level;
      for (const group of buildFacetLabelGroups(facetPanels, 'column', level)) {
        const rect: BoundsRect = {
          x: facetArea.x + rowLabelWidth + group.startIndex * panelStrideX,
          y: facetArea.y + panelGridHeight + columnLabelGap + bandIndex * facetLabelBandSize,
          width: group.span * panelWidth + Math.max(0, group.span - 1) * panelGap,
          height: facetLabelBandSize,
        };
        headers.push(compileFacetHeader(resolvedTheme, facet, 'column', level, { ...group, rect }));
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
        headers.push(compileFacetHeader(resolvedTheme, facet, 'row', level, { ...group, rect }));
      }
    }

    return headers;
  });
};

const shouldKeepOuterSharedAxisForPanel = (
  guide: IRPlotGuide,
  panel: FacetPanel,
  viewPolicy: ViewPolicy | undefined,
  maxRowIndex: number,
): boolean => {
  const effectivePolicy = mergeArrangementPolicy(viewPolicy, panel.facet);
  if (!isAxisGuide(guide)) return true;
  if (!doesItemMatchFacet(guide, panel.facet)) return false;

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

const doesAxisConsumeFacetPanelLayout = (
  guide: IRPlotGuide,
  panel: FacetPanel,
  viewPolicy: ViewPolicy | undefined,
): boolean => {
  if (!isAxisGuide(guide)) return true;

  const effectivePolicy = mergeArrangementPolicy(viewPolicy, panel.facet);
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
  viewPolicy: ViewPolicy | undefined,
): boolean => {
  if (!doesItemMatchFacet(guide, panel.facet)) return false;
  const applyTo = resolveAxisGridApplyTo(guide, mergeArrangementPolicy(viewPolicy, panel.facet), {
    hasFacets: true,
    hasScaffolds: false,
  });
  if (applyTo === null || applyTo === AxisGridApplyTo.None) return false;
  if (applyTo === AxisGridApplyTo.Local || applyTo === AxisGridApplyTo.All) return true;

  const selector = axisGridSelectorOf(guide);
  return selector !== undefined && doesFacetPanelMatchSelector(selector, panel);
};

const convergeFacetFrame = (
  input: FacetCompileInput,
  panel: FacetPanel,
  panelNode: IRPlot,
  panelSize: { width: number; height: number },
  {
    panelDataView,
    panelMarkDataViews,
    panelFrameGuides,
    panelLayout,
    roleMarkDataViews,
    sharedFacetViews,
  }: {
    panelDataView: DataView;
    panelMarkDataViews: Array<MarkDataView>;
    panelFrameGuides: Array<IRPlotGuide>;
    panelLayout: ViewLayout | undefined;
    roleMarkDataViews: Record<string, Array<MarkDataView>>;
    sharedFacetViews: Array<MarkDataView> | undefined;
  },
): CoordinateFrameResolution => {
  const {
    options,
    hasPlacementMark,
    markPadding,
    coordinateRegistry,
    scaleRegistry,
    registries,
    positionAdjustmentRegistry,
    buildCoordinateContext,
    getMarkChannels,
  } = input;
  const markRegistry = registries.marks;

  const frameContext = (roleRangeOverrides?: Partial<Record<DimensionRole, NumericRange>>) =>
    buildCoordinateContext(panelNode, panelDataView, panelFrameGuides, {
      width: panelSize.width,
      height: panelSize.height,
      legendReserve: {},
      margin: mergeViewMargin(panelLayout?.padding, options.layout?.margin),
      labelGap: panelLayout?.labelGap,
      markDataViews: sharedFacetViews,
      domainPaddingScope: panel.id,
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
      : readCoordinateScaleNames(
          requireCoordinateDefinition(panelNode.coordinate, coordinateRegistry),
          panelNode.coordinate,
        );
  const boundaryRanges = Object.fromEntries(
    resolution.frame.roles.flatMap(role => {
      const range = resolution.frame.roleScales?.[role]?.range();
      return range === undefined ? [] : [[role, range]];
    }),
  ) as Partial<Record<DimensionRole, NumericRange>>;

  let currentRanges: ScopedPlacementRanges = new Map();
  let finalRoleRangeOverrides: Partial<Record<DimensionRole, NumericRange>> | undefined;
  let didConverge = false;

  for (let pass = 0; pass < 12; pass += 1) {
    const nextByRole: Partial<Record<DimensionRole, NumericRange>> = {};

    for (const view of panelMarkDataViews) {
      collectMarkPlacementRangesInto(nextByRole, view, {
        plot: panelNode,
        coordinate: panelNode.coordinate,
        scopeId: panel.id,
        frame: resolution.frame,
        dimensions: panelSize,
        boundaryRanges,
        markPadding,
        markRegistry,
        coordinateRegistry,
        scaleRegistry,
        positionAdjustmentRegistry,
        positionScalePolicies: options.definitions?.positionScalePolicies,
        getChannels: getMarkChannels,
      });
    }

    const nextRanges: ScopedPlacementRanges =
      Object.keys(nextByRole).length === 0 ? new Map() : new Map([[panel.id, nextByRole]]);
    if (arePlacementRangesEqual(currentRanges, nextRanges)) {
      didConverge = true;
      break;
    }

    currentRanges = nextRanges;
    finalRoleRangeOverrides = calculateLogicalRoleRanges(nextByRole, panelScaleNames, panelScaleByName);
    resolution = resolveCoordinateFrame(panelNode, frameContext(finalRoleRangeOverrides));
  }

  if (!didConverge) {
    throw new RetikzPlotError(`plot: position adjustment containment did not converge for facet panel "${panel.id}"`);
  }

  return resolution;
};

const compileFacetPanel = (
  input: FacetCompileInput,
  prepared: PreparedFacetPanel,
  {
    metrics,
    facetGuides,
    explicitFacetGuides,
    frameByScope,
  }: {
    metrics: FacetGridMetrics;
    facetGuides: ReadonlyArray<IRPlotGuide>;
    explicitFacetGuides: WeakSet<IRPlotAxisGuide>;
    frameByScope: Map<string, CoordinateFrame>;
  },
): CompiledFacetPanel => {
  const { node, options, viewPolicy, compileMarkEntry } = input;
  const { panel, panelAxisGuides, panelFrameGuides, panelMarkDataViews, panelNode, panelLayout, frameResolution } =
    prepared;
  const { facetArea, rowLabelWidth, panelWidth, panelHeight, panelStrideX, panelStrideY } = metrics;

  frameByScope.set(panel.id, frameResolution.frame);
  const axisFontSize = options.layout?.fontSize ?? DEFAULT_FONT_SIZE;
  const visibleAxisGuides = panelAxisGuides.filter(isAxisGuide);
  validateCoordinateGuideBatch(frameResolution.frame, frameResolution.guides, visibleAxisGuides);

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
            axes: resolveCoordinateAxisInputs(
              frameResolution.frame.roleScales ?? {},
              missingAxisGuides,
              frameResolution.axisTicksByRole,
            ),
            logicalRanges: frameResolution.logicalRanges,
            fontSize: axisFontSize,
            ...(panelLayout?.labelGap !== undefined ? { labelGap: panelLayout.labelGap } : {}),
            textMeasurer: options.textMeasurer,
          }).map((layout, index) => [missingAxisGuides[index], layout] as const),
        );
  const visibleAxisLayouts = visibleAxisGuides.map(guide =>
    frameAxisLayoutByGuide.has(guide)
      ? (frameAxisLayoutByGuide.get(guide) ?? null)
      : (missingLayoutByGuide?.get(guide) ?? null),
  );

  const { gridGuides, explicitDispatchedGridGuides } = collectDispatchedGridGuides(facetGuides, {
    targets: guide => doesAxisGridTargetFacetPanel(guide, panel, viewPolicy),
    isExplicit: guide => explicitFacetGuides.has(guide),
  });

  // 声明级图元目标引用校验在空数据场景下也必须于编译期执行
  assertMarkTargetReferences(panelNode.marks, node.marks);

  const facetContext: JsonObject = { id: panel.facet.id };
  if (panel.row !== undefined) facetContext.row = panel.row;
  if (panel.column !== undefined) facetContext.column = panel.column;
  const panelContext: JsonObject = { coordinateView: panel.id, facet: facetContext };

  const translateX = facetArea.x + rowLabelWidth + panel.columnIndex * panelStrideX;
  const translateY = facetArea.y + panel.rowIndex * panelStrideY;
  const marks: Array<CompiledFacetMarkEntry> = [];

  for (const view of panelMarkDataViews) {
    const entry = compileMarkEntry(
      view,
      frameResolution.frame,
      { width: panelWidth, height: panelHeight },
      frameResolution.projection,
    );
    if (entry !== null) marks.push(entry);
  }

  return {
    panel,
    panelMarks: panelNode.marks,
    frameResolution,
    visibleAxisGuides,
    visibleAxisLayouts,
    axisFontSize,
    gridGuides,
    explicitGridGuides: explicitDispatchedGridGuides,
    hasExplicitGridFilter: input.shouldRejectGrid !== undefined,
    panelContext,
    translateX,
    translateY,
    marks,
  };
};

/** 执行分面网格的数据分组、面板坐标框架收敛、标题带与图元编译（纯领域，零 Core IR） */
export const compileFacetPlot = (input: FacetCompileInput): CompiledFacetPlan => {
  const {
    node,
    rootDataView,
    facets,
    coordinateScopes,
    viewLayout,
    viewPolicy,
    allGuides,
    lineageOptions,
    preparedData,
    markPadding,
    warningCollector,
    registries,
    executeMarkTransform,
    setFacetChannelViews,
    setPanelRowOffset,
    compileRootLegends,
  } = input;

  if (!coordinateScopes.scopes.some(scope => scope.id === coordinateScopes.defaultScope)) {
    throw new RetikzPlotError(`plot: default coordinate view "${coordinateScopes.defaultScope}" is not registered`);
  }

  const usedFacetScopeIds = new Set(coordinateScopes.scopes.map(scope => scope.id));
  const panels = facets.flatMap(facet => resolveFacetPanels(facet, rootDataView.rows, usedFacetScopeIds));
  if (preparedData !== undefined) {
    assertPreparedPlotDataMatchesScopes(node, preparedData, panels);
  }

  const panelMarkResults = panels.map((panel, panelIndex) => {
    const panelDataView = createDataView(panel.rows, rootDataView.model);
    return {
      panelDataView,
      markResults: node.marks.map((mark, markIndex) =>
        doesItemMatchFacet(mark, panel.facet)
          ? executeMarkTransform(mark, markIndex, panelDataView, preparedData?.panels[panelIndex]?.[markIndex])
          : undefined,
      ),
    };
  });

  const sharedFacetMarkDataViews: Array<MarkDataView> = node.marks.map((mark, markIndex) => {
    let rowOffset = 0;
    const scopedDataViews: Array<DataView> = [];
    for (const [index, result] of panelMarkResults.entries()) {
      if (!doesItemMatchFacet(mark, panels[index].facet)) continue;
      const markResult = result.markResults[markIndex];
      if (markResult === undefined) continue;
      const markView = markResult.markDataView;
      setPanelRowOffset(markView, rowOffset);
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

  const sharedViewsByFacet = new Map(
    facets.map(facet => [facet, sharedFacetMarkDataViews.filter(view => doesItemMatchFacet(view.mark, facet))]),
  );
  setFacetChannelViews(sharedFacetMarkDataViews);

  const markLineages =
    lineageOptions === undefined
      ? undefined
      : node.marks.map((_mark, markIndex) => ({
          events: panelMarkResults.flatMap(panelResult => panelResult.markResults[markIndex]?.lineage?.events ?? []),
        }));

  const metrics = calculateFacetGridMetrics(input, panels);
  const headers = compileFacetHeaders(input, panels, metrics);
  const facetLayout = mergeArrangementLayout(viewLayout, facets[0]);
  const matchingFacetGuides = allGuides.filter(
    guide => isAxisGuide(guide) && facets.some(facet => doesItemMatchFacet(guide, facet)),
  );
  const facetGuides = withAxisGapOffsets(matchingFacetGuides, facetLayout?.axisGap);
  const explicitFacetGuides = new WeakSet<IRPlotAxisGuide>();
  facetGuides.forEach((guide, index) => {
    const source = matchingFacetGuides[index];
    if (isAxisGuide(guide) && isAxisGuide(source) && input.shouldRejectGrid?.(source) === true) {
      explicitFacetGuides.add(guide);
    }
  });

  for (const guide of facetGuides) {
    if (!isAxisGuide(guide)) continue;

    const hasSelectedTarget = panels.some(
      panel =>
        doesItemMatchFacet(guide, panel.facet) &&
        resolveAxisGridApplyTo(guide, mergeArrangementPolicy(viewPolicy, panel.facet), {
          hasFacets: true,
          hasScaffolds: false,
        }) === AxisGridApplyTo.Selected,
    );
    if (!hasSelectedTarget) continue;

    const count = panels.filter(panel => doesAxisGridTargetFacetPanel(guide, panel, viewPolicy)).length;
    if (count === 0) {
      throw new RetikzPlotError(
        `plot: axis grid selector for dimension "${guide.dimension}" matches no target facet panel`,
      );
    }
  }

  const buildPanelFrames = (): Array<PreparedFacetPanel> =>
    panels.map((panel, panelIndex) => {
      const panelAxisGuides = facetGuides.filter(guide =>
        shouldKeepOuterSharedAxisForPanel(guide, panel, viewPolicy, metrics.maxRowIndex),
      );
      const panelFrameGuides = facetGuides.filter(
        guide =>
          shouldKeepOuterSharedAxisForPanel(guide, panel, viewPolicy, metrics.maxRowIndex) &&
          doesAxisConsumeFacetPanelLayout(guide, panel, viewPolicy),
      );
      const panelResult = panelMarkResults[panelIndex];
      const panelDataView = panelResult.panelDataView;
      const panelMarkDataViews = panelResult.markResults
        .flatMap(markResult => (markResult === undefined ? [] : [markResult.markDataView]))
        .filter(view => doesItemMatchFacet(view.mark, panel.facet));
      const roleMarkDataViews: Record<string, Array<MarkDataView>> = {};

      for (const [role, sharing] of Object.entries(mergeArrangementPolicy(viewPolicy, panel.facet)?.scale ?? {})) {
        if (sharing === 'independent') roleMarkDataViews[role] = panelMarkDataViews;
      }

      const panelNode: IRPlot = {
        ...node,
        coordinate: panel.facet.coordinate,
        view: undefined,
        marks: panelMarkDataViews.map(view => view.mark),
        guides: panelFrameGuides,
      };
      const panelLayout: ViewLayout | undefined = mergeArrangementLayout(viewLayout, panel.facet);
      const frameResolution = convergeFacetFrame(
        input,
        panel,
        panelNode,
        { width: metrics.panelWidth, height: metrics.panelHeight },
        {
          panelDataView,
          panelMarkDataViews,
          panelFrameGuides,
          panelLayout,
          roleMarkDataViews,
          sharedFacetViews: sharedViewsByFacet.get(panel.facet),
        },
      );

      return {
        panel,
        panelAxisGuides,
        panelFrameGuides,
        panelMarkDataViews,
        panelNode,
        panelLayout,
        frameResolution,
      };
    });

  let preparedPanels = warningCollector.runMuted(() => buildPanelFrames());
  if (markPadding !== undefined) {
    let stable = false;

    for (let pass = 0; pass < 12; pass += 1) {
      if (markPadding.finishLayout()) {
        stable = true;
        break;
      }
      markPadding.beginLayout();
      preparedPanels = warningCollector.runMuted(() => buildPanelFrames());
    }

    if (!stable) throw new RetikzPlotError('mark domainPadding facet layout did not converge');
  }

  const frameByScope = new Map<string, CoordinateFrame>();
  const compiledPanels = preparedPanels.map(prepared =>
    compileFacetPanel(input, prepared, {
      metrics,
      facetGuides,
      explicitFacetGuides,
      frameByScope,
    }),
  );

  const legends = compileRootLegends(
    metrics.facetArea,
    sharedFacetMarkDataViews.filter(view => facets.some(facet => doesItemMatchFacet(view.mark, facet))),
  );

  const facetContentWidth = metrics.rowLabelWidth + metrics.maxColumnIndex * metrics.panelStrideX + metrics.panelWidth;
  const facetContentHeight =
    metrics.maxRowIndex * metrics.panelStrideY + metrics.panelHeight + metrics.columnLabelHeight;

  return {
    panels: compiledPanels,
    headers,
    facetArea: metrics.facetArea,
    contentSize: { width: facetContentWidth, height: facetContentHeight },
    legends,
    markDataViews: sharedFacetMarkDataViews,
    ...(markLineages === undefined ? {} : { markLineages }),
    frameByScope,
  };
};
