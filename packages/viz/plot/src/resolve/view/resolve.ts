import type { IRSpacingScalar, ResolvedThemeTokens } from '@retikz/core';
import { DEFAULT_CANONICAL_THEME, resolveSpacingToken } from '@retikz/core';
import { isJsonStructurallyEqual } from '@retikz/foundation';
import type { BoundsInsets } from '@retikz/math';

import { RetikzPlotError, RetikzPlotErrorCode } from '../../error';
import { defaultOriginAxisTickSideOf } from '../../geometry';
import type {
  IRPlot,
  IRPlotAxisGuide,
  IRPlotCoordinateOperation,
  IRPlotFacetConfiguration,
  IRPlotGuide,
} from '../../schemas';
import {
  AxisGridApplyTo,
  collectPlotViewEntries,
  CoordinateArrangementKind,
  CoordinateViewPlacementKind,
  PlotGuide,
} from '../../schemas';
import { formatFacetViewId, formatTrackViewId } from '../../shared';
import type {
  CoordinateArrangement,
  CoordinateScopeRegistry,
  CoordinateScopeRegistryEntry,
  FacetGrid,
  FacetPanelValue,
  GridTargetSelector,
  PlotFacetViewResolveContext,
  PlotView,
  ResolvedViewAxisMode,
  SharedScaffold,
  ViewLayout,
  ViewPolicy,
  ViewPolicyContext,
  ViewResolution,
} from './types';

const DEFAULT_COORDINATE_SCOPE_ID = 'default';

/**
 * 将可序列化的分面配置展开为完整的 Plot `view` 结构
 * @param configuration 分面标识、行列分区维度、空面板策略、标题与间距配置
 * @param context 提供分面坐标系及可选逻辑视图名或面板标识模板的上下文
 * @returns 包含 `defaultView` 与分面排列的完整 `IRPlot['view']` 对象
 */
export const resolvePlotFacetView = (
  configuration: IRPlotFacetConfiguration,
  context: PlotFacetViewResolveContext,
): NonNullable<IRPlot['view']> => {
  const facet = {
    kind: CoordinateArrangementKind.Facet,
    ...configuration,
    coordinate: context.coordinate,
    ...(context.view !== undefined ? { view: context.view } : {}),
    ...(context.viewIdTemplate !== undefined ? { viewIdTemplate: context.viewIdTemplate } : {}),
  };
  return {
    defaultView: formatFacetViewId(facet),
    arrangements: [facet],
  };
};

/**
 * 列出 Plot `view` 中所有显式视图及分面 / 轨道排列导出的视图标识与有效坐标系
 * @param view Plot 视图注册表
 * @returns 按注册顺序排列的视图标识与坐标系列表
 */
export const resolvePlotViewCoordinates = (
  view: PlotView,
): Array<{ id: string; coordinate: IRPlotCoordinateOperation }> => collectPlotViewEntries(view);

/** 解析 plot 的坐标简写或 view 为统一坐标视图 registry */
const resolveCoordinateScopeRegistry = (
  node: IRPlot,
  facets: ReadonlyArray<FacetGrid>,
  scaffolds: ReadonlyArray<SharedScaffold>,
): CoordinateScopeRegistry => {
  if (node.view !== undefined) {
    const scopes: Array<CoordinateScopeRegistryEntry> = [];
    const seen = new Set<string>();
    const registerScope = (entry: CoordinateScopeRegistryEntry): void => {
      if (seen.has(entry.id)) {
        throw new RetikzPlotError(`plot: coordinate view "${entry.id}" is duplicated`, {
          code: RetikzPlotErrorCode.ProviderDuplicate,
          details: { providerKey: entry.id },
        });
      }
      seen.add(entry.id);
      scopes.push(entry);
    };

    for (const view of node.view.views ?? []) {
      const placement = view.placement;
      if (placement?.kind === CoordinateViewPlacementKind.Slot) {
        const scaffold = scaffolds.find(item => item.id === placement.arrangement);
        const track = scaffold?.tracks.find(item => item.id === placement.slot);
        if (!scaffold || !track) {
          throw new RetikzPlotError(
            `plot: unknown slot "${placement.slot}" in arrangement "${placement.arrangement}"`,
            {
              code: RetikzPlotErrorCode.ProviderUnknown,
              details: { providerKey: placement.slot },
            },
          );
        }
        registerScope({
          id: view.id,
          coordinate: view.coordinate,
          placement: { kind: 'track', scaffold: scaffold.id, track: track.id },
          scaffold: scaffold.id,
          track: track.id,
        });
      } else {
        registerScope({
          id: view.id,
          coordinate: view.coordinate,
          ...(placement !== undefined ? { placement } : {}),
        });
      }
    }

    for (const facet of facets) {
      registerScope({
        id: formatFacetViewId(facet),
        coordinate: facet.coordinate,
      });
    }

    for (const scaffold of scaffolds) {
      for (const track of scaffold.tracks) {
        registerScope({
          id: formatTrackViewId(scaffold, track),
          coordinate: track.coordinate ?? scaffold.coordinate,
          placement: { kind: 'track', scaffold: scaffold.id, track: track.id },
          scaffold: scaffold.id,
          track: track.id,
        });
      }
    }

    return {
      defaultScope: node.view.defaultView,
      scopes,
    };
  }

  return {
    defaultScope: DEFAULT_COORDINATE_SCOPE_ID,
    scopes: [{ id: DEFAULT_COORDINATE_SCOPE_ID, coordinate: node.coordinate }],
  };
};

/** 返回图元或 guide 应路由到的坐标视图 id */
export const coordinateScopeIdOf = (operation: { coordinateView?: string }, defaultScope: string): string =>
  operation.coordinateView ?? defaultScope;

/** 解析 plot view 的有效 arrangement、scope 与策略上下文 */
export const resolveView = (node: IRPlot): ViewResolution => {
  const arrangements = node.view?.arrangements ?? [];
  const facets: Array<FacetGrid> = [];
  const scaffolds: Array<SharedScaffold> = [];
  for (const arrangement of arrangements) {
    if (arrangement.kind === CoordinateArrangementKind.Facet) facets.push(arrangement);
    else scaffolds.push(arrangement);
  }
  if (facets.length > 1) {
    throw new RetikzPlotError('plot: view supports at most one facet arrangement in the same plot', {
      code: RetikzPlotErrorCode.LayoutInvalid,
    });
  }
  if (facets.length > 0 && scaffolds.length > 0) {
    throw new RetikzPlotError('plot: view cannot mix facet and track arrangements in the same plot', {
      code: RetikzPlotErrorCode.LayoutInvalid,
    });
  }
  const coordinateScopes = resolveCoordinateScopeRegistry(node, facets, scaffolds);
  if (facets.length === 1) {
    const facetViewId = formatFacetViewId(facets[0]);
    if (coordinateScopes.scopes.some(scope => scope.id !== facetViewId)) {
      throw new RetikzPlotError('plot: facet plot cannot register unused non-facet coordinate views', {
        code: RetikzPlotErrorCode.LayoutInvalid,
      });
    }
    if (node.marks.some(mark => mark.coordinateView !== undefined && mark.coordinateView !== facetViewId)) {
      throw new RetikzPlotError(`plot: facet plot marks must target facet view "${facetViewId}"`, {
        code: RetikzPlotErrorCode.LayoutInvalid,
        details: { expected: facetViewId },
      });
    }
    if (
      (node.guides ?? []).some(
        guide => isAxisGuide(guide) && guide.coordinateView !== undefined && guide.coordinateView !== facetViewId,
      )
    ) {
      throw new RetikzPlotError(`plot: facet plot axis guides must target facet view "${facetViewId}"`, {
        code: RetikzPlotErrorCode.LayoutInvalid,
        details: { expected: facetViewId },
      });
    }
  }
  const policyContext: ViewPolicyContext = {
    hasFacets: facets.length > 0,
    hasScaffolds: scaffolds.length > 0,
  };

  return {
    coordinateScopes,
    ...(node.view?.spacing !== undefined ? { layout: node.view.spacing } : {}),
    ...(node.view?.policy !== undefined ? { policy: node.view.policy } : {}),
    arrangements,
    facets,
    scaffolds,
    policyContext,
  };
};

/** 判断 guide 是否为 axis */
export const isAxisGuide = (guide: IRPlotGuide): guide is IRPlotAxisGuide => guide.type === PlotGuide.Axis;

/** 判断 guide 是否为 legend */
export const isLegendGuide = (guide: IRPlotGuide): guide is Extract<IRPlotGuide, { type: typeof PlotGuide.Legend }> =>
  guide.type === PlotGuide.Legend;

/** 返回 axis guide 绑定的 coordinate scope */
export const axisGuideScopeIdOf = (guide: IRPlotAxisGuide, defaultScope: string): string =>
  guide.coordinateView ?? defaultScope;

/** 解析多视图 axis 的默认与显式输出策略 */
export const resolveViewAxisPolicy = (
  policy: ViewPolicy | undefined,
  context: ViewPolicyContext,
  dimension: string,
): ResolvedViewAxisMode => {
  const mode = policy?.axis?.[dimension];
  switch (mode) {
    case 'none':
      return 'none';
    case 'outer':
      return 'outerShared';
    case 'local':
      return 'perScope';
    default:
      return context.hasFacets || context.hasScaffolds ? 'outerShared' : 'perScope';
  }
};

/** 解析多视图 grid 的默认与显式投放策略 */
const resolveViewGridPlacement = (
  policy: ViewPolicy | undefined,
  context: ViewPolicyContext,
  dimension: string,
): string =>
  policy?.grid?.[dimension] ??
  (context.hasFacets || context.hasScaffolds ? AxisGridApplyTo.All : AxisGridApplyTo.Local);

const mergeViewPolicyRecord = <T extends string>(
  base: Record<string, T> | undefined,
  override: Record<string, T> | undefined,
): Record<string, T> | undefined => {
  if (override === undefined) return base;
  if (base === undefined) return { ...override };
  return { ...base, ...override };
};

/** 合并根 view 与指定 arrangement 的 layout */
export const mergeArrangementLayout = (
  base: ViewLayout | undefined,
  arrangement: CoordinateArrangement | undefined,
): ViewLayout | undefined => {
  const override = arrangement?.spacing;
  if (override === undefined) return base;
  if (base === undefined) return { ...override };
  return { ...base, ...override };
};

/** 合并根 view 与指定 arrangement 的策略 */
export const mergeArrangementPolicy = (
  base: ViewPolicy | undefined,
  arrangement: CoordinateArrangement | undefined,
): ViewPolicy | undefined => {
  const override = arrangement?.policy;
  if (override === undefined) return base;

  const scale = mergeViewPolicyRecord(base?.scale, override.scale);
  const axis = mergeViewPolicyRecord(base?.axis, override.axis);
  const grid = mergeViewPolicyRecord(base?.grid, override.grid);
  return {
    ...(scale !== undefined ? { scale } : {}),
    ...(axis !== undefined ? { axis } : {}),
    ...(grid !== undefined ? { grid } : {}),
  };
};

/** 解析 axis grid 的最终 applyTo 策略 */
export const resolveAxisGridApplyTo = (
  guide: IRPlotAxisGuide,
  policy: ViewPolicy | undefined,
  context: ViewPolicyContext,
): string | null => {
  if (guide.grid === undefined || guide.grid === false) return null;
  if (guide.grid === true) return resolveViewGridPlacement(policy, context, guide.dimension);
  return guide.grid.applyTo ?? resolveViewGridPlacement(policy, context, guide.dimension);
};

/** 读取 axis grid 的显式目标选择器 */
export const axisGridSelectorOf = (guide: IRPlotAxisGuide): GridTargetSelector | undefined =>
  typeof guide.grid === 'object' && 'select' in guide.grid ? guide.grid.select : undefined;

/** 判断图元或引导层是否路由到指定分面排列 */
export const doesItemMatchFacet = (item: { coordinateView?: string }, facet: FacetGrid): boolean =>
  item.coordinateView === undefined || item.coordinateView === formatFacetViewId(facet);

/** 判断 facet panel value 是否命中 selector value（数组按有序元组整项匹配，标量按成员匹配） */
export const doesFacetValueMatch = (value: unknown, expected: FacetPanelValue): boolean => {
  if (expected === undefined) return true;
  if (value === undefined) return false;

  const panelValues = Array.isArray(value) ? value : [value];
  if (Array.isArray(expected)) return isJsonStructurallyEqual(panelValues, expected);

  return panelValues.some(item => isJsonStructurallyEqual(item, expected));
};

const axisGapKeyOf = (guide: IRPlotAxisGuide): string | null => {
  const placement = guide.placement;
  if (placement === undefined || placement.kind === 'auto') return null;
  switch (placement.kind) {
    case 'side':
      return `side:${placement.side}`;
    case 'origin':
      return `${guide.dimension}:origin:${String(placement.origin ?? 0)}:${placement.tickSide ?? defaultOriginAxisTickSideOf(guide.dimension)}`;
    default:
      return `edge:${placement.edge}`;
  }
};

/** 为同侧或同 edge 的多根 axis 累加 view axis gap */
export const withAxisGapOffsets = (
  guides: ReadonlyArray<IRPlotGuide>,
  axisGap: number | undefined,
): Array<IRPlotGuide> => {
  if (axisGap === undefined || axisGap === 0) return [...guides];

  const counts = new Map<string, number>();

  return guides.map(guide => {
    if (!isAxisGuide(guide)) return guide;

    const key = axisGapKeyOf(guide);
    if (key === null) return guide;

    const index = counts.get(key) ?? 0;
    counts.set(key, index + 1);
    if (
      index === 0 &&
      (guide.placement?.kind === 'side' || guide.placement?.kind === 'edge' || guide.placement?.kind === 'origin')
    )
      return guide;

    if (guide.placement?.kind === 'side' || guide.placement?.kind === 'edge' || guide.placement?.kind === 'origin') {
      return {
        ...guide,
        placement: {
          ...guide.placement,
          offset: (guide.placement.offset ?? 0) + index * axisGap,
        },
      };
    }

    return guide;
  });
};

const resolvePaddingScalar = (
  value: IRSpacingScalar | undefined,
  tokens: ResolvedThemeTokens,
  side: string,
): number | undefined =>
  value === undefined ? undefined : resolveSpacingToken(value, tokens.spacing, ['view', 'spacing', 'padding', side]);

const resolvePartialBoxSpacing = (
  value: NonNullable<ViewLayout['padding']>,
  tokens: ResolvedThemeTokens = DEFAULT_CANONICAL_THEME.tokens,
): Partial<BoundsInsets> => {
  if (typeof value === 'number' || typeof value === 'string') {
    const resolved = resolveSpacingToken(value, tokens.spacing, ['view', 'spacing', 'padding']);
    return { top: resolved, right: resolved, bottom: resolved, left: resolved };
  }

  const top = resolvePaddingScalar(value.top ?? value.y ?? value.default, tokens, 'top');
  const right = resolvePaddingScalar(value.right ?? value.x ?? value.default, tokens, 'right');
  const bottom = resolvePaddingScalar(value.bottom ?? value.y ?? value.default, tokens, 'bottom');
  const left = resolvePaddingScalar(value.left ?? value.x ?? value.default, tokens, 'left');

  return {
    ...(top !== undefined ? { top } : {}),
    ...(right !== undefined ? { right } : {}),
    ...(bottom !== undefined ? { bottom } : {}),
    ...(left !== undefined ? { left } : {}),
  };
};

/** 把 view padding 按 BoxSpacing 优先级展开为逐边默认 margin，并让 runtime margin 逐边覆盖 */
export const mergeViewMargin = (
  padding: ViewLayout['padding'] | undefined,
  margin: Partial<BoundsInsets> | undefined,
  tokens?: ResolvedThemeTokens,
): Partial<BoundsInsets> | undefined => {
  if (padding === undefined) return margin;
  const resolvedPadding = resolvePartialBoxSpacing(padding, tokens);
  if (margin === undefined) return resolvedPadding;

  const top = margin.top ?? resolvedPadding.top;
  const right = margin.right ?? resolvedPadding.right;
  const bottom = margin.bottom ?? resolvedPadding.bottom;
  const left = margin.left ?? resolvedPadding.left;

  return {
    ...(top !== undefined ? { top } : {}),
    ...(right !== undefined ? { right } : {}),
    ...(bottom !== undefined ? { bottom } : {}),
    ...(left !== undefined ? { left } : {}),
  };
};

/** 判断显式网格选择是否命中当前 view 或 track */
export const doesCoordinateScopeMatchSelector = (
  selector: GridTargetSelector,
  scope: CoordinateScopeRegistryEntry,
): boolean => {
  if (selector.view !== undefined) {
    const views = Array.isArray(selector.view) ? selector.view : [selector.view];
    if (views.includes(scope.id)) return true;
  }

  if (selector.track !== undefined && scope.placement?.kind === 'track') {
    const scaffoldMatches =
      selector.track.arrangement === undefined || selector.track.arrangement === scope.placement.scaffold;
    const trackIds =
      selector.track.id === undefined
        ? undefined
        : Array.isArray(selector.track.id)
          ? selector.track.id
          : [selector.track.id];
    const trackMatches = trackIds === undefined || trackIds.includes(scope.placement.track);

    return scaffoldMatches && trackMatches;
  }

  return false;
};
