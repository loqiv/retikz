import { CssColorSchema, PaintValueSchema, ShapeValueSchema } from '@retikz/core';
import { array, literal, strictObject, union } from 'zod';
import type { infer as ZodInfer } from 'zod';

import {
  AxisGridComponentSchema,
  AxisTickLabelsSchema,
  AxisTickMarkSchema,
  AxisTitleSchema,
  GuideLineStyleSchema,
  GuideTextStyleSchema,
  LegendGuideStyleSchema,
} from '../guide';
import { ColorSchemeNameSchema } from '../scale';

const PlotAxisTicksDefaultsSchema = strictObject({
  mark: AxisTickMarkSchema.optional().describe('Axis tick mark visual default'),
}).describe(
  'Plot Source defaults for axis tick marks. Tick source and density are guide semantics and are not accepted here',
);

const PlotAxisTickLabelsDefaultsSchema = union([literal(false), AxisTickLabelsSchema.omit({ format: true })]).describe(
  'Plot Source defaults for axis tick labels. Tick label format is guide semantics and is not accepted here',
);

const PlotAxisTitleDefaultsSchema = union([
  literal(false),
  AxisTitleSchema.omit({ text: true, placement: true, shift: true }),
]).describe('Plot Source defaults for axis title visibility and visual style. Title text stays on the axis guide root');

const PlotAxisGridDefaultsSchema = strictObject({
  ...GuideLineStyleSchema.shape,
  includeDomain: AxisGridComponentSchema.options[0].shape.includeDomain,
}).describe('Plot Source defaults for major axis grid visibility, line style, and domain endpoint inclusion');

/** Plot 有序颜色调色板 */
export const PlotColorPaletteSchema = array(CssColorSchema).min(1).describe('Non-empty ordered Plot color palette');

/** Plot 有序形状调色板 */
export const PlotShapePaletteSchema = array(ShapeValueSchema).min(1).describe('Non-empty ordered Plot shape palette');

/** Plot 坐标轴默认视觉配置 */
export const PlotAxisDefaultsSchema = strictObject({
  line: union([literal(false), GuideLineStyleSchema])
    .optional()
    .describe('Default style for existing axis baselines; false hides them by default'),
  ticks: PlotAxisTicksDefaultsSchema.optional().describe('Default visual style for existing axis tick marks'),
  tickLabels: PlotAxisTickLabelsDefaultsSchema.optional().describe(
    'Default visual style for existing axis tick labels',
  ),
  title: PlotAxisTitleDefaultsSchema.optional().describe(
    'Default visibility and visual style for existing axis titles',
  ),
  grid: union([literal(false), PlotAxisGridDefaultsSchema])
    .optional()
    .describe('Default visibility and visual style for existing axis grids'),
}).describe('Sparse Plot Source defaults for existing Axis visuals');

/** Plot 调色板默认配置 */
export const PlotPaletteDefaultsSchema = strictObject({
  categorical: PlotColorPaletteSchema.optional().describe(
    'Default discrete color palette for categorical color scales; unencoded marks use its first entry',
  ),
  sequential: ColorSchemeNameSchema.optional().describe('Default sequential color scheme name'),
  diverging: ColorSchemeNameSchema.optional().describe('Default diverging color scheme name'),
  shape: PlotShapePaletteSchema.optional().describe('Default categorical shape palette'),
}).describe('Sparse Plot Source palette defaults');

/** Plot 绘图区边框样式 */
export const PlotAreaBorderSchema = GuideLineStyleSchema.pick({
  stroke: true,
  strokeWidth: true,
  opacity: true,
}).describe('Plot area border line style');

/** Plot 绘图区默认视觉配置 */
export const PlotAreaDefaultsSchema = strictObject({
  fill: PaintValueSchema.optional().describe('Plot area background fill'),
  border: union([literal(false), PlotAreaBorderSchema])
    .optional()
    .describe('Plot area outline; false disables an inherited border'),
}).describe('Sparse Plot Source defaults for the plot area');

/** Plot 引导文本默认排版配置 */
export const PlotTypographyDefaultsSchema = strictObject({
  ...GuideTextStyleSchema.shape,
  textColor: CssColorSchema.optional().describe('Global guide foreground master color'),
}).describe('Sparse Plot Source defaults for guide typography');

/** Plot 视觉默认配置 */
export const PlotDefaultsSchema = strictObject({
  plotArea: PlotAreaDefaultsSchema.optional().describe('Plot area visual defaults'),
  typography: PlotTypographyDefaultsSchema.optional().describe('Global guide typography defaults'),
  axis: PlotAxisDefaultsSchema.optional().describe('Axis visual defaults for existing axes'),
  legend: LegendGuideStyleSchema.optional().describe('Legend visual defaults for existing legends'),
  palette: PlotPaletteDefaultsSchema.optional().describe('Color and shape palette defaults'),
}).describe('Sparse Plot Source defaults for existing Plot visuals');

/** Plot 绘图区视觉默认配置 */
export type IRPlotAreaDefaults = ZodInfer<typeof PlotAreaDefaultsSchema>;

/** Plot 坐标轴视觉默认配置 */
export type IRPlotAxisDefaults = ZodInfer<typeof PlotAxisDefaultsSchema>;

/** Plot 调色板视觉默认配置 */
export type IRPlotPaletteDefaults = ZodInfer<typeof PlotPaletteDefaultsSchema>;

/** Plot 引导元素全局排版视觉默认配置 */
export type IRPlotTypographyDefaults = ZodInfer<typeof PlotTypographyDefaultsSchema>;

/** Plot 数据着色使用的有序 CSS 颜色调色板 */
export type IRPlotColorPalette = ZodInfer<typeof PlotColorPaletteSchema>;

/** Plot 形状分类通道使用的有序形状调色板 */
export type IRPlotShapePalette = ZodInfer<typeof PlotShapePaletteSchema>;

/** Plot 稀疏视觉默认配置 */
export type IRPlotDefaults = ZodInfer<typeof PlotDefaultsSchema>;
