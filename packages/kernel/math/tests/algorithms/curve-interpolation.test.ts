import { describe, expect, it } from 'vitest';

import type { CubicSegment, Position } from '../../src';
import { CurveInterpolation, curve } from '../../src';

const isFinitePosition = (position: Position): boolean => Number.isFinite(position[0]) && Number.isFinite(position[1]);

const isFiniteCubic = (segment: CubicSegment): boolean =>
  isFinitePosition(segment.control1) && isFinitePosition(segment.control2) && isFinitePosition(segment.to);

const samplePoints: ReadonlyArray<Position> = [
  [0, 0],
  [10, 20],
  [20, 5],
  [30, 25],
];

describe('curve.expandStepPoints', () => {
  it('点数不足 2 时返回点列拷贝而不修改原数组', () => {
    expect(curve.expandStepPoints([], CurveInterpolation.Step)).toEqual([]);
    const single: Array<Position> = [[3, 4]];
    const expanded = curve.expandStepPoints(single, CurveInterpolation.StepBefore);
    expect(expanded).toEqual([[3, 4]]);
    expect(expanded[0]).not.toBe(single[0]);
  });

  it('展开开放的 step / stepBefore / stepAfter 阶梯顶点', () => {
    const pts: ReadonlyArray<Position> = [
      [0, 0],
      [10, 20],
      [30, 10],
    ];
    expect(curve.expandStepPoints(pts, CurveInterpolation.Step)).toEqual([
      [0, 0],
      [5, 0],
      [5, 20],
      [10, 20],
      [20, 20],
      [20, 10],
      [30, 10],
    ]);
    expect(curve.expandStepPoints(pts, CurveInterpolation.StepBefore)).toEqual([
      [0, 0],
      [0, 20],
      [10, 20],
      [10, 10],
      [30, 10],
    ]);
    expect(curve.expandStepPoints(pts, CurveInterpolation.StepAfter)).toEqual([
      [0, 0],
      [10, 0],
      [10, 20],
      [30, 20],
      [30, 10],
    ]);
  });

  it('闭合模式下追加末点回连首点的中间转折点且不重复首点', () => {
    const pts: ReadonlyArray<Position> = [
      [0, 0],
      [10, 20],
    ];
    expect(curve.expandStepPoints(pts, CurveInterpolation.StepBefore, true)).toEqual([
      [0, 0],
      [0, 20],
      [10, 20],
      [10, 0],
    ]);
    expect(curve.expandStepPoints(pts, CurveInterpolation.StepAfter, true)).toEqual([
      [0, 0],
      [10, 0],
      [10, 20],
      [0, 20],
    ]);
    expect(curve.expandStepPoints(pts, CurveInterpolation.Step, true)).toEqual([
      [0, 0],
      [5, 0],
      [5, 20],
      [10, 20],
      [5, 20],
      [5, 0],
    ]);
  });
});

describe('curve 样条算法（cardinal / basis / monotone / natural）', () => {
  it('少于 2 个点时均返回空数组', () => {
    for (const knots of [[], [[1, 2]]] as ReadonlyArray<ReadonlyArray<Position>>) {
      expect(curve.cardinalToCubic(knots)).toEqual([]);
      expect(curve.basisToSteps(knots)).toEqual([]);
      expect(curve.monotoneToCubic(knots, 'x')).toEqual([]);
      expect(curve.monotoneToCubic(knots, 'y')).toEqual([]);
      expect(curve.naturalToCubic(knots)).toEqual([]);
    }
  });

  it('cardinalToCubic：穿过全部控制点，且 tension=1 时控制点退化为端点直线', () => {
    const smooth = curve.cardinalToCubic(samplePoints, 0);
    expect(smooth).toHaveLength(samplePoints.length - 1);
    for (let i = 0; i < smooth.length; i += 1) {
      expect(smooth[i].to).toEqual(samplePoints[i + 1]);
      expect(isFiniteCubic(smooth[i])).toBe(true);
    }

    const straight = curve.cardinalToCubic(samplePoints, 1);
    for (let i = 0; i < straight.length; i += 1) {
      expect(straight[i].control1).toEqual(samplePoints[i]);
      expect(straight[i].control2).toEqual(samplePoints[i + 1]);
      expect(straight[i].to).toEqual(samplePoints[i + 1]);
    }
  });

  it('basisToSteps：2 点退化为单直线，多点首尾为直线、中间为三次贝塞尔并落到终点', () => {
    expect(
      curve.basisToSteps([
        [0, 0],
        [10, 10],
      ]),
    ).toEqual([{ kind: 'line', to: [10, 10] }]);

    const steps = curve.basisToSteps(samplePoints);
    expect(steps[0].kind).toBe('line');
    expect(steps[steps.length - 1]).toEqual({ kind: 'line', to: samplePoints[samplePoints.length - 1] });
    const middle = steps.slice(1, -1);
    expect(middle).toHaveLength(samplePoints.length - 1);
    for (const step of middle) {
      expect(step.kind).toBe('cubic');
      if (step.kind === 'cubic') expect(isFiniteCubic(step)).toBe(true);
    }
  });

  it('monotoneToCubic：穿过全部控制点并在局部极值处抑制过冲', () => {
    const peak: ReadonlyArray<Position> = [
      [0, 0],
      [10, 10],
      [20, 0],
    ];
    const xSegments = curve.monotoneToCubic(peak, 'x');
    expect(xSegments).toHaveLength(2);
    expect(xSegments[0].to).toEqual([10, 10]);
    expect(xSegments[1].to).toEqual([20, 0]);
    // 顶点 [10, 10] 两侧导数异号，Fritsch-Carlson 将斜率置 0，控制点 y 不超过 10
    expect(xSegments[0].control2[1]).toBe(10);
    expect(xSegments[1].control1[1]).toBe(10);

    const yPeak: ReadonlyArray<Position> = [
      [0, 0],
      [10, 10],
      [0, 20],
    ];
    const ySegments = curve.monotoneToCubic(yPeak, 'y');
    expect(ySegments[0].control2[0]).toBe(10);
    expect(ySegments[1].control1[0]).toBe(10);
  });

  it('naturalToCubic：穿过全部控制点且输出有限三次贝塞尔段', () => {
    const segments = curve.naturalToCubic(samplePoints);
    expect(segments).toHaveLength(samplePoints.length - 1);
    for (let i = 0; i < segments.length; i += 1) {
      expect(segments[i].to).toEqual(samplePoints[i + 1]);
      expect(isFiniteCubic(segments[i])).toBe(true);
    }
  });
});

describe('curve.interpolate', () => {
  it('覆盖全部 CurveInterpolation 模式的开放与闭合不变量', () => {
    for (const mode of Object.values(CurveInterpolation)) {
      expect(curve.interpolate([[0, 0]], mode)).toEqual([]);

      const openSteps = curve.interpolate(samplePoints, mode, { closed: false });
      expect(openSteps.length).toBeGreaterThan(0);
      expect(openSteps[openSteps.length - 1].to).toEqual(samplePoints[samplePoints.length - 1]);

      const closedSteps = curve.interpolate(samplePoints, mode, { closed: true });
      expect(closedSteps.length).toBeGreaterThan(openSteps.length - 1);
      expect(closedSteps[closedSteps.length - 1].to).toEqual(samplePoints[0]);
    }
  });

  it('支持透传 catmullRom 与 cardinal 的 tension 参数', () => {
    const cardinalTight = curve.interpolate(samplePoints, CurveInterpolation.Cardinal, { tension: 1 });
    expect(cardinalTight[0]).toEqual({
      kind: 'cubic',
      control1: samplePoints[0],
      control2: samplePoints[1],
      to: samplePoints[1],
    });

    const catmullStraight = curve.interpolate(samplePoints, CurveInterpolation.CatmullRom, { tension: 0 });
    expect(catmullStraight[0]).toEqual({
      kind: 'cubic',
      control1: samplePoints[0],
      control2: samplePoints[1],
      to: samplePoints[1],
    });
  });
});
