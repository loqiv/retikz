import {
  interpolateBlues,
  interpolateBrBG,
  interpolateCividis,
  interpolateGreens,
  interpolateGreys,
  interpolateInferno,
  interpolateMagma,
  interpolateOranges,
  interpolatePiYG,
  interpolatePlasma,
  interpolatePRGn,
  interpolatePuOr,
  interpolatePurples,
  interpolateRdBu,
  interpolateRdGy,
  interpolateRdYlBu,
  interpolateRdYlGn,
  interpolateReds,
  interpolateSpectral,
  interpolateTurbo,
  interpolateViridis,
  schemeCategory10,
} from 'd3-scale-chromatic';

import { BuiltinPlotColorScheme } from '../../schemas';

/** 内置配色方案名集合；用于内置 resolver 与自定义 resolver 分流 */
export const BUILTIN_COLOR_SCHEMES: ReadonlySet<string> = new Set<string>(Object.values(BuiltinPlotColorScheme));

/**
 * 默认 Plot 分类调色板：来自 d3-scale-chromatic schemeCategory10
 *
 * @todo 默认分类调色板对齐Kernel主题: 较后版本协作 Kernel 主题系统，将 Plot 默认分类调色板（当前为 d3-scale-chromatic schemeCategory10）与 Kernel 主题体系一起调整统一。
 */
export const DEFAULT_PLOT_COLORS: ReadonlyArray<string> = Object.freeze([...schemeCategory10]);

/** 内置配色方案名到 `d3-scale-chromatic` 插值函数的只读映射表 */
export const INTERPOLATOR_BY_COLOR_SCHEME: Readonly<Record<BuiltinPlotColorScheme, (t: number) => string>> =
  Object.freeze({
    [BuiltinPlotColorScheme.Blues]: interpolateBlues,
    [BuiltinPlotColorScheme.Greens]: interpolateGreens,
    [BuiltinPlotColorScheme.Greys]: interpolateGreys,
    [BuiltinPlotColorScheme.Oranges]: interpolateOranges,
    [BuiltinPlotColorScheme.Purples]: interpolatePurples,
    [BuiltinPlotColorScheme.Reds]: interpolateReds,
    [BuiltinPlotColorScheme.Viridis]: interpolateViridis,
    [BuiltinPlotColorScheme.Magma]: interpolateMagma,
    [BuiltinPlotColorScheme.Inferno]: interpolateInferno,
    [BuiltinPlotColorScheme.Plasma]: interpolatePlasma,
    [BuiltinPlotColorScheme.Cividis]: interpolateCividis,
    [BuiltinPlotColorScheme.Turbo]: interpolateTurbo,
    [BuiltinPlotColorScheme.BrBG]: interpolateBrBG,
    [BuiltinPlotColorScheme.PRGn]: interpolatePRGn,
    [BuiltinPlotColorScheme.PiYG]: interpolatePiYG,
    [BuiltinPlotColorScheme.PuOr]: interpolatePuOr,
    [BuiltinPlotColorScheme.RdBu]: interpolateRdBu,
    [BuiltinPlotColorScheme.RdGy]: interpolateRdGy,
    [BuiltinPlotColorScheme.RdYlBu]: interpolateRdYlBu,
    [BuiltinPlotColorScheme.RdYlGn]: interpolateRdYlGn,
    [BuiltinPlotColorScheme.Spectral]: interpolateSpectral,
  });
