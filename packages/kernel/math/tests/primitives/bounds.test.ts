import { describe, expect, it } from 'vitest';

import {
  boundsOf,
  boundsRectsIntersect,
  boundsToRect,
  centerOfBounds,
  cornersOfBounds,
  expandBounds,
  halfAxesOfBounds,
  intersectBoundsRects,
  isFiniteBoundsRect,
  isPositiveBoundsRect,
  mergeBounds,
  mergeBoundsRects,
  rectToBounds,
} from '../../src';

describe('边界几何帮助器', () => {
  it('对于空点集返回 undefined', () => {
    expect(boundsOf([])).toBeUndefined();
  });

  it('计算轴对齐的最小/最大、中心轴和半轴', () => {
    const bounds = boundsOf([
      [2, -3],
      [-4, 5],
      [8, 1],
    ]);

    if (bounds === undefined) throw new Error('Expected non-empty bounds.');

    expect(bounds).toEqual({ minX: -4, minY: -3, maxX: 8, maxY: 5 });
    expect(centerOfBounds(bounds)).toEqual([2, 1]);
    expect(halfAxesOfBounds(bounds)).toEqual({ halfWidth: 6, halfHeight: 4 });
  });

  it('通过每边插入扩展边界', () => {
    const bounds = { minX: -4, minY: -3, maxX: 8, maxY: 5 };

    expect(expandBounds(bounds, { left: 1, right: 2, top: 3, bottom: 4 })).toEqual({
      minX: -5,
      minY: -6,
      maxX: 10,
      maxY: 9,
    });
  });

  it('以稳定的读取顺序返回边界角', () => {
    const bounds = { minX: -4, minY: -3, maxX: 8, maxY: 5 };

    expect(cornersOfBounds(bounds)).toEqual([
      [-4, -3],
      [8, -3],
      [-4, 5],
      [8, 5],
    ]);
  });

  it('合并空和非空边界', () => {
    const bounds = { minX: -4, minY: -3, maxX: 8, maxY: 5 };

    expect(mergeBounds()).toBeUndefined();
    expect(mergeBounds(undefined, undefined)).toBeUndefined();
    expect(mergeBounds(undefined, bounds)).toEqual(bounds);
    expect(mergeBounds(bounds, undefined)).toEqual(bounds);
    expect(mergeBounds(bounds, { minX: -10, minY: 0, maxX: 2, maxY: 9 })).toEqual({
      minX: -10,
      minY: -3,
      maxX: 8,
      maxY: 9,
    });
  });

  it('合并多个范围并跳过中间空值，不修改输入', () => {
    const first = Object.freeze({ minX: -4, minY: -3, maxX: 8, maxY: 5 });
    const second = Object.freeze({ minX: -10, minY: 0, maxX: 2, maxY: 9 });
    const third = Object.freeze({ minX: 1, minY: -8, maxX: 12, maxY: 2 });

    expect(mergeBounds(undefined, first, undefined, second, third, undefined)).toEqual({
      minX: -10,
      minY: -8,
      maxX: 12,
      maxY: 9,
    });
    expect(mergeBounds(first)).toEqual(first);
    expect(mergeBounds(first)).not.toBe(first);
  });

  it('当一侧为空时返回副本', () => {
    const bounds = { minX: 1, minY: 2, maxX: 3, maxY: 4 };
    const fromLeftEmpty = mergeBounds(undefined, bounds);
    const fromRightEmpty = mergeBounds(bounds, undefined);
    if (fromLeftEmpty === undefined || fromRightEmpty === undefined) throw new Error('Expected merged bounds.');

    fromLeftEmpty.minX = -999;
    fromRightEmpty.maxX = 999;

    expect(bounds).toEqual({ minX: 1, minY: 2, maxX: 3, maxY: 4 });
  });

  it('合并任意数量的矩形并跳过空值，单输入时返回副本且不修改输入', () => {
    const first = Object.freeze({ x: -4, y: -3, width: 12, height: 8 });
    const second = Object.freeze({ x: -10, y: 0, width: 12, height: 9 });
    const third = Object.freeze({ x: 1, y: -8, width: 11, height: 10 });

    expect(mergeBoundsRects()).toBeUndefined();
    expect(mergeBoundsRects(undefined, undefined)).toBeUndefined();
    expect(mergeBoundsRects(undefined, first)).toEqual(first);
    expect(mergeBoundsRects(first, undefined)).toEqual(first);
    expect(mergeBoundsRects(first)).not.toBe(first);
    expect(mergeBoundsRects(undefined, first, undefined, second, third, undefined)).toEqual({
      x: -10,
      y: -8,
      width: 22,
      height: 17,
    });

    const mutable = { x: 1, y: 2, width: 3, height: 4 };
    const copied = mergeBoundsRects(undefined, mutable);
    if (copied === undefined) throw new Error('Expected merged bounds rect.');
    copied.x = -999;
    expect(mutable).toEqual({ x: 1, y: 2, width: 3, height: 4 });
  });

  it('在轴对齐边界和左上角边界矩形之间转换', () => {
    const bounds = { minX: -4, minY: -3, maxX: 8, maxY: 5 };
    const rect = { x: -4, y: -3, width: 12, height: 8 };

    expect(boundsToRect(bounds)).toEqual(rect);
    expect(rectToBounds(rect)).toEqual(bounds);
  });

  it('对有限和正界矩形进行分类', () => {
    expect(isFiniteBoundsRect({ x: 0, y: 1, width: 2, height: 3 })).toBe(true);
    expect(isFiniteBoundsRect({ x: 0, y: 1, width: Infinity, height: 3 })).toBe(false);
    expect(isPositiveBoundsRect({ x: 0, y: 1, width: 2, height: 3 })).toBe(true);
    expect(isPositiveBoundsRect({ x: 0, y: 1, width: 0, height: 3 })).toBe(false);
  });

  it('判断矩形相交并计算交集矩形（含边接触、角接触与分离）', () => {
    const a = { x: 0, y: 0, width: 10, height: 10 };
    const overlap = { x: 6, y: 4, width: 8, height: 10 };
    const edgeTouching = { x: 10, y: 0, width: 5, height: 10 };
    const cornerTouching = { x: 10, y: 10, width: 5, height: 5 };
    const disjoint = { x: 11, y: 0, width: 5, height: 10 };

    expect(boundsRectsIntersect(a, overlap)).toBe(true);
    expect(intersectBoundsRects(a, overlap)).toEqual({ x: 6, y: 4, width: 4, height: 6 });

    expect(boundsRectsIntersect(a, edgeTouching)).toBe(true);
    expect(intersectBoundsRects(a, edgeTouching)).toEqual({ x: 10, y: 0, width: 0, height: 10 });

    expect(boundsRectsIntersect(a, cornerTouching)).toBe(true);
    expect(intersectBoundsRects(a, cornerTouching)).toEqual({ x: 10, y: 10, width: 0, height: 0 });

    expect(boundsRectsIntersect(a, disjoint)).toBe(false);
    expect(intersectBoundsRects(a, disjoint)).toBeUndefined();
  });
});
