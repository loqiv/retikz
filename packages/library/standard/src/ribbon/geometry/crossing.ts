import { commandArcSweep } from '@retikz/core';
import { DEFAULT_EPSILON, DEG_TO_RAD, intersect, normalizeDegrees, point, vector2 } from '@retikz/math';
import type { CubicBezierCurveSegment, CurveSegment, LineCurveSegment, Position } from '@retikz/math';

import type { ResolvedEndSection } from './section';

type ArcCurveSegment = Extract<CurveSegment, { kind: 'arc' }>;
type ContourSegment = LineCurveSegment | CubicBezierCurveSegment | ArcCurveSegment;

type Bounds = { minX: number; maxX: number; minY: number; maxY: number };

const arcEndpoint = (arc: ArcCurveSegment, angleDeg: number): Position => {
  const rad = angleDeg * DEG_TO_RAD;
  return [arc.center[0] + arc.radius * Math.cos(rad), arc.center[1] + arc.radius * Math.sin(rad)];
};

const angleOnArc = (arc: ArcCurveSegment, angleDeg: number, tolDeg: number): boolean => {
  const delta = arc.endAngleDeg - arc.startAngleDeg;
  const span = Math.abs(delta);
  if (span >= 360 - tolDeg) return true;
  const offset =
    delta >= 0 ? normalizeDegrees(angleDeg - arc.startAngleDeg) : normalizeDegrees(arc.startAngleDeg - angleDeg);
  return offset <= span + tolDeg || 360 - offset <= tolDeg;
};

// ⚡直接按解析几何求包围盒（线段/三次控制多边形凸包/圆弧四象限极值），避免递归中重复求导
const segmentBounds = (segment: ContourSegment): Bounds => {
  switch (segment.kind) {
    case 'line': {
      const { from, to } = segment;
      return {
        minX: Math.min(from[0], to[0]),
        maxX: Math.max(from[0], to[0]),
        minY: Math.min(from[1], to[1]),
        maxY: Math.max(from[1], to[1]),
      };
    }
    case 'cubicBezier': {
      const { from, control1, control2, to } = segment;
      return {
        minX: Math.min(from[0], control1[0], control2[0], to[0]),
        maxX: Math.max(from[0], control1[0], control2[0], to[0]),
        minY: Math.min(from[1], control1[1], control2[1], to[1]),
        maxY: Math.max(from[1], control1[1], control2[1], to[1]),
      };
    }
    case 'arc': {
      const { center, radius, startAngleDeg, endAngleDeg } = segment;
      const a = arcEndpoint(segment, startAngleDeg);
      const b = arcEndpoint(segment, endAngleDeg);
      let minX = Math.min(a[0], b[0]);
      let maxX = Math.max(a[0], b[0]);
      let minY = Math.min(a[1], b[1]);
      let maxY = Math.max(a[1], b[1]);
      const span = Math.abs(endAngleDeg - startAngleDeg);
      if (span >= 360) {
        return {
          minX: center[0] - radius,
          maxX: center[0] + radius,
          minY: center[1] - radius,
          maxY: center[1] + radius,
        };
      }
      if (angleOnArc(segment, 0, 1e-9)) maxX = center[0] + radius;
      if (angleOnArc(segment, 90, 1e-9)) maxY = center[1] + radius;
      if (angleOnArc(segment, 180, 1e-9)) minX = center[0] - radius;
      if (angleOnArc(segment, 270, 1e-9)) minY = center[1] - radius;
      return { minX, maxX, minY, maxY };
    }
  }
};

const segmentEnds = (segment: ContourSegment): [Position, Position] => {
  if (segment.kind === 'arc') {
    return [arcEndpoint(segment, segment.startAngleDeg), arcEndpoint(segment, segment.endAngleDeg)];
  }
  return [segment.from, segment.to];
};

// ⚡使用三次曲线相对线性参数化的严格平坦度上界与圆弧解析拱高，消除每层递归的投影求根
const flatness = (segment: ContourSegment): number => {
  switch (segment.kind) {
    case 'line':
      return 0;
    case 'cubicBezier': {
      const { from, control1, control2, to } = segment;
      const dx1 = 3 * control1[0] - 2 * from[0] - to[0];
      const dy1 = 3 * control1[1] - 2 * from[1] - to[1];
      const dx2 = 3 * control2[0] - from[0] - 2 * to[0];
      const dy2 = 3 * control2[1] - from[1] - 2 * to[1];
      return Math.sqrt(Math.max(dx1 * dx1 + dy1 * dy1, dx2 * dx2 + dy2 * dy2)) / 4;
    }
    case 'arc': {
      const sweep = Math.abs(segment.endAngleDeg - segment.startAngleDeg);
      if (sweep >= 180) return segment.radius * 2;
      return segment.radius * (1 - Math.cos((sweep * DEG_TO_RAD) / 2));
    }
  }
};

// ⚡直接 de Casteljau 中点二分与圆弧角度二分，减少通用 slice 派发
const splitHalf = (segment: ContourSegment): [ContourSegment, ContourSegment] => {
  if (segment.kind === 'arc') {
    const mid = (segment.startAngleDeg + segment.endAngleDeg) / 2;
    return [
      { ...segment, endAngleDeg: mid },
      { ...segment, startAngleDeg: mid },
    ];
  }
  if (segment.kind === 'line') {
    const mid: Position = [(segment.from[0] + segment.to[0]) / 2, (segment.from[1] + segment.to[1]) / 2];
    const left: LineCurveSegment = { kind: 'line', from: segment.from, to: mid };
    const right: LineCurveSegment = { kind: 'line', from: mid, to: segment.to };
    return [left, right];
  }
  const { from, control1, control2, to } = segment;
  const m01: Position = [(from[0] + control1[0]) / 2, (from[1] + control1[1]) / 2];
  const m12: Position = [(control1[0] + control2[0]) / 2, (control1[1] + control2[1]) / 2];
  const m23: Position = [(control2[0] + to[0]) / 2, (control2[1] + to[1]) / 2];
  const m012: Position = [(m01[0] + m12[0]) / 2, (m01[1] + m12[1]) / 2];
  const m123: Position = [(m12[0] + m23[0]) / 2, (m12[1] + m23[1]) / 2];
  const mid: Position = [(m012[0] + m123[0]) / 2, (m012[1] + m123[1]) / 2];
  return [
    { kind: 'cubicBezier', from, control1: m01, control2: m012, to: mid },
    { kind: 'cubicBezier', from: mid, control1: m123, control2: m23, to },
  ];
};

// ⚡利用圆盘严格凸性与贝塞尔凸包性质，O(1) 排除完全位于圆弧内侧的三次和弦边（避免共端点深递归）
const cubicInsideArcDisk = (
  arc: ArcCurveSegment,
  cubic: CubicBezierCurveSegment,
  allowed: ReadonlyArray<Position>,
  scale: number,
): boolean | undefined => {
  const { center, radius } = arc;
  const eps = scale * 1e-6;
  const rHi = radius + eps;
  const rLo = Math.max(0, radius - eps);
  const rHiSq = rHi * rHi;
  const rLoSq = rLo * rLo;
  const d0 = (cubic.from[0] - center[0]) ** 2 + (cubic.from[1] - center[1]) ** 2;
  if (d0 > rHiSq) return undefined;
  const d3 = (cubic.to[0] - center[0]) ** 2 + (cubic.to[1] - center[1]) ** 2;
  if (d3 > rHiSq) return undefined;
  const d1 = (cubic.control1[0] - center[0]) ** 2 + (cubic.control1[1] - center[1]) ** 2;
  if (d1 > rHiSq) return undefined;
  const d2 = (cubic.control2[0] - center[0]) ** 2 + (cubic.control2[1] - center[1]) ** 2;
  if (d2 > rHiSq) return undefined;
  if (d1 >= rLoSq && d2 >= rLoSq) return undefined;

  const tolDeg = radius > DEFAULT_EPSILON ? (eps / radius) * (180 / Math.PI) : 1e-4;
  for (const [endPoint, distSq] of [
    [cubic.from, d0],
    [cubic.to, d3],
  ] as const) {
    if (distSq < rLoSq) continue;
    if (allowed.some(p => point.distance(endPoint, p) <= eps)) continue;
    const angle = vector2.toAngleDegrees(vector2.sub(endPoint, center));
    if (angleOnArc(arc, angle, tolDeg)) return true;
  }
  return false;
};

/** 先按解析包围盒排除分离区间，再细分较弯的一侧。相邻段只允许在约定接点相接 */
const crosses = (
  a: ContourSegment,
  b: ContourSegment,
  allowed: ReadonlyArray<Position>,
  depth = 0,
  scale = 1e-30,
  boundsA?: Bounds,
  boundsB?: Bounds,
): boolean => {
  const ba = boundsA ?? segmentBounds(a);
  const bb = boundsB ?? segmentBounds(b);
  if (ba.maxX < bb.minX || bb.maxX < ba.minX || ba.maxY < bb.minY || bb.maxY < ba.minY) return false;
  if (depth === 0) {
    scale = Math.max(
      scale,
      Math.max(ba.maxX, bb.maxX) - Math.min(ba.minX, bb.minX),
      Math.max(ba.maxY, bb.maxY) - Math.min(ba.minY, bb.minY),
    );
    if (a.kind === 'arc' && b.kind === 'cubicBezier') {
      const fast = cubicInsideArcDisk(a, b, allowed, scale);
      if (fast !== undefined) return fast;
    } else if (b.kind === 'arc' && a.kind === 'cubicBezier') {
      const fast = cubicInsideArcDisk(b, a, allowed, scale);
      if (fast !== undefined) return fast;
    }
  }
  const da = flatness(a);
  const db = flatness(b);
  const epsilon = scale * 1e-6;
  if (depth >= 32 || Math.max(da, db) <= epsilon) {
    const [a1, a2] = segmentEnds(a);
    const [b1, b2] = segmentEnds(b);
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
  if (db > da) return crosses(b, a, allowed, depth, scale, bb, ba);
  const [aLeft, aRight] = splitHalf(a);
  return (
    crosses(aLeft, b, allowed, depth + 1, scale, undefined, bb) ||
    crosses(aRight, b, allowed, depth + 1, scale, undefined, bb)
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
export const capSegments = (section: ResolvedEndSection, from: Position): Array<ContourSegment> => {
  const segments: Array<ContourSegment> = [];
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
export const contoursCross = (a: ContourSegment, b: ContourSegment, allowed: ReadonlyArray<Position> = []) => {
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
