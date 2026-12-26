import { DataRegressionMethodSchema, SmoothParamsSchema } from '@retikz/data';
import { NonBlankStringSchema } from '@retikz/foundation';
import { PathCurve, PathPropertiesSchema, PointAutoPaddingSchema } from '@retikz/plot';
import type { infer as ZodInfer } from 'zod';
import { array, boolean, literal, strictObject } from 'zod';

import { ChartType } from '../../_chart';
import { ChartRecipeGuidesSchema, createChartSourceSchema } from '../../_chart/schemas';
import { PointPositionDomainPaddingSchema, ChartPointPropertiesSchema } from '../_shared';
import { PointChartType } from '../constants';
import { RegressionChartEncodingsSchema } from './encoding-schema';

/** 回归图观测点视觉属性 */
export const RegressionPointPropertiesSchema = ChartPointPropertiesSchema.describe(
  'Regression observation Point constant properties',
);

/** 回归图趋势线曲线类型 */
export const RegressionTrendCurveSchema = PathPropertiesSchema.shape.curve.unwrap().default(PathCurve.CatmullRom);

/** 回归图趋势线视觉属性 */
export const RegressionTrendPropertiesSchema = PathPropertiesSchema.pick({
  stroke: true,
  strokeWidth: true,
  opacity: true,
  lineCap: true,
  lineJoin: true,
  zIndex: true,
  dashPattern: true,
  dashOffset: true,
  shadow: true,
  blendMode: true,
})
  .extend({
    curve: RegressionTrendCurveSchema.unwrap().optional().describe('Trend connection curve; default catmullRom'),
  })
  .describe('Regression trend Path constant properties');

/** 回归图趋势采样区间配置 */
const RegressionExtentSchema = SmoothParamsSchema.shape.extent.refine(
  extent => extent === undefined || extent[0] < extent[1],
  { error: 'regression extent lower bound must be less than upper bound' },
);

/** 回归图额外拟合趋势配置 */
export const RegressionExtraMethodSchema = strictObject({
  method: DataRegressionMethodSchema,
  sampleCount: SmoothParamsSchema.shape.sampleCount,
  extent: RegressionExtentSchema,
  trend: RegressionTrendPropertiesSchema.optional(),
}).describe('Additional regression fit sharing observations with inherited sampling and trend properties');

const RegressionPropertiesBaseSchema = strictObject({
  autoPadding: PointAutoPaddingSchema.optional(),
  method: SmoothParamsSchema.shape.method,
  sampleCount: SmoothParamsSchema.shape.sampleCount,
  extent: RegressionExtentSchema,
  point: RegressionPointPropertiesSchema.optional(),
  trend: RegressionTrendPropertiesSchema.optional(),
  extraMethods: array(RegressionExtraMethodSchema)
    .optional()
    .describe('Ordered additional fits; replaces inherited entries, with an empty array clearing them'),
});

/** 回归图配方拟合与视觉属性 */
export const RegressionChartPropertiesSchema = RegressionPropertiesBaseSchema.extend({
  domainPadding: PointPositionDomainPaddingSchema.optional(),
}).describe('Regression Chart fitting and constant appearance properties');

/** 回归图图元位置字段覆盖配置 */
export const RegressionMarkEncodingsSchema = strictObject({
  x: NonBlankStringSchema.optional(),
  y: NonBlankStringSchema.optional(),
}).describe('Regression authored mark direct position overrides');

/** 回归图作者侧图元配置 */
export const RegressionChartMarkSchema = strictObject({
  kind: literal(PointChartType.Regression),
  override: boolean().optional().describe('Whether to replace the built-in Regression semantic group'),
  /**
   * 是否绘制当前图元的原始观测点，同时保留全部拟合趋势线
   * @default false
   */
  showPoints: boolean()
    .default(false)
    .optional()
    .describe('Show observation points for this mark alongside all fitted trends'),
  encodings: RegressionMarkEncodingsSchema.optional(),
  properties: RegressionPropertiesBaseSchema.optional().describe(
    'Regression authored mark fitting and constant appearance properties',
  ),
}).describe('Regression Chart mark payload');

/** 回归图配方配置 */
export const RegressionChartRecipeSchema = strictObject({
  chartType: literal(PointChartType.Regression).describe('Globally unique Regression recipe key'),
  encodings: RegressionChartEncodingsSchema,
  properties: RegressionChartPropertiesSchema.optional(),
  guides: ChartRecipeGuidesSchema.optional(),
  marks: array(RegressionChartMarkSchema).optional(),
}).describe('Regression Chart recipe payload');

/** 回归图配置 */
export const RegressionChartSchema = createChartSourceSchema(ChartType.Point, RegressionChartRecipeSchema).describe(
  'Regression Chart Source IR',
);

/** 回归图完整 Source IR 类型 */
export type IRRegressionChart = ZodInfer<typeof RegressionChartSchema>;

/** 回归图配方载荷 IR 类型 */
export type IRRegressionChartRecipe = ZodInfer<typeof RegressionChartRecipeSchema>;

/** 回归图精确字段映射 IR 类型 */
export type IRRegressionChartEncodings = ZodInfer<typeof RegressionChartEncodingsSchema>;

/** 回归图拟合与外观属性 IR 类型 */
export type IRRegressionChartProperties = ZodInfer<typeof RegressionChartPropertiesSchema>;

/** 回归图原始观测点常量属性 IR 类型 */
export type IRRegressionPointProperties = ZodInfer<typeof RegressionPointPropertiesSchema>;

/** 回归图趋势线常量属性 IR 类型 */
export type IRRegressionTrendProperties = ZodInfer<typeof RegressionTrendPropertiesSchema>;

/** 回归图作者侧图元 IR 类型 */
export type IRRegressionMark = ZodInfer<typeof RegressionChartMarkSchema>;

/** 回归图额外拟合趋势配置 IR 类型 */
export type IRRegressionExtraMethod = ZodInfer<typeof RegressionExtraMethodSchema>;
