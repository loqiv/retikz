import * as foundation from '@retikz/foundation';
import { RetikzFoundationError, RetikzFoundationErrorCode } from '@retikz/foundation';
import { describe, expect, it } from 'vitest';

type ParseStaticCssColor = (input: string) => Readonly<{ r: number; g: number; b: number; a: number }> | null;

type CompositeOpaqueColor = (foreground: string, backdrop: string, weight: number) => `#${string}`;

const parseStaticCssColor = (input: string): ReturnType<ParseStaticCssColor> => {
  const candidate = (foundation as Record<string, unknown>).parseStaticCssColor;

  expect(candidate).toEqual(expect.any(Function));
  return (candidate as ParseStaticCssColor)(input);
};

const compositeOpaqueColor = (foreground: string, backdrop: string, weight: number): `#${string}` => {
  const candidate = (foundation as Record<string, unknown>).compositeOpaqueColor;

  expect(candidate).toEqual(expect.any(Function));
  return (candidate as CompositeOpaqueColor)(foreground, backdrop, weight);
};

const captureFoundationError = (operation: () => unknown): RetikzFoundationError => {
  try {
    operation();
  } catch (error) {
    expect(error).toBeInstanceOf(RetikzFoundationError);
    return error as RetikzFoundationError;
  }

  throw new Error('Expected operation to throw RetikzFoundationError');
};

describe('parseStaticCssColor', () => {
  it.each([
    ['short hex', '#369', { r: 0x33 / 255, g: 0x66 / 255, b: 0x99 / 255, a: 1 }],
    ['named color', 'darkorange', { r: 1, g: 0x8c / 255, b: 0, a: 1 }],
    ['legacy rgb', 'rgb(51, 102, 153)', { r: 0.2, g: 0.4, b: 0.6, a: 1 }],
    ['legacy rgb with alpha', 'rgb(255, 0, 0, 0.5)', { r: 1, g: 0, b: 0, a: 0.5 }],
    ['legacy rgba without alpha', 'rgba(255, 0, 0)', { r: 1, g: 0, b: 0, a: 1 }],
    ['modern rgb with alpha', 'rgb(255 0 0 / 50%)', { r: 1, g: 0, b: 0, a: 0.5 }],
    ['modern rgba with alpha', 'rgba(255 0 0 / 50%)', { r: 1, g: 0, b: 0, a: 0.5 }],
    ['modern rgba without alpha', 'rgba(255 0 0)', { r: 1, g: 0, b: 0, a: 1 }],
    ['legacy hsl', 'hsla(120, 100%, 50%, 0.25)', { r: 0, g: 1, b: 0, a: 0.25 }],
    ['legacy hsl with alpha', 'hsl(120, 100%, 50%, 0.25)', { r: 0, g: 1, b: 0, a: 0.25 }],
    ['legacy hsla without alpha', 'hsla(120, 100%, 50%)', { r: 0, g: 1, b: 0, a: 1 }],
    ['modern hsl', 'hsl(240 100% 50%)', { r: 0, g: 0, b: 1, a: 1 }],
    ['modern hsla with alpha', 'hsla(240 100% 50% / 50%)', { r: 0, g: 0, b: 1, a: 0.5 }],
    ['oklch black', 'oklch(0% 0 0)', { r: 0, g: 0, b: 0, a: 1 }],
    ['oklch white with none hue', 'oklch(1 0 none / 50%)', { r: 1, g: 1, b: 1, a: 0.5 }],
    ['transparent', 'transparent', { r: 0, g: 0, b: 0, a: 0 }],
  ])('解析 %s，不依赖于宿主 CSS 环境', (_name, input, expected) => {
    expect(parseStaticCssColor(input)).toEqual(expected);
  });

  it('解析 oklch 彩色与百分比/角度语法并支持 compositeOpaqueColor', () => {
    const red = parseStaticCssColor('oklch(0.627955 0.257683 29.233885deg)');
    expect(red).not.toBeNull();
    expect(red!.r).toBeCloseTo(1, 3);
    expect(red!.g).toBeCloseTo(0, 3);
    expect(red!.b).toBeCloseTo(0, 3);
    expect(red!.a).toBe(1);

    const gray = parseStaticCssColor('oklch(60% 0% 0.5turn / 0.5)');
    expect(gray).not.toBeNull();
    expect(gray!.r).toBeCloseTo(gray!.g, 5);
    expect(gray!.g).toBeCloseTo(gray!.b, 5);
    expect(gray!.a).toBe(0.5);

    expect(compositeOpaqueColor('oklch(60% 0 0)', 'oklch(100% 0 0)', 0.5)).toMatch(/^#[0-9a-f]{6}$/);
    expect(parseStaticCssColor('oklch(60%, 0, 0)')).toBeNull();
    expect(parseStaticCssColor('rgb(255, 50%, 0)')).toBeNull();
    expect(parseStaticCssColor('rgb(255, none, 0)')).toBeNull();
    expect(parseStaticCssColor('hsl(0, 50, 50%)')).toBeNull();
  });

  it('支持 CSS Color 4 现代空格语法的混用单位、无单位 HSL 与 none 分量', () => {
    expect(parseStaticCssColor('rgb(255 50% 0)')).toEqual({ r: 1, g: 0.5, b: 0, a: 1 });
    expect(parseStaticCssColor('rgb(1 2% 3)')).toEqual({ r: 1 / 255, g: 0.02, b: 3 / 255, a: 1 });
    expect(parseStaticCssColor('rgb(none 255 none / 50%)')).toEqual({ r: 0, g: 1, b: 0, a: 0.5 });
    expect(parseStaticCssColor('rgb(255 0 0 / none)')).toEqual({ r: 1, g: 0, b: 0, a: 0 });

    const hsl = parseStaticCssColor('hsl(0 50 50%)');
    expect(hsl).not.toBeNull();
    expect(hsl!.r).toBeCloseTo(0.75, 5);
    expect(hsl!.g).toBeCloseTo(0.25, 5);
    expect(hsl!.b).toBeCloseTo(0.25, 5);
    expect(hsl!.a).toBe(1);

    const hslNone = parseStaticCssColor('hsl(none none 50 / none)');
    expect(hslNone).toEqual({ r: 0.5, g: 0.5, b: 0.5, a: 0 });
  });

  it.each([
    'currentColor',
    'var(--accent)',
    'CanvasText',
    'color(display-p3 1 0 0)',
    '',
    'rgb(255, 0, 0, )',
    'rgb(255, 0, 0, 0.5, 1)',
    'rgb(255, 0, 0 / 0.5)',
    'rgb(1. 0 0)',
    'hsl(0. 50.% 25%)',
    'blac\u212a',
  ])('对于动态或不支持的颜色 %s 返回 null', input => {
    expect(parseStaticCssColor(input)).toBeNull();
  });

  it.each(['hsl(0 100% 1%)', 'hsl(0 100% 2%)', 'hsl(0 100% 5%)', 'hsl(120 100% 99%)'])(
    '低/高亮度高饱和度 HSL %s 归一化通道保持在 [0, 1] 内',
    input => {
      const parsed = parseStaticCssColor(input);
      expect(parsed).not.toBeNull();
      expect(parsed!.r >= 0 && parsed!.r <= 1).toBe(true);
      expect(parsed!.g >= 0 && parsed!.g <= 1).toBe(true);
      expect(parsed!.b >= 0 && parsed!.b <= 1).toBe(true);
    },
  );

  it.each([
    'hsl(1e308turn 100% 50%)',
    'hsl(-1e308turn 100% 50%)',
    'hsl(1e308rad 100% 50%)',
    'hsl(-1e308rad 100% 50%)',
    'hsl(1e308grad 100% 50%)',
    'hsl(-120deg 100% 50% / 50%)',
  ])('极端或负 HSL 色相 %s 均输出有限通道并可合成合法六位十六进制颜色', input => {
    const parsed = parseStaticCssColor(input);
    expect(parsed).not.toBeNull();
    expect(Number.isFinite(parsed!.r) && parsed!.r >= 0 && parsed!.r <= 1).toBe(true);
    expect(Number.isFinite(parsed!.g) && parsed!.g >= 0 && parsed!.g <= 1).toBe(true);
    expect(Number.isFinite(parsed!.b) && parsed!.b >= 0 && parsed!.b <= 1).toBe(true);
    expect(Number.isFinite(parsed!.a) && parsed!.a >= 0 && parsed!.a <= 1).toBe(true);
    expect(compositeOpaqueColor(input, '#ffffff', 1)).toMatch(/^#[0-9a-f]{6}$/);
  });
});

describe('compositeOpaqueColor', () => {
  it('在不透明的浅色和深色背景上预合成标准化前景权重', () => {
    expect(compositeOpaqueColor('#336699', '#ffffff', 0.6)).toBe('#85a3c2');
    expect(compositeOpaqueColor('#336699', '#000000', 0.4)).toBe('#14293d');
    expect(compositeOpaqueColor('#336699', '#ffffff', 0)).toBe('#ffffff');
    expect(compositeOpaqueColor('#336699', '#000000', 1)).toBe('#336699');
  });

  it('在产生不透明颜色之前将前景 alpha 乘以权重，并保持半整数边界舍入一致', () => {
    expect(compositeOpaqueColor('rgb(255 0 0 / 50%)', '#ffffff', 0.4)).toBe('#ffcccc');
    expect(compositeOpaqueColor('hsl(120 100% 50%)', '#000000', 0.5)).toBe('#008000');
    expect(compositeOpaqueColor('#010000', '#200000', 0.5)).toBe('#110000');
    expect(compositeOpaqueColor('#000', '#fff', 0.9)).toBe('#1a1a1a');
    expect(compositeOpaqueColor('hsl(0 100% 5%)', '#fff', 1)).toBe('#1a0000');
  });

  it.each([
    ['foreground', 'currentColor', '#ffffff', 0.4, 'currentColor'],
    ['backdrop', '#336699', 'var(--surface)', 0.4, 'var(--surface)'],
    ['backdrop', '#336699', 'rgb(255 255 255 / 50%)', 0.4, 'rgb(255 255 255 / 50%)'],
    ['weight', '#336699', '#ffffff', -0.1, -0.1],
    ['weight', '#336699', '#ffffff', 1.1, 1.1],
    ['weight', '#336699', '#ffffff', Number.NaN, Number.NaN],
  ] as const)('报告原始无效的 %s 输入', (input, foreground, backdrop, weight, value) => {
    const error = captureFoundationError(() => compositeOpaqueColor(foreground, backdrop, weight));

    expect(error.code).toBe(RetikzFoundationErrorCode.Color);
    expect(error.details).toEqual({ input, value });
  });
});
