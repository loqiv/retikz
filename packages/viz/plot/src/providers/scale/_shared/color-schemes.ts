import type { NumericRange } from '@retikz/math';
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

/** 内置配色方案名到 `d3-scale-chromatic` 插值函数的只读映射表 */
export const INTERPOLATOR_BY_COLOR_SCHEME: Readonly<Record<BuiltinPlotColorScheme, (t: number) => string>> =
  Object.freeze({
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
  });
