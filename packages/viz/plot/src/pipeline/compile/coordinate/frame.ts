import type { DataView } from '@retikz/data';
import type { JsonObject } from '@retikz/foundation';
import type { BoundsRect, NumericRange } from '@retikz/math';

import type { AnyCoordinateDefinition } from '../../../contract';
import { bindCoordinateScaleNames } from '../../../contract';
import { RetikzPlotError } from '../../../error';
import type {
  CoordinateArrangement,
  CoordinateFrameResolution,
  CoordinateResolveContext,
  CoordinateScopeRegistryEntry,
  MarkDataView,
  ScaffoldTrack,
  SharedScaffold,
  ViewLayout,
  ViewPolicy,
  ViewResolution,
} from '../../../resolve';
import {
  resolveAxisGridApplyTo,
  axisGridSelectorOf,
  axisGuideScopeIdOf,
  coordinateScopeIdOf,
  isAxisGuide,
  doesCoordinateScopeMatchSelector,
  mergeArrangementLayout,
  mergeArrangementPolicy,
  mergeViewMargin,
  orientNumericRange,
  readParsedCoordinateScaleNames,
  requireCoordinateDefinition,
  resolveCoordinateFrame,
  resolveViewAxisPolicy,
  withAxisGapOffsets,
} from '../../../resolve';
import type {
  IRPlot,
  IRPlotAxisGuide,
  IRPlotCoordinateOperation,
  IRPlotGuide,
  IRPlotScaleOperation,
} from '../../../schemas';
import { AxisGridApplyTo, AxisPlacementKind, CoordinateViewPlacementKind, TrackFrameMode } from '../../../schemas';
import type { DimensionRole } from '../../../shared';
import { DEFAULT_FONT_SIZE, isDimensionRole } from '../../../shared';
import type { ProvenanceContext } from '../../provenance';
import type { PlotLayoutOptions } from '../types';
import {
  assertSelectedGridHasTargets,
  collectDispatchedGridGuides,
  intersectContainmentRanges,
  isBoundRoleReversed,
  isCoordinateRoleReversed,
} from './view';

/** scoped/scaffold frame 编译所需的显式上下文 */
export type ScopedFramesCompileContext = Readonly<{
  /** 与根和分面共享的坐标解析依赖，按当前视图投影行与布局 */
  buildCoordinateContext: (
    source: IRPlot,
    view: DataView,
    guides: Array<IRPlotGuide>,
    overrides?: Partial<CoordinateResolveContext>,
  ) => CoordinateResolveContext;
  /** 本次 Plot 使用的坐标定义 */
  coordinateRegistry: ReadonlyMap<string, AnyCoordinateDefinition>;
  /** 当前待编译的 Plot 源描述 */
  node: IRPlot;
  /** 根级变换后的数据行与字段模型 */
  dataView: DataView;
  /** 当前 Plot 的绘制宽度 */
  width: number;
  /** 当前 Plot 的绘制高度 */
  height: number;
  /** 当前编译使用的运行时能力与覆盖选项 */
  options: PlotLayoutOptions;
  /** 各 mark 局部变换后的有效数据视图 */
  markDataViews: Array<MarkDataView>;
  /** 视图解析结果（布局、策略、分面、轨道与作用域） */
  viewResolution: ViewResolution;
  /** 当前 Plot 的完整辅助图元声明 */
  allGuides: Array<IRPlotGuide>;
  /** 已应用多视图间距偏移的辅助图元声明 */
  allGuidesWithViewGap: Array<IRPlotGuide>;
  /** 当前 Plot 启用溯源时的上下文，供网格层下沉复用 */
  provenance?: ProvenanceContext;
  /** 判断自定义无网格坐标帧在遇到某条 axis guide 时是否应因显式启用 `grid` 而报错 */
  shouldRejectGrid: (guide: IRPlotAxisGuide) => boolean;
  /** placement containment 对各 coordinate scope 提出的 role range 收窄 */
  placementRoleRangeOverridesByScope?: ReadonlyMap<string, Partial<Record<DimensionRole, NumericRange>>>;
}>;

/** 单个作用域稳定后待下沉坐标轴与网格的纯领域编译结果 */
export type CompiledScopedFrame = CoordinateFrameResolution & {
  scopeId: string;
  axisGuides: ReadonlyArray<IRPlotAxisGuide>;
  axisFontSize: number;
  gridGuides: ReadonlyArray<IRPlotAxisGuide>;
  explicitDispatchedGridGuides: ReadonlySet<IRPlotAxisGuide>;
  guideRoleRanges?: Partial<Record<DimensionRole, NumericRange>>;
  scopeContext: JsonObject;
  provenance?: ProvenanceContext;
};

/** scoped/scaffold frame 编译结果及后续 mark 编译与下沉需要的 scope 查询 */
export type ScopedFramesCompileResult = {
  /** 按视图身份索引的坐标作用域 */
  scopeById: Map<string, CoordinateScopeRegistryEntry>;
  /** 各作用域最终待下沉的引导输入（零 Core IR） */
  scopedFrames: ReadonlyArray<CompiledScopedFrame>;
  /** 布局计算得到的绘图区矩形 */
  plotArea: BoundsRect;
};

type ScopedFramesRuntime = {
  readonly context: ScopedFramesCompileContext;
  readonly scopeById: Map<string, CoordinateScopeRegistryEntry>;
  readonly scaffoldById: Map<string, SharedScaffold>;
  readonly trackScopesByScaffold: Map<string, Array<CoordinateScopeRegistryEntry>>;
  readonly scaleByName: Map<string, IRPlotScaleOperation>;
  readonly scaleNames: Map<CoordinateScopeRegistryEntry, Partial<Record<DimensionRole, string>>>;
  readonly compiledFrames: Map<string, CompiledScopedFrame>;
  readonly scaffoldFrames: Map<string, CoordinateFrameResolution>;
  readonly compilingFrames: Set<string>;
};

type TrackScopeOverrides = Readonly<{
  effectiveScopeCoordinate: IRPlotCoordinateOperation;
  roleMarkDataViews: Record<string, Array<MarkDataView>>;
  roleRangeOverrides: Partial<Record<DimensionRole, NumericRange>>;
  guideRoleRanges: Partial<Record<DimensionRole, NumericRange>>;
}>;

const buildScopeContext = (node: IRPlot, scope: CoordinateScopeRegistryEntry): JsonObject => {
  if (node.view === undefined) return {};

  const scopeMeta: JsonObject = { coordinateView: scope.id };
  if (scope.placement?.kind === 'track') {
    scopeMeta.arrangement = scope.placement.scaffold;
    scopeMeta.track = scope.placement.track;
  }

  return scopeMeta;
};

const requireCoordinateRoles = (
  coordinate: IRPlotCoordinateOperation,
  coordinateRegistry: ReadonlyMap<string, AnyCoordinateDefinition>,
): ReadonlySet<DimensionRole> => new Set(requireCoordinateDefinition(coordinate, coordinateRegistry).roles);

function assertSupportedRole(
  role: string,
  roles: ReadonlySet<DimensionRole>,
  subject: string,
): asserts role is DimensionRole {
  if (!isDimensionRole(role) || !roles.has(role)) {
    throw new RetikzPlotError(`plot: ${subject} "${role}" is not supported by its coordinate`);
  }
}

const requireRoleRange = (
  frameResolution: CoordinateFrameResolution,
  role: DimensionRole,
  scopeDescription: string,
): NumericRange => {
  const range = frameResolution.frame.roleScales?.[role]?.range();
  if (range === undefined) {
    throw new RetikzPlotError(`plot: ${scopeDescription} does not expose a scale range for role "${role}"`);
  }

  return range;
};

const findTrackBandIndex = (scaffold: SharedScaffold, track: ScaffoldTrack): { index: number; count: number } => {
  const ordered = scaffold.tracks
    .filter(candidate => candidate.band.role === track.band.role)
    .sort((a, b) => (a.order ?? 0) - (b.order ?? 0) || a.band.start - b.band.start || a.band.end - b.band.end);
  return { index: ordered.findIndex(candidate => candidate.id === track.id), count: ordered.length };
};

const calculateTrackBandRange = (
  range: NumericRange,
  track: ScaffoldTrack,
  scaffold: SharedScaffold,
  viewLayout: ViewLayout | undefined,
): NumericRange => {
  const delta = range[1] - range[0];
  const start = range[0] + delta * track.band.start;
  const end = range[0] + delta * track.band.end;
  const gap = mergeArrangementLayout(viewLayout, scaffold)?.trackGap ?? 0;
  if (gap === 0) return [start, end];

  const { index, count } = findTrackBandIndex(scaffold, track);
  const direction = delta >= 0 ? 1 : -1;
  const adjustedStart = start + (index > 0 ? direction * (gap / 2) : 0);
  const adjustedEnd = end - (index >= 0 && index < count - 1 ? direction * (gap / 2) : 0);
  if ((delta >= 0 && adjustedStart >= adjustedEnd) || (delta < 0 && adjustedStart <= adjustedEnd)) {
    throw new RetikzPlotError(`plot: trackGap ${gap} leaves no range for track "${track.id}"`);
  }

  return [adjustedStart, adjustedEnd];
};

const scopeArrangementOf = (
  runtime: ScopedFramesRuntime,
  scope: CoordinateScopeRegistryEntry,
): CoordinateArrangement | undefined =>
  scope.placement?.kind === 'track' ? runtime.scaffoldById.get(scope.placement.scaffold) : undefined;

const getScopeLayout = (runtime: ScopedFramesRuntime, scope: CoordinateScopeRegistryEntry): ViewLayout | undefined =>
  mergeArrangementLayout(runtime.context.viewResolution.layout, scopeArrangementOf(runtime, scope));

const getScopePolicy = (runtime: ScopedFramesRuntime, scope: CoordinateScopeRegistryEntry): ViewPolicy | undefined =>
  mergeArrangementPolicy(runtime.context.viewResolution.policy, scopeArrangementOf(runtime, scope));

const coordinateScaleNameOf = (
  runtime: ScopedFramesRuntime,
  scope: CoordinateScopeRegistryEntry,
  role: DimensionRole,
): string | undefined => runtime.scaleNames.get(scope)?.[role];

const isScopeRoleReversed = (
  runtime: ScopedFramesRuntime,
  scope: CoordinateScopeRegistryEntry,
  role: DimensionRole,
): boolean => isBoundRoleReversed(runtime.scaleNames.get(scope), role, runtime.scaleByName);

const doesScopeShareAxisRole = (
  runtime: ScopedFramesRuntime,
  source: CoordinateScopeRegistryEntry,
  target: CoordinateScopeRegistryEntry,
  dimension: DimensionRole,
): boolean => {
  if (source.id === target.id) return true;
  if (source.placement?.kind === 'track' && target.placement?.kind === 'track') {
    if (source.placement.scaffold === target.placement.scaffold) {
      const scaffold = runtime.scaffoldById.get(source.placement.scaffold);
      if (scaffold?.sharedRoles.includes(dimension)) return true;
    }
  }

  const sourceScale = coordinateScaleNameOf(runtime, source, dimension);
  const targetScale = coordinateScaleNameOf(runtime, target, dimension);
  return sourceScale !== undefined && sourceScale === targetScale;
};

const doesAxisGridTargetScope = (
  runtime: ScopedFramesRuntime,
  guide: IRPlotAxisGuide,
  scope: CoordinateScopeRegistryEntry,
): boolean => {
  const { coordinateScopes, policyContext } = runtime.context.viewResolution;
  const sourceScope = runtime.scopeById.get(axisGuideScopeIdOf(guide, coordinateScopes.defaultScope));
  if (sourceScope === undefined) return false;

  const applyTo = resolveAxisGridApplyTo(guide, getScopePolicy(runtime, sourceScope), policyContext);
  switch (applyTo) {
    case null:
    case AxisGridApplyTo.None:
      return false;
    case AxisGridApplyTo.Local:
      return sourceScope.id === scope.id;
    case AxisGridApplyTo.All:
      return isDimensionRole(guide.dimension) && doesScopeShareAxisRole(runtime, sourceScope, scope, guide.dimension);
  }

  const selector = axisGridSelectorOf(guide);
  return selector !== undefined && doesCoordinateScopeMatchSelector(selector, scope);
};

const assertSelectedGridTargetsScopes = (runtime: ScopedFramesRuntime): void => {
  const { allGuides, viewResolution } = runtime.context;
  const { coordinateScopes, policyContext } = viewResolution;

  assertSelectedGridHasTargets(
    allGuides,
    guide => {
      const sourceScope = runtime.scopeById.get(axisGuideScopeIdOf(guide, coordinateScopes.defaultScope));
      return (
        sourceScope !== undefined &&
        resolveAxisGridApplyTo(guide, getScopePolicy(runtime, sourceScope), policyContext) === AxisGridApplyTo.Selected
      );
    },
    guide => coordinateScopes.scopes.some(scope => doesAxisGridTargetScope(runtime, guide, scope)),
    'target scope',
  );
};

const getOrCreateScaffoldFrame = (
  runtime: ScopedFramesRuntime,
  scaffold: SharedScaffold,
): CoordinateFrameResolution => {
  const cached = runtime.scaffoldFrames.get(scaffold.id);
  if (cached !== undefined) return cached;

  const { context } = runtime;
  const { coordinateScopes, layout: viewLayout } = context.viewResolution;
  const scaffoldRoles = requireCoordinateRoles(scaffold.coordinate, context.coordinateRegistry);
  for (const role of scaffold.sharedRoles) {
    assertSupportedRole(role, scaffoldRoles, `scaffold "${scaffold.id}" shared role`);
  }
  for (const track of scaffold.tracks) {
    assertSupportedRole(track.band.role, scaffoldRoles, `coordinate view "${scaffold.id}" track band role`);
  }

  const scaffoldScopeIds = new Set((runtime.trackScopesByScaffold.get(scaffold.id) ?? []).map(scope => scope.id));
  const scaffoldMarkDataViews = context.markDataViews.filter(view =>
    scaffoldScopeIds.has(coordinateScopeIdOf(view.mark, coordinateScopes.defaultScope)),
  );
  const scaffoldNode: IRPlot = {
    ...context.node,
    coordinate: scaffold.coordinate,
    view: undefined,
    marks: scaffoldMarkDataViews.map(view => view.mark),
    guides: [],
  };
  const scaffoldLayout = mergeArrangementLayout(viewLayout, scaffold);
  const resolved = resolveCoordinateFrame(
    scaffoldNode,
    context.buildCoordinateContext(scaffoldNode, context.dataView, [], {
      margin: mergeViewMargin(scaffoldLayout?.padding, context.options.layout?.margin),
      labelGap: scaffoldLayout?.labelGap,
      markDataViews: scaffoldMarkDataViews,
    }),
  );
  runtime.scaffoldFrames.set(scaffold.id, resolved);

  return resolved;
};

const isOuterTrackForGuide = (
  runtime: ScopedFramesRuntime,
  scaffold: SharedScaffold,
  track: ScaffoldTrack,
  guide: IRPlotAxisGuide,
  scaffoldFrame: CoordinateFrameResolution,
): boolean => {
  if (!scaffold.sharedRoles.includes(guide.dimension)) return true;
  if (guide.placement?.kind === AxisPlacementKind.Origin) return true;

  const sameBandTracks = scaffold.tracks.filter(candidate => candidate.band.role === track.band.role);
  if (sameBandTracks.length <= 1) return true;

  const bandRole = track.band.role;
  if (!isDimensionRole(bandRole)) return false;
  const baseBandRange = requireRoleRange(scaffoldFrame, bandRole, `scaffold "${scaffold.id}"`);
  const bandExtents = sameBandTracks.map(candidate => {
    const [s, e] = calculateTrackBandRange(baseBandRange, candidate, scaffold, runtime.context.viewResolution.layout);
    return { id: candidate.id, start: s, end: e, lo: Math.min(s, e), hi: Math.max(s, e) };
  });
  const current = bandExtents.find(entry => entry.id === track.id);
  if (current === undefined) return false;

  const placement = guide.placement;
  const isCyclicBand =
    isDimensionRole(track.band.role) && scaffoldFrame.frame.adjustmentBoundary?.isCyclic(track.band.role) === true;
  if (
    isCyclicBand ||
    (placement?.kind === AxisPlacementKind.Edge && (placement.edge === 'start' || placement.edge === 'end'))
  ) {
    const targetBound =
      placement?.kind === AxisPlacementKind.Edge && placement.edge === 'end' ? baseBandRange[1] : baseBandRange[0];
    const distanceOf = (entry: (typeof bandExtents)[number]): number =>
      Math.min(Math.abs(entry.start - targetBound), Math.abs(entry.end - targetBound));
    const minDistance = Math.min(...bandExtents.map(distanceOf));
    return Math.abs(distanceOf(current) - minDistance) <= 1e-6;
  }

  const preferMin =
    placement?.kind === AxisPlacementKind.Edge && (placement.edge === 'inner' || placement.edge === 'outer')
      ? placement.edge === 'inner'
      : track.band.role === 'y'
        ? (placement?.kind === AxisPlacementKind.Side && placement.side === 'top') ||
          (placement?.kind === AxisPlacementKind.Edge && placement.edge === 'top')
        : track.band.role === 'x'
          ? !(
              (placement?.kind === AxisPlacementKind.Side && placement.side === 'right') ||
              (placement?.kind === AxisPlacementKind.Edge && placement.edge === 'right')
            )
          : true;

  if (preferMin) {
    const minLo = Math.min(...bandExtents.map(entry => entry.lo));
    return Math.abs(current.lo - minLo) <= 1e-6;
  }
  const maxHi = Math.max(...bandExtents.map(entry => entry.hi));
  return Math.abs(current.hi - maxHi) <= 1e-6;
};

/** 计算 track 视图从所属 scaffold 继承的共享比例尺绑定与角色 range 覆盖 */
const calculateTrackScopeOverrides = (
  runtime: ScopedFramesRuntime,
  scope: CoordinateScopeRegistryEntry,
  scaffold: SharedScaffold,
  track: ScaffoldTrack,
  scaffoldFrame: CoordinateFrameResolution,
): TrackScopeOverrides => {
  const { context, scaleByName } = runtime;
  const { coordinateRegistry, markDataViews, viewResolution } = context;
  const { coordinateScopes, layout: viewLayout } = viewResolution;

  const roleMarkDataViews: Record<string, Array<MarkDataView>> = {};
  const roleRangeOverrides: Partial<Record<DimensionRole, NumericRange>> = {};
  const guideRoleRanges: Partial<Record<DimensionRole, NumericRange>> = {};
  let effectiveScopeCoordinate = scope.coordinate;

  const scopeRoles = requireCoordinateRoles(scope.coordinate, coordinateRegistry);
  const scaffoldRoles = requireCoordinateRoles(scaffold.coordinate, coordinateRegistry);
  const scaffoldTrackScopes = runtime.trackScopesByScaffold.get(scaffold.id) ?? [];
  const scaffoldScopeIds = new Set(scaffoldTrackScopes.map(entry => entry.id));
  const scaffoldMarkDataViews = markDataViews.filter(view =>
    scaffoldScopeIds.has(coordinateScopeIdOf(view.mark, coordinateScopes.defaultScope)),
  );
  const scaffoldScaleNames = readParsedCoordinateScaleNames(scaffold.coordinate, coordinateRegistry);

  const effectiveTrackScalePolicy = getScopePolicy(runtime, scope)?.scale;
  for (const role of Object.keys(effectiveTrackScalePolicy ?? {})) {
    if (!isDimensionRole(role) || !scaffoldRoles.has(role)) {
      throw new RetikzPlotError(
        `plot: track arrangement "${scaffold.id}" policy.scale references unknown coordinate role "${role}"`,
      );
    }
  }

  const sharedScaleRoles = new Set<DimensionRole>();
  for (const role of scaffold.sharedRoles) {
    assertSupportedRole(role, scaffoldRoles, `scaffold "${scaffold.id}" shared role`);
    sharedScaleRoles.add(role);
  }
  for (const [role, mode] of Object.entries(effectiveTrackScalePolicy ?? {})) {
    if (mode === 'shared' && isDimensionRole(role)) sharedScaleRoles.add(role);
  }

  const inheritedSharedScaleBindings: Partial<Record<DimensionRole, string>> = {};
  for (const role of sharedScaleRoles) {
    const scaffoldBound = scaffoldScaleNames[role];
    const explicitBindings = new Set<string>();
    const effectiveBindings = new Set<string>();
    for (const trackScope of scaffoldTrackScopes) {
      const trackBound = coordinateScaleNameOf(runtime, trackScope, role);
      if (trackBound !== undefined) explicitBindings.add(trackBound);
      const resolvedBinding = trackBound ?? scaffoldBound;
      if (resolvedBinding !== undefined) effectiveBindings.add(resolvedBinding);
    }
    const conflictBindings = effectiveBindings.size > 1 ? effectiveBindings : explicitBindings;
    if (conflictBindings.size > 1) {
      throw new RetikzPlotError(
        `plot: track arrangement "${scaffold.id}" shared role "${role}" has conflicting scale bindings: ${[...conflictBindings].join(', ')}`,
      );
    }
    const [sharedBinding] = effectiveBindings;
    if (
      effectiveBindings.size === 1 &&
      coordinateScaleNameOf(runtime, scope, role) === undefined &&
      scopeRoles.has(role)
    ) {
      inheritedSharedScaleBindings[role] = sharedBinding;
    }
  }

  if (Object.keys(inheritedSharedScaleBindings).length > 0) {
    effectiveScopeCoordinate = bindCoordinateScaleNames(
      requireCoordinateDefinition(scope.coordinate, coordinateRegistry),
      scope.coordinate,
      inheritedSharedScaleBindings,
    );
  }

  const assignOrientedRange = (role: DimensionRole, rawRange: NumericRange): void => {
    const scaffoldReversed = isCoordinateRoleReversed(scaffold.coordinate, role, coordinateRegistry, scaleByName);
    const logicalRange = orientNumericRange(rawRange, scaffoldReversed);
    roleRangeOverrides[role] = logicalRange;
    guideRoleRanges[role] = orientNumericRange(logicalRange, isScopeRoleReversed(runtime, scope, role));
  };

  for (const role of scaffold.sharedRoles) {
    if (effectiveTrackScalePolicy?.[role] === 'independent') {
      throw new RetikzPlotError(
        `plot: track arrangement "${scaffold.id}" cannot mark shared role "${role}" as independent in policy.scale`,
      );
    }
    assertSupportedRole(role, scopeRoles, `scaffold "${scaffold.id}" shared role`);
    roleMarkDataViews[role] = scaffoldMarkDataViews;
    assignOrientedRange(role, requireRoleRange(scaffoldFrame, role, `scaffold "${scaffold.id}"`));
  }

  for (const [role, mode] of Object.entries(effectiveTrackScalePolicy ?? {})) {
    if (mode === 'shared' && !scaffold.sharedRoles.includes(role) && isDimensionRole(role) && scopeRoles.has(role)) {
      roleMarkDataViews[role] = scaffoldMarkDataViews;
    }
  }

  const trackBandRole = track.band.role;
  assertSupportedRole(trackBandRole, scopeRoles, `coordinate view "${scope.id}" track band role`);
  const baseBandRange = requireRoleRange(scaffoldFrame, trackBandRole, `scaffold "${scaffold.id}"`);
  assignOrientedRange(trackBandRole, calculateTrackBandRange(baseBandRange, track, scaffold, viewLayout));

  return { effectiveScopeCoordinate, roleMarkDataViews, roleRangeOverrides, guideRoleRanges };
};

/** 筛选当前坐标作用域应下沉的坐标轴 guide 候选列表 */
const selectScopedAxisGuides = (
  runtime: ScopedFramesRuntime,
  scope: CoordinateScopeRegistryEntry,
  guideCandidates: ReadonlyArray<IRPlotGuide>,
  trackContext?: Readonly<{
    scaffold: SharedScaffold;
    track: ScaffoldTrack;
    scaffoldFrame: CoordinateFrameResolution;
  }>,
): Array<IRPlotGuide> => {
  const { coordinateScopes, policyContext } = runtime.context.viewResolution;

  return guideCandidates.filter(guide => {
    if (!isAxisGuide(guide)) return true;
    const policy = resolveViewAxisPolicy(getScopePolicy(runtime, scope), policyContext, guide.dimension);
    if (policy === 'none') return false;

    if (trackContext !== undefined) {
      const { scaffold, track, scaffoldFrame } = trackContext;
      const sourceScopeId = axisGuideScopeIdOf(guide, coordinateScopes.defaultScope);
      const sourceScope = runtime.scopeById.get(sourceScopeId);
      const sourceInScaffold =
        sourceScope?.placement?.kind === 'track' && sourceScope.placement.scaffold === scaffold.id;
      if (policy === 'outerShared' && scaffold.sharedRoles.includes(guide.dimension) && sourceInScaffold) {
        if (!isOuterTrackForGuide(runtime, scaffold, track, guide, scaffoldFrame)) return false;
        if (sourceScopeId === scope.id || guide.coordinateView === undefined) return true;

        const sourcePlacement = sourceScope.placement;
        const sourceTrack =
          sourcePlacement?.kind === 'track'
            ? scaffold.tracks.find(candidate => candidate.id === sourcePlacement.track)
            : undefined;
        if (sourceTrack === undefined || isOuterTrackForGuide(runtime, scaffold, sourceTrack, guide, scaffoldFrame)) {
          return false;
        }
        const scopeHasOwnAxis = guideCandidates.some(
          candidate =>
            isAxisGuide(candidate) &&
            candidate.dimension === guide.dimension &&
            axisGuideScopeIdOf(candidate, coordinateScopes.defaultScope) === scope.id,
        );
        return !scopeHasOwnAxis;
      }
      return sourceScopeId === scope.id;
    }

    return axisGuideScopeIdOf(guide, coordinateScopes.defaultScope) === scope.id;
  });
};

/** 按依赖顺序递归编译单个坐标作用域的 frame、网格与坐标轴输入 */
const getOrCreateScopedFrame = (
  runtime: ScopedFramesRuntime,
  scope: CoordinateScopeRegistryEntry,
): CompiledScopedFrame => {
  const cached = runtime.compiledFrames.get(scope.id);
  if (cached !== undefined) return cached;
  if (runtime.compilingFrames.has(scope.id)) {
    throw new RetikzPlotError(`plot: overlay coordinate view cycle detected at "${scope.id}"`);
  }

  const { context } = runtime;
  const {
    node,
    dataView,
    options,
    buildCoordinateContext,
    coordinateRegistry,
    markDataViews,
    viewResolution,
    allGuides,
    allGuidesWithViewGap,
    provenance,
    placementRoleRangeOverridesByScope,
  } = context;
  const { coordinateScopes } = viewResolution;

  runtime.compilingFrames.add(scope.id);
  const targetPlotArea =
    scope.placement?.kind === CoordinateViewPlacementKind.Overlay
      ? getOrCreateScopedFrame(runtime, runtime.scopeById.get(scope.placement.target) ?? scope).plotArea
      : undefined;
  const trackPlacement = scope.placement?.kind === 'track' ? scope.placement : undefined;
  const scaffold = trackPlacement !== undefined ? runtime.scaffoldById.get(trackPlacement.scaffold) : undefined;
  const track =
    scaffold !== undefined && trackPlacement !== undefined
      ? scaffold.tracks.find(candidate => candidate.id === trackPlacement.track)
      : undefined;
  const scaffoldFrame = scaffold !== undefined ? getOrCreateScaffoldFrame(runtime, scaffold) : undefined;

  const trackOverrides =
    scaffold !== undefined && track !== undefined && scaffoldFrame !== undefined
      ? calculateTrackScopeOverrides(runtime, scope, scaffold, track, scaffoldFrame)
      : {
          effectiveScopeCoordinate: scope.coordinate,
          roleMarkDataViews: {} as Record<string, Array<MarkDataView>>,
          roleRangeOverrides: {} as Partial<Record<DimensionRole, NumericRange>>,
          guideRoleRanges: {} as Partial<Record<DimensionRole, NumericRange>>,
        };
  const { effectiveScopeCoordinate, roleMarkDataViews, roleRangeOverrides, guideRoleRanges } = trackOverrides;

  for (const [role, placementRange] of Object.entries(placementRoleRangeOverridesByScope?.get(scope.id) ?? {})) {
    if (!isDimensionRole(role)) continue;

    const logicalPlacementRange = orientNumericRange(placementRange, isScopeRoleReversed(runtime, scope, role));
    const currentRange = roleRangeOverrides[role];
    roleRangeOverrides[role] =
      currentRange === undefined
        ? logicalPlacementRange
        : intersectContainmentRanges(currentRange, logicalPlacementRange, role, scope.id);
  }

  const scopedMarkDataViews = markDataViews.filter(
    view => coordinateScopeIdOf(view.mark, coordinateScopes.defaultScope) === scope.id,
  );
  if (scaffold === undefined) {
    for (const role of requireCoordinateRoles(scope.coordinate, coordinateRegistry)) {
      const scaleName = coordinateScaleNameOf(runtime, scope, role);
      if (scaleName === undefined) continue;

      const sharedViews = markDataViews.filter(view => {
        const viewScope = runtime.scopeById.get(coordinateScopeIdOf(view.mark, coordinateScopes.defaultScope));
        return viewScope !== undefined && coordinateScaleNameOf(runtime, viewScope, role) === scaleName;
      });
      if (sharedViews.length > scopedMarkDataViews.length) roleMarkDataViews[role] = sharedViews;
    }
  }

  const scopedArrangement = scopeArrangementOf(runtime, scope);
  const scopedLayout = getScopeLayout(runtime, scope);
  const guideCandidates = scopedArrangement === undefined ? allGuidesWithViewGap : allGuides;
  const rawScopedGuides = selectScopedAxisGuides(
    runtime,
    scope,
    guideCandidates,
    scaffold !== undefined && track !== undefined && scaffoldFrame !== undefined
      ? { scaffold, track, scaffoldFrame }
      : undefined,
  );
  const scopedAxisSourceGuides =
    scopedArrangement === undefined ? rawScopedGuides : withAxisGapOffsets(rawScopedGuides, scopedLayout?.axisGap);
  const rawScopedGuideSet = new Set(rawScopedGuides);
  const provenanceNeedsGridViewId = provenance !== undefined && node.id !== undefined;
  const { gridGuides: scopedGridGuides, explicitDispatchedGridGuides } = collectDispatchedGridGuides(allGuides, {
    targets: guide => doesAxisGridTargetScope(runtime, guide, scope),
    coordinateViewFor: guide => {
      const needsScopeViewId =
        !rawScopedGuideSet.has(guide) ||
        (provenanceNeedsGridViewId && guide.id === undefined && guide.coordinateView !== scope.id);
      return needsScopeViewId ? scope.id : undefined;
    },
    isExplicit: guide => runtime.context.shouldRejectGrid(guide),
  });

  const scopedNode: IRPlot = {
    ...node,
    coordinate: effectiveScopeCoordinate,
    view: undefined,
    marks: scopedMarkDataViews.map(view => view.mark),
    guides: scopedAxisSourceGuides,
  };

  const hasRoleRangeOverrides = Object.keys(roleRangeOverrides).length > 0;
  const hasGuideRoleRanges = Object.keys(guideRoleRanges).length > 0;
  const scopedAxisGuides = scopedAxisSourceGuides.filter(isAxisGuide);
  const rawResolution = resolveCoordinateFrame(
    scopedNode,
    buildCoordinateContext(scopedNode, dataView, scopedAxisSourceGuides, {
      margin: mergeViewMargin(scopedLayout?.padding, options.layout?.margin),
      labelGap: scopedLayout?.labelGap,
      ...(targetPlotArea !== undefined ? { plotAreaOverride: targetPlotArea } : {}),
      ...(scaffoldFrame !== undefined && (scaffold?.frame ?? TrackFrameMode.Shared) === TrackFrameMode.Shared
        ? { plotAreaOverride: scaffoldFrame.plotArea }
        : {}),
      ...(hasRoleRangeOverrides ? { roleRangeOverrides } : {}),
      ...(hasGuideRoleRanges ? { guideRoleRanges } : {}),
      domainPaddingScope: scope.id,
      paddingMarkDataViews: scopedMarkDataViews,
      markDataViews: scopedMarkDataViews,
      ...(Object.keys(roleMarkDataViews).length > 0 ? { roleMarkDataViews } : {}),
    }),
  );

  const scopeContext = buildScopeContext(node, scope);
  const axisFontSize = options.layout?.fontSize ?? DEFAULT_FONT_SIZE;
  const compiled: CompiledScopedFrame = {
    scopeId: scope.id,
    ...rawResolution,
    axisGuides: scopedAxisGuides,
    axisFontSize,
    gridGuides: scopedGridGuides,
    explicitDispatchedGridGuides,
    ...(hasGuideRoleRanges ? { guideRoleRanges } : {}),
    scopeContext,
    ...(provenance !== undefined ? { provenance } : {}),
  };

  runtime.compilingFrames.delete(scope.id);
  runtime.compiledFrames.set(scope.id, compiled);

  return compiled;
};

/** 编译多视图中 root、overlay、track 与 scaffold 的共享 frame（纯领域，零 Core IR） */
export const compileScopedFrames = (context: ScopedFramesCompileContext): ScopedFramesCompileResult => {
  const { node, width, height, coordinateRegistry, viewResolution } = context;
  const { facets: viewFacets, scaffolds: viewScaffolds, coordinateScopes } = viewResolution;

  const trackScopesByScaffold = new Map<string, Array<CoordinateScopeRegistryEntry>>();
  for (const scope of coordinateScopes.scopes) {
    if (scope.placement?.kind !== 'track') continue;
    const entries = trackScopesByScaffold.get(scope.placement.scaffold) ?? [];
    entries.push(scope);
    trackScopesByScaffold.set(scope.placement.scaffold, entries);
  }

  const runtime: ScopedFramesRuntime = {
    context,
    scopeById: new Map(coordinateScopes.scopes.map(scope => [scope.id, scope] as const)),
    scaffoldById: new Map(viewScaffolds.map(scaffold => [scaffold.id, scaffold] as const)),
    trackScopesByScaffold,
    scaleByName: new Map(node.scales.map(scale => [scale.name, scale] as const)),
    scaleNames: new Map(
      coordinateScopes.scopes.map(
        scope => [scope, readParsedCoordinateScaleNames(scope.coordinate, coordinateRegistry)] as const,
      ),
    ),
    compiledFrames: new Map(),
    scaffoldFrames: new Map(),
    compilingFrames: new Set(),
  };

  if (viewFacets.length === 0) assertSelectedGridTargetsScopes(runtime);

  const scopedFrames = coordinateScopes.scopes.map(scope => getOrCreateScopedFrame(runtime, scope));
  const plotArea = scopedFrames[0]?.plotArea ?? { x: 0, y: 0, width, height };

  return {
    scopeById: runtime.scopeById,
    scopedFrames,
    plotArea,
  };
};
