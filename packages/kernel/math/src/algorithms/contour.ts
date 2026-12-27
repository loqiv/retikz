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
import { intersectRayWithArc } from './arc-intersection';
import { calculateArcSweep } from './curve';
import type { LineCurveSegment } from './curve';
import { intersect } from './intersect';

/** 统一解析圆弧扫描方向：省略时与 `calculateArcSweep` 一致，按 `endAngleDeg < startAngleDeg` 判定为逆时针 */
const resolveArcCounterClockwise = (
  seg: Pick<ArcSegment, 'startAngleDeg' | 'endAngleDeg' | 'counterClockwise'>,
): boolean => seg.counterClockwise ?? seg.endAngleDeg < seg.startAngleDeg;

/** 圆弧段：由圆心、半径、起止角（度）与扫描方向定义 */
export type ArcSegment = {
  /** 段类型标识 */
  kind: 'arc';
  /** 圆心坐标 `[x, y]` */
  center: Position;
  /** 圆弧半径（使用当前绘图坐标单位） */
  radius: number;
  /** 起始角（度；屏幕坐标系下 `0°` 指向 `+x`，`90°` 指向 `+y`） */
  startAngleDeg: number;
  /** 终止角（度） */
  endAngleDeg: number;
  /** 是否沿屏幕坐标系逆时针扫描；省略时由起止角大小关系决定（`endAngleDeg < startAngleDeg` 为逆时针） */
  counterClockwise?: boolean;
};

/** 轮廓段：组成开放或闭合轮廓的直线段或圆弧段 */
export type ContourSegment = LineCurveSegment | ArcSegment;

/** 渲染无关的轮廓路径命令，描述移动、直线、圆弧与闭合 */
export type ContourCommand =
  | {
      /** 移动到目标坐标，不绘制线段 */
      kind: 'move';
      /** 移动目标坐标 */
      to: Position;
    }
  | {
      /** 从当前点绘制直线到目标坐标 */
      kind: 'line';
      /** 直线终点坐标 */
      to: Position;
    }
  | {
      /** 绘制圆弧段 */
      kind: 'arc';
      /** 圆弧中心坐标 */
      center: Position;
      /** 圆弧半径（使用当前绘图坐标单位） */
      radius: number;
      /** 圆弧起始角（度；`0°` 指向 `+x`） */
      startAngleDeg: number;
      /** 圆弧终止角（度） */
      endAngleDeg: number;
      /** 是否沿屏幕坐标系逆时针扫描；省略时由起止角大小关系决定（`endAngleDeg < startAngleDeg` 为逆时针） */
      counterClockwise?: boolean;
    }
  | {
      /** 闭合当前轮廓子路径 */
      kind: 'close';
    };

/** 轮廓接缝处的圆角（fillet）求解结果 */
export type FilletSolution = {
  /** 前段切点（前段裁短后的新终点） */
  tangentInPoint: Position;
  /** 后段切点（后段裁短后的新起点） */
  tangentOutPoint: Position;
  /** 圆角圆心坐标 */
  center: Position;
  /** 实际生效的圆角半径（可能因相邻段长度不足而小于请求半径） */
  radius: number;
  /** 圆角弧起始角（度，从 `center` 指向 `tangentInPoint`） */
  startAngleDeg: number;
  /** 圆角弧终止角（度，从 `center` 指向 `tangentOutPoint`） */
  endAngleDeg: number;
  /** 圆角弧是否沿屏幕坐标系逆时针扫描 */
  counterClockwise: boolean;
  /** 为 `true` 时表示可用空间不足以倒角，该接缝保留原尖角 */
  isClampedToZero: boolean;
};

/** 朝 fillet 圆心侧偏移 r 后的求交表示：直线段偏移为平行线，圆弧段偏移为半径 ±r 的同心圆 */
type Offset =
  | { kind: 'line'; point: Position; direction: Position } // 过 point、方向 direction 的直线
  | { kind: 'circle'; center: Position; radius: number };

/** 段起点 */
const segmentStart = (seg: ContourSegment): Position =>
  seg.kind === 'line' ? seg.from : pointAtArcAngle(seg.center, seg.radius, seg.startAngleDeg);

/** 段终点 */
const segmentEnd = (seg: ContourSegment): Position =>
  seg.kind === 'line' ? seg.to : pointAtArcAngle(seg.center, seg.radius, seg.endAngleDeg);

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

    // len2 是平方长度，阈值取 DEFAULT_EPSILON²，使等效长度阈值与线性容差量纲一致
    if (len2 < DEFAULT_EPSILON * DEFAULT_EPSILON) return Infinity;

    // p 在 from→to 上的参数 t；fromStart 量「占整段比例」、否则量「自 to 反向的比例」
    const t = ((p[0] - seg.from[0]) * ex + (p[1] - seg.from[1]) * ey) / len2;

    return fromStart ? t : 1 - t;
  }

  // arc：p 相对圆心的角，按有向规约跨度量 |从端点到 p 的扫描角| / |总跨度|
  const angle = Math.atan2(p[1] - seg.center[1], p[0] - seg.center[0]) * RAD_TO_DEG;
  const ccw = resolveArcCounterClockwise(seg);
  const aligned = calculateArcSweep(seg);
  const span = Math.abs(aligned.end - aligned.start);
  if (span < DEFAULT_EPSILON) return Infinity;

  const referenceAngle = fromStart ? aligned.start : aligned.end;

  // 从 referenceAngle 出发、沿（fromStart ? 扫描方向 : 反扫描方向）量到 angle 的有向角差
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
    // 圆心侧法向 = 行进方向左手 (-dy, dx) × turnSign 符号（凸角内侧 / 凹角外侧）
    const sign = turnSign >= 0 ? 1 : -1;
    const normal: Position = [-direction[1] * sign, direction[0] * sign];
    const base = atEnd ? seg.to : seg.from;

    return { kind: 'line', point: [base[0] + normal[0] * r, base[1] + normal[1] * r], direction };
  }

  // arc 同心偏移：圆心方向 = 从圆周点指向圆心（内法向朝圆心）或反向，取决于转向 vs 弧凸向
  // fillet 圆心到 arc 距离须为 r：若 fillet 圆心在 arc 凸侧外 → radius+r，在凹侧（含圆心侧）→ radius-r
  // 由 turnSign 与 arc 行进方向共同决定；统一返回两个候选同心圆，求交时择优
  // 此处返回 radius - r 的同心圆作主候选；offsetSegmentAlt 给 radius + r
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
  // fillet 弧从 tInPt 扫到 tOutPt，方向与轮廓绕向一致：凸角同绕向、凹角反向
  // atan2 只给 [-180, 180] 主值；跨 ±180° 时需按扫描方向对齐成小弧，避免 SVG/Canvas 走远端大弧
  const startAngle = Math.atan2(tangentInPoint[1] - center[1], tangentInPoint[0] - center[0]) * RAD_TO_DEG;
  const endAngle = Math.atan2(tangentOutPoint[1] - center[1], tangentOutPoint[0] - center[0]) * RAD_TO_DEG;

  // turnSign>0（叉积正，y-down 下为顺时针转弯凸角）→ CW（counterClockwise=false）；凹角反向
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

  // arc：切点在 arc 圆周上、位于 arc 圆心 → fillet 圆心 方向（或反向，取较近 fillet 圆心者）
  const vx = filletCenter[0] - seg.center[0];
  const vy = filletCenter[1] - seg.center[1];
  const distance = Math.hypot(vx, vy);
  if (distance < DEFAULT_EPSILON) return undefined;

  const ux = vx / distance;
  const uy = vy / distance;

  // fillet 圆心在 arc 外（distance≈radius+r）→ 切点朝 fillet 圆心；在内（distance≈radius−r）→ 同向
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

    // 切点到 fillet 圆心距离应 ≈ radius
    const error = Math.abs(Math.hypot(candidate[0] - filletCenter[0], candidate[1] - filletCenter[1]) - radius);
    if (error < bestError) {
      bestError = error;
      best = candidate;
    }
  }

  // 相对容差按 radius / 坐标量级缩放，与 attempt 的圆心距判据同口径
  const tolerance = 1e-6 * Math.max(1, radius, Math.abs(filletCenter[0]), Math.abs(filletCenter[1]));

  return bestError <= tolerance ? best : undefined;
};

/** 创建夹紧到零的尖角占位解 */
const createClampedFillet = (corner: Position): FilletSolution => ({
  tangentInPoint: corner,
  tangentOutPoint: corner,
  center: corner,
  radius: 0,
  startAngleDeg: 0,
  endAngleDeg: 0,
  counterClockwise: false,
  isClampedToZero: true,
});

/** 估算段的特征尺度（直线长度或圆弧弧长）；退化段返回 0 */
const segmentScale = (seg: ContourSegment): number => {
  if (seg.kind === 'line') return Math.hypot(seg.to[0] - seg.from[0], seg.to[1] - seg.from[1]);
  if (!(seg.radius > DEFAULT_EPSILON)) return 0;
  const aligned = calculateArcSweep(seg);
  const span = Math.abs(aligned.end - aligned.start);
  return span <= DEFAULT_EPSILON ? 0 : seg.radius * span * DEG_TO_RAD;
};

/** 计算圆弧段被两端圆角裁剪后的有向起止角，保留 360° 整圆并防止双端夹紧反序跨周 */
const resolveTrimmedArcSweep = (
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
const solveFillet = (segA: ContourSegment, segB: ContourSegment, r: number): FilletSolution => {
  const corner = segmentEnd(segA);
  if (!Number.isFinite(r) || r <= DEFAULT_EPSILON) return createClampedFillet(corner);

  const scaleA = segmentScale(segA);
  const scaleB = segmentScale(segB);
  if (scaleA <= DEFAULT_EPSILON || scaleB <= DEFAULT_EPSILON) return createClampedFillet(corner);

  const tIn = tangentAt(segA, false); // 前段终点处行进方向
  const tOut = tangentAt(segB, true); // 后段起点处行进方向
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

  type FilletCandidate = { center: Position; tangentInPoint: Position; tangentOutPoint: Position; radius: number };

  const attempt = (radius: number): FilletCandidate | undefined => {
    if (radius <= DEFAULT_EPSILON) return undefined;

    // 收集 fillet 圆心候选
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

    // arc 段有 ±r 两个同心候选，补充枚举
    if (segA.kind === 'arc') pushIntersections(offsetSegmentAlt(segA, radius), offB);
    if (segB.kind === 'arc') pushIntersections(offA, offsetSegmentAlt(segB, radius));

    // 挑选：圆心到两段距离均≈radius、两切点都落在各自段参数区间内、且最靠近 corner
    // 参数区间过滤剔除落在边延长线上的伪解（line-arc 时尤其关键）
    let best: FilletCandidate | undefined;
    let bestDistance = Infinity;

    for (const candidate of candidates) {
      const tangentInPoint = tangentPointOn(segA, candidate, radius, tIn);
      const tangentOutPoint = tangentPointOn(segB, candidate, radius, tOut);
      if (!tangentInPoint || !tangentOutPoint) continue;

      // 圆心须真实距两段 == radius；相对容差按 radius / 坐标量级缩放，避免大坐标下浮点误差误拒合法候选
      const tolerance = 1e-6 * Math.max(1, radius, Math.abs(corner[0]), Math.abs(corner[1]));
      if (
        (segA.kind === 'line' && Math.abs(distanceToLineFoot(candidate, tangentInPoint) - radius) > tolerance) ||
        (segB.kind === 'line' && Math.abs(distanceToLineFoot(candidate, tangentOutPoint) - radius) > tolerance)
      )
        continue;

      const inFraction = fractionAlong(segA, tangentInPoint, false); // 从 segA 终点反向量（剩余比例）
      const outFraction = fractionAlong(segB, tangentOutPoint, true); // 从 segB 起点正向量

      // 切点须在段上且不超过段中点（≤0.5），确保单段双角无重叠；负值是延长线伪解，重合切点亦拒绝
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

  // 逐角夹紧：请求 r 直接合法则原值采用；否则先按局部几何尺度收紧上界再二分搜索最大可行半径
  const direct = attempt(r);
  if (direct) return buildFilletSolution(direct.center, direct.tangentInPoint, direct.tangentOutPoint, r, turnSign);

  const maxArcRadius = Math.max(segA.kind === 'arc' ? segA.radius : 0, segB.kind === 'arc' ? segB.radius : 0);
  const localUpperBound = Math.max(scaleA, scaleB, maxArcRadius) * 4;
  let lo = 0;
  let hi = Math.min(r, localUpperBound);
  let bestCandidate: FilletCandidate | undefined;

  // 若局部上限本身可行，再向上倍增至首个不可行点以覆盖请求值大于局部尺度的合法解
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

/** emit 单段主体（line → line 命令到 end；arc → 裁剪角度的 arc 命令到 end），起点由调用方先 move/前段给出 */
const emitSegmentBody = (
  seg: ContourSegment,
  end: Position,
  commands: Array<ContourCommand>,
  prevFillet?: FilletSolution,
  thisFillet?: FilletSolution,
): void => {
  if (seg.kind === 'line') {
    commands.push({ kind: 'line', to: end });
    return;
  }

  const trimmed = resolveTrimmedArcSweep(seg, prevFillet, thisFillet);
  commands.push({
    kind: 'arc',
    center: seg.center,
    radius: seg.radius,
    startAngleDeg: trimmed.startAngleDeg,
    endAngleDeg: trimmed.endAngleDeg,
    counterClockwise: seg.counterClockwise,
  });
};

/**
 * 按顶点顺序构造闭合有向线段环，末段连接最后一个顶点与首个顶点
 * @description 空数组返回空数组；单顶点产生自连接线段，双顶点产生方向相反的两段。保留输入绕向与重复顶点，线段端点直接复用输入坐标引用
 * @param vertices 按边界顺序排列的顶点列表
 * @returns 首尾相接的有向直线段数组
 */
export const verticesToSegments = (vertices: Array<Position>): Array<LineCurveSegment> =>
  vertices.map((from, index) => ({ kind: 'line', from, to: vertices[(index + 1) % vertices.length] }));

/**
 * 为轮廓的每个接缝求解相切圆角
 * @description 返回数组与接缝一一对应：下标 `i` 对应第 `i` 段终点与下一段起点之间的接缝。相邻段空间不足时会自动夹紧半径（极端情况标记 `isClampedToZero: true` 保留尖角）。当 `closed` 为 `false` 时，末位补充 `isClampedToZero: true` 占位，使返回长度恒等于 `segments.length`，便于直接传给 `buildContourCommands` 与 `intersectContourRay`
 * @param segments 连续的轮廓段序列
 * @param cornerRadius 期望圆角半径；省略、不大于 0 或段数少于 2 时返回空数组
 * @param closed 是否为闭合轮廓（闭合时包含末段与首段的环绕接缝），默认 `true`
 * @returns 各接缝的圆角求解列表；遇到需要倒角的圆弧-圆弧接缝时返回 `undefined`
 * @example
 * ```ts
 * import { buildContourCommands, solveContourFillets, verticesToSegments } from '@retikz/math';
 *
 * const segments = verticesToSegments([[0, 0], [100, 0], [100, 60], [0, 60]]);
 * const fillets = solveContourFillets(segments, 8) ?? [];
 * const commands = buildContourCommands(segments, fillets);
 * ```
 */
export const solveContourFillets = (
  segments: Array<ContourSegment>,
  cornerRadius?: number,
  closed = true,
): Array<FilletSolution> | undefined => {
  if (cornerRadius === undefined || !Number.isFinite(cornerRadius) || cornerRadius <= 0 || segments.length < 2)
    return [];

  const n = segments.length;
  const seamLimit = closed ? n : n - 1;
  for (let i = 0; i < seamLimit; i++) {
    if (segments[i].kind === 'arc' && segments[(i + 1) % n].kind === 'arc') return undefined;
  }

  const out: Array<FilletSolution> = new Array<FilletSolution>(n);

  for (let i = 0; i < n; i++) {
    // 开放折线无环绕接缝：末段（i=n-1）后没有「下一段」，置 clampedToZero 占位（不倒、保持尖末点）
    if (!closed && i === n - 1) {
      out[i] = createClampedFillet(segmentEnd(segments[i]));
      continue;
    }

    out[i] = solveFillet(segments[i], segments[(i + 1) % n], cornerRadius);
  }

  return out;
};

/**
 * 将轮廓段与已求解的圆角组装为渲染无关的路径命令序列
 * @description `fillets` 为空时直接输出原轮廓；非空时须与同一 `segments` 和 `closed` 配对（由 `solveContourFillets` 生成），逐段裁剪并在未夹零的接缝处插入圆角弧
 * @param segments 轮廓段序列
 * @param fillets 各接缝的圆角解列表，默认 `[]`
 * @param closed 是否在末尾追加 `close` 命令，默认 `true`
 * @returns 轮廓路径命令序列；`segments` 为空时返回空数组
 */
export const buildContourCommands = (
  segments: Array<ContourSegment>,
  fillets: Array<FilletSolution> = [],
  closed = true,
): Array<ContourCommand> => {
  const n = segments.length;
  if (n === 0) return [];

  // passthrough：原尖角轮廓
  if (fillets.length === 0) {
    const commands: Array<ContourCommand> = [];
    segments.forEach((seg, i) => {
      if (i === 0) commands.push({ kind: 'move', to: segmentStart(seg) });
      emitSegmentBody(seg, segmentEnd(seg), commands);
    });
    if (closed) commands.push({ kind: 'close' });

    return commands;
  }

  const commands: Array<ContourCommand> = [];

  // 段 i 的有效起点 = 上一接缝 fillet 出点（若该接缝未夹零），有效终点 = 本接缝 fillet 入点
  for (let i = 0; i < n; i++) {
    const seg = segments[i];

    // 开放折线 i=0 无「上一接缝」（环绕缝在 filletContour 已置 clampedToZero 占位），故起点 = 段原起点
    const prevFillet = fillets[(i - 1 + n) % n];
    const thisFillet = fillets[i];
    const start = prevFillet.isClampedToZero ? segmentStart(seg) : prevFillet.tangentOutPoint;
    const end = thisFillet.isClampedToZero ? segmentEnd(seg) : thisFillet.tangentInPoint;
    if (i === 0) commands.push({ kind: 'move', to: start });
    emitSegmentBody(seg, end, commands, prevFillet, thisFillet);
    if (!thisFillet.isClampedToZero) {
      commands.push({
        kind: 'arc',
        center: thisFillet.center,
        radius: thisFillet.radius,
        startAngleDeg: thisFillet.startAngleDeg,
        endAngleDeg: thisFillet.endAngleDeg,
        counterClockwise: thisFillet.counterClockwise,
      });
    }
  }

  if (closed) commands.push({ kind: 'close' });

  return commands;
};

/**
 * 计算从起点射向目标点的射线与轮廓（含可选圆角）的最近正向交点
 * @description 射线方向为 `toward - rayOrigin`；`fillets` 为空时直接与原轮廓求交，非空时与圆角裁剪后的有效段及圆角弧求交，返回沿射线最近的正向交点
 * @param segments 轮廓段序列
 * @param rayOrigin 射线起点坐标
 * @param toward 射线指向的目标点坐标（与 `rayOrigin` 重合时返回 `undefined`）
 * @param fillets 与 `segments` 配对的圆角求解列表，默认 `[]`
 * @returns 最近正向交点坐标；无交点或方向退化时返回 `undefined`
 */
export const intersectContourRay = (
  segments: Array<ContourSegment>,
  rayOrigin: Position,
  toward: Position,
  fillets: Array<FilletSolution> = [],
): Position | undefined => {
  const rawDirection: Position = [toward[0] - rayOrigin[0], toward[1] - rayOrigin[1]];
  const directionLength = vector2.length(rawDirection);
  if (directionLength < 1e-12) return undefined;

  const direction: Position = [rawDirection[0] / directionLength, rawDirection[1] / directionLength];

  const n = segments.length;
  let best = Infinity;

  const considerLine = (a: Position, b: Position): void => {
    // ray(rayOrigin + s·direction) ∩ segment[a,b]
    const ex = b[0] - a[0];
    const ey = b[1] - a[1];
    const det = direction[0] * -ey - -ex * direction[1];
    if (Math.abs(det) < 1e-12) return;

    const ax = a[0] - rayOrigin[0];
    const ay = a[1] - rayOrigin[1];
    const s = (ax * -ey - -ex * ay) / det;
    const t = (direction[0] * ay - ax * direction[1]) / det;
    if (s <= DEFAULT_EPSILON || s >= best) return;
    if (t >= -DEFAULT_EPSILON && t <= 1 + DEFAULT_EPSILON) best = s;
  };

  const considerArc = (center: Position, radius: number, startAngle: number, endAngle: number, ccw: boolean): void => {
    // 把 (start, end) 规范成与 ccw 一致的有向区间，再喂给 intersectRayWithArc
    const aligned = alignAngleSweep(startAngle, endAngle, ccw);
    const hits = intersectRayWithArc({
      origin: rayOrigin,
      direction,
      center,
      radius,
      startAngleDeg: aligned.start,
      endAngleDeg: aligned.end,
    });

    for (const s of hits) {
      if (s > DEFAULT_EPSILON && s < best) best = s;
    }
  };

  if (fillets.length === 0) {
    for (let i = 0; i < n; i++) {
      const seg = segments[i];
      if (seg.kind === 'line') considerLine(seg.from, seg.to);
      else considerArc(seg.center, seg.radius, seg.startAngleDeg, seg.endAngleDeg, resolveArcCounterClockwise(seg));
    }
  } else {
    for (let i = 0; i < n; i++) {
      const seg = segments[i];
      const prevFillet = fillets[(i - 1 + n) % n];
      const thisFillet = fillets[i];
      const start = prevFillet.isClampedToZero ? segmentStart(seg) : prevFillet.tangentOutPoint;
      const end = thisFillet.isClampedToZero ? segmentEnd(seg) : thisFillet.tangentInPoint;
      if (seg.kind === 'line') {
        considerLine(start, end);
      } else {
        const trimmed = resolveTrimmedArcSweep(seg, prevFillet, thisFillet);
        if (Math.abs(trimmed.endAngleDeg - trimmed.startAngleDeg) > DEFAULT_EPSILON) {
          considerArc(
            seg.center,
            seg.radius,
            trimmed.startAngleDeg,
            trimmed.endAngleDeg,
            resolveArcCounterClockwise(seg),
          );
        }
      }

      if (!thisFillet.isClampedToZero) {
        considerArc(
          thisFillet.center,
          thisFillet.radius,
          thisFillet.startAngleDeg,
          thisFillet.endAngleDeg,
          thisFillet.counterClockwise,
        );
      }
    }
  }

  return !Number.isFinite(best) ? undefined : [rayOrigin[0] + direction[0] * best, rayOrigin[1] + direction[1] * best];
};
