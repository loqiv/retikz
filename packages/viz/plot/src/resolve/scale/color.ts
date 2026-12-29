import { clamp } from '@retikz/math';

import { RetikzPlotError } from '../../error';
import { INTERPOLATOR_BY_COLOR_SCHEME } from '../../providers';
import { BuiltinPlotColorScheme } from '../../schemas';

/** 按配色方案名查找归一化位置（`0` 到 `1`）到颜色字符串的插值函数 */
export type ColorSchemeResolver = (name: string) => (t: number) => string;

/** 按名称获取内置配色方案插值器；未命中内置方案映射表时抛出 `RetikzPlotError` */
export const requireBuiltinColorSchemeInterpolator: ColorSchemeResolver = name => {
  if (!Object.hasOwn(INTERPOLATOR_BY_COLOR_SCHEME, name)) {
    throw new RetikzPlotError(`plot: unknown color scheme "${name}"; register it via options.colorSchemes`);
  }

  return INTERPOLATOR_BY_COLOR_SCHEME[name as BuiltinPlotColorScheme];
};

/** 创建优先查找内置配色方案、再查找自定义配色表的解析器；未命中时抛出 `RetikzPlotError` */
export const createColorSchemeResolver =
  (custom?: Record<string, (t: number) => string>): ColorSchemeResolver =>
  name => {
    if (Object.hasOwn(INTERPOLATOR_BY_COLOR_SCHEME, name)) {
      return INTERPOLATOR_BY_COLOR_SCHEME[name as BuiltinPlotColorScheme];
    }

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
