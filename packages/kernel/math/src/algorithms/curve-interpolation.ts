import type { Position } from '../primitives';
import type { CubicSegment } from './curve';
import { catmullRomToCubic } from './curve-ops';

/** 有序二维点列的曲线插值模式常量 */
export const CurveInterpolation = {
  /** 折线直连 */
  Linear: 'linear',
  /** 中点阶梯线 */
  Step: 'step',
  /** 前置阶梯线 */
  StepBefore: 'stepBefore',
  /** 后置阶梯线 */
  StepAfter: 'stepAfter',
  /** B 样条平滑曲线 */
  Basis: 'basis',
  /** 基数样条曲线 */
  Cardinal: 'cardinal',
  /** 向心 Catmull-Rom 穿点平滑曲线 */
  CatmullRom: 'catmullRom',
  /** 沿 X 轴单调的三次插值曲线 */
  MonotoneX: 'monotoneX',
  /** 沿 Y 轴单调的三次插值曲线 */
  MonotoneY: 'monotoneY',
  /** 自然三次样条曲线 */
  Natural: 'natural',
} as const;

/** 有序二维点列的曲线插值模式 */
export type CurveInterpolation = (typeof CurveInterpolation)[keyof typeof CurveInterpolation];

/** 正交阶梯折线的转折模式 */
export type StepCurveInterpolation =
  | typeof CurveInterpolation.Step
  | typeof CurveInterpolation.StepBefore
  | typeof CurveInterpolation.StepAfter;

/** 连续插值曲线链中的单步段（不含起点，起点由首点或上一段终点提供） */
export type InterpolatedCurveStep =
  | {
      /** 直线段类型标识 */
      kind: 'line';
      /** 直线终点 */
      to: Position;
    }
  | ({
      /** 三次贝塞尔段类型标识 */
      kind: 'cubic';
    } & CubicSegment);

/** 有序二维点列曲线插值选项 */
export type CurveInterpolationOptions = Readonly<{
  /**
   * 是否将末点回连至首点形成闭合曲线
   * @default false
   */
  closed?: boolean;
  /**
   * 张力系数；`catmullRom` 默认 `1`（切线倍率，`0` 退化为折线），`cardinal` 默认 `0`（`k = (1 - tension) / 6`，`1` 退化为折线）；其余模式忽略
   */
  tension?: number;
}>;

const copyPosition = (point: Position): Position => [point[0], point[1]];

const toCubicStep = (segment: CubicSegment): InterpolatedCurveStep => ({
  kind: 'cubic',
  control1: segment.control1,
  control2: segment.control2,
  to: segment.to,
});

/** 在二维点列中按指定阶梯模式展开正交转折顶点；闭合时追加末点回连首点的中间转折点而不重复首点 */
export const expandStepPoints = (
  points: ReadonlyArray<Position>,
  mode: StepCurveInterpolation,
  closed = false,
): Array<Position> => {
  if (points.length < 2) return points.map(copyPosition);

  const expanded: Array<Position> = [copyPosition(points[0])];
  const pairCount = closed ? points.length : points.length - 1;

  for (let index = 0; index < pairCount; index += 1) {
    const prev = points[index];
    const next = points[(index + 1) % points.length];
    switch (mode) {
      case CurveInterpolation.StepBefore:
        expanded.push([prev[0], next[1]]);
        break;
      case CurveInterpolation.StepAfter:
        expanded.push([next[0], prev[1]]);
        break;
      default: {
        const midX = (prev[0] + next[0]) / 2;
        expanded.push([midX, prev[1]], [midX, next[1]]);
        break;
      }
    }
    if (!closed || index < pairCount - 1) expanded.push(copyPosition(next));
  }

  return expanded;
};

/** 用基数样条（Cardinal spline）将控制点序列转换为连续三次贝塞尔段链；输入少于 2 点返回空数组 */
export const cardinalToCubic = (knots: ReadonlyArray<Position>, tension = 0): Array<CubicSegment> => {
  if (knots.length < 2) return [];

  const segments: Array<CubicSegment> = [];
  const factor = (1 - tension) / 6;

  for (let index = 0; index < knots.length - 1; index += 1) {
    const p0 = knots[index - 1] ?? knots[index];
    const p1 = knots[index];
    const p2 = knots[index + 1];
    const p3 = knots[index + 2] ?? p2;
    segments.push({
      control1: [p1[0] + (p2[0] - p0[0]) * factor, p1[1] + (p2[1] - p0[1]) * factor],
      control2: [p2[0] - (p3[0] - p1[0]) * factor, p2[1] - (p3[1] - p1[1]) * factor],
      to: copyPosition(p2),
    });
  }

  return segments;
};

/** 用三次均匀 B 样条将控制点序列转换为连续直线与三次贝塞尔步列；输入少于 2 点返回空数组 */
export const basisToSteps = (knots: ReadonlyArray<Position>): Array<InterpolatedCurveStep> => {
  if (knots.length < 2) return [];
  if (knots.length < 3) return [{ kind: 'line', to: copyPosition(knots[1]) }];

  const steps: Array<InterpolatedCurveStep> = [
    {
      kind: 'line',
      to: [(5 * knots[0][0] + knots[1][0]) / 6, (5 * knots[0][1] + knots[1][1]) / 6],
    },
  ];
  let p0 = knots[0];
  let p1 = knots[1];

  for (let index = 2; index < knots.length; index += 1) {
    const p2 = knots[index];
    steps.push({
      kind: 'cubic',
      control1: [(2 * p0[0] + p1[0]) / 3, (2 * p0[1] + p1[1]) / 3],
      control2: [(p0[0] + 2 * p1[0]) / 3, (p0[1] + 2 * p1[1]) / 3],
      to: [(p0[0] + 4 * p1[0] + p2[0]) / 6, (p0[1] + 4 * p1[1] + p2[1]) / 6],
    });
    p0 = p1;
    p1 = p2;
  }

  steps.push(
    {
      kind: 'cubic',
      control1: [(2 * p0[0] + p1[0]) / 3, (2 * p0[1] + p1[1]) / 3],
      control2: [(p0[0] + 2 * p1[0]) / 3, (p0[1] + 2 * p1[1]) / 3],
      to: [(p0[0] + 5 * p1[0]) / 6, (p0[1] + 5 * p1[1]) / 6],
    },
    { kind: 'line', to: copyPosition(p1) },
  );

  return steps;
};

const calculateMonotoneSlopes = (values: ReadonlyArray<number>, positions: ReadonlyArray<number>): Array<number> => {
  const count = values.length;
  const slopes = new Array<number>(count).fill(0);
  const deltas: Array<number> = [];

  for (let index = 0; index < count - 1; index += 1) {
    const step = positions[index + 1] - positions[index];
    deltas.push(step === 0 ? 0 : (values[index + 1] - values[index]) / step);
  }

  slopes[0] = deltas[0] ?? 0;
  slopes[count - 1] = deltas[count - 2] ?? 0;

  for (let index = 1; index < count - 1; index += 1) {
    slopes[index] = deltas[index - 1] * deltas[index] <= 0 ? 0 : (deltas[index - 1] + deltas[index]) / 2;
  }

  for (let index = 0; index < count - 1; index += 1) {
    const delta = deltas[index];
    if (delta === 0) {
      slopes[index] = 0;
      slopes[index + 1] = 0;
      continue;
    }

    const alpha = slopes[index] / delta;
    const beta = slopes[index + 1] / delta;
    const squaredNorm = alpha * alpha + beta * beta;
    if (squaredNorm > 9) {
      const tau = 3 / Math.sqrt(squaredNorm);
      slopes[index] = tau * alpha * delta;
      slopes[index + 1] = tau * beta * delta;
    }
  }

  return slopes;
};

/** 用 Fritsch-Carlson 单调三次插值沿指定主轴将点列转换为三次贝塞尔段链；输入少于 2 点返回空数组 */
export const monotoneToCubic = (knots: ReadonlyArray<Position>, axis: 'x' | 'y'): Array<CubicSegment> => {
  if (knots.length < 2) return [];

  const primary = knots.map(point => (axis === 'x' ? point[0] : point[1]));
  const secondary = knots.map(point => (axis === 'x' ? point[1] : point[0]));
  const slopes = calculateMonotoneSlopes(secondary, primary);
  const segments: Array<CubicSegment> = [];

  for (let index = 0; index < knots.length - 1; index += 1) {
    const thirdSpan = (primary[index + 1] - primary[index]) / 3;
    const c1Primary = primary[index] + thirdSpan;
    const c2Primary = primary[index + 1] - thirdSpan;
    const c1Secondary = secondary[index] + slopes[index] * thirdSpan;
    const c2Secondary = secondary[index + 1] - slopes[index + 1] * thirdSpan;
    segments.push({
      control1: axis === 'x' ? [c1Primary, c1Secondary] : [c1Secondary, c1Primary],
      control2: axis === 'x' ? [c2Primary, c2Secondary] : [c2Secondary, c2Primary],
      to: copyPosition(knots[index + 1]),
    });
  }

  return segments;
};

const calculateNaturalSecondDerivatives = (
  values: ReadonlyArray<number>,
  positions: ReadonlyArray<number>,
): Array<number> => {
  const count = values.length;
  const second = new Array<number>(count).fill(0);
  const temp = new Array<number>(count).fill(0);

  for (let index = 1; index < count - 1; index += 1) {
    const h0 = positions[index] - positions[index - 1];
    const h1 = positions[index + 1] - positions[index];
    if (h0 === 0 || h1 === 0) continue;

    const sig = h0 / (h0 + h1);
    const pivot = sig * second[index - 1] + 2;
    second[index] = (sig - 1) / pivot;
    temp[index] =
      ((6 * ((values[index + 1] - values[index]) / h1 - (values[index] - values[index - 1]) / h0)) / (h0 + h1) -
        sig * temp[index - 1]) /
      pivot;
  }

  for (let index = count - 2; index >= 0; index -= 1) {
    second[index] = second[index] * second[index + 1] + temp[index];
  }

  return second;
};

/** 用自然三次样条（两端二阶导数为零）将点列转换为连续三次贝塞尔段链；输入少于 2 点返回空数组 */
export const naturalToCubic = (knots: ReadonlyArray<Position>): Array<CubicSegment> => {
  if (knots.length < 2) return [];

  const parameters = knots.map((_, index) => index);
  const xs = knots.map(point => point[0]);
  const ys = knots.map(point => point[1]);
  const secondX = calculateNaturalSecondDerivatives(xs, parameters);
  const secondY = calculateNaturalSecondDerivatives(ys, parameters);
  const segments: Array<CubicSegment> = [];

  for (let index = 0; index < knots.length - 1; index += 1) {
    const span = parameters[index + 1] - parameters[index];
    segments.push({
      control1: [
        xs[index] +
          (span * (xs[index + 1] - xs[index])) / 3 -
          (span * span * (2 * secondX[index] + secondX[index + 1])) / 18,
        ys[index] +
          (span * (ys[index + 1] - ys[index])) / 3 -
          (span * span * (2 * secondY[index] + secondY[index + 1])) / 18,
      ],
      control2: [
        xs[index + 1] -
          (span * (xs[index + 1] - xs[index])) / 3 +
          (span * span * (secondX[index] + 2 * secondX[index + 1])) / 18,
        ys[index + 1] -
          (span * (ys[index + 1] - ys[index])) / 3 +
          (span * span * (secondY[index] + 2 * secondY[index + 1])) / 18,
      ],
      to: copyPosition(knots[index + 1]),
    });
  }

  return segments;
};

/** 按指定插值模式将有序二维点列转换为连续曲线步列（隐式以首点为起点）；少于 2 点返回空数组 */
export const interpolateCurve = (
  points: ReadonlyArray<Position>,
  mode: CurveInterpolation = CurveInterpolation.Linear,
  options: CurveInterpolationOptions = {},
): Array<InterpolatedCurveStep> => {
  if (points.length < 2) return [];

  const closed = options.closed ?? false;

  if (mode === CurveInterpolation.Linear) {
    const steps: Array<InterpolatedCurveStep> = points.slice(1).map(point => ({
      kind: 'line',
      to: copyPosition(point),
    }));
    if (closed) steps.push({ kind: 'line', to: copyPosition(points[0]) });
    return steps;
  }

  if (
    mode === CurveInterpolation.Step ||
    mode === CurveInterpolation.StepBefore ||
    mode === CurveInterpolation.StepAfter
  ) {
    const expanded = expandStepPoints(points, mode, closed);
    const steps: Array<InterpolatedCurveStep> = expanded.slice(1).map(point => ({
      kind: 'line',
      to: point,
    }));
    if (closed) steps.push({ kind: 'line', to: copyPosition(points[0]) });
    return steps;
  }

  const knots: ReadonlyArray<Position> = closed ? [...points, points[0]] : points;

  switch (mode) {
    case CurveInterpolation.Basis:
      return basisToSteps(knots);
    case CurveInterpolation.Cardinal:
      return cardinalToCubic(knots, options.tension ?? 0).map(toCubicStep);
    case CurveInterpolation.CatmullRom:
      return catmullRomToCubic(knots, options.tension ?? 1).map(toCubicStep);
    case CurveInterpolation.MonotoneX:
      return monotoneToCubic(knots, 'x').map(toCubicStep);
    case CurveInterpolation.MonotoneY:
      return monotoneToCubic(knots, 'y').map(toCubicStep);
    case CurveInterpolation.Natural:
      return naturalToCubic(knots).map(toCubicStep);
  }
};
