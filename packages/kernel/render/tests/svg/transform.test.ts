import type { Transform } from '@retikz/core';
import { describe, expect, it } from 'vitest';

import { buildTransform } from '../../src/svg/emit/primitives';

describe('buildTransform', () => {
  it('单 kind：translate / rotate（含单轴 0 支点）/ scale（含 y=0 与缺省等比）与负零舍入', () => {
    expect(buildTransform([{ kind: 'translate', x: -0.001, y: 1.236 }])).toBe('translate(0 1.24)');
    expect(buildTransform([{ kind: 'translate', x: 10, y: 20 }])).toBe('translate(10 20)');
    expect(buildTransform([{ kind: 'rotate', degrees: 30 }])).toBe('rotate(30)');
    expect(buildTransform([{ kind: 'rotate', degrees: 30, cx: 5, cy: 10 }])).toBe('rotate(30 5 10)');
    expect(buildTransform([{ kind: 'rotate', degrees: 90, cx: 0 }])).toBe('rotate(90 0 0)');
    expect(buildTransform([{ kind: 'rotate', degrees: 90, cy: 0 }])).toBe('rotate(90 0 0)');
    expect(buildTransform([{ kind: 'scale', x: 2, y: 3 }])).toBe('scale(2 3)');
    expect(buildTransform([{ kind: 'scale', x: 2 }])).toBe('scale(2)');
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
    expect(buildTransform(a)).toBe('translate(1 2) scale(2)');
    expect(buildTransform(b)).toBe('scale(2) translate(1 2)');

    const chain: Array<Transform> = [
      { kind: 'translate', x: 10, y: 20 },
      { kind: 'rotate', degrees: 30 },
      { kind: 'scale', x: 2 },
      { kind: 'translate', x: -10, y: -20 },
      { kind: 'rotate', degrees: -30, cx: 0, cy: 0 },
    ];
    expect(buildTransform(chain)).toBe('translate(10 20) rotate(30) scale(2) translate(-10 -20) rotate(-30 0 0)');
  });

  it('省略恒等变换并保护接近 1、双轴差异、极小非零与负缩放倍率不退化', () => {
    expect(
      buildTransform([
        { kind: 'translate', x: 0, y: -0.001 },
        { kind: 'rotate', degrees: 0 },
        { kind: 'rotate', degrees: 0.001, cx: 10, cy: 20 },
        { kind: 'scale', x: 1, y: 1 },
        { kind: 'scale', x: 1 + 1e-10, y: 1 + 1e-10 },
      ]),
    ).toBeUndefined();

    // 阈值外接近 1 的倍率不得舍入为 scale(1) 或被跳过
    expect(buildTransform([{ kind: 'scale', x: 1.00004 }])).toBe('scale(1.00004)');
    expect(buildTransform([{ kind: 'scale', x: 1.000004 }])).toBe('scale(1.000004)');
    expect(buildTransform([{ kind: 'scale', x: 0.9999999 }])).toBe('scale(0.9999999)');
    expect(buildTransform([{ kind: 'scale', x: 1.000000002 }])).toBe('scale(1.000000002)');

    // 双轴差异保护优先于恒等省略与等比简写
    expect(buildTransform([{ kind: 'scale', x: 1.0000000008, y: 0.9999999992 }])).toBe(
      'scale(1.0000000008 0.9999999992)',
    );
    expect(buildTransform([{ kind: 'scale', x: 2.000001, y: 2.000002 }])).toBe('scale(2.000001 2.000002)');

    // 极小非零与负倍率（含 TeX 缩放）绝不退化为 0
    expect(buildTransform([{ kind: 'scale', x: 0.00354, y: -0.00354 }])).toBe('scale(0.00354 -0.00354)');
    expect(buildTransform([{ kind: 'scale', x: 0.00002 }])).toBe('scale(0.00002)');
    expect(buildTransform([{ kind: 'scale', x: 0.6000000000000001 }])).toBe('scale(0.6)');
  });

  it('空数组或 undefined 返回 undefined', () => {
    expect(buildTransform([])).toBeUndefined();
    expect(buildTransform(undefined)).toBeUndefined();
  });
});
