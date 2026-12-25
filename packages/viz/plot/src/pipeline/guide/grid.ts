import type { IRPath, IRScope, IRStep } from '@retikz/core';
import type { IRDataScalarValue } from '@retikz/data';
import type { NumericRange } from '@retikz/math';

import type {
  CoordinateFrame,
  CoordinateGuideCapability,
  DimensionRole,
  PositionScale,
  ProvenanceContext,
  TickSet,
} from '../../contract';
import { canProjectGridLine, isDimensionRole, projectCoordinateGridLine, resolveDefaultGridSpan } from '../../contract';
import { RetikzPlotError } from '../../error';
import type { AxisGridConfig } from '../../providers';
import {
  appendMissingScaleRangeBoundaries,
  axisGridStyleOf,
  axisGridTokenOf,
  axisMinorGridTokenOf,
  calculateGridCoordinate,
  filterOverlappingGridCoordinates,
  guideLineStyleProps,
} from '../../providers';
import { resolveGuideTicks, sampleVisibleGuideTicks, validateCoordinateGuideBatch } from '../../resolve';
import type { IRPlotAxisGuide, IRPlotGuideLineStyle } from '../../schemas';
import { isSingleStraightLineCommands, pathCommandsToSteps } from '../path-commands';
import { buildGuideScopeProps } from './axis';

type AxisGridTickOptions = Pick<AxisGridConfig, 'ticks' | 'density' | 'includeDomain' | 'bandPosition'>;

/** 网格发射上下文 */
export type CoordinateGridEmitContext = Readonly<{
  /** 待发射网格的坐标轴引导配置列表 */
  guides: ReadonlyArray<IRPlotAxisGuide>;
  /** 按角色覆盖的自定义刻度（如区间边界推导出的刻度） */
  axisTicksByRole?: Partial<Record<DimensionRole, TickSet>>;
  /** 可选的角色视觉跨度范围覆盖；省略时沿用坐标系自身布局范围 */
  roleRanges?: Partial<Record<DimensionRole, NumericRange>>;
}>;

/** 网格发射选项 */
export type CoordinateGridEmitOptions = Readonly<{
  /** 溯源上下文 */
  provenance?: ProvenanceContext;
  /** 判断在缺失 `projectGridLine` 或 `frame.roleScales[role]` 时是否应因作者显式启用 `guide.grid` 而报错 */
  shouldRejectGrid?: (guide: IRPlotAxisGuide) => boolean;
}>;

const calculateAxisGridCoordinates = (
  scale: PositionScale,
  fallbackTicks: TickSet,
  {
    options,
    coordinate,
  }: Readonly<{
    options?: AxisGridTickOptions;
    coordinate: (value: IRDataScalarValue) => number;
  }>,
): Array<number> => {
  const candidateTicks = options?.ticks === undefined ? fallbackTicks : resolveGuideTicks(scale, options.ticks);
  const visibleTicks =
    options?.density === undefined
      ? candidateTicks
      : sampleVisibleGuideTicks(candidateTicks, { density: options.density }, coordinate);
  const coordinates = visibleTicks.values.map(coordinate);

  return options?.includeDomain === true ? appendMissingScaleRangeBoundaries(scale, coordinates) : coordinates;
};

/** 统一驱动主/次网格刻度解析、重叠过滤、`includeDomain` 边界补齐与 `projectGridLine` 曲线投影，并发射 Core `IRScope` 列表 */
export const emitCoordinateGridLayers = (
  frame: CoordinateFrame,
  guidesCapability: CoordinateGuideCapability | undefined,
  context: CoordinateGridEmitContext,
  options?: CoordinateGridEmitOptions,
): Array<IRScope> => {
  if (context.guides.length === 0) return [];
  validateCoordinateGuideBatch(frame, guidesCapability, context.guides);

  const shouldRejectGrid = options?.shouldRejectGrid ?? (guide => guide.grid !== undefined && guide.grid !== false);
  if (guidesCapability?.projectGridLine === null) return [];
  const hasCustomGridProjector = typeof guidesCapability?.projectGridLine === 'function';
  if (!canProjectGridLine(frame, guidesCapability)) {
    for (const guide of context.guides) {
      if (shouldRejectGrid(guide)) {
        throw new RetikzPlotError(
          'plot: custom coordinate frame does not render grid lines; provide guides.projectGridLine on CoordinateResolution or disable guide.grid',
        );
      }
    }
    return [];
  }

  const layers: Array<IRScope> = [];

  for (const guide of context.guides) {
    if (!guide.grid) continue;
    if (!isDimensionRole(guide.dimension)) continue;

    const role = guide.dimension;
    const scale = frame.roleScales?.[role];
    if (scale === undefined) {
      if (shouldRejectGrid(guide)) {
        throw new RetikzPlotError(
          `plot: coordinate "${frame.type}" cannot render grid for dimension "${role}" without frame.roleScales.${role}`,
        );
      }
      continue;
    }

    let gridRoleRanges = context.roleRanges;
    if (!hasCustomGridProjector) {
      const spanResolution = resolveDefaultGridSpan(frame, role, context.roleRanges);
      if (spanResolution === null || spanResolution.otherRange === null) {
        if (shouldRejectGrid(guide)) {
          const otherRole = spanResolution?.otherRole ?? (frame.roles[0] === role ? frame.roles[1] : frame.roles[0]);
          throw new RetikzPlotError(
            `plot: coordinate "${frame.type}" cannot render grid for dimension "${role}" without orthogonal span for role "${otherRole}"`,
          );
        }
        continue;
      }
      gridRoleRanges = {
        ...context.roleRanges,
        [spanResolution.otherRole]: spanResolution.otherRange,
      };
    }

    const candidateTicks =
      context.axisTicksByRole?.[role] ?? resolveGuideTicks(scale, guide.ticks, guide.tickLabels || undefined);
    const visibleTicks = sampleVisibleGuideTicks(candidateTicks, guide.ticks, value => scale.coordinate(value));

    const grid = axisGridTokenOf(guide);
    const majorBandPosition = grid?.bandPosition;
    const majorCoordinates = calculateAxisGridCoordinates(scale, visibleTicks, {
      options: grid,
      coordinate: value => calculateGridCoordinate(scale, value, majorBandPosition),
    });

    const minorGrid = axisMinorGridTokenOf(grid);
    const minorBandPosition = minorGrid?.bandPosition ?? majorBandPosition;
    const minorCoordinates =
      minorGrid === undefined
        ? []
        : filterOverlappingGridCoordinates(
            calculateAxisGridCoordinates(scale, visibleTicks, {
              options: minorGrid,
              coordinate: value => calculateGridCoordinate(scale, value, minorBandPosition),
            }),
            majorCoordinates,
          );

    const emitGridGroupPaths = (
      coordinates: ReadonlyArray<number>,
      defaultOpacity: number,
      styleOverride: IRPlotGuideLineStyle | undefined,
    ): Array<IRPath> => {
      if (coordinates.length === 0) return [];

      const entries: Array<Array<IRStep>> = [];
      let allStraightSegments = true;
      for (const coordinate of coordinates) {
        if (!Number.isFinite(coordinate)) continue;
        const commands = projectCoordinateGridLine(frame, guidesCapability, {
          role,
          coordinate,
          ...(gridRoleRanges !== undefined ? { roleRanges: gridRoleRanges } : {}),
        });
        if (commands === null) continue;
        const steps = pathCommandsToSteps(commands);
        if (steps === null) continue;
        entries.push(steps);
        if (allStraightSegments && !isSingleStraightLineCommands(commands)) {
          allStraightSegments = false;
        }
      }
      if (entries.length === 0) return [];

      const resolvedStyle = guideLineStyleProps({ opacity: defaultOpacity, ...styleOverride });
      if (allStraightSegments) {
        return [{ type: 'path', style: resolvedStyle, children: entries.flat() }];
      }

      return entries.map(steps => ({
        type: 'path',
        style: resolvedStyle,
        children: steps,
      }));
    };

    const gridChildren: Array<IRPath> = [
      ...emitGridGroupPaths(majorCoordinates, 0.15, axisGridStyleOf(grid)),
      ...emitGridGroupPaths(minorCoordinates, 0.08, axisGridStyleOf(minorGrid)),
    ];
    if (gridChildren.length === 0) continue;

    layers.push({
      type: 'scope',
      ...buildGuideScopeProps(guide, 'grid', options?.provenance),
      children: gridChildren,
      defaults: {
        path: {
          style: { stroke: 'currentColor' },
        },
      },
    });
  }

  return layers;
};
