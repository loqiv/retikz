import type { NonEmptyReadonlyArray } from '@retikz/foundation';

import {
  BlendMode,
  BuiltinArrowShape,
  BuiltinShape,
  NodeLabelPlacement,
  NodeLabelPosition,
  NodeTextAlign,
  PathFillRule,
  PathLabelPosition,
  PathLineCap,
  PathLineJoin,
  PathPositionMode,
} from '../../schemas';
import type { IRStyleDefaults, IRThemeTokens } from '../../schemas';
import type { PlainCssColorValue } from '../../shared';
import { ThemeMode } from '../../shared';

/** 前八项优先保证类别区分，后八项补充剩余色相空间 */
const categoricalHues = [210, 30, 150, 330, 190, 10, 50, 270, 100, 240, 300, 350, 75, 125, 170, 225] as const;

type CategoricalTone = Readonly<{
  saturation: number;
  lightness: number;
}>;

const buildCategoricalTones = (
  values: ReadonlyArray<readonly [saturation: number, lightness: number]>,
): ReadonlyArray<CategoricalTone> => values.map(([saturation, lightness]) => ({ saturation, lightness }));

const deepFreezeOwned = <TValue>(value: TValue): TValue => {
  if (value === null || typeof value !== 'object') return value;
  for (const entry of Object.values(value as Record<string, unknown>)) {
    deepFreezeOwned(entry);
  }
  return Object.freeze(value);
};

/** 默认 baseline 按公共 Hue 索引维护独立色调，并为明暗模式分别适配 */
const categoricalTones: Readonly<Record<ThemeMode, ReadonlyArray<CategoricalTone>>> = {
  [ThemeMode.Light]: buildCategoricalTones([
    [38, 48],
    [78, 55],
    [36, 48],
    [44, 59],
    [36, 53],
    [58, 55],
    [72, 53],
    [38, 56],
    [38, 46],
    [40, 53],
    [38, 58],
    [62, 62],
    [50, 52],
    [38, 45],
    [34, 55],
    [40, 49],
  ]),
  [ThemeMode.Dark]: buildCategoricalTones([
    [50, 60],
    [80, 60],
    [50, 55],
    [62, 64],
    [48, 58],
    [70, 60],
    [80, 58],
    [50, 64],
    [52, 56],
    [50, 62],
    [52, 64],
    [70, 65],
    [60, 57],
    [50, 55],
    [48, 59],
    [50, 61],
  ]),
};

const buildCategoricalPalette = (mode: ThemeMode): NonEmptyReadonlyArray<PlainCssColorValue> => {
  const toneVector = categoricalTones[mode];
  const formatColor = (hue: number, index: number): PlainCssColorValue => {
    const tone = toneVector[index];
    return `hsl(${hue}, ${tone.saturation}%, ${tone.lightness}%)`;
  };
  return [
    formatColor(categoricalHues[0], 0),
    ...categoricalHues.slice(1).map((hue, index) => formatColor(hue, index + 1)),
  ];
};

/** 胶囊圆角档位 `$radius.full` 对应的固定上限值 */
export const FULL_CORNER_RADIUS = 9999;

/** 方向定位缺省距离基线（与 `BUILTIN_DEFAULTS.position.distance` 同源） */
export const DEFAULT_POSITION_DISTANCE = 24;

/** Core 内置浅色主题 Token 基线（对应 CSS `:root` 基准层） */
export const BUILTIN_LIGHT_TOKENS: IRThemeTokens = {
  color: {
    foreground: {
      primary: '#09090b',
      secondary: '#52525b',
      muted: '#a1a1aa',
      subtle: '#e4e4e7',
    },
    background: {
      base: '#ffffff',
      surface: '#ffffff',
      subtle: '#f4f4f5',
    },
    emphasis: {
      primary: '#2563eb',
      secondary: '#0891b2',
      accent: '#f59e0b',
    },
    status: {
      success: 'hsl(145, 45%, 42%)',
      warning: 'hsl(48, 75%, 42%)',
      error: 'hsl(0, 60%, 53%)',
    },
  },
  palette: {
    categorical: [...buildCategoricalPalette(ThemeMode.Light)],
    sequential: ['#eff6ff', '#bfdbfe', '#60a5fa', '#2563eb', '#1e3a8a'],
    diverging: ['#b91c1c', '#f87171', '#f4f4f5', '#60a5fa', '#1d4ed8'],
  },
  font: {
    sans: 'system-ui, -apple-system, sans-serif',
    serif: 'Georgia, Cambria, "Times New Roman", serif',
    mono: 'ui-monospace, SFMono-Regular, Menlo, monospace',
    size: 16,
    lineHeight: 1.2,
  },
  spacing: 4,
  radius: 6,
  stroke: 1,
  shadow: {
    sm: { offsetX: 0, offsetY: 1, blur: 2, color: 'rgba(0,0,0,0.10)' },
    md: { offsetX: 0, offsetY: 3, blur: 6, color: 'rgba(0,0,0,0.12)' },
    lg: { offsetX: 0, offsetY: 8, blur: 15, color: 'rgba(0,0,0,0.12)' },
    xl: { offsetX: 0, offsetY: 12, blur: 25, color: 'rgba(0,0,0,0.12)' },
    '2xl': { offsetX: 0, offsetY: 20, blur: 40, color: 'rgba(0,0,0,0.18)' },
  },
};

/** Core 内置深色主题 Token 覆写层（对应 CSS `.dark` 覆写层） */
export const BUILTIN_DARK_TOKENS: IRThemeTokens = {
  color: {
    foreground: {
      primary: '#fafafa',
      secondary: '#a1a1aa',
      muted: '#52525b',
      subtle: '#27272a',
    },
    background: {
      base: '#09090b',
      surface: '#18181b',
      subtle: '#27272a',
    },
    emphasis: {
      primary: '#60a5fa',
      secondary: '#22d3ee',
      accent: '#fbbf24',
    },
    status: {
      success: 'hsl(145, 48%, 65%)',
      warning: 'hsl(50, 78%, 65%)',
      error: 'hsl(0, 65%, 70%)',
    },
  },
  palette: {
    categorical: [...buildCategoricalPalette(ThemeMode.Dark)],
    sequential: ['#172554', '#1d4ed8', '#3b82f6', '#93c5fd', '#eff6ff'],
    diverging: ['#fca5a5', '#ef4444', '#27272a', '#3b82f6', '#93c5fd'],
  },
  shadow: {
    sm: { offsetX: 0, offsetY: 1, blur: 2, color: 'rgba(0,0,0,0.32)' },
    md: { offsetX: 0, offsetY: 3, blur: 6, color: 'rgba(0,0,0,0.38)' },
    lg: { offsetX: 0, offsetY: 8, blur: 15, color: 'rgba(0,0,0,0.42)' },
    xl: { offsetX: 0, offsetY: 12, blur: 25, color: 'rgba(0,0,0,0.46)' },
    '2xl': { offsetX: 0, offsetY: 20, blur: 40, color: 'rgba(0,0,0,0.52)' },
  },
};

/** Core 内置图元默认样式基线（直接引用抽象 Token，随 `mode` 自动响应明暗主题） */
export const BUILTIN_DEFAULTS: IRStyleDefaults = deepFreezeOwned({
  style: {
    opacity: 1,
    lineCap: PathLineCap.Butt,
    lineJoin: PathLineJoin.Miter,
    blendMode: BlendMode.Normal,
    dashOffset: 0,
  },
  position: {
    distance: DEFAULT_POSITION_DISTANCE,
  },
  node: {
    shape: { type: BuiltinShape.Rectangle, params: { cornerRadius: '$radius.md' } },
    style: {
      fill: 'transparent',
      stroke: '$color.foreground.primary',
      strokeWidth: '$stroke.normal',
      textColor: '$color.foreground.primary',
      font: { family: '$font.sans' },
    },
    layout: {
      padding: { x: '$spacing.lg', y: '$spacing.md' },
      margin: 0,
      textAlign: NodeTextAlign.Middle,
      textWrap: 'wrap',
    },
    label: {
      position: NodeLabelPosition.Top,
      placement: NodeLabelPlacement.Outside,
      align: NodeTextAlign.Middle,
      rotate: 'none',
      keepUpright: false,
      distance: '$spacing.lg',
    },
  },
  path: {
    style: {
      color: '$color.foreground.primary',
      strokeWidth: '$stroke.normal',
      fillRule: PathFillRule.NonZero,
    },
    label: {
      position: PathLabelPosition.Midway,
      positionMode: PathPositionMode.Step,
      distance: '$spacing.sm',
      gap: '$spacing.sm',
      keepUpright: true,
      font: { family: '$font.sans' },
    },
    arrow: {
      shape: BuiltinArrowShape.Stealth,
      scale: 1,
    },
    mark: {
      shape: BuiltinArrowShape.Stealth,
      scale: 1,
      positionMode: PathPositionMode.Length,
    },
  },
});
