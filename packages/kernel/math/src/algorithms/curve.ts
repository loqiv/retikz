import { DEFAULT_EPSILON } from '../constants';
import type { Position, Vector2 } from '../primitives';
import { alignAngleSweep, DEG_TO_RAD, lerp, normalizeDegrees, point, RAD_TO_DEG, vector2 } from '../primitives';

const DEFAULT_CURVE_SAMPLE_COUNT = 32;

const DEFAULT_CURVE_BISECTION_STEPS = 32;

/** 直线曲线段 */
export type LineCurveSegment = {
  /** 曲线种类 */
  kind: 'line';
  /** 起点 */
  from: Position;
  /** 终点 */
  to: Position;
};

/** 二次贝塞尔曲线段 */
export type QuadraticBezierCurveSegment = {
  /** 曲线种类 */
  kind: 'quadraticBezier';
  /** 起点 */
  from: Position;
  /** 控制点 */
  control: Position;
  /** 终点 */
  to: Position;
};

/** 三次贝塞尔曲线段 */
export type CubicBezierCurveSegment = {
  /** 曲线种类 */
  kind: 'cubicBezier';
  /** 起点 */
  from: Position;
  /** 第一个控制点 */
  control1: Position;
  /** 第二个控制点 */
  control2: Position;
  /** 终点 */
  to: Position;
};

/** 连续三次贝塞尔链中的单段数据（不含起点，起点由上一段终点或首点提供） */
export type CubicSegment = {
  /** 第一个控制点 */
  control1: Position;
  /** 第二个控制点 */
  control2: Position;
  /** 终点 */
  to: Position;
};

/** 圆弧曲线段 */
export type CircularArcCurveSegment = {
  /** 曲线种类 */
  kind: 'arc';
  /** 圆心 */
  center: Position;
  /** 半径 */
  radius: number;
  /** 起始参数角（度） */
  startAngleDeg: number;
  /** 终止参数角（度） */
  endAngleDeg: number;
  /** 是否逆时针扫描；省略时由起止角大小关系决定 */
  counterClockwise?: boolean;
};

/** 椭圆弧曲线段 */
export type EllipseArcCurveSegment = {
  /** 曲线种类 */
  kind: 'ellipseArc';
  /** 椭圆中心 */
  center: Position;
  /** 本地 x 半轴 */
  radiusX: number;
  /** 本地 y 半轴 */
  radiusY: number;
  /**
   * 椭圆相对世界坐标系的旋转角（度）
   * @default 0
   */
  rotationDeg?: number;
  /** 起始参数角（度） */
  startAngleDeg: number;
  /** 终止参数角（度） */
  endAngleDeg: number;
  /** 是否逆时针扫描；省略时由起止角大小关系决定 */
  counterClockwise?: boolean;
};

/** 可参数化采样与切片的曲线段联合类型 */
export type CurveSegment =
  | LineCurveSegment
  | QuadraticBezierCurveSegment
  | CubicBezierCurveSegment
  | CircularArcCurveSegment
  | EllipseArcCurveSegment;

/** 曲线参数采样结果 */
export type CurveSegmentSample = {
  /** 参数位置对应的坐标点 */
  point: Position;
  /** 沿曲线前进方向的单位切线；零导数时回退为 `[1, 0]` */
  tangent: Vector2;
};

/** 曲线长度近似配置 */
export type CurveApproximationOptions = {
  /**
   * 贝塞尔曲线与椭圆弧的等参数折线采样数。向下取整后至少为 1，非安全整数使用默认值，每次折线测量至少分 4 段
   * @default 32
   */
  sampleCount?: number;
};

/** 曲线距离到参数反解的配置 */
export type CurveParameterAtDistanceOptions = CurveApproximationOptions & {
  /** 已按相同 `sampleCount` 计算好的完整曲线长度；省略时即时计算 */
  totalLength?: number;
  /**
   * 二分反解的最大迭代次数。向下取整后至少为 1，非安全整数使用默认值
   * @default 32
   */
  bisectionSteps?: number;
};

type CurveArcSegment = Extract<CurveSegment, { kind: 'arc' | 'ellipseArc' }>;

/** 计算向心 Catmull-Rom 的相邻节点参数间距，重合节点回退到 `DEFAULT_EPSILON` 避免除零 */
const centripetalKnotSpacing = (a: Position, b: Position): number => {
  const distance = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const spacing = Math.sqrt(distance);
  return spacing < DEFAULT_EPSILON ? DEFAULT_EPSILON : spacing;
};

/** 将控制点序列转为向心 Catmull-Rom（α=0.5）三次贝塞尔段链，少于 2 点返回空数组且每段终点命中下一节点 */
const catmullRomToCubic = (knots: Array<Position>, tension: number): Array<CubicSegment> => {
  const n = knots.length;
  if (n < 2) return [];

  const segments: Array<CubicSegment> = new Array<CubicSegment>(n - 1);
  if (tension === 0) {
    for (let i = 0; i < n - 1; i++) {
      const p1 = knots[i];
      const p2 = knots[i + 1];
      segments[i] = { control1: [p1[0], p1[1]], control2: [p2[0], p2[1]], to: [p2[0], p2[1]] };
    }
    return segments;
  }

  const spacings = new Array<number>(n - 1);
  for (let i = 0; i < n - 1; i++) {
    spacings[i] = centripetalKnotSpacing(knots[i], knots[i + 1]);
  }

  for (let i = 0; i < n - 1; i++) {
    const p1 = knots[i];
    const p2 = knots[i + 1];
    const p0 = i > 0 ? knots[i - 1] : p1;
    const p3 = i + 2 < n ? knots[i + 2] : p2;
    const dt0 = i > 0 ? spacings[i - 1] : DEFAULT_EPSILON;
    const dt1 = spacings[i];
    const dt2 = i + 2 < n ? spacings[i + 1] : DEFAULT_EPSILON;
    const invDt0 = 1 / dt0;
    const invDt1 = 1 / dt1;
    const invDt2 = 1 / dt2;
    const invDt01 = 1 / (dt0 + dt1);
    const invDt12 = 1 / (dt1 + dt2);
    const m1x = (p1[0] - p0[0]) * invDt0 - (p2[0] - p0[0]) * invDt01 + (p2[0] - p1[0]) * invDt1;
    const m2x = (p2[0] - p1[0]) * invDt1 - (p3[0] - p1[0]) * invDt12 + (p3[0] - p2[0]) * invDt2;
    const m1y = (p1[1] - p0[1]) * invDt0 - (p2[1] - p0[1]) * invDt01 + (p2[1] - p1[1]) * invDt1;
    const m2y = (p2[1] - p1[1]) * invDt1 - (p3[1] - p1[1]) * invDt12 + (p3[1] - p2[1]) * invDt2;
    const k = (dt1 / 3) * tension;
    segments[i] = {
      control1: [p1[0] + m1x * k, p1[1] + m1y * k],
      control2: [p2[0] - m2x * k, p2[1] - m2y * k],
      to: [p2[0], p2[1]],
    };
  }

  return segments;
};

// ⚡热路径避免跨模块 getter，保持 V8 直接内联
const clampUnit = (value: number): number => Math.max(0, Math.min(1, value));

const copyPoint = (pointValue: Position): Position => [pointValue[0], pointValue[1]];

const normalizeIterationCount = (value: number | undefined, defaultCount: number): number => {
  const count = Math.floor(value ?? defaultCount);
  return Number.isSafeInteger(count) ? Math.max(1, count) : defaultCount;
};

type ArcEvaluationFrame = Readonly<{
  center: Position;
  radiusX: number;
  radiusY: number;
  cosRotation: number;
  sinRotation: number;
}>;

/** 根据预准备的椭圆弧局部坐标系与弧度角计算坐标点 */
const evaluateArcFramePoint = (frame: ArcEvaluationFrame, angleRad: number): Position => {
  const x = frame.radiusX * Math.cos(angleRad);
  const y = frame.radiusY * Math.sin(angleRad);
  return [
    frame.center[0] + x * frame.cosRotation - y * frame.sinRotation,
    frame.center[1] + x * frame.sinRotation + y * frame.cosRotation,
  ];
};

const sampleArcAt = (segment: CurveArcSegment, parameter: number): CurveSegmentSample => {
  const sweep = calculateArcSweep(segment);
  const deltaDeg = sweep.end - sweep.start;
  const angleDeg = sweep.start + deltaDeg * parameter;
  const angleRad = angleDeg * DEG_TO_RAD;
  const radiusX = segment.kind === 'arc' ? segment.radius : segment.radiusX;
  const radiusY = segment.kind === 'arc' ? segment.radius : segment.radiusY;
  const rotationRad = segment.kind === 'ellipseArc' ? (segment.rotationDeg ?? 0) * DEG_TO_RAD : 0;
  const cosRotation = Math.cos(rotationRad);
  const sinRotation = Math.sin(rotationRad);
  const localPoint: Position = [radiusX * Math.cos(angleRad), radiusY * Math.sin(angleRad)];
  const sampledPoint: Position = [
    segment.center[0] + localPoint[0] * cosRotation - localPoint[1] * sinRotation,
    segment.center[1] + localPoint[0] * sinRotation + localPoint[1] * cosRotation,
  ];
  if (deltaDeg === 0) {
    return { point: sampledPoint, tangent: [1, 0] };
  }
  const direction = deltaDeg > 0 ? 1 : -1;
  const localTangent: Vector2 = [-radiusX * Math.sin(angleRad) * direction, radiusY * Math.cos(angleRad) * direction];

  return {
    point: sampledPoint,
    tangent: vector2.normalize([
      localTangent[0] * cosRotation - localTangent[1] * sinRotation,
      localTangent[0] * sinRotation + localTangent[1] * cosRotation,
    ]),
  };
};

/** 在已知二次曲线类型时复用调用方准备的参数基，避免重复分派 */
const evaluateQuadraticPoint = (segment: QuadraticBezierCurveSegment, t: number, inverse: number): Position => [
  inverse * inverse * segment.from[0] + 2 * inverse * t * segment.control[0] + t * t * segment.to[0],
  inverse * inverse * segment.from[1] + 2 * inverse * t * segment.control[1] + t * t * segment.to[1],
];

/** 在已知三次曲线类型时复用调用方准备的参数基，避免重复分派 */
const evaluateCubicPoint = (segment: CubicBezierCurveSegment, t: number, inverse: number): Position => [
  inverse * inverse * inverse * segment.from[0] +
    3 * inverse * inverse * t * segment.control1[0] +
    3 * inverse * t * t * segment.control2[0] +
    t * t * t * segment.to[0],
  inverse * inverse * inverse * segment.from[1] +
    3 * inverse * inverse * t * segment.control1[1] +
    3 * inverse * t * t * segment.control2[1] +
    t * t * t * segment.to[1],
];

/** 仅计算单个参数位置，供裁切和投影使用 */
const evaluateCurvePoint = (segment: CurveSegment, parameter: number): Position => {
  const t = clampUnit(parameter);
  switch (segment.kind) {
    case 'line':
      return lerp(segment.from, segment.to, t);
    case 'quadraticBezier':
      return evaluateQuadraticPoint(segment, t, 1 - t);
    case 'cubicBezier':
      return evaluateCubicPoint(segment, t, 1 - t);
  }
  const sweep = calculateArcSweep(segment);
  const angleRad = (sweep.start + (sweep.end - sweep.start) * t) * DEG_TO_RAD;
  const radiusX = segment.kind === 'arc' ? segment.radius : segment.radiusX;
  const radiusY = segment.kind === 'arc' ? segment.radius : segment.radiusY;
  const rotationRad = segment.kind === 'ellipseArc' ? (segment.rotationDeg ?? 0) * DEG_TO_RAD : 0;
  return evaluateArcFramePoint(
    {
      center: segment.center,
      radiusX,
      radiusY,
      cosRotation: Math.cos(rotationRad),
      sinRotation: Math.sin(rotationRad),
    },
    angleRad,
  );
};

const sampleCurveSegmentAt = (segment: CurveSegment, parameter: number): CurveSegmentSample => {
  const t = clampUnit(parameter);
  if (segment.kind === 'line') {
    return {
      point: lerp(segment.from, segment.to, t),
      tangent: vector2.normalize([segment.to[0] - segment.from[0], segment.to[1] - segment.from[1]]),
    };
  }

  if (segment.kind === 'quadraticBezier') {
    const inverse = 1 - t;
    return {
      point: evaluateQuadraticPoint(segment, t, inverse),
      tangent: vector2.normalize([
        2 * inverse * (segment.control[0] - segment.from[0]) + 2 * t * (segment.to[0] - segment.control[0]),
        2 * inverse * (segment.control[1] - segment.from[1]) + 2 * t * (segment.to[1] - segment.control[1]),
      ]),
    };
  }

  if (segment.kind === 'cubicBezier') {
    const inverse = 1 - t;
    return {
      point: evaluateCubicPoint(segment, t, inverse),
      tangent: vector2.normalize([
        3 * inverse * inverse * (segment.control1[0] - segment.from[0]) +
          6 * inverse * t * (segment.control2[0] - segment.control1[0]) +
          3 * t * t * (segment.to[0] - segment.control2[0]),
        3 * inverse * inverse * (segment.control1[1] - segment.from[1]) +
          6 * inverse * t * (segment.control2[1] - segment.control1[1]) +
          3 * t * t * (segment.to[1] - segment.control2[1]),
      ]),
    };
  }

  return sampleArcAt(segment, t);
};

/** 为一次长度查询或反解准备求长函数，不跨调用缓存输入几何 */
const createLengthMeasure = (segment: CurveSegment, sampleCount: number): ((parameter: number) => number) => {
  if (segment.kind === 'line') {
    const length = point.distance(segment.from, segment.to);
    return parameter => {
      const t = clampUnit(parameter);
      return t === 0 ? 0 : length * t;
    };
  }
  if (segment.kind === 'arc') {
    const sweep = calculateArcSweep(segment);
    const length = Math.abs(sweep.end - sweep.start) * DEG_TO_RAD * Math.abs(segment.radius);
    return parameter => {
      const t = clampUnit(parameter);
      return t === 0 ? 0 : length * t;
    };
  }

  let evaluatePoint: (t: number) => Position;
  switch (segment.kind) {
    case 'quadraticBezier':
      evaluatePoint = t => evaluateQuadraticPoint(segment, t, 1 - t);
      break;
    case 'cubicBezier':
      evaluatePoint = t => evaluateCubicPoint(segment, t, 1 - t);
      break;
    default: {
      const sweep = calculateArcSweep(segment);
      const startRad = sweep.start * DEG_TO_RAD;
      const sweepRad = (sweep.end - sweep.start) * DEG_TO_RAD;
      const rotationDeg = segment.rotationDeg ?? 0;
      const cx = segment.center[0];
      const cy = segment.center[1];
      const rx = segment.radiusX;
      const ry = segment.radiusY;
      if (rotationDeg === 0) {
        evaluatePoint = t => {
          const angle = startRad + sweepRad * t;
          return [cx + rx * Math.cos(angle), cy + ry * Math.sin(angle)];
        };
      } else {
        const rotationRad = rotationDeg * DEG_TO_RAD;
        const cosRotation = Math.cos(rotationRad);
        const sinRotation = Math.sin(rotationRad);
        evaluatePoint = t => {
          const angle = startRad + sweepRad * t;
          const x = rx * Math.cos(angle);
          const y = ry * Math.sin(angle);
          return [cx + x * cosRotation - y * sinRotation, cy + x * sinRotation + y * cosRotation];
        };
      }
      break;
    }
  }

  const start = evaluatePoint(0);
  return parameter => {
    const t = clampUnit(parameter);
    if (t === 0) return 0;
    const samples = Math.max(4, Math.ceil(sampleCount * t));
    let length = 0;
    let previousPoint = start;

    for (let index = 1; index <= samples; index += 1) {
      const currentPoint = evaluatePoint((t * index) / samples);
      length += point.distance(previousPoint, currentPoint);
      previousPoint = currentPoint;
    }
    return length;
  };
};

const splitQuadraticBezier = (
  segment: QuadraticBezierCurveSegment,
  parameter: number,
): { left: QuadraticBezierCurveSegment; right: QuadraticBezierCurveSegment } => {
  const fromControl = lerp(segment.from, segment.control, parameter);
  const controlTo = lerp(segment.control, segment.to, parameter);
  const middle = lerp(fromControl, controlTo, parameter);

  return {
    left: { kind: 'quadraticBezier', from: segment.from, control: fromControl, to: middle },
    right: { kind: 'quadraticBezier', from: middle, control: controlTo, to: segment.to },
  };
};

const splitCubicBezier = (
  segment: CubicBezierCurveSegment,
  parameter: number,
): { left: CubicBezierCurveSegment; right: CubicBezierCurveSegment } => {
  const first = lerp(segment.from, segment.control1, parameter);
  const second = lerp(segment.control1, segment.control2, parameter);
  const third = lerp(segment.control2, segment.to, parameter);
  const fourth = lerp(first, second, parameter);
  const fifth = lerp(second, third, parameter);
  const middle = lerp(fourth, fifth, parameter);

  return {
    left: {
      kind: 'cubicBezier',
      from: segment.from,
      control1: first,
      control2: fourth,
      to: middle,
    },
    right: {
      kind: 'cubicBezier',
      from: middle,
      control1: fifth,
      control2: third,
      to: segment.to,
    },
  };
};

const sliceCurveSegment = (segment: CurveSegment, fromParameter: number, toParameter: number): CurveSegment => {
  const start = clampUnit(Math.min(fromParameter, toParameter));
  const end = clampUnit(Math.max(fromParameter, toParameter));
  if (segment.kind === 'line') {
    return {
      kind: 'line',
      from: evaluateCurvePoint(segment, start),
      to: evaluateCurvePoint(segment, end),
    };
  }

  if (segment.kind === 'quadraticBezier') {
    if (start === end) {
      const p = evaluateCurvePoint(segment, start);
      return { kind: 'quadraticBezier', from: p, control: copyPoint(p), to: copyPoint(p) };
    }
    const untilEnd = end < 1 ? splitQuadraticBezier(segment, end).left : segment;
    const localStart = end > 0 ? start / end : 0;
    const slice = start > 0 ? splitQuadraticBezier(untilEnd, localStart).right : untilEnd;

    return slice === segment
      ? {
          kind: 'quadraticBezier',
          from: copyPoint(slice.from),
          control: copyPoint(slice.control),
          to: copyPoint(slice.to),
        }
      : slice;
  }

  if (segment.kind === 'cubicBezier') {
    if (start === end) {
      const p = evaluateCurvePoint(segment, start);
      return { kind: 'cubicBezier', from: p, control1: copyPoint(p), control2: copyPoint(p), to: copyPoint(p) };
    }
    const untilEnd = end < 1 ? splitCubicBezier(segment, end).left : segment;
    const localStart = end > 0 ? start / end : 0;
    const slice = start > 0 ? splitCubicBezier(untilEnd, localStart).right : untilEnd;

    return slice === segment
      ? {
          kind: 'cubicBezier',
          from: copyPoint(slice.from),
          control1: copyPoint(slice.control1),
          control2: copyPoint(slice.control2),
          to: copyPoint(slice.to),
        }
      : slice;
  }

  const sweep = calculateArcSweep(segment);
  const startAngleDeg = sweep.start + (sweep.end - sweep.start) * start;
  const endAngleDeg = sweep.start + (sweep.end - sweep.start) * end;
  if (segment.kind === 'arc') {
    const sliced: CircularArcCurveSegment = {
      kind: 'arc',
      center: copyPoint(segment.center),
      radius: segment.radius,
      startAngleDeg,
      endAngleDeg,
    };
    if (segment.counterClockwise !== undefined) sliced.counterClockwise = segment.counterClockwise;

    return sliced;
  }

  const sliced: EllipseArcCurveSegment = {
    kind: 'ellipseArc',
    center: copyPoint(segment.center),
    radiusX: segment.radiusX,
    radiusY: segment.radiusY,
    startAngleDeg,
    endAngleDeg,
  };
  if (segment.rotationDeg !== undefined) sliced.rotationDeg = segment.rotationDeg;
  if (segment.counterClockwise !== undefined) sliced.counterClockwise = segment.counterClockwise;

  return sliced;
};

/** 曲线在给定向量上的标量投影范围，包含内部极值 */
const projectedCurveRange = (segment: CurveSegment, axis: Vector2): { min: number; max: number } => {
  const dot = (p: Position): number => p[0] * axis[0] + p[1] * axis[1];
  let evaluatePoint = (t: number): Position => evaluateCurvePoint(segment, t);
  let arcParameters: (ArcEvaluationFrame & Readonly<{ startDeg: number; length: number }>) | undefined;
  if (segment.kind === 'arc' || segment.kind === 'ellipseArc') {
    // 一次投影中的候选点共享扫角和半轴，避免每个极值点重复准备
    const { startAngleDeg, endAngleDeg, counterClockwise } = segment;
    // 先按原始角差确定整圈，再平移到局部坐标，避免小数端点分别取余引入误差
    const startDeg = startAngleDeg % 360;
    const delta = endAngleDeg - startAngleDeg;
    const remainder = (endAngleDeg % 360) - startDeg;
    const span = Number.isFinite(delta) ? delta : remainder === 0 ? 360 : remainder;
    const length = alignAngleSweep(0, span, counterClockwise ?? endAngleDeg < startAngleDeg).end;
    const radiusX = segment.kind === 'arc' ? segment.radius : segment.radiusX;
    const radiusY = segment.kind === 'arc' ? segment.radius : segment.radiusY;
    const rotationRad = segment.kind === 'ellipseArc' ? (segment.rotationDeg ?? 0) * DEG_TO_RAD : 0;
    const cosRotation = Math.cos(rotationRad);
    const sinRotation = Math.sin(rotationRad);
    const frame = { center: segment.center, startDeg, length, radiusX, radiusY, cosRotation, sinRotation };
    arcParameters = frame;
    evaluatePoint = t => evaluateArcFramePoint(frame, (startDeg + length * t) * DEG_TO_RAD);
  }
  const start = dot(evaluatePoint(0));
  const end = dot(evaluatePoint(1));
  let min = Math.min(start, end);
  let max = Math.max(start, end);

  const add = (t: number): void => {
    if (t > 0 && t < 1) {
      const projection = dot(evaluatePoint(t));
      min = Math.min(min, projection);
      max = Math.max(max, projection);
    }
  };

  if (segment.kind === 'quadraticBezier') {
    const a = dot(segment.from),
      b = dot(segment.control),
      c = dot(segment.to);
    const denominator = a - 2 * b + c;
    if (denominator !== 0) add((a - b) / denominator);
  } else if (segment.kind === 'cubicBezier') {
    const p0 = dot(segment.from),
      p1 = dot(segment.control1),
      p2 = dot(segment.control2),
      p3 = dot(segment.to);
    const a = -p0 + 3 * p1 - 3 * p2 + p3;
    const b = 2 * (p0 - 2 * p1 + p2);
    const c = p1 - p0;
    const scale = Math.max(Math.abs(a), Math.abs(b), Math.abs(c));
    if (scale > 0) {
      const aa = a / scale,
        bb = b / scale,
        cc = c / scale;
      if (Math.abs(aa) < 1e-12) {
        if (bb !== 0) add(-cc / bb);
      } else {
        const discriminant = bb * bb - 4 * aa * cc;
        if (discriminant >= 0) {
          const root = Math.sqrt(discriminant);
          const q = -0.5 * (bb + (bb >= 0 ? root : -root));
          if (q === 0) add(-bb / (2 * aa));
          else {
            add(q / aa);
            add(cc / q);
          }
        }
      }
    }
  } else if (arcParameters !== undefined) {
    const { startDeg, length, radiusX, radiusY, cosRotation, sinRotation } = arcParameters;
    if (length !== 0) {
      const x = radiusX * (axis[0] * cosRotation + axis[1] * sinRotation);
      const y = radiusY * (-axis[0] * sinRotation + axis[1] * cosRotation);
      const extreme = Math.atan2(y, x) * RAD_TO_DEG;
      const direction = Math.sign(length);
      for (const angle of [extreme, extreme + 180]) {
        add(normalizeDegrees(direction * (angle - startDeg)) / Math.abs(length));
      }
    }
  }

  return { min, max };
};

/** 圆弧扫描的对齐起止角度 */
export type ArcSweep = Readonly<{
  /** 对齐后的起始角（度） */
  start: number;
  /** 对齐后的终止角（度） */
  end: number;
}>;

/** 采样和弧长积分共用的扫角方向，未指定时按端点顺序确定 */
export const calculateArcSweep = ({
  startAngleDeg,
  endAngleDeg,
  counterClockwise,
}: Extract<CurveSegment, { kind: 'arc' | 'ellipseArc' }>): ArcSweep =>
  alignAngleSweep(startAngleDeg, endAngleDeg, counterClockwise ?? endAngleDeg < startAngleDeg);

/** 可参数化曲线的几何运算集 */
export const curve = {
  /**
   * 计算曲线沿给定向量的精确标量投影极值范围（`min` 与 `max`）
   * @param segment 待投影的曲线段
   * @param axis 投影方向向量，无需单位化
   * @returns 曲线上所有点与 `axis` 点积的最小值和最大值
   * @remarks 复杂度：时间 O(1)，空间 O(1)
   */
  projectedRange: projectedCurveRange,
  /**
   * 用向心 Catmull-Rom 样条（`α = 0.5`）穿过给定控制点序列，转换为连续三次贝塞尔段链
   * @description 输入少于 2 个点时返回空数组；每段终点严格经过下一个输入点
   * @param knots 曲线需依次穿过的控制点序列
   * @param tension 张力系数，用于缩放各段切线长度（典型值为 `1`，值越小曲线越紧绷）
   * @returns 长度为 `knots.length - 1` 的三次贝塞尔段数组
   * @remarks 复杂度：时间 O(n)，空间 O(n)，n 为输入点数
   */
  catmullRomToCubic,
  /**
   * 在指定归一化参数位置采样曲线坐标与前进方向切线
   * @description 参数会自动夹紧到 `[0, 1]`；零导数时切线回退为 `[1, 0]`
   * @param segment 待采样的曲线段
   * @param parameter 归一化参数（`0` 为起点，`1` 为终点）
   * @returns 采样点与单位切线向量
   * @remarks 复杂度：时间 O(1)，空间 O(1)
   */
  sampleAt: sampleCurveSegmentAt,
  /**
   * 估算曲线段的弧长
   * @description 直线与圆弧直接返回解析长度；贝塞尔曲线与椭圆弧按 `sampleCount` 等参数折线近似；需要高精度或多次复用查询时请使用 `curveMetrics`
   * @param segment 待测量的曲线段
   * @param options 采样配置；默认 `{}`（`sampleCount` 默认 `32`）
   * @returns 曲线估算长度
   * @remarks 复杂度：时间 O(n)，空间 O(1)，n 为有效采样数量
   */
  approximateLength: (segment: CurveSegment, options: CurveApproximationOptions = {}): number =>
    createLengthMeasure(segment, normalizeIterationCount(options.sampleCount, DEFAULT_CURVE_SAMPLE_COUNT))(1),
  /**
   * 将沿曲线的距离反解为归一化参数 `t`
   * @description 与 `approximateLength` 使用一致的离散长度模型；传入 `totalLength` 时须与相同 `sampleCount` 匹配。当二分中点长度与目标距离之差不超过 `DEFAULT_EPSILON` 时提前返回
   * @param segment 用于距离反解的曲线段
   * @param distance 沿曲线的距离，超出范围时自动夹紧到 `[0, totalLength]`
   * @param options 反解配置；默认 `{}`，采用各字段默认值
   * @returns `[0, 1]` 范围内的曲线参数；完整长度非有限或不大于 `DEFAULT_EPSILON` 时返回 `0`
   * @remarks 复杂度：最坏时间 O(b·n)，空间 O(1)，b 为最大二分次数，n 为有效采样数量
   */
  parameterAtDistance: (
    segment: CurveSegment,
    distance: number,
    options: CurveParameterAtDistanceOptions = {},
  ): number => {
    if (distance <= DEFAULT_EPSILON) return 0;

    const sampleCount = normalizeIterationCount(options.sampleCount, DEFAULT_CURVE_SAMPLE_COUNT);
    let measureLength: ((parameter: number) => number) | undefined;
    let totalLength = options.totalLength;
    if (totalLength === undefined) {
      measureLength = createLengthMeasure(segment, sampleCount);
      totalLength = measureLength(1);
    }
    if (!Number.isFinite(totalLength) || totalLength <= DEFAULT_EPSILON) return 0;

    const clampedDistance = Math.max(0, Math.min(totalLength, distance));
    if (totalLength - clampedDistance <= DEFAULT_EPSILON) return 1;
    if (segment.kind === 'line' || segment.kind === 'arc') return clampedDistance / totalLength;

    // 缓存总长的端点和解析路径无需准备积分函数
    measureLength ??= createLengthMeasure(segment, sampleCount);
    let lowerParameter = 0;
    let upperParameter = 1;

    const bisectionSteps = normalizeIterationCount(options.bisectionSteps, DEFAULT_CURVE_BISECTION_STEPS);
    for (let index = 0; index < bisectionSteps; index += 1) {
      const middleParameter = (lowerParameter + upperParameter) / 2;
      if (middleParameter === lowerParameter || middleParameter === upperParameter) return middleParameter;
      const middleLength = measureLength(middleParameter);
      if (Math.abs(middleLength - clampedDistance) <= DEFAULT_EPSILON) return middleParameter;
      if (middleLength < clampedDistance) {
        lowerParameter = middleParameter;
      } else {
        upperParameter = middleParameter;
      }
    }

    return (lowerParameter + upperParameter) / 2;
  },
  /**
   * 截取曲线在参数区间 `[fromParameter, toParameter]` 内的保形子段
   * @description 两个参数会先夹紧到 `[0, 1]` 并按升序排列；贝塞尔曲线使用 De Casteljau 精确分割，圆弧与椭圆弧保留原扫描方向
   * @param segment 原始曲线段
   * @param fromParameter 区间一端参数
   * @param toParameter 区间另一端参数
   * @returns 截取后的同类型新曲线段
   * @remarks 复杂度：时间 O(1)，空间 O(1)
   */
  slice: sliceCurveSegment,
};
