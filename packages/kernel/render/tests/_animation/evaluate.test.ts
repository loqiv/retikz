import type { CanonicalAnimationTrack, ScenePrimitive } from '@retikz/core';
import { describe, expect, it } from 'vitest';

import { calculateTransformOrigin } from '../../src/_animation/channels';
import { evaluateTrack } from '../../src/_animation/evaluate';

describe('变换动画支点', () => {
  it('小数原点与较大尺寸共存时左上角不因中心坐标相减丢失精度', () => {
    expect(calculateTransformOrigin({ type: 'rect', x: 0.1, y: -0.2, width: 100, height: 200 }, 'top-left')).toEqual([
      0.1, -0.2,
    ]);
  });

  it('椭圆以未旋转外框定位，缺省支点与 center 一致', () => {
    const ellipse = { type: 'ellipse', cx: 20, cy: 30, rx: 4, ry: 9, rotate: 90 } as const;
    expect(calculateTransformOrigin(ellipse, undefined)).toEqual([20, 30]);
    expect(calculateTransformOrigin(ellipse, 'center')).toEqual([20, 30]);
    expect(calculateTransformOrigin(ellipse, 'bottom-right')).toEqual([24, 39]);
  });

  it('path、text 与 group（含 transforms）按局部几何包围盒解析支点，空组返回 undefined', () => {
    const path: ScenePrimitive = {
      type: 'path',
      commands: [
        { kind: 'move', to: [10, 20] },
        { kind: 'line', to: [50, 20] },
        { kind: 'line', to: [50, 60] },
        { kind: 'close' },
      ],
    };
    expect(calculateTransformOrigin(path, undefined)).toEqual([30, 40]);
    expect(calculateTransformOrigin(path, 'bottom')).toEqual([30, 60]);

    const text: ScenePrimitive = {
      type: 'text',
      x: 100,
      y: 50,
      lines: [{ text: 'hello' }],
      lineHeight: 20,
      measuredWidth: 40,
      measuredHeight: 20,
      align: 'middle',
      baseline: 'middle',
      fontSize: 16,
    };
    expect(calculateTransformOrigin(text, undefined)).toEqual([100, 50]);
    expect(calculateTransformOrigin(text, 'top-left')).toEqual([80, 40]);

    const group: ScenePrimitive = {
      type: 'group',
      transforms: [{ kind: 'translate', x: 10, y: 20 }],
      children: [{ type: 'rect', x: 0, y: 0, width: 40, height: 20 }],
    };
    expect(calculateTransformOrigin(group, undefined)).toEqual([30, 30]);
    expect(calculateTransformOrigin(group, 'bottom-right')).toEqual([50, 40]);

    expect(calculateTransformOrigin({ type: 'group', children: [] }, undefined)).toBeUndefined();
  });
});

/**
 * 共享插值引擎 evaluateTrack：数值 / 颜色 oklch / viewBox 分量插值；delay / iteration / direction / fill；
 *   活动区间外返回 null（caller 用 base）
 */
const num = (
  over: Partial<
    Extract<
      CanonicalAnimationTrack,
      { property: 'translateX' | 'translateY' | 'rotate' | 'scale' | 'scaleX' | 'scaleY' }
    >
  > = {},
): CanonicalAnimationTrack => ({
  property: 'translateX',
  keyframes: [
    { at: 0, value: 0 },
    { at: 1, value: 100 },
  ],
  duration: 400,
  ...over,
});

describe('数值线性 + easing', () => {
  it('同一时间的多帧取最后一帧作为该时刻的值', () => {
    const repeated: CanonicalAnimationTrack = {
      property: 'translateX',
      duration: 100,
      keyframes: [
        { at: 0, value: 0 },
        { at: 0, value: 10 },
        { at: 0.5, value: 20 },
        { at: 0.5, value: 30 },
        { at: 1, value: 40 },
      ],
    };
    expect(evaluateTrack(repeated, 0)?.value).toBe(10);
    expect(evaluateTrack(repeated, 50)?.value).toBe(30);
  });
  it('受限数值会限幅，普通位移仍保留回弹，镜头宽高保持正数', () => {
    const opacity: CanonicalAnimationTrack = {
      property: 'opacity',
      duration: 400,
      easing: [0.34, 1.56, 0.64, 1],
      keyframes: [
        { at: 0, value: 0 },
        { at: 1, value: 1 },
      ],
    };
    const width: CanonicalAnimationTrack = {
      property: 'strokeWidth',
      duration: 400,
      easing: [0.34, 1.56, 0.64, 1],
      keyframes: [
        { at: 0, value: 1 },
        { at: 1, value: 0 },
      ],
    };
    const camera: CanonicalAnimationTrack = {
      property: 'viewBox',
      duration: 400,
      easing: [0.34, 1.56, 0.64, 1],
      keyframes: [
        { at: 0, value: [0, 0, 100, 100] },
        { at: 1, value: [0, 0, 1, 1] },
      ],
    };
    expect(evaluateTrack(opacity, 200)?.value).toBe(1);
    expect(evaluateTrack(width, 200)?.value).toBe(0);
    expect(evaluateTrack(camera, 200)?.value).toEqual([0, 0, 1, 1]);
    expect(Number(evaluateTrack({ ...opacity, property: 'translateX' }, 200)?.value)).toBeGreaterThan(1);
  });
  it('贝塞尔四元组保持线性曲线的求值结果', () => {
    expect(evaluateTrack(num({ easing: [0, 0, 1, 1] }), 200)?.value).toBeCloseTo(50);
  });
  it('t=0 / 中点 / 末尾线性求值', () => {
    expect(evaluateTrack(num(), 0)?.value).toBe(0);
    expect(evaluateTrack(num(), 200)?.value).toBe(50);
    expect(evaluateTrack(num(), 400)?.value).toBe(100); // forwards 默认 → 末帧
  });

  it('ease-out 中点输出 > 线性（前快）', () => {
    const eased = evaluateTrack(num({ easing: 'ease-out' }), 200)?.value as number;

    expect(eased).toBeGreaterThan(50);
  });
});

describe('颜色 oklch + viewBox 分量', () => {
  it('fill 颜色中点 = 合法 hex，且异于两端', () => {
    const track: CanonicalAnimationTrack = {
      property: 'fill',
      keyframes: [
        { at: 0, value: '#ff0000' },
        { at: 1, value: '#0000ff' },
      ],
      duration: 400,
    };
    const mid = evaluateTrack(track, 200)?.value as string;

    expect(mid).toMatch(/^#[0-9a-f]{6}$/);
    expect(mid).not.toBe('#ff0000');
    expect(mid).not.toBe('#0000ff');
  });

  it('viewBox 4 元组分量线性', () => {
    const track: CanonicalAnimationTrack = {
      property: 'viewBox',
      keyframes: [
        { at: 0, value: [0, 0, 100, 100] },
        { at: 1, value: [10, 10, 50, 50] },
      ],
      duration: 400,
    };

    expect(evaluateTrack(track, 200)?.value).toEqual([5, 5, 75, 75]);
  });
});

describe('迭代/方向/填充', () => {
  it('iterations infinite + alternate 折返取值', () => {
    const spin: CanonicalAnimationTrack = {
      property: 'rotate',
      keyframes: [
        { at: 0, value: 0 },
        { at: 1, value: 360 },
      ],
      duration: 1000,
      iterations: 'infinite',
      direction: 'alternate',
    };

    expect(evaluateTrack(spin, 250)?.value).toBeCloseTo(90); // iter0 正向 0.25
    expect(evaluateTrack(spin, 1250)?.value).toBeCloseTo(270); // iter1 反向 → p=0.75
  });

  it('fill forwards 末帧停；fill none 活动区间后 → null', () => {
    expect(evaluateTrack(num({ fill: 'forwards' }), 1000)?.value).toBe(100);
    expect(evaluateTrack(num({ fill: 'none' }), 1000)).toBeNull();
  });

  it('delay 前：forwards → null；backwards → 首帧', () => {
    expect(evaluateTrack(num({ delay: 100 }), 50)).toBeNull();
    expect(evaluateTrack(num({ delay: 100, fill: 'backwards' }), 50)?.value).toBe(0);
  });
});
