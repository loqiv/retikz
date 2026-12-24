import type { NumericRange } from '@retikz/math';
import { clamp } from '@retikz/math';
import {
  interpolateBlues as d3InterpolateBlues,
  interpolateBrBG as d3InterpolateBrBG,
  interpolateCividis as d3InterpolateCividis,
  interpolateGreens as d3InterpolateGreens,
  interpolateGreys as d3InterpolateGreys,
  interpolateInferno as d3InterpolateInferno,
  interpolateMagma as d3InterpolateMagma,
  interpolateOranges as d3InterpolateOranges,
  interpolatePiYG as d3InterpolatePiYG,
  interpolatePlasma as d3InterpolatePlasma,
  interpolatePRGn as d3InterpolatePRGn,
  interpolatePuOr as d3InterpolatePuOr,
  interpolatePurples as d3InterpolatePurples,
  interpolateRdBu as d3InterpolateRdBu,
  interpolateRdGy as d3InterpolateRdGy,
  interpolateRdYlBu as d3InterpolateRdYlBu,
  interpolateRdYlGn as d3InterpolateRdYlGn,
  interpolateReds as d3InterpolateReds,
  interpolateSpectral as d3InterpolateSpectral,
  interpolateTurbo as d3InterpolateTurbo,
  interpolateViridis as d3InterpolateViridis,
  schemeCategory10 as d3SchemeCategory10,
} from 'd3-scale-chromatic';

import { RetikzPlotError } from '../../../error';
import { BuiltinPlotColorScheme } from '../../../schemas';

/** 内置配色方案名集合；用于内置 resolver 与自定义 resolver 分流 */
export const BUILTIN_COLOR_SCHEMES: ReadonlySet<string> = new Set<string>(Object.values(BuiltinPlotColorScheme));

/** 默认 Plot 分类调色板：来自 d3-scale-chromatic schemeCategory10 */
export const DEFAULT_PLOT_COLORS: ReadonlyArray<string> = Object.freeze([...d3SchemeCategory10]);

/** 计算数值数组的 `[min, max]` 范围；空数组或无有效数值时回退为 `[0, 1]` */
export const calculateSafeExtent = (values: Array<number>): NumericRange => {
  let lo = Infinity;
  let hi = -Infinity;
  for (const value of values) {
    if (!Number.isFinite(value)) continue;
    if (value < lo) lo = value;
    if (value > hi) hi = value;
  }
  return lo <= hi ? [lo, hi] : [0, 1];
};

/** 按配色方案名查找归一化位置（`0` 到 `1`）到颜色字符串的插值函数 */
export type ColorSchemeResolver = (name: string) => (t: number) => string;

/** 内置配色方案名到 `d3-scale-chromatic` 插值函数的映射表 */
const INTERPOLATOR_BY_COLOR_SCHEME: Readonly<Record<BuiltinPlotColorScheme, (t: number) => string>> = {
  [BuiltinPlotColorScheme.Blues]: d3InterpolateBlues,
  [BuiltinPlotColorScheme.Greens]: d3InterpolateGreens,
  [BuiltinPlotColorScheme.Greys]: d3InterpolateGreys,
  [BuiltinPlotColorScheme.Oranges]: d3InterpolateOranges,
  [BuiltinPlotColorScheme.Purples]: d3InterpolatePurples,
  [BuiltinPlotColorScheme.Reds]: d3InterpolateReds,
  [BuiltinPlotColorScheme.Viridis]: d3InterpolateViridis,
  [BuiltinPlotColorScheme.Magma]: d3InterpolateMagma,
  [BuiltinPlotColorScheme.Inferno]: d3InterpolateInferno,
  [BuiltinPlotColorScheme.Plasma]: d3InterpolatePlasma,
  [BuiltinPlotColorScheme.Cividis]: d3InterpolateCividis,
  [BuiltinPlotColorScheme.Turbo]: d3InterpolateTurbo,
  [BuiltinPlotColorScheme.BrBG]: d3InterpolateBrBG,
  [BuiltinPlotColorScheme.PRGn]: d3InterpolatePRGn,
  [BuiltinPlotColorScheme.PiYG]: d3InterpolatePiYG,
  [BuiltinPlotColorScheme.PuOr]: d3InterpolatePuOr,
  [BuiltinPlotColorScheme.RdBu]: d3InterpolateRdBu,
  [BuiltinPlotColorScheme.RdGy]: d3InterpolateRdGy,
  [BuiltinPlotColorScheme.RdYlBu]: d3InterpolateRdYlBu,
  [BuiltinPlotColorScheme.RdYlGn]: d3InterpolateRdYlGn,
  [BuiltinPlotColorScheme.Spectral]: d3InterpolateSpectral,
};

/** 按名称获取内置配色方案插值器；未命中内置方案集合时抛出 `RetikzPlotError` */
export const requireBuiltinColorSchemeInterpolator: ColorSchemeResolver = name => {
  if (!BUILTIN_COLOR_SCHEMES.has(name)) {
    throw new RetikzPlotError(`plot: unknown color scheme "${name}"; register it via options.colorSchemes`);
  }

  return INTERPOLATOR_BY_COLOR_SCHEME[name as BuiltinPlotColorScheme];
};

/** 创建优先查找内置配色方案、再查找自定义配色表的解析器；未命中时抛出 `RetikzPlotError` */
export const createColorSchemeResolver =
  (custom?: Record<string, (t: number) => string>): ColorSchemeResolver =>
  name => {
    if (BUILTIN_COLOR_SCHEMES.has(name)) return INTERPOLATOR_BY_COLOR_SCHEME[name as BuiltinPlotColorScheme];

    const customInterpolator = custom?.[name];
    if (customInterpolator !== undefined) return customInterpolator;

    throw new RetikzPlotError(`plot: unknown color scheme "${name}"; register it via options.colorSchemes`);
  };

/** 将不透明 `rgb(...)` / `rgba(...)` 颜色字符串转换为 6 位十六进制颜色，其余格式原样返回 */
export const formatHexColor = (color: string): string => {
  const match =
    /^rgba?\(\s*([+-]?(?:\d+\.?\d*|\.\d+))\s*,\s*([+-]?(?:\d+\.?\d*|\.\d+))\s*,\s*([+-]?(?:\d+\.?\d*|\.\d+))(?:\s*,\s*([+-]?(?:\d+\.?\d*|\.\d+)))?\s*\)$/.exec(
      color.trim(),
    );
  if (!match) return color;
  const alpha = match.at(4);
  if (alpha !== undefined && Number(alpha) < 1) return color;

  const channel = (text: string): string =>
    clamp(Math.round(Number(text)), 0, 255)
      .toString(16)
      .padStart(2, '0');

  return `#${channel(match[1])}${channel(match[2])}${channel(match[3])}`;
};

/** 离散化色阶缺省配色方案（感知均匀、色盲友好） */
const DEFAULT_DISCRETE_SCHEME = BuiltinPlotColorScheme.Viridis;

/** 从命名配色方案在 `[0, 1]` 区间等距采样离散十六进制颜色（`count <= 1` 取中点 `0.5`，未注册方案名抛 `RetikzPlotError`） */
export const sampleSchemeColors = (
  scheme: string | undefined,
  count: number,
  resolveScheme: ColorSchemeResolver = requireBuiltinColorSchemeInterpolator,
): Array<string> => {
  const interpolator = resolveScheme(scheme ?? DEFAULT_DISCRETE_SCHEME);
  if (count <= 1) return [formatHexColor(interpolator(0.5))];
  return Array.from({ length: count }, (_unused, index) => formatHexColor(interpolator(index / (count - 1))));
};
