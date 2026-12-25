import { describe, expect, it } from 'vitest';

import { ellipse } from '../../src';

describe('椭圆几何助手', () => {
  it('inscribedInBox 返回框内居中的椭圆', () => {
    expect(ellipse.inscribedInBox({ x: 2, y: 3, width: 20, height: 10, rotate: Math.PI / 6 })).toEqual({
      x: 2,
      y: 3,
      rx: 10,
      ry: 5,
      rotate: Math.PI / 6,
    });
  });

  it('circumscribedHalfAxes 支持比例椭圆和等圆模式', () => {
    expect(ellipse.circumscribedHalfAxes({ halfWidth: 10, halfHeight: 6 })).toEqual({
      halfWidth: 10 * Math.SQRT2,
      halfHeight: 6 * Math.SQRT2,
    });

    const r = Math.hypot(10, 6);

    expect(ellipse.circumscribedHalfAxes({ halfWidth: 10, halfHeight: 6 }, 'equal')).toEqual({
      halfWidth: r,
      halfHeight: r,
    });
  });

  it('boundaryPoint 将中心光线投影到椭圆上', () => {
    expect(ellipse.boundaryPoint({ x: 0, y: 0, rx: 10, ry: 5 }, [100, 0])).toEqual([10, 0]);
    expect(ellipse.boundaryPoint({ x: 0, y: 0, rx: 10, ry: 5 }, [0, 100])).toEqual([0, 5]);
  });

  it('退化半轴返回中心，斜向射线交点满足椭圆方程', () => {
    expect(ellipse.boundaryPoint({ x: 1, y: 2, rx: 0, ry: 5 }, [5, 5])).toEqual([1, 2]);
    for (const toward of [
      [3, 4],
      [-7, 1],
      [0.5, -100],
    ] satisfies Array<[number, number]>) {
      const p = ellipse.boundaryPoint({ x: 0, y: 0, rx: 10, ry: 5 }, toward);
      expect((p[0] / 10) ** 2 + (p[1] / 5) ** 2).toBeCloseTo(1);
    }
  });

  it('bounds 计算未旋转和旋转椭圆的解析轴对齐外接矩形', () => {
    expect(ellipse.bounds({ x: 10, y: 20, rx: 6, ry: 4 })).toEqual({
      x: 4,
      y: 16,
      width: 12,
      height: 8,
    });

    const rotated90 = ellipse.bounds({ x: 10, y: 20, rx: 6, ry: 4, rotate: Math.PI / 2 });
    expect(rotated90.x).toBeCloseTo(6);
    expect(rotated90.y).toBeCloseTo(14);
    expect(rotated90.width).toBeCloseTo(8);
    expect(rotated90.height).toBeCloseTo(12);

    const rotated45 = ellipse.bounds({ x: 0, y: 0, rx: 10, ry: 4, rotate: Math.PI / 4 });
    const expectedHalf = Math.hypot(10 * Math.SQRT1_2, 4 * Math.SQRT1_2);
    expect(rotated45.x).toBeCloseTo(-expectedHalf);
    expect(rotated45.y).toBeCloseTo(-expectedHalf);
    expect(rotated45.width).toBeCloseTo(expectedHalf * 2);
    expect(rotated45.height).toBeCloseTo(expectedHalf * 2);
  });
});
