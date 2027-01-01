import { commandArcSweep } from '@retikz/core';
import { curve, DEFAULT_EPSILON, DEG_TO_RAD, intersect, normalizeDegrees, point, vector2 } from '@retikz/math';
import type { CubicBezierCurveSegment, CurveSegment, Position, Vector2 } from '@retikz/math';

import type { ResolvedEndSection } from './section';

const AXES: Array<Vector2> = [
  [1, 0],
  [0, 1],
];

const flatness = (segment: CurveSegment, from: Position, to: Position) => {
  if (segment.kind === 'line') return 0;
  const normal = vector2.normal(vector2.normalize(vector2.sub(to, from), undefined, 0));
  const { min, max } = curve.projectedRange(segment, normal);
  return max - min;
};

/** 先按曲线真实包围盒排除分离区间，再细分较弯的一侧。相邻段只允许在约定接点相接 */
const crosses = (
  a: CurveSegment,
  b: CurveSegment,
  allowed: ReadonlyArray<Position>,
  depth = 0,
  scale = 1e-30,
): boolean => {
  for (const axis of AXES) {
    const first = curve.projectedRange(a, axis);
    const second = curve.projectedRange(b, axis);
    if (first.max < second.min || second.max < first.min) return false;
    // 仅用原始轮廓的跨度确定容差，细分时保持不变
    if (depth === 0) scale = Math.max(scale, Math.max(first.max, second.max) - Math.min(first.min, second.min));
  }
  const a1 = curve.sampleAt(a, 0).point,
    a2 = curve.sampleAt(a, 1).point;
  const b1 = curve.sampleAt(b, 0).point,
    b2 = curve.sampleAt(b, 1).point;
  const da = flatness(a, a1, a2),
    db = flatness(b, b1, b2);
  const epsilon = scale * 1e-6;
  if (depth >= 32 || Math.max(da, db) <= epsilon) {
    const hit = intersect.segmentSegment({ a1, a2, b1, b2 });
    if (hit) return !allowed.some(p => point.distance(hit, p) <= epsilon);
    // 共线时 segmentSegment 没有唯一交点，仍需排除重叠的线段
    const unit = vector2.normalizeOrNull(vector2.sub(a2, a1));
    if (!unit) return false;
    const u = vector2.sub(b1, a1),
      v = vector2.sub(b2, a1);
    const tolerance = scale * DEFAULT_EPSILON;
    if (Math.abs(vector2.cross(unit, u)) > tolerance || Math.abs(vector2.cross(unit, v)) > tolerance) return false;
    const low = vector2.dot(unit, u),
      high = vector2.dot(unit, v);
    return Math.min(point.distance(a1, a2), Math.max(low, high)) - Math.max(0, Math.min(low, high)) > tolerance;
  }
  if (db > da) return crosses(b, a, allowed, depth, scale);
  return (
    crosses(curve.slice(a, 0, 0.5), b, allowed, depth + 1, scale) ||
    crosses(curve.slice(a, 0.5, 1), b, allowed, depth + 1, scale)
  );
};

/** 对三次曲线积分 x dy - y dx，坐标平移到焦点以减少消减误差 */
const cubicArea = (side: CubicBezierCurveSegment, origin: Position) => {
  const a = vector2.sub(side.from, origin),
    b = vector2.sub(side.control1, origin);
  const c = vector2.sub(side.control2, origin),
    d = vector2.sub(side.to, origin);
  return (
    (6 * (vector2.cross(a, b) + vector2.cross(c, d)) +
      3 * (vector2.cross(a, c) + vector2.cross(b, c) + vector2.cross(b, d)) +
      vector2.cross(a, d)) /
    10
  );
};

const capArea = (section: ResolvedEndSection, from: Position, to: Position, origin: Position) => {
  const command = section.commands[0];
  if (command.kind === 'line') return vector2.cross(vector2.sub(from, origin), vector2.sub(to, origin));
  const { start, end } = commandArcSweep(command);
  return (
    vector2.cross(vector2.sub(command.center, origin), vector2.sub(to, from)) +
    command.radius ** 2 * (end - start) * DEG_TO_RAD
  );
};

/** 屏幕坐标下按左边、末端、逆向右边、起端拼接的简单轮廓应顺时针 */
export const hasChordWinding = (
  { left, right }: { left: CubicBezierCurveSegment; right: CubicBezierCurveSegment },
  start: ResolvedEndSection,
  end: ResolvedEndSection,
  focus: Position,
) =>
  cubicArea(left, focus) +
    capArea(end, left.to, right.to, focus) -
    cubicArea(right, focus) +
    capArea(start, right.from, left.from, focus) >
  0;

/** 用实际端面命令参与求交，保留圆弧的有向扫角 */
export const capSegments = (section: ResolvedEndSection, from: Position): Array<CurveSegment> => {
  const segments: Array<CurveSegment> = [];
  for (const command of section.commands) {
    if (command.kind === 'arc') {
      const { start, end } = commandArcSweep(command);
      segments.push({
        kind: 'arc',
        center: command.center,
        radius: command.radius,
        startAngleDeg: start,
        endAngleDeg: end,
      });
    } else {
      if (!point.isEqual(from, command.to)) segments.push({ kind: 'line', from, to: command.to });
      from = command.to;
    }
  }
  return segments;
};

/** 检查两段开放轮廓是否在公共接点以外交叉或重合 */
export const contoursCross = (a: CurveSegment, b: CurveSegment, allowed: ReadonlyArray<Position> = []) => {
  if (a.kind === 'arc' && b.kind === 'arc' && point.isEqual(a.center, b.center)) {
    if (Math.abs(a.radius - b.radius) > Math.max(a.radius, b.radius, 1e-30) * DEFAULT_EPSILON) return false;
    const startA = Math.min(a.startAngleDeg, a.endAngleDeg);
    const startB = Math.min(b.startAngleDeg, b.endAngleDeg);
    return (
      normalizeDegrees(startA - startB) <= Math.abs(b.endAngleDeg - b.startAngleDeg) ||
      normalizeDegrees(startB - startA) <= Math.abs(a.endAngleDeg - a.startAngleDeg)
    );
  }
  return crosses(a, b, allowed);
};
