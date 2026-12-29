import type { IRPath, IRScope, IRStep } from '@retikz/core';
import type { IRDataScalarValue } from '@retikz/data';
import type { NumericRange } from '@retikz/math';

import type { CoordinateFrame, CoordinateGuideCapability, PositionScale, TickSet } from '../../../contract';
import { RetikzPlotError, RetikzPlotErrorCode } from '../../../error';
import {
  canProjectGridLine,
  defaultGridSpanOf,
  isSingleStraightLineCommands,
  projectCoordinateGridLine,
  projectDefaultCoordinateGridLine,
} from '../../../geometry';
import { guideLineStyleProps } from '../../../providers';
import { resolveGuideTicks, sampleVisibleGuideTicks, validateCoordinateGuideBatch } from '../../../resolve';
import type { IRPlotAxisGrid, IRPlotAxisGuide, IRPlotAxisMinorGrid, IRPlotGuideLineStyle } from '../../../schemas';
import { hasExplicitGuideTickSource } from '../../../schemas';
import type { DimensionRole } from '../../../shared';
import { isDimensionRole } from '../../../shared';
import type { ProvenanceContext } from '../../provenance';
import { pathCommandsToSteps } from '../path-commands';
import { buildGuideScopeProps } from './axis';

type AxisGridTickOptions = Pick<IRPlotAxisGrid, 'ticks' | 'density' | 'includeDomain' | 'bandPosition'>;

const axisGridConfigOf = (guide: IRPlotAxisGuide): IRPlotAxisGrid | undefined =>
  typeof guide.grid === 'object' ? guide.grid : undefined;

const axisMinorGridConfigOf = (grid: IRPlotAxisGrid | undefined): IRPlotAxisMinorGrid | undefined =>
  grid?.minor !== undefined && grid.minor !== false ? grid.minor : undefined;

const axisGridStyleOf = (grid: IRPlotAxisGrid | IRPlotAxisMinorGrid | undefined): IRPlotGuideLineStyle | undefined =>
  grid === undefined ? undefined : guideLineStyleProps(grid);

const calculateGridCoordinate = (
  scale: PositionScale,
  value: IRDataScalarValue,
  bandPosition: number | undefined,
): number => {
  const mappedValue = scale.map(value);
  if (!Number.isFinite(mappedValue) || !Number.isFinite(scale.bandwidth) || scale.bandwidth <= 0) return mappedValue;
  return mappedValue + ((bandPosition ?? 0.5) - 0.5) * scale.bandwidth;
};

const appendMissingScaleRangeBoundaries = (scale: PositionScale, coordinates: Array<number>): Array<number> => {
  const range = scale.range;
  const boundaries = range[0] === range[1] ? [range[0]] : [range[0], range[1]];
  const result = [...coordinates];

  boundaries.forEach(boundary => {
    if (!Number.isFinite(boundary)) return;
    if (result.some(existing => Math.abs(existing - boundary) <= 1e-6)) return;
    result.push(boundary);
  });

  return result;
};

const filterOverlappingGridCoordinates = (
  coordinates: Array<number>,
  referenceCoordinates: ReadonlyArray<number>,
): Array<number> => {
  const sortedReferences = referenceCoordinates.filter(value => Number.isFinite(value)).sort((a, b) => a - b);
  if (sortedReferences.length === 0) return coordinates;

  return coordinates.filter(projected => {
    if (!Number.isFinite(projected)) return true;
    let low = 0;
    let high = sortedReferences.length;
    while (low < high) {
      const mid = (low + high) >>> 1;
      if (sortedReferences[mid] < projected) low = mid + 1;
      else high = mid;
    }
    const overlapLeft = low > 0 && Math.abs(sortedReferences[low - 1] - projected) <= 1e-6;
    const overlapRight = low < sortedReferences.length && Math.abs(sortedReferences[low] - projected) <= 1e-6;
    return !overlapLeft && !overlapRight;
  });
};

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
  /** 判断在缺失 `projectGridLine` 或 `frame.roles[role].scale` 时是否应因作者显式启用 `guide.grid` 而报错 */
  shouldRejectGrid?: (guide: IRPlotAxisGuide) => boolean;
}>;

const calculateAxisGridCoordinates = (
  scale: PositionScale,
  getFallbackTicks: () => TickSet,
  {
    options,
    coordinate,
  }: Readonly<{
    options?: AxisGridTickOptions;
    coordinate: (value: IRDataScalarValue) => number;
  }>,
): Array<number> => {
  const candidateTicks = options?.ticks === undefined ? getFallbackTicks() : resolveGuideTicks(scale, options.ticks);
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
  validateCoordinateGuideBatch(frame, context.guides);

  const shouldRejectGrid = options?.shouldRejectGrid ?? (guide => guide.grid !== undefined && guide.grid !== false);
  if (guidesCapability?.projectGridLine === null) return [];
  const hasCustomGridProjector = typeof guidesCapability?.projectGridLine === 'function';
  if (!canProjectGridLine(frame, guidesCapability)) {
    for (const guide of context.guides) {
      if (shouldRejectGrid(guide)) {
        throw new RetikzPlotError(
          'plot: custom coordinate frame does not render grid lines; provide guides.projectGridLine on CoordinateDefinition or disable guide.grid',
          {
            code: RetikzPlotErrorCode.GuideInvalid,
            details: { providerKey: frame.type },
          },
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
    const scale = frame.roles[role]?.scale;
    if (scale === undefined) {
      if (shouldRejectGrid(guide)) {
        throw new RetikzPlotError(
          `plot: coordinate "${frame.type}" cannot render grid for dimension "${role}" without frame.roles.${role}.scale`,
          {
            code: RetikzPlotErrorCode.GuideInvalid,
            details: { providerKey: frame.type, role },
          },
        );
      }
      continue;
    }

    let defaultGridSpan: Readonly<{ otherRole: DimensionRole; otherRange: NumericRange }> | undefined;
    if (!hasCustomGridProjector) {
      const spanResolution = defaultGridSpanOf(frame, role, context.roleRanges);
      if (spanResolution === null || spanResolution.otherRange === null) {
        if (shouldRejectGrid(guide)) {
          const otherRole = spanResolution?.otherRole ?? (role === 'x' ? 'y' : 'x');
          throw new RetikzPlotError(
            `plot: coordinate "${frame.type}" cannot render grid for dimension "${role}" without orthogonal span for role "${otherRole}"`,
            {
              code: RetikzPlotErrorCode.GuideInvalid,
              details: { providerKey: frame.type, role },
            },
          );
        }
        continue;
      }
      defaultGridSpan = { otherRole: spanResolution.otherRole, otherRange: spanResolution.otherRange };
    }

    let cachedVisibleTicks: TickSet | undefined;
    const getVisibleAxisTicks = (): TickSet => {
      if (cachedVisibleTicks === undefined) {
        const collectedTicks = context.axisTicksByRole?.[role];
        const candidateTicks =
          !hasExplicitGuideTickSource(guide.ticks) && collectedTicks !== undefined
            ? collectedTicks
            : resolveGuideTicks(scale, guide.ticks, guide.tickLabels || undefined);
        cachedVisibleTicks = sampleVisibleGuideTicks(candidateTicks, guide.ticks, value => scale.map(value));
      }
      return cachedVisibleTicks;
    };

    const grid = axisGridConfigOf(guide);
    const majorBandPosition = grid?.bandPosition;
    const majorCoordinates = calculateAxisGridCoordinates(scale, getVisibleAxisTicks, {
      options: grid,
      coordinate: value => calculateGridCoordinate(scale, value, majorBandPosition),
    });

    const minorGrid = axisMinorGridConfigOf(grid);
    const minorBandPosition = minorGrid?.bandPosition ?? majorBandPosition;
    const minorCoordinates =
      minorGrid === undefined
        ? []
        : filterOverlappingGridCoordinates(
            calculateAxisGridCoordinates(scale, getVisibleAxisTicks, {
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
      for (const mappedValue of coordinates) {
        if (!Number.isFinite(mappedValue)) continue;
        const commands =
          defaultGridSpan !== undefined
            ? projectDefaultCoordinateGridLine(
                frame,
                role,
                mappedValue,
                defaultGridSpan.otherRole,
                defaultGridSpan.otherRange,
              )
            : projectCoordinateGridLine(frame, guidesCapability, {
                role,
                mappedValue,
                ...(context.roleRanges !== undefined ? { roleRanges: context.roleRanges } : {}),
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
