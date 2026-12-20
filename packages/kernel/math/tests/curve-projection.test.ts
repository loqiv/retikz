import { describe, expect, it } from 'vitest';

import { curve } from '../src';
import type { CurveSegment } from '../src';

describe('曲线投影范围', () => {
  it('使用二次贝塞尔曲线的内部极值而非控制点确定投影范围', () => {
    expect(
      curve.projectedRange({ kind: 'quadraticBezier', from: [0, 0], control: [20, 10], to: [0, 20] }, [1, 0]),
    ).toEqual({ min: 0, max: 10 });
  });

  it.each([1, -1])('大角度投影只依赖局部扫角，方向 %i', direction => {
    const startAngleDeg = direction * 360 * 2 ** 53;
    const endAngleDeg = startAngleDeg + direction * 1024;
    for (const arc of [
      { kind: 'arc', radius: 3 },
      { kind: 'ellipseArc', radiusX: 3, radiusY: 5, rotationDeg: 90 },
    ] as const) {
      const segment = { ...arc, center: [0, 0], startAngleDeg, endAngleDeg } satisfies CurveSegment;
      const range = curve.projectedRange(segment, [0, 1]);
      expect(range.min).toBeCloseTo(-3, 10);
      expect(range.max).toBeCloseTo(3, 10);
    }
  });

  it.each([360, -360])('小数起角的整圈与零跨度有不同投影，扫角 %i', span => {
    const arc = { kind: 'arc', center: [0, 0], radius: 1, startAngleDeg: 0.1, endAngleDeg: 0.1 } satisfies CurveSegment;
    const point = curve.projectedRange(arc, [0, 1]);
    expect(point.min).toEqual(point.max);
    const circle = { ...arc, endAngleDeg: arc.startAngleDeg + span };
    expect(curve.approximateLength(circle)).toBeCloseTo(2 * Math.PI);
    expect(curve.projectedRange(circle, [0, 1])).toEqual({ min: -1, max: 1 });
  });

  it.each([NaN, Infinity, -Infinity])('非有限起止角不伪造整圆投影，角 %s', angle => {
    for (const [startAngleDeg, endAngleDeg] of [
      [0, angle],
      [angle, 0],
    ] as const) {
      const range = curve.projectedRange(
        { kind: 'arc', center: [0, 0], radius: 10, startAngleDeg, endAngleDeg },
        [1, 0],
      );
      expect(range.min).toBeNaN();
      expect(range.max).toBeNaN();
    }
  });

  it('将圆弧极值限制在指定的扫掠范围内', () => {
    const range = curve.projectedRange(
      { kind: 'arc', center: [0, 0], radius: 10, startAngleDeg: 0, endAngleDeg: 90 },
      [-1, 0],
    );

    expect(range.min).toBeCloseTo(-10);
    expect(range.max).toBeCloseTo(0);
  });
});

it('计算三次贝塞尔曲线的极值并处理零投影轴', () => {
  const segment = {
    kind: 'cubicBezier',
    from: [0, 0],
    control1: [40, 0],
    control2: [40, 20],
    to: [0, 20],
  } satisfies CurveSegment;

  expect(curve.projectedRange(segment, [2, 0])).toEqual({ min: 0, max: 60 });
  expect(curve.projectedRange(segment, [0, 0])).toEqual({ min: 0, max: 0 });
});
it('计算旋转椭圆在反向扫掠时的极值', () => {
  const range = curve.projectedRange(
    {
      kind: 'ellipseArc',
      center: [3, 4],
      radiusX: 20,
      radiusY: 10,
      rotationDeg: 45,
      startAngleDeg: 360,
      endAngleDeg: 0,
    },
    [1, 0],
  );

  expect(range.min).toBeCloseTo(3 - Math.sqrt(250));
  expect(range.max).toBeCloseTo(3 + Math.sqrt(250));
});

it('退化几何保持恒定的投影值', () => {
  const segments: Array<CurveSegment> = [
    { kind: 'line', from: [3, 4], to: [3, 4] },
    { kind: 'quadraticBezier', from: [3, 4], control: [3, 4], to: [3, 4] },
    { kind: 'cubicBezier', from: [3, 4], control1: [3, 4], control2: [3, 4], to: [3, 4] },
    {
      kind: 'ellipseArc',
      center: [3, 4],
      radiusX: 0,
      radiusY: 0,
      rotationDeg: 37,
      startAngleDeg: 0,
      endAngleDeg: -360,
    },
  ];
  for (const segment of segments) {
    expect(curve.projectedRange(segment, [-2, 3])).toEqual({ min: 6, max: 6 });
  }
});
