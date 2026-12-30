import { DEFAULT_EPSILON } from '../constants';
import type { Position } from '../primitives';
import {
  DEG_TO_RAD,
  RAD_TO_DEG,
  alignAngleSweep,
  isAngleWithinArcSweep,
  normalizeDegrees,
  pointAtArcAngle,
  vector2,
} from '../primitives';
import type { ArcSegment, ContourSegment, FilletSolution } from './contour';
import { calculateArcSweep } from './curve';
import { intersect } from './intersect';

/** 朝 fillet 圆心侧偏移 r 后的求交表示：直线段偏移为平行线，圆弧段偏移为半径 ±r 的同心圆 */
type Offset =
  | { kind: 'line'; point: Position; direction: Position }
  | { kind: 'circle'; center: Position; radius: number };

type FilletCandidate = { center: Position; tangentInPoint: Position; tangentOutPoint: Position; radius: number };

/** 计算段在起点（`atStart` 为 `true`）或终点处的行进方向单位切线；圆弧切线随 `counterClockwise` 翻转 */
const tangentAt = (seg: ContourSegment, atStart: boolean): Position => {
  if (seg.kind === 'line') return vector2.normalize([seg.to[0] - seg.from[0], seg.to[1] - seg.from[1]]);

  const angleDeg = atStart ? seg.startAngleDeg : seg.endAngleDeg;
  const rad = angleDeg * DEG_TO_RAD;
  const sign = resolveArcCounterClockwise(seg) ? -1 : 1;

  return [-Math.sin(rad) * sign, Math.cos(rad) * sign];
};

/** 将点投影到段上并返回沿段已走比例（直线按参数 t、圆弧按扫描角占比），退化段返回 Infinity */
const fractionAlong = (seg: ContourSegment, p: Position, fromStart: boolean): number => {
  if (seg.kind === 'line') {
    const ex = seg.to[0] - seg.from[0];
    const ey = seg.to[1] - seg.from[1];
    const len2 = ex * ex + ey * ey;

    if (len2 < DEFAULT_EPSILON * DEFAULT_EPSILON) return Infinity;

    const t = ((p[0] - seg.from[0]) * ex + (p[1] - seg.from[1]) * ey) / len2;

    return fromStart ? t : 1 - t;
  }

  const angle = Math.atan2(p[1] - seg.center[1], p[0] - seg.center[0]) * RAD_TO_DEG;
  const ccw = resolveArcCounterClockwise(seg);
  const aligned = calculateArcSweep(seg);
  const span = Math.abs(aligned.end - aligned.start);
  if (span < DEFAULT_EPSILON) return Infinity;

  const referenceAngle = fromStart ? aligned.start : aligned.end;
  const goingCcw = fromStart ? ccw : !ccw;
  const raw = goingCcw ? referenceAngle - angle : angle - referenceAngle;
  const swept = normalizeDegrees(raw);
  const directed = swept > 180 + span / 2 ? swept - 360 : swept;

  return directed / span;
};

/** 将段朝 fillet 圆心侧（由 `turnSign` 决定）偏移 r；圆弧仅返回 `radius - r` 主候选，另一候选由 `offsetSegmentAlt` 补齐 */
const offsetSegment = (
  seg: ContourSegment,
  r: number,
  turnSign: number,
  atEnd: boolean,
  direction: Position,
): Offset => {
  if (seg.kind === 'line') {
    const sign = turnSign >= 0 ? 1 : -1;
    const normal: Position = [-direction[1] * sign, direction[0] * sign];
    const base = atEnd ? seg.to : seg.from;

    return { kind: 'line', point: [base[0] + normal[0] * r, base[1] + normal[1] * r], direction };
  }

  return { kind: 'circle', center: seg.center, radius: seg.radius - r };
};

/** arc 段内侧偏移的另一候选（radius + r），与 offsetSegment 配合枚举 */
const offsetSegmentAlt = (seg: ArcSegment, r: number): Offset => ({
  kind: 'circle',
  center: seg.center,
  radius: seg.radius + r,
});

/** 点到直线（无限延长）的有符号垂足点 */
const footOnLine = (p: Position, base: Position, direction: Position): Position => {
  const t = (p[0] - base[0]) * direction[0] + (p[1] - base[1]) * direction[1];
  return [base[0] + direction[0] * t, base[1] + direction[1] * t];
};

/** 将切点与圆心转换为沿轮廓行进方向的圆弧 */
const buildFilletSolution = (
  center: Position,
  tangentInPoint: Position,
  tangentOutPoint: Position,
  radius: number,
  turnSign: number,
): FilletSolution => {
  const startAngle = Math.atan2(tangentInPoint[1] - center[1], tangentInPoint[0] - center[0]) * RAD_TO_DEG;
  const endAngle = Math.atan2(tangentOutPoint[1] - center[1], tangentOutPoint[0] - center[0]) * RAD_TO_DEG;

  const counterClockwise = turnSign < 0;
  const adjusted = alignAngleSweep(startAngle, endAngle, counterClockwise);

  return {
    tangentInPoint,
    tangentOutPoint,
    center,
    radius,
    startAngleDeg: adjusted.start,
    endAngleDeg: adjusted.end,
    counterClockwise,
    isClampedToZero: false,
  };
};

/** 点到垂足的欧氏距离 */
const distanceToLineFoot = (p: Position, foot: Position): number => Math.hypot(p[0] - foot[0], p[1] - foot[1]);

/** 由 fillet 圆心求段上切点（直线取垂足，圆弧取连线与圆周交点）；切点未落入有效几何区间时返回 `undefined` */
const tangentPointOn = (
  seg: ContourSegment,
  filletCenter: Position,
  radius: number,
  direction: Position,
): Position | undefined => {
  if (seg.kind === 'line') {
    return footOnLine(filletCenter, seg.from, direction);
  }

  const vx = filletCenter[0] - seg.center[0];
  const vy = filletCenter[1] - seg.center[1];
  const distance = Math.hypot(vx, vy);
  if (distance < DEFAULT_EPSILON) return undefined;

  const ux = vx / distance;
  const uy = vy / distance;

  const candidates: Array<Position> = [
    [seg.center[0] + ux * seg.radius, seg.center[1] + uy * seg.radius],
    [seg.center[0] - ux * seg.radius, seg.center[1] - uy * seg.radius],
  ];
  let best: Position | undefined;
  let bestError = Infinity;

  const aligned = calculateArcSweep(seg);
  for (const candidate of candidates) {
    const angle = Math.atan2(candidate[1] - seg.center[1], candidate[0] - seg.center[0]) * RAD_TO_DEG;
    if (
      !isAngleWithinArcSweep({
        startAngleDeg: aligned.start,
        endAngleDeg: aligned.end,
        angleDeg: angle,
        toleranceDeg: 1e-6,
      })
    ) {
      continue;
    }

    const error = Math.abs(Math.hypot(candidate[0] - filletCenter[0], candidate[1] - filletCenter[1]) - radius);
    if (error < bestError) {
      bestError = error;
      best = candidate;
    }
  }

  const tolerance = 1e-6 * Math.max(1, radius, Math.abs(filletCenter[0]), Math.abs(filletCenter[1]));

  return bestError <= tolerance ? best : undefined;
};

/** 估算段的特征尺度（直线长度或圆弧弧长）；退化段返回 0 */
const segmentScale = (seg: ContourSegment): number => {
  if (seg.kind === 'line') return Math.hypot(seg.to[0] - seg.from[0], seg.to[1] - seg.from[1]);
  if (!(seg.radius > DEFAULT_EPSILON)) return 0;
  const aligned = calculateArcSweep(seg);
  const span = Math.abs(aligned.end - aligned.start);
  return span <= DEFAULT_EPSILON ? 0 : seg.radius * span * DEG_TO_RAD;
};

/** 统一解析圆弧扫描方向：省略时与 `calculateArcSweep` 一致，按 `endAngleDeg < startAngleDeg` 判定为逆时针 */
export const resolveArcCounterClockwise = (
  seg: Pick<ArcSegment, 'startAngleDeg' | 'endAngleDeg' | 'counterClockwise'>,
): boolean => seg.counterClockwise ?? seg.endAngleDeg < seg.startAngleDeg;

/** 段起点 */
export const segmentStart = (seg: ContourSegment): Position =>
  seg.kind === 'line' ? seg.from : pointAtArcAngle(seg.center, seg.radius, seg.startAngleDeg);

/** 段终点 */
export const segmentEnd = (seg: ContourSegment): Position =>
  seg.kind === 'line' ? seg.to : pointAtArcAngle(seg.center, seg.radius, seg.endAngleDeg);

/** 创建夹紧到零的尖角占位解 */
export const createClampedFillet = (corner: Position): FilletSolution => ({
  tangentInPoint: corner,
  tangentOutPoint: corner,
  center: corner,
  radius: 0,
  startAngleDeg: 0,
  endAngleDeg: 0,
  counterClockwise: false,
  isClampedToZero: true,
});

/** 计算圆弧段被两端圆角裁剪后的有向起止角，保留 360° 整圆并防止双端夹紧反序跨周 */
export const resolveTrimmedArcSweep = (
  seg: ArcSegment,
  prevFillet: FilletSolution | undefined,
  thisFillet: FilletSolution | undefined,
): { startAngleDeg: number; endAngleDeg: number } => {
  const aligned = calculateArcSweep(seg);
  const prevTrimmed = prevFillet !== undefined && !prevFillet.isClampedToZero;
  const nextTrimmed = thisFillet !== undefined && !thisFillet.isClampedToZero;
  if (!prevTrimmed && !nextTrimmed) {
    return { startAngleDeg: aligned.start, endAngleDeg: aligned.end };
  }

  const totalSpan = aligned.end - aligned.start;
  const startFraction = prevTrimmed
    ? Math.max(0, Math.min(1, fractionAlong(seg, prevFillet.tangentOutPoint, true)))
    : 0;
  const endTrimFraction = nextTrimmed
    ? Math.max(0, Math.min(1, fractionAlong(seg, thisFillet.tangentInPoint, false)))
    : 0;
  const endFraction = 1 - endTrimFraction;

  if (startFraction >= endFraction - DEFAULT_EPSILON) {
    const midAngle = aligned.start + totalSpan * ((startFraction + endFraction) / 2);
    return { startAngleDeg: midAngle, endAngleDeg: midAngle };
  }

  return {
    startAngleDeg: aligned.start + totalSpan * startFraction,
    endAngleDeg: aligned.start + totalSpan * endFraction,
  };
};

/** 解算单个接缝（至少一段为直线）的圆角；通过解析公式或偏移求交定位切点，空间不足时夹紧半径直至保留尖角 */
export const solveFillet = (segA: ContourSegment, segB: ContourSegment, r: number): FilletSolution => {
  const corner = segmentEnd(segA);
  if (!Number.isFinite(r) || r <= DEFAULT_EPSILON) return createClampedFillet(corner);

  const scaleA = segmentScale(segA);
  const scaleB = segmentScale(segB);
  if (scaleA <= DEFAULT_EPSILON || scaleB <= DEFAULT_EPSILON) return createClampedFillet(corner);

  const tIn = tangentAt(segA, false);
  const tOut = tangentAt(segB, true);
  const turnSign = vector2.cross(tIn, tOut);
  if (Math.abs(turnSign) <= DEFAULT_EPSILON) return createClampedFillet(corner);

  // ⚡相接直边的切距为 r·tan(转角/2)，直接解析求夹紧半径，无需构造偏移线或 49 轮二分
  if (segA.kind === 'line' && segB.kind === 'line') {
    if (segA.to[0] === segB.from[0] && segA.to[1] === segB.from[1]) {
      const minLength = Math.min(scaleA, scaleB);

      const dot = vector2.dot(tIn, tOut);
      const tanHalf = dot >= 0 ? Math.abs(turnSign) / (1 + dot) : (1 - dot) / Math.abs(turnSign);
      const maxRadius = minLength / (2 * tanHalf);
      const effectiveRadius = Math.min(r, maxRadius);
      if (effectiveRadius <= DEFAULT_EPSILON) return createClampedFillet(corner);

      const tangentDistance = effectiveRadius * tanHalf;
      const tangentInPoint: Position = [corner[0] - tangentDistance * tIn[0], corner[1] - tangentDistance * tIn[1]];
      const tangentOutPoint: Position = [corner[0] + tangentDistance * tOut[0], corner[1] + tangentDistance * tOut[1]];
      const signedRadius = Math.sign(turnSign) * effectiveRadius;
      const center: Position = [tangentInPoint[0] - signedRadius * tIn[1], tangentInPoint[1] + signedRadius * tIn[0]];
      return buildFilletSolution(center, tangentInPoint, tangentOutPoint, effectiveRadius, turnSign);
    }
  }

  const attempt = (radius: number): FilletCandidate | undefined => {
    if (radius <= DEFAULT_EPSILON) return undefined;

    const offA = offsetSegment(segA, radius, turnSign, true, tIn);
    const offB = offsetSegment(segB, radius, turnSign, false, tOut);
    const candidates: Array<Position> = [];

    const pushIntersections = (oa: Offset, ob: Offset): void => {
      switch (oa.kind) {
        case 'line': {
          if (ob.kind === 'line') {
            const p = intersect.lineLine({
              a1: oa.point,
              a2: [oa.point[0] + oa.direction[0], oa.point[1] + oa.direction[1]],
              b1: ob.point,
              b2: [ob.point[0] + ob.direction[0], ob.point[1] + ob.direction[1]],
            });
            if (p) candidates.push(p);
          } else {
            candidates.push(
              ...intersect.lineCircle({
                origin: oa.point,
                direction: oa.direction,
                center: ob.center,
                radius: ob.radius,
              }),
            );
          }
          break;
        }
        case 'circle': {
          if (ob.kind === 'line') {
            candidates.push(
              ...intersect.lineCircle({
                origin: ob.point,
                direction: ob.direction,
                center: oa.center,
                radius: oa.radius,
              }),
            );
          }
          break;
        }
      }
    };

    pushIntersections(offA, offB);

    if (segA.kind === 'arc') pushIntersections(offsetSegmentAlt(segA, radius), offB);
    if (segB.kind === 'arc') pushIntersections(offA, offsetSegmentAlt(segB, radius));

    let best: FilletCandidate | undefined;
    let bestDistance = Infinity;

    for (const candidate of candidates) {
      const tangentInPoint = tangentPointOn(segA, candidate, radius, tIn);
      const tangentOutPoint = tangentPointOn(segB, candidate, radius, tOut);
      if (!tangentInPoint || !tangentOutPoint) continue;

      const tolerance = 1e-6 * Math.max(1, radius, Math.abs(corner[0]), Math.abs(corner[1]));
      if (
        (segA.kind === 'line' && Math.abs(distanceToLineFoot(candidate, tangentInPoint) - radius) > tolerance) ||
        (segB.kind === 'line' && Math.abs(distanceToLineFoot(candidate, tangentOutPoint) - radius) > tolerance)
      )
        continue;

      const inFraction = fractionAlong(segA, tangentInPoint, false);
      const outFraction = fractionAlong(segB, tangentOutPoint, true);

      if (inFraction < -1e-7 || inFraction > 0.5 || outFraction < -1e-7 || outFraction > 0.5) continue;
      if (Math.hypot(tangentOutPoint[0] - tangentInPoint[0], tangentOutPoint[1] - tangentInPoint[1]) <= DEFAULT_EPSILON)
        continue;

      const distance = Math.hypot(candidate[0] - corner[0], candidate[1] - corner[1]);
      if (distance < bestDistance) {
        bestDistance = distance;
        best = { center: candidate, tangentInPoint, tangentOutPoint, radius };
      }
    }

    return best;
  };

  const direct = attempt(r);
  if (direct) return buildFilletSolution(direct.center, direct.tangentInPoint, direct.tangentOutPoint, r, turnSign);

  const maxArcRadius = Math.max(segA.kind === 'arc' ? segA.radius : 0, segB.kind === 'arc' ? segB.radius : 0);
  const localUpperBound = Math.max(scaleA, scaleB, maxArcRadius) * 4;
  let lo = 0;
  let hi = Math.min(r, localUpperBound);
  let bestCandidate: FilletCandidate | undefined;

  const probeAtUpper = hi < r ? attempt(hi) : undefined;
  if (probeAtUpper) {
    bestCandidate = probeAtUpper;
    lo = hi;
    hi = r;
  }

  for (let iter = 0; iter < 48; iter++) {
    if (hi <= DEFAULT_EPSILON) break;
    const mid = lo + (hi - lo) / 2;
    const candidate = attempt(mid);
    if (candidate) {
      bestCandidate = candidate;
      lo = mid;
    } else {
      hi = mid;
    }
  }

  return bestCandidate
    ? buildFilletSolution(
        bestCandidate.center,
        bestCandidate.tangentInPoint,
        bestCandidate.tangentOutPoint,
        bestCandidate.radius,
        turnSign,
      )
    : createClampedFillet(corner);
};
