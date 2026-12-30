import { describe, expect, it } from 'vitest';

import { lerpColorOklch } from '../../src/_animation/oklch';

const rgbOf = (hex: string): [number, number, number] => {
  const h = hex.slice(1);
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
};

describe('颜色解析等价', () => {
  it('hex3 与 hex6 解析一致', () => {
    expect(lerpColorOklch('#f00', '#00f', 0.5)).toEqual(lerpColorOklch('#ff0000', '#0000ff', 0.5));
  });

  it.each([
    ['rgba(255 0 0 / 50%)', 'rgb(255 0 0 / 50%)'],
    ['rgb(255, 0, 0, 0.5)', 'rgba(255, 0, 0, 0.5)'],
    ['rgba(255, 0, 0)', '#ff0000'],
    ['rgb(none 0 0)', '#000000'],
    ['rgb(255 0 0 / none)', 'rgb(255 0 0 / 0)'],
  ])('%s 与 %s 的中间帧一致', (alias, canonical) => {
    const frame = lerpColorOklch(alias, '#00f', 0.25);
    expect(frame).not.toBe(alias);
    expect(frame).toBe(lerpColorOklch(canonical, '#00f', 0.25));
  });

  it('rgb() / hsl() / 命名色与 hex 解析一致', () => {
    const expected = lerpColorOklch('#ff0000', '#0000ff', 0.5);
    expect(lerpColorOklch('rgb(255, 0, 0)', 'rgb(0, 0, 255)', 0.5)).toBe(expected);
    expect(lerpColorOklch('hsl(0 100% 50%)', 'hsl(240 100% 50%)', 0.5)).toBe(expected);
    expect(lerpColorOklch('red', 'blue', 0.5)).toBe(expected);
  });
});

describe('无法解析回退', () => {
  it.each(['rgb(none, 0, 0)', 'rgb(255, 0, 0, none)', 'oklch(0.5px 0.1 120)', 'currentColor', 'var(--accent)'])(
    '%s 与 hex 之间离散切换',
    color => {
      expect(lerpColorOklch(color, '#00f', 0.25)).toBe(color);
      expect(lerpColorOklch(color, '#00f', 0.5)).toBe('#00f');
    },
  );

  it('动态色之间按 t 直选端点（t<0.5 取 from，否则 to）', () => {
    expect(lerpColorOklch('var(--from)', 'var(--to)', 0.3)).toBe('var(--from)');
    expect(lerpColorOklch('var(--from)', 'var(--to)', 0.7)).toBe('var(--to)');
    expect(lerpColorOklch('var(--from)', 'var(--to)', 0.5)).toBe('var(--to)');
  });
});

describe('oklch 插值与色相环绕', () => {
  it('t=0 精确返回 from 端点色，同色自插值幂等', () => {
    expect(lerpColorOklch('#000000', '#ffffff', 0)).toBe('#000000');
    expect(lerpColorOklch('#abcdef', '#abcdef', 0.5)).toBe(lerpColorOklch('#abcdef', '#abcdef', 0));
  });

  it('黑白不透明中点为 6 位居中灰阶', () => {
    const mid = lerpColorOklch('#000000', '#ffffff', 0.5);
    expect(mid).toMatch(/^#[0-9a-f]{6}$/);
    const [r, g, b] = rgbOf(mid);
    expect(r).toBe(g);
    expect(g).toBe(b);
    expect(r).toBeGreaterThan(0);
    expect(r).toBeLessThan(255);
  });

  it('350°→10° 走最短 +20° 路径（穿 0°），而非反向 −340°', () => {
    const wrapped = lerpColorOklch('oklch(0.7 0.15 350)', 'oklch(0.7 0.15 10)', 0.5);
    const atZero = lerpColorOklch('oklch(0.7 0.15 0)', 'oklch(0.7 0.15 0)', 0);
    expect(wrapped).toBe(atZero);
  });
});

describe('alpha 通道', () => {
  it('rgba() 端点的 alpha 被保留并插值（输出 #rrggbbaa）', () => {
    const out = lerpColorOklch('rgba(0, 0, 0, 0.2)', 'rgba(0, 0, 0, 0.8)', 0.5);
    expect(out).toMatch(/^#[0-9a-f]{8}$/);
    expect(out.slice(7, 9)).toBe('80');
  });

  it('#rrggbbaa 端点的 alpha 被解析并保留', () => {
    const out = lerpColorOklch('#00000000', '#000000ff', 0);
    expect(out.slice(7, 9)).toBe('00');
  });

  it('oklch(L C H / a) 的 alpha 被解析并保留', () => {
    const out = lerpColorOklch('oklch(0.5 0.1 120 / 0.4)', 'oklch(0.5 0.1 120 / 0.4)', 0.5);
    expect(out).toMatch(/^#[0-9a-f]{8}$/);
    expect(out.slice(7, 9)).toBe('66');
  });

  it('无彩度端点向彩色插值时继承目标色相，且弹簧过冲负彩度被安全夹紧', () => {
    const mid = lerpColorOklch('#ffffff', '#0000ff', 0.5);
    const r = Number.parseInt(mid.slice(1, 3), 16);
    const g = Number.parseInt(mid.slice(3, 5), 16);
    const b = Number.parseInt(mid.slice(5, 7), 16);
    expect(b).toBeGreaterThan(r);
    expect(b).toBeGreaterThan(g);

    const overshot = lerpColorOklch('#ffffff', '#0000ff', -0.5);
    expect(overshot).toMatch(/^#[0-9a-f]{6}$/);
  });
});
