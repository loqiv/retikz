import type { IRChild, IRNode, IRScope } from '@retikz/core';
import type { DataLineageOptions, DataLineageRun, DataTransformResult, DataView, ScaleDefinition } from '@retikz/data';
import { createDataView } from '@retikz/data';
import type { JsonObject } from '@retikz/foundation';
import type { BoundsRect, NumericRange, Position, Vector2 } from '@retikz/math';

import type {
  AnchorRegistry,
  AnyCoordinateDefinition,
  AnyPositionAdjustmentDefinition,
  CoordinateFrame,
  DimensionRole,
  MarkChannels,
  MarkTargetResolution,
  PreparedPlotData,
  ProvenanceContext,
} from '../../contract';
import { buildRootMeta, formatIdentifierSlug, isDimensionRole, readCoordinateScaleNames } from '../../contract';
import { RetikzPlotError } from '../../error';
import type {
  CanonicalPlotGuideTheme,
  CoordinateFrameResolution,
  CoordinateResolveContext,
  CoordinateScopeRegistry,
  FacetGrid,
  FacetLabelDimension,
  FacetPanel,
  FacetScalar,
  GridTargetSelector,
  MarkDataView,
  MarkPaddingContext,
  ViewLayout,
  ViewPolicy,
} from '../../resolve';
import {
  resolveAxisGridApplyTo,
  axisGridSelectorOf,
  buildFacetLabelGroups,
  doesFacetValueMatch,
  doesItemMatchFacet,
  expandFacetDimensions,
  resolveFacetHeaderLabelRotation,
  facetHeaderLabelStyleOf,
  resolveFacetLabelText,
  isAxisGuide,
  isFacetHeaderVisible,
  mergeArrangementLayout,
  mergeArrangementPolicy,
  mergeViewMargin,
  requireCoordinateDefinition,
  resolveCoordinateFrame,
  resolveFacetPanels,
  resolveMarkOperation,
  resolveMarkTargets,
  resolveViewAxisPolicy,
  withAxisGapOffsets,
} from '../../resolve';
import type { IRPlot, IRPlotAxisGuide, IRPlotGuide, IRPlotLegendGuide, IRPlotMark } from '../../schemas';
import { AxisGridApplyTo, PlotLayerZIndex, PlotMark } from '../../schemas';
import { DEFAULT_FONT_SIZE } from '../../shared';
import { createAnchorRegistry } from '../anchors';
import type { PlotWarningCollector } from '../diagnostics';
import { lowerCoordinateAxis, lowerCoordinateGrid } from '../guide';
import { calculateMarkPlacementRangeOverrides } from '../placement';
import { assertPreparedPlotDataMatchesScopes, resolveMarkOutputModel } from './data-scopes';
import { calculateLegendReserve } from './legend';
import type { PlotLayoutOptions, PreparedPlotRegistries } from './types';
import type { ScopedPlacementRanges } from './view';
import {
  arePlacementRangesEqual,
  assertPlacementRangeCompatible,
  inspectRenderedPathLayer,
  intersectContainmentRanges,
  resolveLogicalRoleRanges,
  buildPlotAreaBorderNode,
  buildPlotBackgroundNode,
  withEnabledAxisGrid,
  withGuideMasterColor,
  withScopeContext,
} from './view';

type FacetStructuralScope = Readonly<{
  markDataView: MarkDataView;
  frame: CoordinateFrame;
  offset: Vector2;
  channels?: MarkChannels;
  scopeContext?: JsonObject;
  renderedSeries?: ReadonlySet<string | number>;
}>;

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
  roleRangeOverrides: Partial<Record<DimensionRole, NumericRange>> | undefined;
}>;

/** 分面下沉阶段需要的运行时依赖与回调 */
export type FacetLoweringInput = Readonly<{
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
  resolveCachedMarkChannels: (source: MarkDataView) => MarkChannels;
  buildCoordinateContext: (
    source: IRPlot,
    frameDataView: DataView,
    guides: Array<IRPlotGuide>,
    overrides?: Partial<CoordinateResolveContext>,
  ) => CoordinateResolveContext;
  lowerMarkLayer: (
    view: MarkDataView,
    frame: CoordinateFrame,
    dimensions: { width: number; height: number },
    target: { anchors: AnchorRegistry; targets: MarkTargetResolution | undefined; scopeContext?: JsonObject },
  ) => IRChild | null;
  lowerRootLegends: (area: BoundsRect, views: Array<MarkDataView>) => Array<IRScope>;
}>;

/** 分面下沉完成后的场景与数据产物增量 */
export type FacetLoweringOutput = Readonly<{
  child: IRChild;
  markDataViews: Array<MarkDataView>;
  markLineages?: Array<DataLineageRun>;
  frameByScope: Map<string, CoordinateFrame>;
  structuralScopes: Array<FacetStructuralScope>;
}>;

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

  return { ...scoped, id: `${plotId}.view.${formatIdentifierSlug(panelId)}.${localId}` };
};

const calculateFacetGridMetrics = (input: FacetLoweringInput, panels: ReadonlyArray<FacetPanel>): FacetGridMetrics => {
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

const buildFacetLabelScope = (
  resolvedTheme: CanonicalPlotGuideTheme,
  facet: FacetGrid,
  dimension: FacetLabelDimension,
  level: number,
  { startIndex, span, value, rect }: { startIndex: number; span: number; value: FacetScalar; rect: BoundsRect },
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
  const rotate = resolveFacetHeaderLabelRotation(facet, dimension);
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
        text: resolveFacetLabelText(facet, dimension, level, value),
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

const buildFacetLabelScopes = (
  input: FacetLoweringInput,
  panels: ReadonlyArray<FacetPanel>,
  metrics: FacetGridMetrics,
): Array<IRScope> => {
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
        labels.push(buildFacetLabelScope(resolvedTheme, facet, 'column', level, { ...group, rect }));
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
        labels.push(buildFacetLabelScope(resolvedTheme, facet, 'row', level, { ...group, rect }));
      }
    }

    return labels;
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

const resolveFacetFrameWithPlacement = (
  input: FacetLoweringInput,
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
): {
  resolution: CoordinateFrameResolution;
  roleRangeOverrides: Partial<Record<DimensionRole, NumericRange>> | undefined;
} => {
  const {
    options,
    hasPlacementMark,
    markPadding,
    coordinateRegistry,
    scaleRegistry,
    registries,
    positionAdjustmentRegistry,
    buildCoordinateContext,
    resolveCachedMarkChannels,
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
  ) as Partial<Record<DimensionRole, NumericRange>>;

  let currentRanges: ScopedPlacementRanges = new Map();
  let finalRoleRangeOverrides: Partial<Record<DimensionRole, NumericRange>> | undefined;
  let didConverge = false;

  for (let pass = 0; pass < 12; pass += 1) {
    const nextByRole: Partial<Record<DimensionRole, NumericRange>> = {};

    for (const view of panelMarkDataViews) {
      const { dataView, mark } = view;
      const operationResolution = resolveMarkOperation(mark, { registry: markRegistry });
      if (
        !operationResolution.operation.properties ||
        !('placement' in operationResolution.operation.properties) ||
        operationResolution.operation.properties.placement === undefined
      ) {
        continue;
      }

      const markChannels = resolveCachedMarkChannels(view);
      const markRanges = calculateMarkPlacementRangeOverrides(
        operationResolution,
        dataView.rows,
        {
          frame: resolution.frame,
          channels: markChannels,
          dimensions: panelSize,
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
        if (!isDimensionRole(role)) continue;
        if (panelNode.coordinate !== undefined) {
          assertPlacementRangeCompatible(
            panelNode,
            panelNode.coordinate,
            role,
            { candidateRange, boundaryRange: boundaryRanges[role] },
            { coordinateRegistry, scaleRegistry, positionScalePolicies: options.definitions?.positionScalePolicies },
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
    finalRoleRangeOverrides = resolveLogicalRoleRanges(nextByRole, panelScaleNames, panelScaleByName);
    resolution = resolveCoordinateFrame(panelNode, frameContext(finalRoleRangeOverrides));
  }

  if (!didConverge) {
    throw new RetikzPlotError(`plot: position adjustment containment did not converge for facet panel "${panel.id}"`);
  }

  return { resolution, roleRangeOverrides: finalRoleRangeOverrides };
};

const lowerFacetPanelScope = (
  input: FacetLoweringInput,
  prepared: PreparedFacetPanel,
  {
    metrics,
    facetGuides,
    frameByScope,
    structuralScopes,
  }: {
    metrics: FacetGridMetrics;
    facetGuides: ReadonlyArray<IRPlotGuide>;
    frameByScope: Map<string, CoordinateFrame>;
    structuralScopes: Array<FacetStructuralScope>;
  },
): IRScope => {
  const { node, options, viewPolicy, resolvedTheme, provenance, resolveCachedMarkChannels, lowerMarkLayer } = input;
  const {
    panel,
    panelAxisGuides,
    panelFrameGuides,
    panelMarkDataViews,
    panelNode,
    panelLayout,
    frameResolution,
    roleRangeOverrides,
  } = prepared;
  const { facetArea, rowLabelWidth, panelWidth, panelHeight, panelStrideX, panelStrideY } = metrics;

  frameByScope.set(panel.id, frameResolution.frame);
  const guideRoleRangeOverrides = roleRangeOverrides === undefined ? undefined : {};
  const visibleAxisGuides = panelAxisGuides.filter(isAxisGuide);
  const frameAxisGuides = panelFrameGuides.filter(isAxisGuide);
  const frameAxisSlotByGuide = new Map<IRPlotAxisGuide, IRScope | null>(
    frameAxisGuides.map((guide, index) => [guide, frameResolution.axisLayerSlots[index] ?? null] as const),
  );
  const missingAxisGuides = visibleAxisGuides.filter(guide => !frameAxisSlotByGuide.has(guide));
  const panelAxisLayers =
    missingAxisGuides.length === 0
      ? visibleAxisGuides
          .map(guide => frameAxisSlotByGuide.get(guide) ?? null)
          .filter((layer): layer is IRScope => layer !== null)
      : (() => {
          const loweredMissing = lowerCoordinateAxis(frameResolution.frame, {
            guides: missingAxisGuides,
            fontSize: options.layout?.fontSize ?? DEFAULT_FONT_SIZE,
            ...(panelLayout?.labelGap !== undefined ? { labelGap: panelLayout.labelGap } : {}),
            textMeasurer: options.textMeasurer,
            axisTicksByRole: frameResolution.axisTicksByRole,
            ...(guideRoleRangeOverrides !== undefined ? { roleRangeOverrides: guideRoleRangeOverrides } : {}),
            ...(provenance !== undefined ? { provenance } : {}),
          });
          const missingSlotByGuide = new Map<IRPlotAxisGuide, IRScope | null>(
            missingAxisGuides.map((guide, index) => [guide, loweredMissing[index] ?? null] as const),
          );
          return visibleAxisGuides
            .map(guide =>
              frameAxisSlotByGuide.has(guide)
                ? (frameAxisSlotByGuide.get(guide) ?? null)
                : (missingSlotByGuide.get(guide) ?? null),
            )
            .filter((layer): layer is IRScope => layer !== null);
        })();

  const panelGridGuides: Array<IRPlotAxisGuide> = [];
  const explicitPanelGridGuides = new Set<IRPlotAxisGuide>();
  for (const guide of facetGuides) {
    if (!isAxisGuide(guide) || !doesAxisGridTargetFacetPanel(guide, panel, viewPolicy)) continue;
    const dispatched = withEnabledAxisGrid(guide, undefined);
    panelGridGuides.push(dispatched);
    if (input.shouldRejectGrid?.(guide) === true) explicitPanelGridGuides.add(dispatched);
  }
  const panelGridLayers = lowerCoordinateGrid(
    frameResolution.frame,
    {
      guides: panelGridGuides,
      axisTicksByRole: frameResolution.axisTicksByRole,
      ...(guideRoleRangeOverrides !== undefined ? { roleRangeOverrides: guideRoleRangeOverrides } : {}),
      ...(provenance !== undefined ? { provenance } : {}),
    },
    ...(input.shouldRejectGrid !== undefined
      ? [{ shouldRejectGrid: (guide: IRPlotAxisGuide) => explicitPanelGridGuides.has(guide) }]
      : []),
  );

  const facetContext: JsonObject = { id: panel.facet.id };
  if (panel.row !== undefined) facetContext.row = panel.row;
  if (panel.column !== undefined) facetContext.column = panel.column;
  const panelContext: JsonObject = { coordinateView: panel.id, facet: facetContext };

  const masterColor = resolvedTheme.typography.textColor ?? 'currentColor';
  const backgroundNode = buildPlotBackgroundNode(
    frameResolution.plotArea,
    frameResolution.frame,
    resolvedTheme.plotArea?.fill,
    masterColor,
  );
  const borderNode = buildPlotAreaBorderNode(
    frameResolution.plotArea,
    frameResolution.frame,
    resolvedTheme.plotArea?.border,
    masterColor,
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
    if (view.mark.type === PlotMark.Path) {
      const renderedSeries = new Set<string | number>();
      if (!inspectRenderedPathLayer(layer, renderedSeries)) continue;
      structuralScopes.push({
        markDataView: view,
        frame: frameResolution.frame,
        offset: [translateX, translateY],
        scopeContext: panelContext,
        ...(provenance !== undefined && view.mark.encodings.series !== undefined ? { renderedSeries } : {}),
      });
    } else if (view.mark.type !== PlotMark.Link) {
      structuralScopes.push({
        markDataView: view,
        frame: frameResolution.frame,
        offset: [translateX, translateY],
        ...(view.mark.type === PlotMark.Interval ? { channels: resolveCachedMarkChannels(view) } : {}),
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
        withGuideMasterColor(withFacetGuideContext(layer, panelContext, node.id, panel.id), masterColor),
      ),
      ...markLayers,
      ...(borderNode ? [borderNode] : []),
      ...panelAxisLayers.map(layer =>
        withGuideMasterColor(withFacetGuideContext(layer, panelContext, node.id, panel.id), masterColor),
      ),
    ],
  };

  if (translateX === 0 && translateY === 0) return base;

  return {
    ...base,
    transforms: [{ kind: 'translate', x: translateX, y: translateY }],
  };
};

/** 执行分面网格的数据分组、面板坐标框架收敛、标题带与图元下沉 */
export const lowerFacetPlot = (input: FacetLoweringInput): FacetLoweringOutput => {
  const {
    node,
    rootDataView,
    facets,
    coordinateScopes,
    viewLayout,
    viewPolicy,
    allGuides,
    provenance,
    lineageOptions,
    preparedData,
    markPadding,
    warningCollector,
    registries,
    executeMarkTransform,
    setFacetChannelViews,
    setPanelRowOffset,
    lowerRootLegends,
  } = input;
  const markRegistry = registries.marks;

  if (!coordinateScopes.scopes.some(scope => scope.id === coordinateScopes.defaultScope)) {
    throw new RetikzPlotError(`plot: default coordinate view "${coordinateScopes.defaultScope}" is not registered`);
  }

  const usedFacetScopeIds = new Set(coordinateScopes.scopes.map(scope => scope.id));
  const panels = facets.flatMap(facet => resolveFacetPanels(facet, rootDataView.rows, usedFacetScopeIds));
  if (preparedData !== undefined) {
    assertPreparedPlotDataMatchesScopes(node, preparedData, panels, markRegistry);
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
  const facetLabelScopes = buildFacetLabelScopes(input, panels, metrics);
  const facetLayout = mergeArrangementLayout(viewLayout, facets[0]);
  const facetGuides = withAxisGapOffsets(
    allGuides.filter(guide => isAxisGuide(guide) && facets.some(facet => doesItemMatchFacet(guide, facet))),
    facetLayout?.axisGap,
  );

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

  const resolvePanelFrames = (): Array<PreparedFacetPanel> =>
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
      const { resolution: frameResolution, roleRangeOverrides } = resolveFacetFrameWithPlacement(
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

  const frameByScope = new Map<string, CoordinateFrame>();
  const structuralScopes: Array<FacetStructuralScope> = [];
  const panelScopes = preparedPanels.map(prepared =>
    lowerFacetPanelScope(input, prepared, {
      metrics,
      facetGuides,
      frameByScope,
      structuralScopes,
    }),
  );

  const children: Array<IRChild> = [
    ...panelScopes,
    ...facetLabelScopes,
    ...lowerRootLegends(
      metrics.facetArea,
      sharedFacetMarkDataViews.filter(view => facets.some(facet => doesItemMatchFacet(view.mark, facet))),
    ),
  ];

  const inner: IRScope = { type: 'scope', localNamespace: true, children };
  const innerContent: IRScope = provenance ? { ...inner, meta: buildRootMeta(provenance.dataReference) } : inner;

  if (node.id === undefined) {
    return {
      child: innerContent,
      markDataViews: sharedFacetMarkDataViews,
      ...(markLineages === undefined ? {} : { markLineages }),
      frameByScope,
      structuralScopes,
    };
  }

  const facetContentWidth = metrics.rowLabelWidth + metrics.maxColumnIndex * metrics.panelStrideX + metrics.panelWidth;
  const facetContentHeight =
    metrics.maxRowIndex * metrics.panelStrideY + metrics.panelHeight + metrics.columnLabelHeight;
  const plotAreaCarrier: IRNode = {
    type: 'node',
    id: `${node.id}.plotArea`,
    position: [metrics.facetArea.x + facetContentWidth / 2, metrics.facetArea.y + facetContentHeight / 2],
    shape: 'rectangle',
    style: { opacity: 0 },
    layout: { minimumSize: { width: facetContentWidth, height: facetContentHeight }, padding: 0 },
  };

  return {
    child: { type: 'scope', id: node.id, children: [innerContent, plotAreaCarrier] },
    markDataViews: sharedFacetMarkDataViews,
    ...(markLineages === undefined ? {} : { markLineages }),
    frameByScope,
    structuralScopes,
  };
};
