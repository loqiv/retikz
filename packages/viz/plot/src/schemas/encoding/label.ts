import type { JsonValue } from '@retikz/foundation';
import { NonBlankStringSchema } from '@retikz/foundation';
import type { infer as ZodInfer } from 'zod';
import { strictObject } from 'zod';

import { ChannelSchema } from './channel';

/** 校验标签字体的独立字段绑定，未编码的字体叶子保留固定配置和继承 */
export const LabelFontEncodingSchema = strictObject({
  size: ChannelSchema.optional().describe('Font size field, optionally mapped through an explicit numeric scale'),
  weight: ChannelSchema.optional().describe('Font weight field, optionally mapped through an explicit numeric scale'),
  family: NonBlankStringSchema.optional().describe('Font family field; direct values only, without a scale'),
  style: NonBlankStringSchema.optional().describe('Font style field; direct values only, without a scale'),
}).describe('Independent font field bindings; unencoded leaves retain fixed settings and inheritance');

/**
 * 校验单个标签的内容、共同外观与扩展目标的详细字段编码
 * @description 与 properties.label 按标签索引组合；常量不写入编码，额外目标必须经过通道注册和宿主校验
 */
export const LabelEncodingSchema = strictObject({
  text: NonBlankStringSchema.optional().describe('Label text field; formatting is configured in fixed properties'),
  font: LabelFontEncodingSchema.optional(),
  textColor: ChannelSchema.optional(),
  opacity: ChannelSchema.optional().describe('Scalar label opacity field, independent of mark opacity factor bindings'),
  position: NonBlankStringSchema.optional().describe(
    'Attachment position field; values follow the label host contract',
  ),
  distance: NonBlankStringSchema.optional().describe('Label offset distance field in user units'),
  keepUpright: NonBlankStringSchema.optional().describe(
    'Boolean field controlling whether rotated or sloped labels flip upright',
  ),
})
  .catchall(ChannelSchema.transform((binding): JsonValue => binding))
  .describe('Detailed label field bindings matched by label index; additional targets require registered channels');

/** 校验节点标签的字段编码，支持内外放置、切向对齐和自身旋转 */
export const NodeLabelEncodingSchema = LabelEncodingSchema.extend({
  placement: NonBlankStringSchema.optional().describe('Inside or outside placement field for node labels only'),
  align: NonBlankStringSchema.optional(),
  rotate: NonBlankStringSchema.optional(),
}).describe('Node label field bindings; placement, align and rotate are node-specific');

/** 校验路径标签的字段编码，支持侧向放置和沿切线旋转 */
export const PathLabelEncodingSchema = LabelEncodingSchema.extend({
  side: NonBlankStringSchema.optional(),
  sloped: NonBlankStringSchema.optional(),
}).describe('Path label field bindings; side and sloped are path-specific');

/** 单个标签的共同字段编码；不包含字符串简写和宿主专属附着字段 */
export type IRPlotLabelEncoding = ZodInfer<typeof LabelEncodingSchema>;
