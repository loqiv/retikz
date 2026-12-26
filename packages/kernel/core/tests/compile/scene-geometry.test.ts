import { applyAffine } from '@retikz/math';
import { describe, expect, it } from 'vitest';

import {
  calculateArrowMarkerTransforms,
  calculatePathLength,
  calculatePrimitiveLength,
  calculateSceneEllipseBounds,
  expandBoundsForShadow,
  transformsToMatrix,
} from '../../src';

describe('Scene 几何辅助函数', () => {
  it('calculateSceneEllipseBounds 默认应用旋转，并支持 ignoreRotate 取局部外接盒', () => {
    const rotated = calculateSceneEllipseBounds({ cx: 20, cy: 30, rx: 10, ry: 4, rotate: 90 });
    expect(rotated.x).toBeCloseTo(16, 8);
    expect(rotated.y).toBeCloseTo(20, 8);
    expect(rotated.width).toBeCloseTo(8, 8);
    expect(rotated.height).toBeCloseTo(20, 8);

    expect(calculateSceneEllipseBounds({ cx: 20, cy: 30, rx: 10, ry: 4, rotate: 90 }, { ignoreRotate: true })).toEqual({
      x: 10,
      y: 26,
      width: 20,
      height: 8,
    });
  });

  it('transformsToMatrix 与 SVG 左乘复合语义一致', () => {
    const matrix = transformsToMatrix([
      { kind: 'translate', x: 10, y: 20 },
      { kind: 'rotate', degrees: 90, cx: 2, cy: 3 },
      { kind: 'scale', x: 2, y: 3 },
    ]);
    // 对点 (1, 1)：scale -> (2, 3) -> rotate 90° around (2, 3) -> (2, 3) -> translate -> (12, 23)
    const [x, y] = applyAffine(matrix, [1, 1]);
    expect(x).toBeCloseTo(12, 8);
    expect(y).toBeCloseTo(23, 8);
  });

  it('expandBoundsForShadow 按方向偏移和模糊半径外扩四边', () => {
    const base = { minX: 10, minY: 20, maxX: 30, maxY: 50 };
    expect(expandBoundsForShadow(base, undefined)).toBe(base);
    expect(expandBoundsForShadow(base, { offsetX: 4, offsetY: -6, blur: 5, color: '#000' })).toEqual({
      minX: 5,
      minY: 9,
      maxX: 39,
      maxY: 55,
    });
  });

  it('calculateArrowMarkerTransforms 输出标准 4 步放置变换并支持覆盖选项', () => {
    const transforms = calculateArrowMarkerTransforms(
      { markerWidth: 10, markerHeight: 8, baseSize: 10, refX: 7 },
      { vertex: [40, 50], angle: Math.PI / 2 },
      2,
    );
    expect(transforms).toEqual([
      { kind: 'translate', x: 40, y: 50 },
      { kind: 'rotate', degrees: 90 },
      { kind: 'scale', x: 2, y: 1.6 },
      { kind: 'translate', x: -7, y: -5 },
    ]);

    const overridden = calculateArrowMarkerTransforms(
      { markerWidth: 10, markerHeight: 10, baseSize: 10, refX: 5 },
      { vertex: [1.234, 2.678], angle: 0 },
      2,
      { rotate: 45, scale: 0.5, round: n => Math.round(n * 10) / 10 },
    );
    expect(overridden).toEqual([
      { kind: 'translate', x: 1.2, y: 2.7 },
      { kind: 'rotate', degrees: 45 },
      { kind: 'scale', x: 1, y: 1 },
      { kind: 'translate', x: -5, y: -5 },
    ]);
  });

  it('calculatePathLength 精确计算折线、闭合段、圆弧与贝塞尔曲线弧长', () => {
    expect(
      calculatePathLength([
        { kind: 'move', to: [0, 0] },
        { kind: 'line', to: [3, 0] },
        { kind: 'line', to: [3, 4] },
        { kind: 'close' },
      ]),
    ).toBeCloseTo(12, 8);

    expect(calculatePathLength([{ kind: 'arc', center: [0, 0], radius: 10, startAngle: 0, endAngle: 90 }])).toBeCloseTo(
      5 * Math.PI,
      6,
    );

    const curveLength = calculatePathLength([
      { kind: 'move', to: [0, 0] },
      { kind: 'quad', control: [50, 100], to: [100, 0] },
    ]);
    expect(curveLength).toBeGreaterThan(100);
    expect(curveLength).toBeLessThan(Math.hypot(50, 100) * 2);
    expect(calculatePathLength([])).toBe(0);
  });

  it('calculatePrimitiveLength 计算矩形（含圆角）、圆、椭圆、路径及非轮廓图元长度', () => {
    expect(
      calculatePrimitiveLength({
        type: 'rect',
        x: 0,
        y: 0,
        width: 20,
        height: 10,
      }),
    ).toBeCloseTo(60, 8);

    expect(
      calculatePrimitiveLength({
        type: 'rect',
        x: 0,
        y: 0,
        width: 20,
        height: 10,
        cornerRadius: 5,
      }),
    ).toBeCloseTo(20 + 10 * Math.PI, 6);

    expect(
      calculatePrimitiveLength({
        type: 'ellipse',
        cx: 0,
        cy: 0,
        rx: 10,
        ry: 10,
      }),
    ).toBeCloseTo(20 * Math.PI, 6);

    const ellipseLength = calculatePrimitiveLength({
      type: 'ellipse',
      cx: 0,
      cy: 0,
      rx: 10,
      ry: 5,
    });
    expect(ellipseLength).toBeCloseTo(48.4422411, 4);

    expect(
      calculatePrimitiveLength({
        type: 'group',
        children: [],
      }),
    ).toBe(0);
  });
});
