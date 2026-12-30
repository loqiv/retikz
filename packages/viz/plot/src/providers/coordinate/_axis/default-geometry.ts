import { FieldMeasurementType } from '@retikz/data';
import type { Position, Vector2 } from '@retikz/math';
import { vector2 } from '@retikz/math';

import type {
  AxisGeometry,
  AxisPointFrame,
  CoordinateAxisProjectionContext,
  CoordinateFrame,
  CoordinateAxisDescriptor,
  MappedRoleValue,
} from '../../../contract';
import { coordinateRoleNames } from '../../../contract';
import { RetikzPlotError, RetikzPlotErrorCode } from '../../../error';
import {
  canProjectSegment,
  pointsToLineCommands,
  projectCoordinateSegment,
  sampleCurveCommands,
} from '../../../geometry';
import { AxisPlacementKind } from '../../../schemas';
import type { DimensionRole } from '../../../shared';
import { isDimensionRole } from '../../../shared';
import { assertNoCartesianOnlyAxisLineGeometry, axisLineStyleOf } from './config';

type ProjectedTick = Readonly<{
  raw: unknown;
  index: number;
  mapped: ReadonlyArray<MappedRoleValue>;
}>;

const pointFrame = (point: Position, direction: Readonly<Vector2>): AxisPointFrame => {
  const tangent = vector2.normalize([direction[0], direction[1]], [1, 0]);
  return { point, tangent, normal: vector2.normal(tangent) };
};

const difference = (before: Position, after: Position): Vector2 | null => {
  const dx = after[0] - before[0];
  const dy = after[1] - before[1];
  return Math.hypot(dx, dy) > 1e-12 ? [dx, dy] : null;
};

/** 缺省轴沿角色跨度投影，无法投影线段时按原值采样或连接有效的离散刻度 */
export const buildDefaultAxisGeometry = (
  frame: CoordinateFrame,
  axis: CoordinateAxisDescriptor,
  { logicalRanges, roleRanges }: Omit<CoordinateAxisProjectionContext, 'axis'>,
): AxisGeometry | null => {
  const { guide, visibleTicks: ticks } = axis;
  assertNoCartesianOnlyAxisLineGeometry(guide);
  if (guide.placement !== undefined && guide.placement.kind !== AxisPlacementKind.Auto) {
    throw new RetikzPlotError(`plot: "${guide.placement.kind}" axis placement is not supported for custom axes`, {
      code: RetikzPlotErrorCode.GuideInvalid,
      details: { providerKey: frame.type, received: guide.placement.kind },
    });
  }
  if (guide.crossing !== undefined && guide.crossing !== false) {
    throw new RetikzPlotError('plot: axis crossing is only supported for cartesian2D axes', {
      code: RetikzPlotErrorCode.GuideInvalid,
      details: { providerKey: frame.type },
    });
  }
  if (guide.ticks?.endpoint !== undefined) {
    throw new RetikzPlotError('plot: ticks.endpoint is only supported for cartesian axes', {
      code: RetikzPlotErrorCode.GuideInvalid,
      details: { providerKey: frame.type },
    });
  }

  const dimension = guide.dimension;
  if (!isDimensionRole(dimension)) return null;
  const roleCapability = frame.roles[dimension];
  const scale = roleCapability?.scale;
  if (!scale) return null;

  const tickEntries = ticks.values
    .map(raw => ({ raw, mapped: scale.map(raw) }))
    .filter(entry => Number.isFinite(entry.mapped));
  if (tickEntries.length === 0) return null;

  // 其它角色锚在各自 scale 首刻度（≈ domain 起点）；按规范角色序拼 values 喂 mapRoles → projectPoint
  const roles = coordinateRoleNames(frame.roles);
  const anchorByRole = new Map<DimensionRole, unknown>();
  const mappedAnchorByRole = new Map<DimensionRole, number>();
  for (const role of roles) {
    if (role === guide.dimension) continue;
    const roleScale = frame.roles[role]?.scale;
    const anchorValue = roleScale ? roleScale.ticks().values[0] : 0;
    anchorByRole.set(role, anchorValue);
    const mappedAnchor = roleScale ? roleScale.map(anchorValue) : 0;
    mappedAnchorByRole.set(role, Number.isFinite(mappedAnchor) ? mappedAnchor : 0);
  }

  const valuesAt = (value: unknown): Array<unknown> =>
    roles.map(role => (role === guide.dimension ? value : anchorByRole.get(role)));
  const mappedValuesAt = (mapped: number): Array<number> =>
    roles.map(role => (role === guide.dimension ? mapped : (mappedAnchorByRole.get(role) ?? 0)));

  const projectAt = (value: unknown): Position | null => {
    const mapped = frame.mapRoles(valuesAt(value));
    return mapped === null ? null : frame.projectPoint(mapped);
  };

  const isDiscreteScale = scale.tickKind === FieldMeasurementType.Categorical || scale.bandwidth > 0 || scale.step > 0;
  const numericTicks = isDiscreteScale
    ? []
    : tickEntries
        .map(entry => (typeof entry.raw === 'number' && Number.isFinite(entry.raw) ? entry.raw : NaN))
        .filter(Number.isFinite);
  const useContinuousRawDomain = !isDiscreteScale && numericTicks.length === tickEntries.length;
  const lo = useContinuousRawDomain ? numericTicks[0] : 0;
  const hi = useContinuousRawDomain ? numericTicks[numericTicks.length - 1] : 0;
  const span = hi - lo;
  const [rangeStart, rangeEnd] = roleRanges?.[dimension] ?? logicalRanges[dimension] ?? scale.range;
  const hasMappedRange = Number.isFinite(rangeStart) && Number.isFinite(rangeEnd);
  const mappedSpan = hasMappedRange ? rangeEnd - rangeStart : 0;
  const [activeRangeStart, activeRangeEnd] = scale.range;
  const activeSpan =
    Number.isFinite(activeRangeStart) && Number.isFinite(activeRangeEnd)
      ? activeRangeEnd - activeRangeStart
      : mappedSpan;
  const mappedEpsilon = activeSpan === 0 ? 1 : activeSpan * 1e-3;
  const epsilon = span === 0 ? 1 : span * 1e-3;
  const mappedPoint = (value: number) => frame.projectPoint(mappedValuesAt(value));

  // 保留 mapRoles 的空投影语义，只用有效邻点计算离散弦向量
  const points: Array<Position> = [];
  const entries = new Map<MappedRoleValue, ProjectedTick>();
  for (const { raw, mapped } of tickEntries) {
    const values = frame.mapRoles(valuesAt(raw));
    if (values === null) continue;
    const point = frame.projectPoint(values);
    if (point === null) continue;
    entries.set(mapped, { raw, index: points.length, mapped: values });
    points.push(point);
  }

  const baseline = (): AxisGeometry['baseline'] => {
    if (axisLineStyleOf(guide) === false) return null;
    if (hasMappedRange && canProjectSegment(frame)) {
      return projectCoordinateSegment(frame, { from: mappedValuesAt(rangeStart), to: mappedValuesAt(rangeEnd) });
    }
    return useContinuousRawDomain
      ? sampleCurveCommands(t => projectAt(lo + span * t))
      : pointsToLineCommands(points, false);
  };

  const { tangentAt } = roleCapability;
  const chordAt = (index: number, point: Position): Vector2 =>
    difference(points[index - 1] ?? point, points[index + 1] ?? point) ?? [1, 0];

  const sample = (target: MappedRoleValue, raw: unknown, tick?: ProjectedTick): AxisPointFrame | null => {
    const point = tick === undefined ? mappedPoint(target) : points[tick.index];
    if (point === null) return null;
    if (tangentAt) {
      const tangent = tangentAt(tick?.mapped ?? mappedValuesAt(target));
      return tangent === null ? null : pointFrame(point, tangent);
    }

    const direction = difference(
      mappedPoint(target - mappedEpsilon) ?? point,
      mappedPoint(target + mappedEpsilon) ?? point,
    );
    if (direction) return pointFrame(point, direction);
    if (useContinuousRawDomain && typeof raw === 'number') {
      const rawDirection = difference(projectAt(raw - epsilon) ?? point, projectAt(raw + epsilon) ?? point);
      if (rawDirection) return pointFrame(point, rawDirection);
    }
    return pointFrame(point, tick ? chordAt(tick.index, point) : [1, 0]);
  };

  return {
    baseline: baseline(),
    sampleAt: value => {
      const entry = entries.get(value);
      return entry ? sample(value, entry.raw, entry) : null;
    },
    sampleAtRatio: ratio => {
      const raw = lo + span * ratio;
      if (hasMappedRange) {
        const result = sample(rangeStart + mappedSpan * ratio, raw);
        if (result || tangentAt) return result;
      }
      if (useContinuousRawDomain) {
        const point = projectAt(raw);
        if (!point) return null;
        return pointFrame(
          point,
          difference(projectAt(raw - epsilon) ?? point, projectAt(raw + epsilon) ?? point) ?? [1, 0],
        );
      }
      if (points.length === 0) return null;
      const index = Math.max(0, Math.min(points.length - 1, Math.round(ratio * (points.length - 1))));
      const point = points[index];
      return pointFrame(point, chordAt(index, point));
    },
  };
};
