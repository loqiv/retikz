import { DEG_TO_RAD } from '../primitives';
import { calculateArcSweep } from './curve';
import type { CurveSegment } from './curve';

/** 一段曲线的只读累计长度模型，独立于查询位置 */
export type CurveLengthModel = Readonly<{
  /** 原始曲线，不得在模型生命周期内修改 */
  segment: CurveSegment;
  /** 自适应区间边界的参数 */
  parameters: ReadonlyArray<number>;
  /** 对应参数边界的累计长度 */
  distances: ReadonlyArray<number>;
  /** 全曲线长度 */
  length: number;
  /** 局部距离查询的绝对容差 */
  tolerance: number;
}>;

/** 为单段曲线预构造去除了循环不变计算的速率函数 */
const createSpeedEvaluator = (segment: CurveSegment): ((parameter: number) => number) => {
  if (segment.kind === 'line') {
    const length = Math.hypot(segment.to[0] - segment.from[0], segment.to[1] - segment.from[1]);
    return () => length;
  }
  if (segment.kind === 'quadraticBezier') {
    const dx0 = segment.control[0] - segment.from[0];
    const dy0 = segment.control[1] - segment.from[1];
    const dx1 = segment.to[0] - segment.control[0];
    const dy1 = segment.to[1] - segment.control[1];
    return parameter => {
      const inverse = 1 - parameter;
      return Math.hypot(2 * (inverse * dx0 + parameter * dx1), 2 * (inverse * dy0 + parameter * dy1));
    };
  }
  if (segment.kind === 'cubicBezier') {
    const dx0 = segment.control1[0] - segment.from[0];
    const dy0 = segment.control1[1] - segment.from[1];
    const dx1 = segment.control2[0] - segment.control1[0];
    const dy1 = segment.control2[1] - segment.control1[1];
    const dx2 = segment.to[0] - segment.control2[0];
    const dy2 = segment.to[1] - segment.control2[1];
    return parameter => {
      const inverse = 1 - parameter;
      const a = inverse * inverse;
      const b = 2 * inverse * parameter;
      const c = parameter * parameter;
      return Math.hypot(3 * (a * dx0 + b * dx1 + c * dx2), 3 * (a * dy0 + b * dy1 + c * dy2));
    };
  }
  const { start, end } = calculateArcSweep(segment);
  const startRad = start * DEG_TO_RAD;
  const sweep = (end - start) * DEG_TO_RAD;
  const absSweep = Math.abs(sweep);
  if (segment.kind === 'arc') {
    const length = Math.abs(segment.radius * sweep);
    return () => length;
  }
  const rx = segment.radiusX;
  const ry = segment.radiusY;
  return parameter => {
    const angle = startRad + parameter * sweep;
    return absSweep * Math.hypot(rx * Math.sin(angle), ry * Math.cos(angle));
  };
};

/** 五点 Gauss 求积，仅用于准备区间或已定位区间内的局部求精 */
const integrateSpeedFn = (speedOf: (parameter: number) => number, from: number, to: number): number => {
  const half = (to - from) / 2;
  if (half === 0) return 0;
  const middle = (from + to) / 2;
  return (
    half *
    (0.5688888888888889 * speedOf(middle) +
      0.4786286704993665 * (speedOf(middle - half * 0.5384693101056831) + speedOf(middle + half * 0.5384693101056831)) +
      0.2369268850561891 * (speedOf(middle - half * 0.906179845938664) + speedOf(middle + half * 0.906179845938664)))
  );
};

/** 在单调边界表中找到包含目标的区间，内部接缝归后一段 */
const intervalAt = (boundaries: ReadonlyArray<number>, target: number): number => {
  let lower = 0;
  let upper = boundaries.length - 1;
  while (lower + 1 < upper) {
    const middle = (lower + upper) >>> 1;
    if (boundaries[middle] <= target) lower = middle;
    else upper = middle;
  }
  return lower;
};

/** 判断曲线是否具有恒定速率（可解析 O(1) 建表与正反解） */
const isConstantSpeedSegment = (segment: CurveSegment): boolean =>
  segment.kind === 'line' ||
  segment.kind === 'arc' ||
  (segment.kind === 'ellipseArc' && Math.abs(segment.radiusX) === Math.abs(segment.radiusY));

/**
 * 预构建可反复查询的高精度曲线长度模型
 * @description 直线与圆弧直接解析建表；贝塞尔曲线与椭圆弧通过自适应 5 点 Gauss 求积细分区间，适合需要对同一条曲线多次执行弧长正反解的场景
 * @param segment 待建表的曲线段；在模型使用期间不得原地修改
 * @returns 曲线长度模型；若曲线长度非有限或细分预算耗尽，返回 `null`
 */
const prepare = (segment: CurveSegment): CurveLengthModel | null => {
  const speedOf = createSpeedEvaluator(segment);
  if (isConstantSpeedSegment(segment)) {
    const length = speedOf(0);
    return Number.isFinite(length)
      ? { segment, parameters: [0, 1], distances: [0, length], length, tolerance: Math.max(1e-6, length * 1e-6) }
      : null;
  }
  const seedCount = 16;
  const seedLengths = new Array<number>(seedCount);
  let estimate = 0;
  for (let index = 0; index < seedCount; index++) {
    const seedLength = integrateSpeedFn(speedOf, index / seedCount, (index + 1) / seedCount);
    seedLengths[index] = seedLength;
    estimate += seedLength;
  }
  if (!Number.isFinite(estimate)) return null;
  if (estimate === 0) {
    return { segment, parameters: [0, 1], distances: [0, 0], length: 0, tolerance: 1e-6 };
  }
  const tolerance = Math.max(1e-6, estimate * 1e-6);
  const parameters = [0];
  const distances = [0];
  let length = 0;
  const appendInterval = (from: number, to: number, whole: number, depth: number): boolean => {
    const middle = (from + to) / 2;
    const left = integrateSpeedFn(speedOf, from, middle);
    const right = integrateSpeedFn(speedOf, middle, to);
    const refined = left + right;
    if (!Number.isFinite(refined) || parameters.length >= 65536) return false;
    if (Math.abs(refined - whole) > (tolerance * (to - from)) / 32) {
      if (depth >= 24 || middle === from || middle === to) return false;
      return appendInterval(from, middle, left, depth + 1) && appendInterval(middle, to, right, depth + 1);
    }
    // 保留两半边界，查询只在已验证的小区间中积分
    length += left;
    parameters.push(middle);
    distances.push(length);
    length += right;
    parameters.push(to);
    distances.push(length);
    return true;
  };
  for (let index = 0; index < seedCount; index++) {
    if (!appendInterval(index / seedCount, (index + 1) / seedCount, seedLengths[index], 0)) return null;
  }
  return { segment, parameters, distances, length, tolerance };
};

/**
 * 根据归一化参数查询从曲线起点到该处的累计弧长
 * @param model 由 `curveMetrics.prepare` 构建的曲线长度模型
 * @param parameter 归一化参数；小于等于 0 返回 `0`，大于等于 1 返回 `model.length`
 * @returns 从起点到 `parameter` 处的前缀弧长
 */
const distanceAt = (model: CurveLengthModel, parameter: number): number => {
  if (parameter <= 0 || model.length === 0) return 0;
  if (parameter >= 1) return model.length;
  if (isConstantSpeedSegment(model.segment)) return parameter * model.length;
  const index = intervalAt(model.parameters, parameter);
  if (parameter === model.parameters[index]) return model.distances[index];
  return Math.min(
    model.distances[index + 1],
    model.distances[index] + integrateSpeedFn(createSpeedEvaluator(model.segment), model.parameters[index], parameter),
  );
};

/** 单点求三次贝塞尔瞬时速率，避免 `parameterAt` 每次查询分配闭包 */
const cubicSpeedAt = (
  dx0: number,
  dy0: number,
  dx1: number,
  dy1: number,
  dx2: number,
  dy2: number,
  parameter: number,
): number => {
  const inverse = 1 - parameter;
  const a = inverse * inverse;
  const b = 2 * inverse * parameter;
  const c = parameter * parameter;
  return Math.hypot(3 * (a * dx0 + b * dx1 + c * dx2), 3 * (a * dy0 + b * dy1 + c * dy2));
};

/** 区间内三次贝塞尔五点 Gauss 弧长求积 */
const integrateCubicSpeed = (
  dx0: number,
  dy0: number,
  dx1: number,
  dy1: number,
  dx2: number,
  dy2: number,
  from: number,
  to: number,
): number => {
  const half = (to - from) * 0.5;
  if (half === 0) return 0;
  const middle = (from + to) * 0.5;
  const g1 = half * 0.5384693101056831;
  const g2 = half * 0.906179845938664;
  return (
    half *
    (0.5688888888888889 * cubicSpeedAt(dx0, dy0, dx1, dy1, dx2, dy2, middle) +
      0.4786286704993665 *
        (cubicSpeedAt(dx0, dy0, dx1, dy1, dx2, dy2, middle - g1) +
          cubicSpeedAt(dx0, dy0, dx1, dy1, dx2, dy2, middle + g1)) +
      0.2369268850561891 *
        (cubicSpeedAt(dx0, dy0, dx1, dy1, dx2, dy2, middle - g2) +
          cubicSpeedAt(dx0, dy0, dx1, dy1, dx2, dy2, middle + g2)))
  );
};

/**
 * 根据沿曲线的累计距离反解归一化参数 `t`
 * @description 先在累计距离表中二分定位小区间，再在区间内通过带区间保护的牛顿迭代（奇点或越界时自动退回二分）高精度求解，不重新测量整条曲线
 * @param model 由 `curveMetrics.prepare` 构建的曲线长度模型
 * @param distance 沿曲线的距离；小于等于 0 或总长为 0 返回 `0`，大于等于总长返回 `1`
 * @returns `[0, 1]` 范围内的归一化参数
 */
const parameterAt = (model: CurveLengthModel, distance: number): number => {
  if (distance <= 0 || model.length === 0) return 0;
  if (distance >= model.length) return 1;
  if (isConstantSpeedSegment(model.segment)) return distance / model.length;
  const index = intervalAt(model.distances, distance);
  const d0 = model.distances[index];
  const d1 = model.distances[index + 1];
  // 精确累计边界直接返回参数，避免驻点附近的距离容差掩盖接缝方向
  if (Math.abs(distance - d0) <= Number.EPSILON * model.length * 8) return model.parameters[index];
  if (Math.abs(distance - d1) <= Number.EPSILON * model.length * 8) return model.parameters[index + 1];
  const p0 = model.parameters[index];
  let lower = p0;
  let upper = model.parameters[index + 1];
  let guess = d1 > d0 ? lower + ((distance - d0) / (d1 - d0)) * (upper - lower) : (lower + upper) * 0.5;
  const targetTolerance = model.tolerance / 32;
  if (model.segment.kind === 'cubicBezier') {
    const { from, control1, control2, to } = model.segment;
    const dx0 = control1[0] - from[0];
    const dy0 = control1[1] - from[1];
    const dx1 = control2[0] - control1[0];
    const dy1 = control2[1] - control1[1];
    const dx2 = to[0] - control2[0];
    const dy2 = to[1] - control2[1];
    for (let iteration = 0; iteration < 48; iteration++) {
      const diff = d0 + integrateCubicSpeed(dx0, dy0, dx1, dy1, dx2, dy2, p0, guess) - distance;
      if (Math.abs(diff) <= targetTolerance) return guess;
      if (diff < 0) lower = guess;
      else upper = guess;
      const speed = cubicSpeedAt(dx0, dy0, dx1, dy1, dx2, dy2, guess);
      const next = speed > 1e-12 ? guess - diff / speed : (lower + upper) * 0.5;
      guess = next > lower && next < upper ? next : (lower + upper) * 0.5;
    }
    return (lower + upper) * 0.5;
  }
  const speedOf = createSpeedEvaluator(model.segment);
  for (let iteration = 0; iteration < 48; iteration++) {
    const diff = d0 + integrateSpeedFn(speedOf, p0, guess) - distance;
    if (Math.abs(diff) <= targetTolerance) return guess;
    if (diff < 0) lower = guess;
    else upper = guess;
    const speed = speedOf(guess);
    const next = speed > 1e-12 ? guess - diff / speed : (lower + upper) * 0.5;
    guess = next > lower && next < upper ? next : (lower + upper) * 0.5;
  }
  return (lower + upper) * 0.5;
};

/**
 * 高精度曲线弧长建表与正反查询工具集
 * @description 与 `curve.approximateLength` 的单次折线近似不同，本工具集先通过自适应积分预建累计表，再支持对同一曲线进行 O(log n) 的高精度距离/参数互查。调用方须在模型生命周期内保持输入曲线不变；`prepare` 在非有限结果或细分预算耗尽时返回 `null`，`distanceAt` / `parameterAt` 会钳制越界输入并在零长度曲线上返回 `0`
 * @example
 * ```ts
 * import type { CurveSegment } from '@retikz/math';
 * import { curve, curveMetrics } from '@retikz/math';
 *
 * const segment: CurveSegment = {
 *   kind: 'cubicBezier',
 *   from: [0, 0],
 *   control1: [20, 60],
 *   control2: [80, 60],
 *   to: [100, 0],
 * };
 * const model = curveMetrics.prepare(segment);
 * if (model) {
 *   const midParam = curveMetrics.parameterAt(model, model.length / 2);
 *   const midSample = curve.sampleAt(segment, midParam);
 * }
 * ```
 */
export const curveMetrics = { prepare, distanceAt, parameterAt };
