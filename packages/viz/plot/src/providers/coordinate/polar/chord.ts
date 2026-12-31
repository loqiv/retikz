import type { Position, Vector2 } from '@retikz/math';
import { DEFAULT_EPSILON, DEG_TO_RAD, isFiniteNumber, lerp, point, pointAtArcAngle, vector2 } from '@retikz/math';

import type { PositionScale } from '../../../contract';
import { PolarInterpolation } from '../../../schemas';
import type { DimensionRole } from '../../../shared';

/** 创建二维极坐标运行时坐标帧所需的已解析参数 */
export type InputPolarCoordinate = {
  /** 圆心（屏幕坐标） */
  center: Position;
  /** 内半径（user units） */
  innerRadius: number;
  /** 外半径（user units） */
  outerRadius: number;
  /** 角向起始角（度） */
  startAngle: number;
  /** 角向终止角（度） */
  endAngle: number;
  /** 固定半径边界与插值敏感 mark 共用的已解析连接空间 */
  interpolation: PolarInterpolation;
  /** 固定半径 chord 边界使用的有序角向结构骨架，单位为度 */
  angularSkeleton: ReadonlyArray<number>;
  /** angle 位置 scale */
  primary: PositionScale;
  /** radius 位置 scale */
  secondary: PositionScale;
};

/** 极坐标直弦与骨架几何共享输入（`polar1D` 与 `polar2D` 复用） */
export type PolarChordInput = Pick<
  InputPolarCoordinate,
  'center' | 'startAngle' | 'endAngle' | 'interpolation' | 'angularSkeleton' | 'primary'
>;

/** 预排序后的极坐标直弦骨架结构 */
export type PreparedPolarSkeleton = Readonly<{
  direction: number;
  sweepSpan: number;
  closed: boolean;
  entries: ReadonlyArray<Readonly<{ angle: number; distance: number }>>;
}>;

type PolarChordSegment = {
  startAngle: number;
  endAngle: number;
  ratio: number;
};

/** 将极坐标输出空间点转为屏幕点；角度或半径非有限时返回 null 供 mark lowering 跳过 */
export const polarPoint = (center: Position, angleDeg: number, radius: number): Position | null =>
  isFiniteNumber(angleDeg) && isFiniteNumber(radius) ? pointAtArcAngle(center, radius, angleDeg) : null;

/** 截取映射范围内的骨架并保留端点；按参数方向遍历，不推断最短跨缝路径 */
export const polarSegmentAngles = (skeleton: ReadonlyArray<number>, start: number, end: number): Array<number> => {
  const low = Math.min(start, end);
  const high = Math.max(start, end);
  const middle = [...new Set(skeleton)].filter(angle => angle > low && angle < high);
  middle.sort((a, b) => (start <= end ? a - b : b - a));
  return [start, ...middle, end];
};

/** 判断两个角度（度）在圆周上是否指向同一方向（余弦与正弦分量差均在 DEFAULT_EPSILON 内） */
export const isPolarDirectionEqual = (left: number, right: number): boolean => {
  const leftRadians = left * DEG_TO_RAD;
  const rightRadians = right * DEG_TO_RAD;

  return (
    Math.abs(Math.cos(leftRadians) - Math.cos(rightRadians)) <= DEFAULT_EPSILON &&
    Math.abs(Math.sin(leftRadians) - Math.sin(rightRadians)) <= DEFAULT_EPSILON
  );
};

/** 判断非零角向跨度的起止角度是否方向重合（形成闭合圆周） */
export const isClosedPolarSweep = (startAngle: number, endAngle: number): boolean =>
  Math.abs(endAngle - startAngle) > DEFAULT_EPSILON && isPolarDirectionEqual(startAngle, endAngle);

/** 预处理并排序极坐标角向结构骨架，供直弦段二分定位复用 */
export const preparePolarSkeleton = (input: PolarChordInput): PreparedPolarSkeleton | null => {
  if (input.angularSkeleton.length < 2) return null;
  const sweep = input.endAngle - input.startAngle;
  if (Math.abs(sweep) <= DEFAULT_EPSILON) return null;

  const direction = Math.sign(sweep);
  const sweepSpan = Math.abs(sweep);
  const sorted = input.angularSkeleton
    .map(angle => ({ angle, distance: direction * (angle - input.startAngle) }))
    .sort((left, right) => left.distance - right.distance);
  const closed = isClosedPolarSweep(input.startAngle, input.endAngle);
  const entries = closed
    ? [
        { angle: sorted[sorted.length - 1].angle - sweep, distance: sorted[sorted.length - 1].distance - sweepSpan },
        ...sorted,
        { angle: sorted[0].angle + sweep, distance: sorted[0].distance + sweepSpan },
      ]
    : sorted;
  return { direction, sweepSpan, closed, entries };
};

/** 在已预排序的 angular skeleton 中二分定位合成角度所属的直弦段 */
export const polarChordSegmentOf = (
  startAngle: number,
  thetaDeg: number,
  prepared: PreparedPolarSkeleton | null,
): PolarChordSegment | null => {
  if (!Number.isFinite(thetaDeg) || prepared === null) return null;

  const { direction, sweepSpan, closed, entries } = prepared;
  let targetDistance = direction * (thetaDeg - startAngle);
  if (closed) {
    targetDistance = ((targetDistance % sweepSpan) + sweepSpan) % sweepSpan;
  }

  const lastIndex = entries.length - 2;
  let startIndex: number;
  if (targetDistance <= entries[0].distance) {
    startIndex = 0;
  } else if (targetDistance >= entries[entries.length - 1].distance) {
    startIndex = lastIndex;
  } else {
    let lo = 0;
    let hi = lastIndex;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (targetDistance <= entries[mid + 1].distance + DEFAULT_EPSILON) hi = mid;
      else lo = mid + 1;
    }
    startIndex = lo;
  }

  const start = entries[startIndex];
  const end = entries[startIndex + 1];
  if (
    closed &&
    (targetDistance < start.distance - DEFAULT_EPSILON || targetDistance > end.distance + DEFAULT_EPSILON)
  ) {
    return null;
  }
  const span = end.distance - start.distance;
  if (span <= DEFAULT_EPSILON) return null;

  return { startAngle: start.angle, endAngle: end.angle, ratio: (targetDistance - start.distance) / span };
};

/** 直弦段沿数值角度增加方向的屏幕单位切向 */
export const polarChordTangent = (center: Position, segment: PolarChordSegment): Position | null => {
  const start = polarPoint(center, segment.startAngle, 1);
  const end = polarPoint(center, segment.endAngle, 1);
  if (start === null || end === null) return null;

  const numericDirection = Math.sign(segment.endAngle - segment.startAngle);

  return vector2.normalizeOrNull(
    [(end[0] - start[0]) * numericDirection, (end[1] - start[1]) * numericDirection],
    DEFAULT_EPSILON,
  );
};

/** 极坐标投影在映射后参数处的局部切向，尖点不选择任意一侧 */
export const polarTangentAt = (
  input: PolarChordInput,
  role: DimensionRole,
  values: ReadonlyArray<number>,
  prepared: PreparedPolarSkeleton | null,
): Position | null => {
  const [theta, radius] = values;
  if (!Number.isFinite(theta) || !Number.isFinite(radius)) return null;
  if (role === 'x' && Math.abs(radius) <= DEFAULT_EPSILON) return null;
  if (input.interpolation === PolarInterpolation.Chord && input.primary.step > 0) {
    const segment = polarChordSegmentOf(input.startAngle, theta, prepared);
    if (segment) {
      if (role === 'y') {
        const start = pointAtArcAngle([0, 0], 1, segment.startAngle);
        const end = pointAtArcAngle([0, 0], 1, segment.endAngle);
        return lerp(start, end, segment.ratio);
      }
      if (role !== 'x') return null;
      const tangent = polarChordTangent(input.center, segment);
      if (!tangent) return null;
      if (Math.abs(segment.ratio) <= DEFAULT_EPSILON || Math.abs(segment.ratio - 1) <= DEFAULT_EPSILON) {
        const delta = Math.abs(segment.endAngle - segment.startAngle) * 1e-5;
        const before = polarChordSegmentOf(input.startAngle, theta - delta, prepared);
        const after = polarChordSegmentOf(input.startAngle, theta + delta, prepared);
        const left = before && polarChordTangent(input.center, before);
        const right = after && polarChordTangent(input.center, after);
        if (!left || !right || point.distance(left, right) > DEFAULT_EPSILON) return null;
      }
      return [tangent[0] * Math.sign(radius), tangent[1] * Math.sign(radius)];
    }
  }
  const radians = theta * DEG_TO_RAD;
  switch (role) {
    case 'x':
      return [-radius * Math.sin(radians), radius * Math.cos(radians)];
    case 'y':
      return [Math.cos(radians), Math.sin(radians)];
    default:
      return null;
  }
};

/** 直弦段背离圆心的屏幕单位法向 */
export const polarChordOutwardNormal = (center: Position, segment: PolarChordSegment): Readonly<Vector2> | null => {
  const start = polarPoint(center, segment.startAngle, 1);
  const end = polarPoint(center, segment.endAngle, 1);
  if (start === null || end === null) return null;

  const edge = [end[0] - start[0], end[1] - start[1]] as const;
  const candidate = vector2.normalizeOrNull([edge[1], -edge[0]], DEFAULT_EPSILON);
  if (candidate === null) return null;

  const midpoint = [(start[0] + end[0]) / 2 - center[0], (start[1] + end[1]) / 2 - center[1]] as const;
  const orientation = midpoint[0] * candidate[0] + midpoint[1] * candidate[1] >= 0 ? 1 : -1;

  return [candidate[0] * orientation, candidate[1] * orientation];
};

const polarChordSegmentsAround = (
  input: PolarChordInput,
  thetaDeg: number,
  prepared: PreparedPolarSkeleton | null,
): ReadonlyArray<PolarChordSegment> => {
  const sampleOffset = Math.max(DEFAULT_EPSILON * 10, Math.abs(input.endAngle - input.startAngle) * 1e-9);
  const segments: Array<PolarChordSegment> = [];

  for (const sampleAngle of [thetaDeg, thetaDeg - sampleOffset, thetaDeg + sampleOffset]) {
    const segment = polarChordSegmentOf(input.startAngle, sampleAngle, prepared);
    if (
      segment !== null &&
      !segments.some(
        existing =>
          Math.abs(existing.startAngle - segment.startAngle) <= DEFAULT_EPSILON &&
          Math.abs(existing.endAngle - segment.endAngle) <= DEFAULT_EPSILON,
      )
    ) {
      segments.push(segment);
    }
  }

  return segments;
};

/** 把 Point 的屏幕法向 extent 保守换算为离散 chord role 单位 */
export const polarChordGlyphExtentInRoleUnits = (
  input: PolarChordInput,
  role: DimensionRole,
  mappedValues: ReadonlyArray<number>,
  screenExtent: number,
  prepared: PreparedPolarSkeleton | null,
): number | null => {
  const [thetaDeg, radius] = mappedValues;
  if (!Number.isFinite(thetaDeg) || !Number.isFinite(radius)) return null;

  const segments = polarChordSegmentsAround(input, thetaDeg, prepared);
  if (segments.length === 0) return null;

  const roleExtents = segments.flatMap(segment => {
    const start = polarPoint(input.center, segment.startAngle, role === 'x' ? radius : 1);
    const end = polarPoint(input.center, segment.endAngle, role === 'x' ? radius : 1);
    if (start === null || end === null) return [];
    if (role === 'x') {
      const chordLength = point.distance(start, end);
      const angleSpan = Math.abs(segment.endAngle - segment.startAngle);

      return chordLength <= DEFAULT_EPSILON || angleSpan <= DEFAULT_EPSILON
        ? []
        : [(screenExtent * angleSpan) / chordLength];
    }

    if (role === 'y') {
      const outwardNormal = polarChordOutwardNormal(input.center, segment);
      if (outwardNormal === null) return [];

      const radialVector = [start[0] - input.center[0], start[1] - input.center[1]] as const;
      const screenUnitsPerRoleUnit = Math.abs(radialVector[0] * outwardNormal[0] + radialVector[1] * outwardNormal[1]);

      return screenUnitsPerRoleUnit <= DEFAULT_EPSILON ? [] : [screenExtent / screenUnitsPerRoleUnit];
    }

    return [];
  });

  return roleExtents.length === 0 ? null : Math.max(...roleExtents);
};

/** 离散 chord 模式把类别间合成角度投影到相邻结构顶点的屏幕直线 */
export const projectPolarChord = (
  input: PolarChordInput,
  thetaDeg: number,
  radius: number,
  prepared: PreparedPolarSkeleton | null,
): Position | null => {
  const segment = polarChordSegmentOf(input.startAngle, thetaDeg, prepared);
  if (segment === null) return null;

  const start = polarPoint(input.center, segment.startAngle, radius);
  const end = polarPoint(input.center, segment.endAngle, radius);
  return start === null || end === null ? null : lerp(start, end, segment.ratio);
};
