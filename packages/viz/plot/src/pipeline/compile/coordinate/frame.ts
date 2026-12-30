import type { JsonObject } from '@retikz/foundation';
import type { BoundsRect, NumericRange } from '@retikz/math';

import type { AnyCoordinateDefinition, CoordinateFrame } from '../../../contract';
import { bindCoordinateScaleNames } from '../../../contract';
import { RetikzPlotError } from '../../../error';
import type {
  CoordinateArrangement,
  CoordinateFrameResolution,
  CoordinateScopeRegistryEntry,
  MarkDataView,
  ScaffoldTrack,
  SharedScaffold,
  ViewSpacing,
  ViewPolicy,
} from '../../../resolve';
import {
  axisGridSelectorOf,
  axisGuideScopeIdOf,
  coordinateScopeIdOf,
  doesCoordinateScopeMatchSelector,
  isAxisGuide,
  mergeArrangementSpacing,
  mergeArrangementPolicy,
  mergeViewMargin,
  orientNumericRange,
  readParsedCoordinateScaleNames,
  requireCoordinateDefinition,
  resolveAxisGridApplyTo,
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
import type { PlotCompileRuntime } from '../runtime';
import { buildCoordinateResolveContext } from '../runtime';
import type { ScopedPlacementRanges } from './view';
import {
  assertSelectedGridHasTargets,
  collectDispatchedGridGuides,
  intersectContainmentRanges,
  isBoundRoleReversed,
  isCoordinateRoleReversed,
} from './view';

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

/** 单次 scoped frame 编排的只读查询索引 */
type ScopedFramesIndex = Readonly<{
  markDataViews: ReadonlyArray<MarkDataView>;
  placementRoleRangeOverridesByScope: ScopedPlacementRanges | undefined;
  scopeById: Map<string, CoordinateScopeRegistryEntry>;
  scaffoldById: Map<string, SharedScaffold>;
  trackScopesByScaffold: Map<string, Array<CoordinateScopeRegistryEntry>>;
  scaffoldMarkDataViewsById: Map<string, Array<MarkDataView>>;
  scaffoldScaleNamesById: Map<string, Partial<Record<DimensionRole, string>>>;
  scaleByName: Map<string, IRPlotScaleOperation>;
  scaleNames: Map<CoordinateScopeRegistryEntry, Partial<Record<DimensionRole, string>>>;
}>;

/** 单次 scoped frame 编排的可变记忆化与环检测状态 */
type ScopedFramesState = Readonly<{
  compiledFrames: Map<string, CompiledScopedFrame>;
  scaffoldFrames: Map<string, CoordinateFrameResolution>;
  compilingFrames: Set<string>;
}>;

type ScopedFramesRuntime = Readonly<{
  compileRuntime: PlotCompileRuntime;
  index: ScopedFramesIndex;
  state: ScopedFramesState;
}>;

type TrackScopeOverrides = Readonly<{
  effectiveScopeCoordinate: IRPlotCoordinateOperation;
  roleMarkDataViews: Record<string, Array<MarkDataView>>;
  roleRangeOverrides: Partial<Record<DimensionRole, NumericRange>>;
  guideRoleRanges: Partial<Record<DimensionRole, NumericRange>>;
}>;

const buildScopeContext = (hasView: boolean, scope: CoordinateScopeRegistryEntry): JsonObject => {
  if (!hasView) return {};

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

const requireRoleRange = (frame: CoordinateFrame, role: DimensionRole, scopeDescription: string): NumericRange => {
  const range = frame.roles[role]?.scale?.range;
  if (range === undefined) {
    throw new RetikzPlotError(`plot: ${scopeDescription} does not expose a scale range for role "${role}"`);
  }

  return range;
};

const calculateTrackBandRange = (
  range: NumericRange,
  track: ScaffoldTrack,
  scaffold: SharedScaffold,
  viewSpacing: ViewSpacing | undefined,
): NumericRange => {
  const delta = range[1] - range[0];
  const start = range[0] + delta * track.band.start;
  const end = range[0] + delta * track.band.end;
  const gap = mergeArrangementSpacing(viewSpacing, scaffold)?.trackGap ?? 0;
  if (gap === 0) return [start, end];

  const ordered = scaffold.tracks
    .filter(candidate => candidate.band.role === track.band.role)
    .sort((a, b) => (a.order ?? 0) - (b.order ?? 0) || a.band.start - b.band.start || a.band.end - b.band.end);
  const index = ordered.findIndex(candidate => candidate.id === track.id);
  const count = ordered.length;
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
  scope.placement?.kind === 'track' ? runtime.index.scaffoldById.get(scope.placement.scaffold) : undefined;

const getScopePolicy = (runtime: ScopedFramesRuntime, scope: CoordinateScopeRegistryEntry): ViewPolicy | undefined =>
  mergeArrangementPolicy(runtime.compileRuntime.env.viewResolution.policy, scopeArrangementOf(runtime, scope));

const coordinateScaleNameOf = (
  runtime: ScopedFramesRuntime,
  scope: CoordinateScopeRegistryEntry,
  role: DimensionRole,
): string | undefined => runtime.index.scaleNames.get(scope)?.[role];

const isScopeRoleReversed = (
  runtime: ScopedFramesRuntime,
  scope: CoordinateScopeRegistryEntry,
  role: DimensionRole,
): boolean => isBoundRoleReversed(runtime.index.scaleNames.get(scope), role, runtime.index.scaleByName);

const doesScopeShareAxisRole = (
  runtime: ScopedFramesRuntime,
  source: CoordinateScopeRegistryEntry,
  target: CoordinateScopeRegistryEntry,
  dimension: DimensionRole,
): boolean => {
  if (source.id === target.id) return true;
  if (source.placement?.kind === 'track' && target.placement?.kind === 'track') {
    if (source.placement.scaffold === target.placement.scaffold) {
      const scaffold = runtime.index.scaffoldById.get(source.placement.scaffold);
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
  const { coordinateScopes, policyContext } = runtime.compileRuntime.env.viewResolution;
  const sourceScope = runtime.index.scopeById.get(axisGuideScopeIdOf(guide, coordinateScopes.defaultScope));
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
  const { allGuides, viewResolution } = runtime.compileRuntime.env;
  const { coordinateScopes, policyContext } = viewResolution;

  assertSelectedGridHasTargets(
    allGuides,
    guide => {
      const sourceScope = runtime.index.scopeById.get(axisGuideScopeIdOf(guide, coordinateScopes.defaultScope));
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
  const cached = runtime.state.scaffoldFrames.get(scaffold.id);
  if (cached !== undefined) return cached;

  const { compileRuntime, index } = runtime;
  const { env } = compileRuntime;
  const { spacing: viewSpacing } = env.viewResolution;
  const scaffoldRoles = requireCoordinateRoles(scaffold.coordinate, env.coordinateRegistry);
  for (const role of scaffold.sharedRoles) {
    assertSupportedRole(role, scaffoldRoles, `scaffold "${scaffold.id}" shared role`);
  }
  for (const track of scaffold.tracks) {
    assertSupportedRole(track.band.role, scaffoldRoles, `coordinate view "${scaffold.id}" track band role`);
  }

  const scaffoldMarkDataViews = index.scaffoldMarkDataViewsById.get(scaffold.id) ?? [];
  const scaffoldNode: IRPlot = {
    ...env.node,
    coordinate: scaffold.coordinate,
    view: undefined,
    marks: scaffoldMarkDataViews.map(view => view.mark),
    guides: [],
  };
  const scaffoldSpacing = mergeArrangementSpacing(viewSpacing, scaffold);
  const resolved = resolveCoordinateFrame(
    scaffoldNode,
    buildCoordinateResolveContext(compileRuntime, scaffoldNode, env.rootDataView, [], {
      margin: mergeViewMargin(scaffoldSpacing?.padding, env.options.layout?.margin, env.themeTokens),
      labelGap: scaffoldSpacing?.labelGap,
      markDataViews: scaffoldMarkDataViews,
    }),
  );
  runtime.state.scaffoldFrames.set(scaffold.id, resolved);

  return resolved;
};

const isOuterTrackForGuide = (
  viewSpacing: ViewSpacing | undefined,
  scaffold: SharedScaffold,
  track: ScaffoldTrack,
  guide: IRPlotAxisGuide,
  scaffoldFrame: CoordinateFrame,
): boolean => {
  if (!scaffold.sharedRoles.includes(guide.dimension)) return true;
  if (guide.placement?.kind === AxisPlacementKind.Origin) return true;

  const sameBandTracks = scaffold.tracks.filter(candidate => candidate.band.role === track.band.role);
  if (sameBandTracks.length <= 1) return true;

  const bandRole = track.band.role;
  if (!isDimensionRole(bandRole)) return false;
  const baseBandRange = requireRoleRange(scaffoldFrame, bandRole, `scaffold "${scaffold.id}"`);
  const bandExtents = sameBandTracks.map(candidate => {
    const [s, e] = calculateTrackBandRange(baseBandRange, candidate, scaffold, viewSpacing);
    return { id: candidate.id, start: s, end: e, lo: Math.min(s, e), hi: Math.max(s, e) };
  });
  const current = bandExtents.find(entry => entry.id === track.id);
  if (current === undefined) return false;

  const placement = guide.placement;
  const isCyclicBand = isDimensionRole(track.band.role) && scaffoldFrame.roles[track.band.role]?.cyclic === true;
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
  scaffoldFrame: CoordinateFrame,
): TrackScopeOverrides => {
  const { compileRuntime, index } = runtime;
  const { coordinateRegistry, viewResolution } = compileRuntime.env;
  const { spacing: viewSpacing } = viewResolution;
  const { scaleByName } = index;

  const roleMarkDataViews: Record<string, Array<MarkDataView>> = {};
  const roleRangeOverrides: Partial<Record<DimensionRole, NumericRange>> = {};
  const guideRoleRanges: Partial<Record<DimensionRole, NumericRange>> = {};
  let effectiveScopeCoordinate = scope.coordinate;

  const scopeRoles = requireCoordinateRoles(scope.coordinate, coordinateRegistry);
  const scaffoldRoles = requireCoordinateRoles(scaffold.coordinate, coordinateRegistry);
  const scaffoldTrackScopes = index.trackScopesByScaffold.get(scaffold.id) ?? [];
  const scaffoldMarkDataViews = index.scaffoldMarkDataViewsById.get(scaffold.id) ?? [];
  const scaffoldScaleNames = index.scaffoldScaleNamesById.get(scaffold.id) ?? {};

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
    const effectiveBindings = new Set<string>();
    for (const trackScope of scaffoldTrackScopes) {
      const resolvedBinding = coordinateScaleNameOf(runtime, trackScope, role) ?? scaffoldBound;
      if (resolvedBinding !== undefined) effectiveBindings.add(resolvedBinding);
    }
    if (effectiveBindings.size > 1) {
      throw new RetikzPlotError(
        `plot: track arrangement "${scaffold.id}" shared role "${role}" has conflicting scale bindings: ${[...effectiveBindings].join(', ')}`,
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
  assignOrientedRange(trackBandRole, calculateTrackBandRange(baseBandRange, track, scaffold, viewSpacing));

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
  const { coordinateScopes, policyContext, spacing } = runtime.compileRuntime.env.viewResolution;

  return guideCandidates.filter(guide => {
    if (!isAxisGuide(guide)) return true;
    const policy = resolveViewAxisPolicy(getScopePolicy(runtime, scope), policyContext, guide.dimension);
    if (policy === 'none') return false;

    if (trackContext !== undefined) {
      const { scaffold, track, scaffoldFrame } = trackContext;
      const sourceScopeId = axisGuideScopeIdOf(guide, coordinateScopes.defaultScope);
      const sourceScope = runtime.index.scopeById.get(sourceScopeId);
      const sourceInScaffold =
        sourceScope?.placement?.kind === 'track' && sourceScope.placement.scaffold === scaffold.id;
      if (policy === 'outerShared' && scaffold.sharedRoles.includes(guide.dimension) && sourceInScaffold) {
        if (!isOuterTrackForGuide(spacing, scaffold, track, guide, scaffoldFrame.frame)) return false;
        if (sourceScopeId === scope.id || guide.coordinateView === undefined) return true;

        const sourcePlacement = sourceScope.placement;
        const sourceTrack =
          sourcePlacement?.kind === 'track'
            ? scaffold.tracks.find(candidate => candidate.id === sourcePlacement.track)
            : undefined;
        if (
          sourceTrack === undefined ||
          isOuterTrackForGuide(spacing, scaffold, sourceTrack, guide, scaffoldFrame.frame)
        ) {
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
  const cached = runtime.state.compiledFrames.get(scope.id);
  if (cached !== undefined) return cached;
  if (runtime.state.compilingFrames.has(scope.id)) {
    throw new RetikzPlotError(`plot: overlay coordinate view cycle detected at "${scope.id}"`);
  }

  const { compileRuntime, index, state } = runtime;
  const {
    node,
    rootDataView,
    options,
    themeTokens,
    coordinateRegistry,
    viewResolution,
    allGuides,
    allGuidesWithViewGap,
    explicitGridGuides,
    provenance,
  } = compileRuntime.env;
  const { markDataViews, placementRoleRangeOverridesByScope } = index;
  const { coordinateScopes } = viewResolution;

  state.compilingFrames.add(scope.id);
  const targetPlotArea =
    scope.placement?.kind === CoordinateViewPlacementKind.Overlay
      ? getOrCreateScopedFrame(runtime, index.scopeById.get(scope.placement.target) ?? scope).plotArea
      : undefined;
  const trackPlacement = scope.placement?.kind === 'track' ? scope.placement : undefined;
  const scaffold = trackPlacement !== undefined ? index.scaffoldById.get(trackPlacement.scaffold) : undefined;
  const track =
    scaffold !== undefined && trackPlacement !== undefined
      ? scaffold.tracks.find(candidate => candidate.id === trackPlacement.track)
      : undefined;
  const scaffoldFrame = scaffold !== undefined ? getOrCreateScaffoldFrame(runtime, scaffold) : undefined;

  const trackOverrides =
    scaffold !== undefined && track !== undefined && scaffoldFrame !== undefined
      ? calculateTrackScopeOverrides(runtime, scope, scaffold, track, scaffoldFrame.frame)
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
        const viewScope = index.scopeById.get(coordinateScopeIdOf(view.mark, coordinateScopes.defaultScope));
        return viewScope !== undefined && coordinateScaleNameOf(runtime, viewScope, role) === scaleName;
      });
      if (sharedViews.length > scopedMarkDataViews.length) roleMarkDataViews[role] = sharedViews;
    }
  }

  const scopedArrangement = scopeArrangementOf(runtime, scope);
  const scopedSpacing = mergeArrangementSpacing(viewResolution.spacing, scopedArrangement);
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
    scopedArrangement === undefined ? rawScopedGuides : withAxisGapOffsets(rawScopedGuides, scopedSpacing?.axisGap);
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
    isExplicit: guide => explicitGridGuides.has(guide),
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
    buildCoordinateResolveContext(compileRuntime, scopedNode, rootDataView, scopedAxisSourceGuides, {
      margin: mergeViewMargin(scopedSpacing?.padding, options.layout?.margin, themeTokens),
      labelGap: scopedSpacing?.labelGap,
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

  const scopeContext = buildScopeContext(node.view !== undefined, scope);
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

  state.compilingFrames.delete(scope.id);
  state.compiledFrames.set(scope.id, compiled);

  return compiled;
};

/** 编译多视图中 root、overlay、track 与 scaffold 的共享 frame（纯领域，零 Core IR） */
export const compileScopedFrames = (
  compileRuntime: PlotCompileRuntime,
  markDataViews: ReadonlyArray<MarkDataView>,
  placementRoleRangeOverridesByScope?: ScopedPlacementRanges,
): ScopedFramesCompileResult => {
  const { node, width, height, coordinateRegistry, viewResolution } = compileRuntime.env;
  const { facets: viewFacets, scaffolds: viewScaffolds, coordinateScopes } = viewResolution;

  const trackScopesByScaffold = new Map<string, Array<CoordinateScopeRegistryEntry>>();
  for (const scope of coordinateScopes.scopes) {
    if (scope.placement?.kind !== 'track') continue;
    const entries = trackScopesByScaffold.get(scope.placement.scaffold) ?? [];
    entries.push(scope);
    trackScopesByScaffold.set(scope.placement.scaffold, entries);
  }

  const scaffoldMarkDataViewsById = new Map<string, Array<MarkDataView>>();
  const scaffoldScaleNamesById = new Map<string, Partial<Record<DimensionRole, string>>>();
  for (const scaffold of viewScaffolds) {
    const scopeIds = new Set((trackScopesByScaffold.get(scaffold.id) ?? []).map(scope => scope.id));
    scaffoldMarkDataViewsById.set(
      scaffold.id,
      markDataViews.filter(view => scopeIds.has(coordinateScopeIdOf(view.mark, coordinateScopes.defaultScope))),
    );
    scaffoldScaleNamesById.set(scaffold.id, readParsedCoordinateScaleNames(scaffold.coordinate, coordinateRegistry));
  }

  const runtime: ScopedFramesRuntime = {
    compileRuntime,
    index: {
      markDataViews,
      placementRoleRangeOverridesByScope,
      scopeById: new Map(coordinateScopes.scopes.map(scope => [scope.id, scope] as const)),
      scaffoldById: new Map(viewScaffolds.map(scaffold => [scaffold.id, scaffold] as const)),
      trackScopesByScaffold,
      scaffoldMarkDataViewsById,
      scaffoldScaleNamesById,
      scaleByName: new Map(node.scales.map(scale => [scale.name, scale] as const)),
      scaleNames: new Map(
        coordinateScopes.scopes.map(
          scope => [scope, readParsedCoordinateScaleNames(scope.coordinate, coordinateRegistry)] as const,
        ),
      ),
    },
    state: {
      compiledFrames: new Map(),
      scaffoldFrames: new Map(),
      compilingFrames: new Set(),
    },
  };

  if (viewFacets.length === 0) assertSelectedGridTargetsScopes(runtime);

  const scopedFrames = coordinateScopes.scopes.map(scope => getOrCreateScopedFrame(runtime, scope));
  const plotArea = scopedFrames[0]?.plotArea ?? { x: 0, y: 0, width, height };

  return {
    scopeById: runtime.index.scopeById,
    scopedFrames,
    plotArea,
  };
};
