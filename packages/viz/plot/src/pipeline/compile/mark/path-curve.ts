import type { PathCommand } from '@retikz/core';
import type { Position } from '@retikz/math';

import { PathCurve } from '../../../schemas';
import type { CompiledPathCurve } from './types';

const cubicCommand = (
  control1: Position,
  control2: Position,
  to: Position,
): Extract<PathCommand, { kind: 'cubic' }> => ({
  kind: 'cubic',
  control1,
  control2,
  to,
});

const pointsToLineCommands = (points: ReadonlyArray<Position>, closed: boolean): Array<PathCommand> | null => {
  if (points.length < 2) return null;

  const commands: Array<PathCommand> = [
    { kind: 'move', to: [points[0][0], points[0][1]] },
    ...points.slice(1).map((pt): PathCommand => ({ kind: 'line', to: [pt[0], pt[1]] })),
  ];
  if (closed) commands.push({ kind: 'close' });
  return commands;
};

const withClosingPoint = (points: ReadonlyArray<Position>, closed: boolean): Array<Position> =>
  closed ? [...points, points[0]] : [...points];

/** 在二维点列（映射角色空间或屏幕空间）中展开三种正交阶梯转折顶点 */
export const expandStepVertices2D = (
  vertices: ReadonlyArray<ReadonlyArray<number>>,
  curve: PathCurve,
  closed: boolean,
): Array<Position> => {
  if (vertices.length < 2) {
    return vertices.map(vertex => [vertex[0], vertex[1]]);
  }
  const expanded: Array<Position> = [[vertices[0][0], vertices[0][1]]];
  const pairCount = closed ? vertices.length : vertices.length - 1;

  for (let index = 0; index < pairCount; index += 1) {
    const prev = vertices[index];
    const next = vertices[(index + 1) % vertices.length];
    switch (curve) {
      case PathCurve.StepBefore:
        expanded.push([prev[0], next[1]]);
        break;
      case PathCurve.StepAfter:
        expanded.push([next[0], prev[1]]);
        break;
      default: {
        const midX = (prev[0] + next[0]) / 2;
        expanded.push([midX, prev[1]], [midX, next[1]]);
        break;
      }
    }
    if (!closed || index < pairCount - 1) expanded.push([next[0], next[1]]);
  }

  return expanded;
};

const cardinalSegments = (
  points: ReadonlyArray<Position>,
  tension: number,
): Array<Extract<PathCommand, { kind: 'cubic' }>> => {
  const segments: Array<Extract<PathCommand, { kind: 'cubic' }>> = [];
  const k = (1 - tension) / 6;

  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[i - 1] ?? points[i];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 = points[i + 2] ?? p2;
    segments.push(
      cubicCommand(
        [p1[0] + (p2[0] - p0[0]) * k, p1[1] + (p2[1] - p0[1]) * k],
        [p2[0] - (p3[0] - p1[0]) * k, p2[1] - (p3[1] - p1[1]) * k],
        p2,
      ),
    );
  }

  return segments;
};

const basisSegments = (points: ReadonlyArray<Position>): Array<PathCommand> => {
  if (points.length < 3) return [{ kind: 'line', to: points[1] }];

  const segments: Array<PathCommand> = [
    {
      kind: 'line',
      to: [(5 * points[0][0] + points[1][0]) / 6, (5 * points[0][1] + points[1][1]) / 6],
    },
  ];
  let p0 = points[0];
  let p1 = points[1];

  for (let i = 2; i < points.length; i++) {
    const p2 = points[i];
    segments.push(
      cubicCommand(
        [(2 * p0[0] + p1[0]) / 3, (2 * p0[1] + p1[1]) / 3],
        [(p0[0] + 2 * p1[0]) / 3, (p0[1] + 2 * p1[1]) / 3],
        [(p0[0] + 4 * p1[0] + p2[0]) / 6, (p0[1] + 4 * p1[1] + p2[1]) / 6],
      ),
    );
    p0 = p1;
    p1 = p2;
  }

  segments.push(
    cubicCommand(
      [(2 * p0[0] + p1[0]) / 3, (2 * p0[1] + p1[1]) / 3],
      [(p0[0] + 2 * p1[0]) / 3, (p0[1] + 2 * p1[1]) / 3],
      [(p0[0] + 5 * p1[0]) / 6, (p0[1] + 5 * p1[1]) / 6],
    ),
    { kind: 'line', to: p1 },
  );

  return segments;
};

const monotoneSlopes = (values: Array<number>, positions: Array<number>): Array<number> => {
  const n = values.length;
  const slopes = new Array<number>(n).fill(0);
  const deltas: Array<number> = [];

  for (let i = 0; i < n - 1; i++) {
    const dx = positions[i + 1] - positions[i];
    deltas.push(dx === 0 ? 0 : (values[i + 1] - values[i]) / dx);
  }

  slopes[0] = deltas[0] ?? 0;
  slopes[n - 1] = deltas[n - 2] ?? 0;

  for (let i = 1; i < n - 1; i++) slopes[i] = deltas[i - 1] * deltas[i] <= 0 ? 0 : (deltas[i - 1] + deltas[i]) / 2;

  for (let i = 0; i < n - 1; i++) {
    const delta = deltas[i];
    if (delta === 0) {
      slopes[i] = 0;
      slopes[i + 1] = 0;
      continue;
    }

    const a = slopes[i] / delta;
    const b = slopes[i + 1] / delta;
    const sum = a * a + b * b;
    if (sum > 9) {
      const tau = 3 / Math.sqrt(sum);
      slopes[i] = tau * a * delta;
      slopes[i + 1] = tau * b * delta;
    }
  }

  return slopes;
};

const monotoneSegments = (
  points: ReadonlyArray<Position>,
  dimension: 'x' | 'y',
): Array<Extract<PathCommand, { kind: 'cubic' }>> => {
  const primary = points.map(pt => (dimension === 'x' ? pt[0] : pt[1]));
  const secondary = points.map(pt => (dimension === 'x' ? pt[1] : pt[0]));
  const slopes = monotoneSlopes(secondary, primary);
  const segments: Array<Extract<PathCommand, { kind: 'cubic' }>> = [];

  for (let i = 0; i < points.length - 1; i++) {
    const d = (primary[i + 1] - primary[i]) / 3;
    const c1Primary = primary[i] + d;
    const c2Primary = primary[i + 1] - d;
    const c1Secondary = secondary[i] + slopes[i] * d;
    const c2Secondary = secondary[i + 1] - slopes[i + 1] * d;
    const control1: Position = dimension === 'x' ? [c1Primary, c1Secondary] : [c1Secondary, c1Primary];
    const control2: Position = dimension === 'x' ? [c2Primary, c2Secondary] : [c2Secondary, c2Primary];
    segments.push(cubicCommand(control1, control2, points[i + 1]));
  }

  return segments;
};

const naturalSecondDerivatives = (values: Array<number>, positions: Array<number>): Array<number> => {
  const n = values.length;
  const second = new Array<number>(n).fill(0);
  const temp = new Array<number>(n).fill(0);

  for (let i = 1; i < n - 1; i++) {
    const h0 = positions[i] - positions[i - 1];
    const h1 = positions[i + 1] - positions[i];
    if (h0 === 0 || h1 === 0) continue;

    const sig = h0 / (h0 + h1);
    const p = sig * second[i - 1] + 2;
    second[i] = (sig - 1) / p;
    temp[i] =
      ((6 * ((values[i + 1] - values[i]) / h1 - (values[i] - values[i - 1]) / h0)) / (h0 + h1) - sig * temp[i - 1]) / p;
  }

  for (let k = n - 2; k >= 0; k--) second[k] = second[k] * second[k + 1] + temp[k];

  return second;
};

const naturalSegments = (points: ReadonlyArray<Position>): Array<Extract<PathCommand, { kind: 'cubic' }>> => {
  const t = points.map((_, index) => index);
  const xs = points.map(pt => pt[0]);
  const ys = points.map(pt => pt[1]);
  const secondX = naturalSecondDerivatives(xs, t);
  const secondY = naturalSecondDerivatives(ys, t);
  const segments: Array<Extract<PathCommand, { kind: 'cubic' }>> = [];

  for (let i = 0; i < points.length - 1; i++) {
    const h = t[i + 1] - t[i];
    segments.push(
      cubicCommand(
        [
          xs[i] + (h * (xs[i + 1] - xs[i])) / 3 - (h * h * (2 * secondX[i] + secondX[i + 1])) / 18,
          ys[i] + (h * (ys[i + 1] - ys[i])) / 3 - (h * h * (2 * secondY[i] + secondY[i + 1])) / 18,
        ],
        [
          xs[i + 1] - (h * (xs[i + 1] - xs[i])) / 3 + (h * h * (secondX[i] + 2 * secondX[i + 1])) / 18,
          ys[i + 1] - (h * (ys[i + 1] - ys[i])) / 3 + (h * h * (secondY[i] + 2 * secondY[i + 1])) / 18,
        ],
        points[i + 1],
      ),
    );
  }

  return segments;
};

/** 按指定曲线连接方式将屏幕坐标点序列编译为纯领域 `CompiledPathCurve`；顶点数不足构成有效曲线时返回 `null` */
export const pointsToCompiledPathCurve = (
  points: ReadonlyArray<Position>,
  closed: boolean,
  curve: PathCurve = PathCurve.Linear,
): CompiledPathCurve | null => {
  if (curve === PathCurve.Linear) {
    const commands = pointsToLineCommands(points, closed);
    return commands === null ? null : { kind: 'commands', commands };
  }
  if (curve === PathCurve.Step || curve === PathCurve.StepBefore || curve === PathCurve.StepAfter) {
    if (points.length < 2) return null;
    const commands = pointsToLineCommands(expandStepVertices2D(points, curve, closed), closed);
    return commands === null ? null : { kind: 'commands', commands };
  }

  const pathPoints = withClosingPoint(points, closed);
  if (pathPoints.length < 2) return null;
  if (curve === PathCurve.CatmullRom) {
    return {
      kind: 'smooth',
      start: [pathPoints[0][0], pathPoints[0][1]],
      points: pathPoints.slice(1).map((pt): Position => [pt[0], pt[1]]),
      tension: 1,
      closed,
    };
  }

  const segments =
    curve === PathCurve.Basis
      ? basisSegments(pathPoints)
      : curve === PathCurve.MonotoneX
        ? monotoneSegments(pathPoints, 'x')
        : curve === PathCurve.MonotoneY
          ? monotoneSegments(pathPoints, 'y')
          : curve === PathCurve.Natural
            ? naturalSegments(pathPoints)
            : cardinalSegments(pathPoints, 0);
  if (segments.length === 0) return null;

  const commands: Array<PathCommand> = [{ kind: 'move', to: [pathPoints[0][0], pathPoints[0][1]] }, ...segments];
  if (closed) commands.push({ kind: 'close' });
  return { kind: 'commands', commands };
};
