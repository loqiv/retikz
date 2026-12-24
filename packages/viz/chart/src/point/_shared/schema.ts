import { BoxSpacingSchema } from '@retikz/core';
import { NonBlankStringSchema, NonNegativeNumberSchema } from '@retikz/foundation';
import { PointPropertiesSchema, PlotDomainPaddingKind, PointAutoPaddingSchema } from '@retikz/plot';
import type { infer as ZodInfer, ZodType } from 'zod';
import { boolean, discriminatedUnion, literal, strictObject, union } from 'zod';

const pointPositionDomainPaddingFields = Object.keys(BoxSpacingSchema.shape);

const createPointPositionDomainPaddingBounds = (bound: typeof NonNegativeNumberSchema) => ({
  default: bound.optional(),
  x: bound.optional(),
  y: bound.optional(),
  left: bound.optional(),
  right: bound.optional(),
  top: bound.optional(),
  bottom: bound.optional(),
});

const hasPointPositionDomainPaddingBound = (value: Record<string, unknown>): boolean =>
  pointPositionDomainPaddingFields.some(field => value[field] !== undefined);

const PointPositionDomainPaddingRangeSchema = strictObject({
  kind: literal(PlotDomainPaddingKind.Range).optional().describe('Domain padding unit; omitted means range'),
  ...BoxSpacingSchema.shape,
});

const PointPositionDomainPaddingRatioSchema = strictObject({
  kind: literal(PlotDomainPaddingKind.Ratio).describe('Domain padding measured as a source-domain-span ratio'),
  ...createPointPositionDomainPaddingBounds(NonNegativeNumberSchema.lt(1)),
});

const PointPositionDomainPaddingObjectSchema = discriminatedUnion('kind', [
  PointPositionDomainPaddingRangeSchema,
  PointPositionDomainPaddingRatioSchema,
])
  .refine(hasPointPositionDomainPaddingBound, {
    message: 'at least one position domain padding value is required',
  })
  .meta({ description: BoxSpacingSchema.description });

/** 校验位置尺度的共享或按轴分别设置的连续定义域留白 */
export const PointPositionDomainPaddingSchema = union([
  NonNegativeNumberSchema,
  PointPositionDomainPaddingObjectSchema,
]).describe('Shared or per-role continuous position domain padding');

/** 点图作者侧图元可选的字段绑定覆盖 schema，省略的通道自动继承当前配方的字段映射 */
export const PointMarkEncodingSchema = strictObject({
  x: NonBlankStringSchema.optional().describe('Optional horizontal position field override'),
  y: NonBlankStringSchema.optional().describe('Optional vertical position field override'),
  color: NonBlankStringSchema.optional().describe('Optional color field override'),
  size: NonBlankStringSchema.optional().describe('Optional size field override'),
  opacity: NonBlankStringSchema.optional().describe('Optional opacity field override'),
  shape: NonBlankStringSchema.optional().describe('Optional shape field override'),
}).describe('Point Chart mark field-bound encodings');

/** 不含 `size` 通道的点图作者侧图元字段绑定 schema */
export const PointMarkEncodingWithoutSizeSchema = PointMarkEncodingSchema.omit({ size: true }).describe(
  'Point Chart mark field-bound encodings without size',
);

/** 点图常量视觉与布局属性 schema，仅接收常量值（数据驱动字段映射配置在 `encodings` 中） */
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
  cornerRadius: true,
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

/** 不含常量 `size` 字段的点图属性 schema */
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
