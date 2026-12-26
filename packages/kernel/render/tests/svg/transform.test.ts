import type { Transform } from '@retikz/core';
import { describe, expect, it } from 'vitest';

import { buildTransform } from '../../src/svg/transform-builder';

describe('buildTransform', () => {
  it('单 kind：translate / rotate（含单轴 0 支点）/ scale（含 y=0 与缺省等比）与负零舍入', () => {
    expect(buildTransform([{ kind: 'translate', x: -0.001, y: 1.236 }])).toBe('translate(0 1.24)');
    expect(buildTransform([{ kind: 'translate', x: 10, y: 20 }])).toBe('translate(10 20)');
    expect(buildTransform([{ kind: 'rotate', degrees: 30 }])).toBe('rotate(30)');
    expect(buildTransform([{ kind: 'rotate', degrees: 30, cx: 5, cy: 10 }])).toBe('rotate(30 5 10)');
    expect(buildTransform([{ kind: 'rotate', degrees: 90, cx: 0 }])).toBe('rotate(90 0 0)');
    expect(buildTransform([{ kind: 'rotate', degrees: 90, cy: 0 }])).toBe('rotate(90 0 0)');
    expect(buildTransform([{ kind: 'scale', x: 2, y: 3 }])).toBe('scale(2 3)');
    expect(buildTransform([{ kind: 'scale', x: 2 }])).toBe('scale(2 2)');
    expect(buildTransform([{ kind: 'scale', x: 2, y: 0 }])).toBe('scale(2 0)');
  });

  it('多 kind 组合保持数组声明顺序与长链拼接', () => {
    const a: Array<Transform> = [
      { kind: 'translate', x: 1, y: 2 },
      { kind: 'scale', x: 2 },
    ];
    const b: Array<Transform> = [
      { kind: 'scale', x: 2 },
      { kind: 'translate', x: 1, y: 2 },
    ];
    expect(buildTransform(a)).toBe('translate(1 2) scale(2 2)');
    expect(buildTransform(b)).toBe('scale(2 2) translate(1 2)');

    const chain: Array<Transform> = [
      { kind: 'translate', x: 10, y: 20 },
      { kind: 'rotate', degrees: 30 },
      { kind: 'scale', x: 2 },
      { kind: 'translate', x: -10, y: -20 },
      { kind: 'rotate', degrees: -30, cx: 0, cy: 0 },
    ];
    expect(buildTransform(chain)).toBe('translate(10 20) rotate(30) scale(2 2) translate(-10 -20) rotate(-30 0 0)');
  });

  it('空数组或 undefined 返回 undefined；自定义 round 透传到全部数值字段', () => {
    expect(buildTransform([])).toBeUndefined();
    expect(buildTransform(undefined)).toBeUndefined();

    const roundInt = (n: number) => Math.round(n);
    const transforms: Array<Transform> = [
      { kind: 'translate', x: 1.6, y: 2.4 },
      { kind: 'rotate', degrees: 30.7, cx: 5.5, cy: 9.5 },
      { kind: 'scale', x: 2.5 },
    ];
    expect(buildTransform(transforms, roundInt)).toBe('translate(2 2) rotate(31 6 10) scale(3 3)');
  });
});
