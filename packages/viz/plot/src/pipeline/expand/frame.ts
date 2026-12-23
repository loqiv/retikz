import type { IRScope } from '@retikz/core';
import type { DataView } from '@retikz/data';
import type { JsonObject } from '@retikz/foundation';
import type { BoundsRect } from '@retikz/math';

import type { AnyCoordinateDefinition, CoordinateFrame, DimensionRole, ProvenanceContext } from '../../contract';
import { bindCoordinateScaleNames, readCoordinateScaleNames } from '../../contract';
import { RetikzPlotError } from '../../error';
import { orientNumericRange } from '../../resolve';
import { requireCoordinateDefinition, resolveCoordinateFrame } from '../../resolve/coordinate';
import type { CoordinateFrameResolution, CoordinateResolveContext, MarkDataView } from '../../resolve/coordinate';
import {
  axisGridApplyToOf,
  axisGridSelectorOf,
  axisGuideScopeIdOf,
  coordinateScopeIdOf,
  isAxisGuide,
  matchesCoordinateScope,
  mergeArrangementLayout,
  mergeArrangementPolicy,
  mergeViewMargin,
  viewAxisPolicyOf,
  withAxisGapOffsets,
} from '../../resolve/view';
import type {
  CoordinateArrangement,
  CoordinateScopeRegistry,
  CoordinateScopeRegistryEntry,
  FacetGrid,
  ScaffoldTrack,
  SharedScaffold,
  ViewAxisPolicy,
  ViewLayout,
  ViewResolve,
} from '../../resolve/view';
import {
  AxisGridApplyTo,
  AxisPlacementKind,
  BuiltinPlotCoordinate,
  CoordinateViewPlacementKind,
  ScaffoldFrameMode,
} from '../../schemas';
import type { IRPlot, IRPlotAxisGuide, IRPlotCoordinateOperation, IRPlotGuide } from '../../schemas';
import { lowerFrameGridLayers } from './grid';
import type { PlotLayoutOptions } from './types';
import {
  intersectContainmentRanges,
  isBoundRoleReversed,
  isCoordinateRoleReversed,
  withEnabledAxisGrid,
  withoutAxisGrid,
  withScopeContext,
} from './view';

/** scoped/scaffold frame 解析所需的显式上下文 */
type ScopedFramesResolveContext = {
  /** 与根和分面共享的坐标解析依赖，按当前视图投影行与布局 */
  buildCoordinateContext: (
    source: IRPlot,
    view: DataView,
    guides: Array<IRPlotGuide>,
    overrides?: Partial<CoordinateResolveContext>,
  ) => CoordinateResolveContext;
  /** 本次 Plot 使用的坐标定义 */
  coordinateRegistry: ReadonlyMap<string, AnyCoordinateDefinition>;
  /** 当前待下沉的 Plot 源描述 */
  node: IRPlot;
  /** 根级变换后的数据行与字段模型 */
  dataView: DataView;
  /** 当前 Plot 的绘制宽度 */
  width: number;
  /** 当前 Plot 的绘制高度 */
  height: number;
  /** 当前下沉使用的运行时能力与覆盖选项 */
  options: PlotLayoutOptions;
  /** 各 mark 局部变换后的有效数据视图 */
  markDataViews: Array<MarkDataView>;
  /** 视图区域间距与外边距配置 */
  viewLayout?: ViewLayout;
  /** 各维度的共享尺度与坐标轴策略 */
  viewResolve?: ViewResolve;
  /** 需要展开的分面排列声明 */
  viewFacets: Array<FacetGrid>;
  /** 需要装配的共享轨道排列声明 */
  viewScaffolds: Array<SharedScaffold>;
  /** 影响多视图默认策略的排列存在性 */
  viewPolicyContext: {
    /** 视图结构中是否存在分面排列 */
    hasFacets: boolean;
    /** 视图结构中是否存在共享轨道排列 */
    hasScaffolds: boolean;
  };
  /** 已确定的坐标视图及默认选择 */
  coordinateScopes: CoordinateScopeRegistry;
  /** 当前 Plot 的完整辅助图元声明 */
  allGuides: Array<IRPlotGuide>;
  /** 已应用多视图间距偏移的辅助图元声明 */
  allGuidesWithViewGap: Array<IRPlotGuide>;
  /** 当前 Plot 启用溯源时的上下文，供网格层直出复用 */
  provenance?: ProvenanceContext;
  /** placement containment 对各 coordinate scope 提出的 role range 收窄 */
  placementRoleRangeOverridesByScope?: ReadonlyMap<string, Partial<Record<DimensionRole, readonly [number, number]>>>;
};

/** scoped/scaffold frame 解析结果及后续 facet/mark lowering 需要的 scope 查询 */
type ScopedFramesResolution = {
  /** 按视图身份索引的坐标作用域 */
  scopeById: Map<string, CoordinateScopeRegistryEntry>;
  /** 生成写入输出图元的坐标作用域上下文 */
  scopeContextOf: (scope: CoordinateScopeRegistryEntry) => JsonObject;
  /** 结合显式配置与多视图种类确定指定维度的轴展示策略 */
  axisPolicyFor: (
    resolve: ViewResolve | undefined,
    context: { hasFacets: boolean; hasScaffolds: boolean },
    dimension: DimensionRole,
  ) => ViewAxisPolicy;
  /** 按坐标视图身份索引的有效坐标帧 */
  frameByScope: Map<string, CoordinateFrame>;
  /** 下沉后承载网格线的场景作用域 */
  gridLayers: Array<IRScope>;
  /** 下沉后承载坐标轴的场景作用域 */
  axisLayers: Array<IRScope>;
  /** 布局计算得到的绘图区矩形 */
  plotArea: BoundsRect;
};

/** 解析多视图中 root、overlay、track 与 scaffold 的共享 frame */
export const resolveScopedFrames = (context: ScopedFramesResolveContext): ScopedFramesResolution => {
  const {
    node,
    dataView,
    width,
    height,
    options,
    buildCoordinateContext,
    coordinateRegistry,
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
    placementRoleRangeOverridesByScope,
  } = context;

  const scopeById = new Map(coordinateScopes.scopes.map(scope => [scope.id, scope] as const));
  const scopeContextOf = (scope: CoordinateScopeRegistryEntry): JsonObject => {
    if (node.view === undefined) return {};

    const scopeMeta: JsonObject = { coordinateView: scope.id };
    if (scope.placement?.kind === 'track') {
      scopeMeta.arrangement = scope.placement.scaffold;
      scopeMeta.track = scope.placement.track;
    }

    return scopeMeta;
  };

  const scaffoldById = new Map(viewScaffolds.map(scaffold => [scaffold.id, scaffold] as const));
  const arrangementLayoutOf = (arrangement: CoordinateArrangement | undefined): ViewLayout | undefined =>
    mergeArrangementLayout(viewLayout, arrangement);
  const arrangementResolveOf = (arrangement: CoordinateArrangement | undefined): ViewResolve | undefined =>
    mergeArrangementPolicy(viewResolve, arrangement);
  const scopeArrangementOf = (scope: CoordinateScopeRegistryEntry): CoordinateArrangement | undefined =>
    scope.placement?.kind === 'track' ? scaffoldById.get(scope.placement.scaffold) : undefined;
  const scopeLayoutOf = (scope: CoordinateScopeRegistryEntry): ViewLayout | undefined =>
    arrangementLayoutOf(scopeArrangementOf(scope));
  const scopeResolveOf = (scope: CoordinateScopeRegistryEntry): ViewResolve | undefined =>
    arrangementResolveOf(scopeArrangementOf(scope));
  const axisPolicyFor = (
    resolve: ViewResolve | undefined,
    viewState: { hasFacets: boolean; hasScaffolds: boolean },
    dimension: DimensionRole,
  ): ViewAxisPolicy => viewAxisPolicyOf(resolve, viewState, dimension);

  const rolesOf = (coordinate: IRPlotCoordinateOperation): ReadonlySet<DimensionRole> =>
    new Set(requireCoordinateDefinition(coordinate, coordinateRegistry).roles);

  const assertScaffoldRole = (role: DimensionRole, roles: ReadonlySet<DimensionRole>, scaffoldId: string): void => {
    if (!roles.has(role)) {
      throw new RetikzPlotError(
        `plot: scaffold "${scaffoldId}" shared role "${role}" is not supported by its coordinate`,
      );
    }
  };

  const assertTrackRole = (role: DimensionRole, roles: ReadonlySet<DimensionRole>, scopeId: string): void => {
    if (!roles.has(role)) {
      throw new RetikzPlotError(
        `plot: coordinate view "${scopeId}" track band role "${role}" is not supported by its coordinate`,
      );
    }
  };

  const roleRangeOf = (
    frameResolution: CoordinateFrameResolution,
    role: DimensionRole,
    scopeDescription: string,
  ): readonly [number, number] => {
    const range = frameResolution.frame.roleScales?.[role]?.range();
    if (range === undefined) {
      throw new RetikzPlotError(`plot: ${scopeDescription} does not expose a scale range for role "${role}"`);
    }

    return range;
  };

  const trackIndexOf = (scaffold: SharedScaffold, track: ScaffoldTrack): { index: number; count: number } => {
    const ordered = scaffold.tracks
      .filter(candidate => candidate.band.role === track.band.role)
      .sort((a, b) => (a.order ?? 0) - (b.order ?? 0) || a.band.start - b.band.start || a.band.end - b.band.end);
    return { index: ordered.findIndex(candidate => candidate.id === track.id), count: ordered.length };
  };

  const bandRangeOf = (
    range: readonly [number, number],
    track: ScaffoldTrack,
    scaffold: SharedScaffold,
  ): readonly [number, number] => {
    const delta = range[1] - range[0];
    const start = range[0] + delta * track.band.start;
    const end = range[0] + delta * track.band.end;
    const gap = arrangementLayoutOf(scaffold)?.trackGap ?? 0;
    if (gap === 0) return [start, end];

    const { index, count } = trackIndexOf(scaffold, track);
    const direction = delta >= 0 ? 1 : -1;
    const adjustedStart = start + (index > 0 ? direction * (gap / 2) : 0);
    const adjustedEnd = end - (index >= 0 && index < count - 1 ? direction * (gap / 2) : 0);
    if ((delta >= 0 && adjustedStart >= adjustedEnd) || (delta < 0 && adjustedStart <= adjustedEnd)) {
      throw new RetikzPlotError(`plot: trackGap ${gap} leaves no range for track "${track.id}"`);
    }

    return [adjustedStart, adjustedEnd];
  };

  const trackScopesByScaffold = new Map<string, Array<CoordinateScopeRegistryEntry>>();

  for (const scope of coordinateScopes.scopes) {
    if (scope.placement?.kind !== 'track') continue;

    const entries = trackScopesByScaffold.get(scope.placement.scaffold) ?? [];
    entries.push(scope);
    trackScopesByScaffold.set(scope.placement.scaffold, entries);
  }

  const scaleByName = new Map(node.scales.map(scale => [scale.name, scale] as const));
  const readParsedScaleNames = (coordinate: IRPlotCoordinateOperation) => {
    const definition = requireCoordinateDefinition(coordinate, coordinateRegistry);
    return readCoordinateScaleNames(definition, definition.schema.parse(coordinate) as IRPlotCoordinateOperation);
  };
  const scaleNames = new Map(
    coordinateScopes.scopes.map(scope => [scope, readParsedScaleNames(scope.coordinate)] as const),
  );
  const coordinateScaleNameOf = (scope: CoordinateScopeRegistryEntry, role: DimensionRole) =>
    scaleNames.get(scope)?.[role];
  const isScopeRoleReversed = (scope: CoordinateScopeRegistryEntry, role: DimensionRole): boolean =>
    isBoundRoleReversed(scaleNames.get(scope), role, scaleByName);

  const scopeSharesAxisRole = (
    source: CoordinateScopeRegistryEntry,
    target: CoordinateScopeRegistryEntry,
    dimension: DimensionRole,
  ): boolean => {
    if (source.id === target.id) return true;
    if (source.placement?.kind === 'track' && target.placement?.kind === 'track') {
      if (source.placement.scaffold === target.placement.scaffold) {
        const scaffold = scaffoldById.get(source.placement.scaffold);
        if (scaffold?.sharedRoles.includes(dimension)) return true;
      }
    }

    const sourceScale = coordinateScaleNameOf(source, dimension);
    const targetScale = coordinateScaleNameOf(target, dimension);

    return sourceScale !== undefined && sourceScale === targetScale;
  };

  const axisGridTargetsScope = (guide: IRPlotAxisGuide, scope: CoordinateScopeRegistryEntry): boolean => {
    const sourceScope = scopeById.get(axisGuideScopeIdOf(guide, coordinateScopes.defaultScope));
    if (sourceScope === undefined) return false;

    const applyTo = axisGridApplyToOf(guide, scopeResolveOf(sourceScope), viewPolicyContext);
    switch (applyTo) {
      case null:
        return false;
      case AxisGridApplyTo.None:
        return false;
      case AxisGridApplyTo.Local:
        return sourceScope.id === scope.id;
      case AxisGridApplyTo.All:
        return scopeSharesAxisRole(sourceScope, scope, guide.dimension);
    }

    const selector = axisGridSelectorOf(guide);

    return selector !== undefined && matchesCoordinateScope(selector, scope);
  };

  const gridGuidesForScope = (scope: CoordinateScopeRegistryEntry): Array<IRPlotAxisGuide> =>
    allGuides.flatMap(guide =>
      isAxisGuide(guide) && axisGridTargetsScope(guide, scope) ? [withEnabledAxisGrid(guide, scope.id)] : [],
    );

  const assertSelectedGridTargetsScopes = (): void => {
    for (const guide of allGuides) {
      if (!isAxisGuide(guide)) continue;

      const sourceScope = scopeById.get(axisGuideScopeIdOf(guide, coordinateScopes.defaultScope));
      if (sourceScope === undefined) continue;
      if (axisGridApplyToOf(guide, scopeResolveOf(sourceScope), viewPolicyContext) !== AxisGridApplyTo.Selected)
        continue;

      const count = coordinateScopes.scopes.filter(scope => axisGridTargetsScope(guide, scope)).length;
      if (count === 0) {
        throw new RetikzPlotError(
          `plot: axis grid selector for dimension "${guide.dimension}" matches no target scope`,
        );
      }
    }
  };

  const resolvedFrames = new Map<string, CoordinateFrameResolution & { scopeId: string }>();
  const scaffoldFrames = new Map<string, CoordinateFrameResolution>();
  const resolvingFrames = new Set<string>();

  const resolveScaffoldFrame = (scaffold: SharedScaffold): CoordinateFrameResolution => {
    const cached = scaffoldFrames.get(scaffold.id);
    if (cached !== undefined) return cached;

    const scaffoldRoles = rolesOf(scaffold.coordinate);

    for (const role of scaffold.sharedRoles) assertScaffoldRole(role, scaffoldRoles, scaffold.id);

    for (const track of scaffold.tracks) assertTrackRole(track.band.role, scaffoldRoles, scaffold.id);
    const scaffoldScopeIds = new Set((trackScopesByScaffold.get(scaffold.id) ?? []).map(scope => scope.id));
    const scaffoldMarkDataViews = markDataViews.filter(view =>
      scaffoldScopeIds.has(coordinateScopeIdOf(view.mark, coordinateScopes.defaultScope)),
    );
    const scaffoldNode: IRPlot = {
      ...node,
      coordinate: scaffold.coordinate,
      view: undefined,
      marks: scaffoldMarkDataViews.map(view => view.mark),
      guides: [],
    };
    const scaffoldLayout = arrangementLayoutOf(scaffold);
    const resolved = resolveCoordinateFrame(
      scaffoldNode,
      buildCoordinateContext(scaffoldNode, dataView, [], {
        margin: mergeViewMargin(scaffoldLayout?.padding, options.layout?.margin),
        labelGap: scaffoldLayout?.labelGap,
        markDataViews: scaffoldMarkDataViews,
      }),
    );
    scaffoldFrames.set(scaffold.id, resolved);

    return resolved;
  };

  const isOuterTrackForGuide = (
    scaffold: SharedScaffold,
    track: ScaffoldTrack,
    guide: IRPlotAxisGuide,
    scaffoldFrame: CoordinateFrameResolution,
  ): boolean => {
    if (!scaffold.sharedRoles.includes(guide.dimension)) return true;
    if (guide.placement?.kind === AxisPlacementKind.Origin) return true;

    const sameBandTracks = scaffold.tracks.filter(candidate => candidate.band.role === track.band.role);
    if (sameBandTracks.length <= 1) return true;

    const baseBandRange = roleRangeOf(scaffoldFrame, track.band.role, `scaffold "${scaffold.id}"`);
    const bandExtents = sameBandTracks.map(candidate => {
      const [s, e] = bandRangeOf(baseBandRange, candidate, scaffold);
      return { id: candidate.id, start: s, end: e, lo: Math.min(s, e), hi: Math.max(s, e) };
    });
    const current = bandExtents.find(entry => entry.id === track.id);
    if (current === undefined) return false;

    const placement = guide.placement;
    if (scaffoldFrame.frame.type === BuiltinPlotCoordinate.Polar2D && track.band.role === 'x') {
      const targetAngle =
        placement?.kind === AxisPlacementKind.Edge && placement.edge === 'end' ? baseBandRange[1] : baseBandRange[0];
      const distanceOf = (entry: (typeof bandExtents)[number]): number =>
        Math.min(Math.abs(entry.start - targetAngle), Math.abs(entry.end - targetAngle));
      const minDistance = Math.min(...bandExtents.map(distanceOf));
      return Math.abs(distanceOf(current) - minDistance) <= 1e-6;
    }

    const preferMin = (() => {
      if (scaffoldFrame.frame.type === BuiltinPlotCoordinate.Polar2D) {
        return placement?.kind === AxisPlacementKind.Edge && placement.edge === 'inner';
      }
      if (track.band.role === 'y') {
        return (
          (placement?.kind === AxisPlacementKind.Side && placement.side === 'top') ||
          (placement?.kind === AxisPlacementKind.Edge && placement.edge === 'top')
        );
      }
      if (track.band.role === 'x') {
        return !(
          (placement?.kind === AxisPlacementKind.Side && placement.side === 'right') ||
          (placement?.kind === AxisPlacementKind.Edge && placement.edge === 'right')
        );
      }
      return true;
    })();

    if (preferMin) {
      const minLo = Math.min(...bandExtents.map(entry => entry.lo));
      return Math.abs(current.lo - minLo) <= 1e-6;
    }
    const maxHi = Math.max(...bandExtents.map(entry => entry.hi));
    return Math.abs(current.hi - maxHi) <= 1e-6;
  };

  const resolveScopedFrame = (scope: CoordinateScopeRegistryEntry): CoordinateFrameResolution & { scopeId: string } => {
    const cached = resolvedFrames.get(scope.id);
    if (cached !== undefined) return cached;
    if (resolvingFrames.has(scope.id)) {
      throw new RetikzPlotError(`plot: overlay coordinate view cycle detected at "${scope.id}"`);
    }

    resolvingFrames.add(scope.id);
    const targetPlotArea =
      scope.placement?.kind === CoordinateViewPlacementKind.Overlay
        ? resolveScopedFrame(scopeById.get(scope.placement.target) ?? scope).plotArea
        : undefined;
    const trackPlacement = scope.placement?.kind === 'track' ? scope.placement : undefined;
    const scaffold = trackPlacement !== undefined ? scaffoldById.get(trackPlacement.scaffold) : undefined;
    const track =
      scaffold !== undefined && trackPlacement !== undefined
        ? scaffold.tracks.find(candidate => candidate.id === trackPlacement.track)
        : undefined;
    const scaffoldFrame = scaffold !== undefined ? resolveScaffoldFrame(scaffold) : undefined;
    const roleMarkDataViews: Record<string, Array<MarkDataView>> = {};
    const roleRangeOverrides: Partial<Record<DimensionRole, readonly [number, number]>> = {};
    const guideRoleRangeOverrides: Partial<Record<DimensionRole, readonly [number, number]>> = {};
    let effectiveScopeCoordinate = scope.coordinate;
    if (scaffold !== undefined && track !== undefined && scaffoldFrame !== undefined) {
      const scopeRoles = rolesOf(scope.coordinate);
      const scaffoldRoles = rolesOf(scaffold.coordinate);
      const scaffoldTrackScopes = trackScopesByScaffold.get(scaffold.id) ?? [];
      const scaffoldScopeIds = new Set(scaffoldTrackScopes.map(entry => entry.id));
      const scaffoldMarkDataViews = markDataViews.filter(view =>
        scaffoldScopeIds.has(coordinateScopeIdOf(view.mark, coordinateScopes.defaultScope)),
      );
      const scaffoldScaleNames = readParsedScaleNames(scaffold.coordinate);

      const effectiveTrackScaleResolve = scopeResolveOf(scope)?.scale;
      for (const role of Object.keys(effectiveTrackScaleResolve ?? {})) {
        if (!scaffoldRoles.has(role)) {
          throw new RetikzPlotError(
            `plot: tracks arrangement "${scaffold.id}" resolve.scale references unknown coordinate role "${role}"`,
          );
        }
      }

      const sharedScaleRoles = new Set<DimensionRole>(scaffold.sharedRoles);
      for (const [role, mode] of Object.entries(effectiveTrackScaleResolve ?? {})) {
        if (mode === 'shared') sharedScaleRoles.add(role);
      }

      const inheritedSharedScaleBindings: Partial<Record<DimensionRole, string>> = {};
      for (const role of sharedScaleRoles) {
        const scaffoldBound = scaffoldScaleNames[role];
        const explicitBindings = new Set<string>();
        const effectiveBindings = new Set<string>();
        for (const trackScope of scaffoldTrackScopes) {
          const trackBound = coordinateScaleNameOf(trackScope, role);
          if (trackBound !== undefined) explicitBindings.add(trackBound);
          const resolvedBinding = trackBound ?? scaffoldBound;
          if (resolvedBinding !== undefined) effectiveBindings.add(resolvedBinding);
        }
        const conflictBindings = effectiveBindings.size > 1 ? effectiveBindings : explicitBindings;
        if (conflictBindings.size > 1) {
          throw new RetikzPlotError(
            `plot: tracks arrangement "${scaffold.id}" shared role "${role}" has conflicting scale bindings: ${[...conflictBindings].join(', ')}`,
          );
        }
        const [sharedBinding] = effectiveBindings;
        if (effectiveBindings.size === 1 && coordinateScaleNameOf(scope, role) === undefined && scopeRoles.has(role)) {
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

      for (const role of scaffold.sharedRoles) {
        if (effectiveTrackScaleResolve?.[role] === 'independent') {
          throw new RetikzPlotError(
            `plot: tracks arrangement "${scaffold.id}" cannot mark shared role "${role}" as independent in resolve.scale`,
          );
        }
        assertScaffoldRole(role, scopeRoles, scaffold.id);
        roleMarkDataViews[role] = scaffoldMarkDataViews;
        const scaffoldReversed = isCoordinateRoleReversed(scaffold.coordinate, role, coordinateRegistry, scaleByName);
        const scopeReversed = isScopeRoleReversed(scope, role);
        const logicalRange = orientNumericRange(
          roleRangeOf(scaffoldFrame, role, `scaffold "${scaffold.id}"`),
          scaffoldReversed,
        );
        roleRangeOverrides[role] = logicalRange;
        guideRoleRangeOverrides[role] = orientNumericRange(logicalRange, scopeReversed);
      }

      for (const [role, mode] of Object.entries(effectiveTrackScaleResolve ?? {})) {
        if (mode === 'shared' && !scaffold.sharedRoles.includes(role) && scopeRoles.has(role)) {
          roleMarkDataViews[role] = scaffoldMarkDataViews;
        }
      }

      assertTrackRole(track.band.role, scopeRoles, scope.id);
      const scaffoldBandReversed = isCoordinateRoleReversed(
        scaffold.coordinate,
        track.band.role,
        coordinateRegistry,
        scaleByName,
      );
      const scopeBandReversed = isScopeRoleReversed(scope, track.band.role);
      const baseBandRange = roleRangeOf(scaffoldFrame, track.band.role, `scaffold "${scaffold.id}"`);
      const bandSlice = bandRangeOf(baseBandRange, track, scaffold);
      const logicalBandSlice = orientNumericRange(bandSlice, scaffoldBandReversed);
      roleRangeOverrides[track.band.role] = logicalBandSlice;
      guideRoleRangeOverrides[track.band.role] = orientNumericRange(logicalBandSlice, scopeBandReversed);
    }

    for (const [role, placementRange] of Object.entries(placementRoleRangeOverridesByScope?.get(scope.id) ?? {})) {
      if (placementRange === undefined) continue;

      const logicalPlacementRange = orientNumericRange(placementRange, isScopeRoleReversed(scope, role));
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
      for (const role of rolesOf(scope.coordinate)) {
        const scaleName = coordinateScaleNameOf(scope, role);
        if (scaleName === undefined) continue;

        const sharedViews = markDataViews.filter(view => {
          const viewScope = scopeById.get(coordinateScopeIdOf(view.mark, coordinateScopes.defaultScope));
          return viewScope !== undefined && coordinateScaleNameOf(viewScope, role) === scaleName;
        });
        if (sharedViews.length > scopedMarkDataViews.length) roleMarkDataViews[role] = sharedViews;
      }
    }

    const scopedArrangement = scopeArrangementOf(scope);
    const scopedLayout = scopeLayoutOf(scope);
    const guideCandidates = scopedArrangement === undefined ? allGuidesWithViewGap : allGuides;
    const rawScopedGuides = guideCandidates.filter(guide => {
      if (!isAxisGuide(guide)) return true;
      const policy = axisPolicyFor(scopeResolveOf(scope), viewPolicyContext, guide.dimension);
      if (policy === 'none') return false;
      if (scaffold !== undefined && track !== undefined && scaffoldFrame !== undefined) {
        const sourceScopeId = axisGuideScopeIdOf(guide, coordinateScopes.defaultScope);
        const sourceScope = scopeById.get(sourceScopeId);
        const sourceInScaffold =
          sourceScope?.placement?.kind === 'track' && sourceScope.placement.scaffold === scaffold.id;
        if (policy === 'outerShared' && scaffold.sharedRoles.includes(guide.dimension) && sourceInScaffold) {
          if (!isOuterTrackForGuide(scaffold, track, guide, scaffoldFrame)) return false;
          if (sourceScopeId === scope.id || guide.coordinateView === undefined) return true;
          const sourcePlacement = sourceScope.placement;
          const sourceTrack =
            sourcePlacement?.kind === 'track'
              ? scaffold.tracks.find(candidate => candidate.id === sourcePlacement.track)
              : undefined;
          if (sourceTrack === undefined || isOuterTrackForGuide(scaffold, sourceTrack, guide, scaffoldFrame)) {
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
    const scopedAxisSourceGuides =
      scopedArrangement === undefined ? rawScopedGuides : withAxisGapOffsets(rawScopedGuides, scopedLayout?.axisGap);
    const scopedGridGuides = gridGuidesForScope(scope);
    const scopedGridSourceGuides = allGuides.filter(
      (guide): guide is IRPlotAxisGuide => isAxisGuide(guide) && axisGridTargetsScope(guide, scope),
    );
    const provenanceNeedsGridViewId = provenance !== undefined && node.id !== undefined;
    const rawScopedGuideSet = new Set(rawScopedGuides);
    const canInlineGridInPrimaryPass =
      scopedGridGuides.length > 0 &&
      scopedGridSourceGuides.length === scopedGridGuides.length &&
      scopedGridSourceGuides.every(
        guide =>
          rawScopedGuideSet.has(guide) &&
          (!provenanceNeedsGridViewId || guide.id !== undefined || guide.coordinateView === scope.id),
      );
    const scopedGridSourceSet = canInlineGridInPrimaryPass ? new Set<IRPlotGuide>(scopedGridSourceGuides) : undefined;
    const scopedGuides: Array<IRPlotGuide> = canInlineGridInPrimaryPass
      ? scopedAxisSourceGuides.map((guide, index) => {
          const sourceGuide = rawScopedGuides[index];
          if (!isAxisGuide(guide)) return guide;
          if (scopedGridSourceSet?.has(sourceGuide)) return withEnabledAxisGrid(guide, undefined);
          return guide.grid !== undefined ? { ...guide, grid: false } : guide;
        })
      : withoutAxisGrid(scopedAxisSourceGuides);
    const scopedNode: IRPlot = {
      ...node,
      coordinate: effectiveScopeCoordinate,
      view: undefined,
      marks: scopedMarkDataViews.map(view => view.mark),
      guides: scopedGuides,
    };

    const rawResolution = resolveCoordinateFrame(
      scopedNode,
      buildCoordinateContext(scopedNode, dataView, scopedGuides, {
        margin: mergeViewMargin(scopedLayout?.padding, options.layout?.margin),
        labelGap: scopedLayout?.labelGap,
        ...(targetPlotArea !== undefined ? { plotAreaOverride: targetPlotArea } : {}),
        ...(scaffoldFrame !== undefined && (scaffold?.frame ?? ScaffoldFrameMode.Shared) === ScaffoldFrameMode.Shared
          ? { plotAreaOverride: scaffoldFrame.plotArea }
          : {}),
        ...(Object.keys(roleRangeOverrides).length > 0 ? { roleRangeOverrides, guideRoleRangeOverrides } : {}),
        domainPaddingScope: scope.id,
        paddingMarkDataViews: scopedMarkDataViews,
        markDataViews: scopedMarkDataViews,
        ...(Object.keys(roleMarkDataViews).length > 0 ? { roleMarkDataViews } : {}),
      }),
    );

    let resolvedGridLayers: Array<IRScope>;
    if (canInlineGridInPrimaryPass) {
      resolvedGridLayers = rawResolution.gridLayers;
    } else if (scopedGridGuides.length === 0) {
      resolvedGridLayers = [];
    } else {
      const directGridLayers = lowerFrameGridLayers({
        frame: rawResolution.frame,
        gridGuides: scopedGridGuides,
        provenance,
        guideRoleRangeOverrides: Object.keys(roleRangeOverrides).length > 0 ? guideRoleRangeOverrides : undefined,
        hasPlacementOverride: placementRoleRangeOverridesByScope?.has(scope.id) ?? false,
        marks: scopedNode.marks,
      });
      resolvedGridLayers =
        directGridLayers ??
        resolveCoordinateFrame(
          { ...scopedNode, guides: scopedGridGuides },
          buildCoordinateContext({ ...scopedNode, guides: scopedGridGuides }, dataView, scopedGridGuides, {
            margin: mergeViewMargin(scopedLayout?.padding, options.layout?.margin),
            labelGap: scopedLayout?.labelGap,
            plotAreaOverride: rawResolution.plotArea,
            ...(Object.keys(roleRangeOverrides).length > 0 ? { roleRangeOverrides, guideRoleRangeOverrides } : {}),
            domainPaddingScope: scope.id,
            paddingMarkDataViews: scopedMarkDataViews,
            markDataViews: scopedMarkDataViews,
            ...(Object.keys(roleMarkDataViews).length > 0 ? { roleMarkDataViews } : {}),
          }),
        ).gridLayers;
    }

    const scopeContext = scopeContextOf(scope);
    const resolved = {
      scopeId: scope.id,
      ...rawResolution,
      gridLayers: resolvedGridLayers.map(layer => withScopeContext(layer, scopeContext)),
      axisLayers: rawResolution.axisLayers.map(layer => withScopeContext(layer, scopeContext)),
    };

    resolvingFrames.delete(scope.id);
    resolvedFrames.set(scope.id, resolved);

    return resolved;
  };

  const facets = viewFacets;
  if (facets.length === 0) assertSelectedGridTargetsScopes();
  const scopedFrames = coordinateScopes.scopes.map(resolveScopedFrame);
  const frameByScope = new Map(scopedFrames.map(scopeFrame => [scopeFrame.scopeId, scopeFrame.frame] as const));
  const gridLayers = scopedFrames.flatMap(scopeFrame => scopeFrame.gridLayers);
  const axisLayers = scopedFrames.flatMap(scopeFrame => scopeFrame.axisLayers);
  const plotArea = scopedFrames[0]?.plotArea ?? { x: 0, y: 0, width, height };

  return { scopeById, scopeContextOf, axisPolicyFor, frameByScope, gridLayers, axisLayers, plotArea };
};
