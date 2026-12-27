import { describe, expect, it } from 'vitest';

import { DEFAULT_EPSILON, intersect } from '../../src';

describe('相交', () => {
  it('lineLine：相交返回交点，平行返回 null', () => {
    expect(intersect.lineLine({ a1: [0, 0], a2: [2, 2], b1: [0, 2], b2: [2, 0] })).toEqual([1, 1]);
    expect(intersect.lineLine({ a1: [0, 0], a2: [1, 0], b1: [0, 1], b2: [1, 1] })).toBeNull();
  });

  it('lineCircle：割线 2 交点 / 相离 0', () => {
    const hits = intersect.lineCircle({ origin: [-5, 0], direction: [1, 0], center: [0, 0], radius: 2 });

    expect(hits.map(h => h[0]).sort((a, b) => a - b)).toEqual([-2, 2]);
    expect(intersect.lineCircle({ origin: [0, 5], direction: [1, 0], center: [0, 0], radius: 2 })).toEqual([]);
  });

  it('lineCircle：等价短方向向量不改变交点', () => {
    const hits = intersect.lineCircle({ origin: [-5, 0], direction: [1e-6, 0], center: [0, 0], radius: 2 });
    const xs = hits.map(hit => hit[0]).sort((a, b) => a - b);

    expect(xs).toHaveLength(2);
    expect(xs[0]).toBeCloseTo(-2, 9);
    expect(xs[1]).toBeCloseTo(2, 9);
  });

  it('lineCircle：退化方向向量返回空结果', () => {
    expect(
      intersect.lineCircle({ origin: [-5, 0], direction: [DEFAULT_EPSILON, 0], center: [0, 0], radius: 2 }),
    ).toEqual([]);
  });

  it('circleCircle：相交 2 点', () => {
    const hits = intersect.circleCircle({ centerA: [0, 0], radiusA: 2, centerB: [3, 0], radiusB: 2 });

    expect(hits.length).toBe(2);
    expect(hits[0][0]).toBeCloseTo(1.5, 9);
  });

  it('circleCircle：相离 / 内含返回空', () => {
    expect(intersect.circleCircle({ centerA: [0, 0], radiusA: 1, centerB: [10, 0], radiusB: 1 })).toEqual([]);
    expect(intersect.circleCircle({ centerA: [0, 0], radiusA: 5, centerB: [0, 0], radiusB: 1 })).toEqual([]);
  });

  it('segmentSegment：真交叉返回交点，不相交/共线返回 null', () => {
    expect(intersect.segmentSegment({ a1: [0, 0], a2: [2, 2], b1: [0, 2], b2: [2, 0] })).toEqual([1, 1]);
    expect(intersect.segmentSegment({ a1: [0, 0], a2: [1, 0], b1: [0, 1], b2: [1, 1] })).toBeNull();
    expect(intersect.segmentSegment({ a1: [0, 0], a2: [1, 1], b1: [2, 2], b2: [3, 3] })).toBeNull(); // 共线不重叠
    expect(intersect.segmentSegment({ a1: [0, 0], a2: [1, 0], b1: [2, 0], b2: [3, 0] })).toBeNull(); // 共线
  });

  it('小尺度正交直线与线段求交不因面积容差误判平行', () => {
    const hitLine = intersect.lineLine({ a1: [0, 0], a2: [1e-5, 1e-5], b1: [0, 1e-5], b2: [1e-5, 0] });
    const hitSeg = intersect.segmentSegment({ a1: [0, 0], a2: [1e-5, 1e-5], b1: [0, 1e-5], b2: [1e-5, 0] });
    expect(hitLine).not.toBeNull();
    expect(hitSeg).not.toBeNull();
    expect(hitLine![0]).toBeCloseTo(5e-6, 12);
    expect(hitLine![1]).toBeCloseTo(5e-6, 12);
    expect(hitSeg![0]).toBeCloseTo(5e-6, 12);
    expect(hitSeg![1]).toBeCloseTo(5e-6, 12);
  });

  it('lineCircle 与 circleCircle 拒绝负半径且斜角相切不因浮点消减漏交', () => {
    expect(intersect.lineCircle({ origin: [0, 0], direction: [1, 0], center: [0, 0], radius: -10 })).toEqual([]);
    expect(intersect.circleCircle({ centerA: [0, 0], radiusA: -5, centerB: [5, 0], radiusB: 5 })).toEqual([]);

    for (let deg = 1; deg <= 89; deg += 1) {
      const rad = (deg * Math.PI) / 180;
      const touchX = 10 * Math.cos(rad);
      const touchY = 10 * Math.sin(rad);
      const dirX = -Math.sin(rad);
      const dirY = Math.cos(rad);
      const hits = intersect.lineCircle({
        origin: [touchX - 100 * dirX, touchY - 100 * dirY],
        direction: [dirX, dirY],
        center: [0, 0],
        radius: 10,
      });
      expect(hits).toHaveLength(2);
    }
  });
});
