import { BoxSpacingSchema } from '@retikz/core';
import { NonBlankStringSchema, NonNegativeNumberSchema } from '@retikz/foundation';
import { PointPropertiesSchema, PlotDomainPaddingKind, PointAutoPaddingSchema } from '@retikz/plot';
import type { infer as ZodInfer, ZodType } from 'zod';
import { boolean, discriminatedUnion, literal, strictObject, union } from 'zod';

const pointPositionDomainPaddingFields = Object.keys(BoxSpacingSchema.shape);

const PointPositionDomainPaddingRatioBoundSchema = NonNegativeNumberSchema.lt(1);

const PointPositionDomainPaddingRangeSchema = strictObject({
  kind: literal(PlotDomainPaddingKind.Range).optional().describe('Domain padding unit; omitted means range'),
  default: NonNegativeNumberSchema.optional(),
  x: NonNegativeNumberSchema.optional(),
  y: NonNegativeNumberSchema.optional(),
  left: NonNegativeNumberSchema.optional(),
  right: NonNegativeNumberSchema.optional(),
  top: NonNegativeNumberSchema.optional(),
  bottom: NonNegativeNumberSchema.optional(),
});

const PointPositionDomainPaddingRatioSchema = strictObject({
  kind: literal(PlotDomainPaddingKind.Ratio).describe('Domain padding measured as a source-domain-span ratio'),
  default: PointPositionDomainPaddingRatioBoundSchema.optional(),
  x: PointPositionDomainPaddingRatioBoundSchema.optional(),
  y: PointPositionDomainPaddingRatioBoundSchema.optional(),
  left: PointPositionDomainPaddingRatioBoundSchema.optional(),
  right: PointPositionDomainPaddingRatioBoundSchema.optional(),
  top: PointPositionDomainPaddingRatioBoundSchema.optional(),
  bottom: PointPositionDomainPaddingRatioBoundSchema.optional(),
});

const PointPositionDomainPaddingObjectSchema = discriminatedUnion('kind', [
  PointPositionDomainPaddingRangeSchema,
  PointPositionDomainPaddingRatioSchema,
])
  .refine(
    (value: Record<string, unknown>) => pointPositionDomainPaddingFields.some(field => value[field] !== undefined),
    {
      message: 'at least one position domain padding value is required',
    },
  )
  .meta({ description: BoxSpacingSchema.description });

/** 点图位置轴连续定义域留白配置 */
export const PointPositionDomainPaddingSchema = union([
  NonNegativeNumberSchema,
  PointPositionDomainPaddingObjectSchema,
]).describe('Shared or per-role continuous position domain padding');

/** 点图图元字段覆盖配置 */
export const PointMarkEncodingSchema = strictObject({
  x: NonBlankStringSchema.optional().describe('Optional horizontal position field override'),
  y: NonBlankStringSchema.optional().describe('Optional vertical position field override'),
  color: NonBlankStringSchema.optional().describe('Optional color field override'),
  size: NonBlankStringSchema.optional().describe('Optional size field override'),
  opacity: NonBlankStringSchema.optional().describe('Optional opacity field override'),
  shape: NonBlankStringSchema.optional().describe('Optional shape field override'),
}).describe('Point Chart mark field-bound encodings');

/** 不含尺寸通道的点图图元字段覆盖 */
export const PointMarkEncodingWithoutSizeSchema = PointMarkEncodingSchema.omit({ size: true }).describe(
  'Point Chart mark field-bound encodings without size',
);

/** 点图常量视觉与布局属性 */
export const ChartPointPropertiesSchema = PointPropertiesSchema.pick({
  color: true,
  textColor: true,
  size: true,
  shape: true,
  fill: true,
  stroke: true,
  strokeWidth: true,
  opacity: true,
  rotate: true,
  minimumSize: true,
  zIndex: true,
  textAlign: true,
  lineHeight: true,
  maxTextWidth: true,
  scale: true,
  padding: true,
  margin: true,
  dashed: true,
  dotted: true,
  dashPattern: true,
  dashOffset: true,
  lineCap: true,
  lineJoin: true,
  font: true,
  boundary: true,
  shadow: true,
  blendMode: true,
  dx: true,
  dy: true,
  label: true,
})
  .extend({
    autoPadding: PointAutoPaddingSchema.optional(),
  })
  .describe('Point Chart constant properties');

/** 不含常量尺寸的点图视觉属性 */
export const ChartPointPropertiesWithoutSizeSchema = ChartPointPropertiesSchema.omit({ size: true }).describe(
  'Point Chart constant properties without size',
);

/** 点图常量视觉属性类型 */
export type IRChartPointProperties = ZodInfer<typeof ChartPointPropertiesSchema>;

/** 点图位置轴连续定义域留白配置类型 */
export type IRPointPositionDomainPadding = ZodInfer<typeof PointPositionDomainPaddingSchema>;

/** 为具体点图 `chartType` 创建严格对象形式的作者侧图元校验 schema */
export const createPointChartMarkSchema = <
  TKind extends string,
  TEncodingsSchema extends ZodType,
  TPropertiesSchema extends ZodType,
>(
  kind: TKind,
  encodingsSchema: TEncodingsSchema,
  propertiesSchema: TPropertiesSchema,
) =>
  strictObject({
    kind: literal(kind),
    override: boolean().optional().describe('Whether to replace the built-in semantic mark group with this kind'),
    encodings: encodingsSchema.optional(),
    properties: propertiesSchema.optional(),
  });
