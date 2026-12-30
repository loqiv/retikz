import type { CssColorValue, IRShapeValue } from '@retikz/core';
import type { NonEmptyReadonlyArray } from '@retikz/foundation';

import type {
  IRPlotAreaDefaults,
  IRPlotAxisDefaults,
  IRPlotAxisRules,
  IRPlotDefaults,
  IRPlotPaletteDefaults,
  IRPlotTypographyDefaults,
} from '../../schemas';
import { BuiltinPlotColorScheme, LegendSymbolFit, PlotShapePaletteSchema } from '../../schemas';

/** shape 分类通道的默认八项有序调色板 */
export const PLOT_SHAPE_PALETTE: ReadonlyArray<IRShapeValue> = Object.freeze(
  PlotShapePaletteSchema.parse([
    'circle',
    'rectangle',
    'diamond',
    { type: 'polygon', params: { sides: 4, rotate: 45 } },
    { type: 'polygon', params: { sides: 3, rotate: -90 } },
    { type: 'polygon', params: { sides: 3, rotate: 90 } },
    { type: 'polygon', params: { sides: 5, rotate: -90 } },
    { type: 'polygon', params: { sides: 6, rotate: 0 } },
  ]).map(shape =>
    typeof shape === 'string' ? shape : Object.freeze({ ...shape, params: Object.freeze({ ...shape.params }) }),
  ),
);

const getNeutralAxisDefaults = (): IRPlotAxisDefaults => ({
  line: { stroke: 'currentColor', strokeWidth: 1, opacity: 1 },
  ticks: {
    mark: {
      kind: 'line',
      length: 6,
      line: { stroke: 'currentColor' },
    },
  },
  tickLabels: {
    gap: 4,
    font: { size: 12 },
    textColor: 'currentColor',
  },
  title: {
    padding: 12,
    font: { size: 12, weight: 600 },
    textColor: 'currentColor',
  },
  grid: false,
});

/** 返回中性默认基线的坐标轴维度规则列表 */
export const getNeutralAxisRules = (): IRPlotAxisRules => [
  {
    select: { dimension: ['x', 'y'] },
    axis: {
      grid: {
        stroke: 'currentColor',
        strokeWidth: 1,
        opacity: 0.15,
        includeDomain: true,
      },
    },
  },
];

/** 返回中性图例视觉默认配置 */
export const getNeutralLegendDefaults = (): NonNullable<IRPlotDefaults['legend']> => ({
  title: {
    font: { size: 12, weight: 600 },
    textColor: 'currentColor',
  },
  label: {
    font: { size: 12 },
    textColor: 'currentColor',
  },
  swatchSize: 14,
  sampleGap: 6,
  gap: 6,
  titleGap: 6,
  rampLength: 100,
  rampThickness: 12,
  symbolSize: 14,
  symbolScale: 1,
  symbolFit: LegendSymbolFit.Fit,
});

const getNeutralPaletteDefaults = (categorical: NonEmptyReadonlyArray<CssColorValue>): IRPlotPaletteDefaults => ({
  categorical: [...categorical],
  sequential: BuiltinPlotColorScheme.Viridis,
  diverging: BuiltinPlotColorScheme.RdBu,
  shape: [...PLOT_SHAPE_PALETTE],
});

const getNeutralPlotAreaDefaults = (): IRPlotAreaDefaults => ({ fill: 'none' });

/** 返回中性全局排版视觉默认配置 */
export const getNeutralTypographyDefaults = (): IRPlotTypographyDefaults => ({
  font: { family: 'sans-serif', size: 12 },
  textColor: 'currentColor',
});

/** 构造中性 Plot 视觉默认值基线 */
export const buildNeutralPlotDefaults = (categorical: NonEmptyReadonlyArray<CssColorValue>): IRPlotDefaults => ({
  plotArea: getNeutralPlotAreaDefaults(),
  typography: getNeutralTypographyDefaults(),
  axis: getNeutralAxisDefaults(),
  legend: getNeutralLegendDefaults(),
  palette: getNeutralPaletteDefaults(categorical),
});
