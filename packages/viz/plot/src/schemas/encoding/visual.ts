import { NonBlankStringSchema } from '@retikz/foundation';
import type { infer as ZodInfer, ZodType } from 'zod';
import { array, record, strictObject, union } from 'zod';

/** 构造标签的字段名简写或非空标签编码数组校验器 */
const createLabelEncodingListSchema = <TSchema extends ZodType>(entrySchema: TSchema) => {
  const entry = union([NonBlankStringSchema, entrySchema]);
  return union([entry, array(entry).min(1)])
    .optional()
    .describe(
      'Single label binding or non-empty array; strings bind text fields, and entries match fixed labels by index',
    );
};

/**
 * 校验视觉通道的字段名简写或显式字段与比例尺绑定
 * @description 对象形式必须同时提供 field 和 scale；此处不接受常量，固定外观由 properties 声明
 */
export const ChannelSchema = union([
  NonBlankStringSchema,
  strictObject({
    field: NonBlankStringSchema.describe('Data field path in the current mark data view'),
    scale: NonBlankStringSchema.describe('Explicit named scale used by this target'),
  }),
]).describe('Field encoding: a non-blank field name, or a field and explicit scale pair');

/** 校验用户注册扩展通道的显式键值对映射 */
export const CustomChannelBindingsSchema = record(NonBlankStringSchema, ChannelSchema).describe(
  'Explicit map of custom registered channel bindings; unregistered channel names fail during channel resolution',
);

/** 校验标签字体的独立字段绑定，未编码的字体叶子保留固定配置和继承 */
export const LabelFontEncodingSchema = strictObject({
  size: ChannelSchema.optional().describe('Font size field, optionally mapped through an explicit numeric scale'),
  weight: ChannelSchema.optional().describe('Font weight field, optionally mapped through an explicit numeric scale'),
}).describe('Independent font size and weight field bindings; unencoded leaves retain fixed settings and inheritance');

/**
 * 校验单个标签的内容、共同外观与扩展目标的详细字段编码
 * @description 与 properties.label 按标签索引组合；常量不写入编码，自定义标签目标通过 channels 声明并经过注册和宿主校验
 */
export const LabelEncodingSchema = strictObject({
  text: NonBlankStringSchema.optional().describe('Label text field; formatting is configured in fixed properties'),
  font: LabelFontEncodingSchema.optional(),
  textColor: ChannelSchema.optional(),
  opacity: ChannelSchema.optional().describe('Scalar label opacity field, independent of mark opacity factor bindings'),
  position: NonBlankStringSchema.optional().describe(
    'Attachment position field; values follow the label host contract',
  ),
  channels: CustomChannelBindingsSchema.optional().describe(
    'Custom registered label channel bindings (keyed without the "label." prefix)',
  ),
}).describe('Detailed label field bindings matched by label index; custom targets belong under channels');

/** 校验节点标签的字段编码，支持内外放置与自身旋转 */
export const NodeLabelEncodingSchema = strictObject({
  ...LabelEncodingSchema.shape,
  placement: NonBlankStringSchema.optional().describe('Inside or outside placement field for node labels only'),
  rotate: NonBlankStringSchema.optional(),
}).describe('Node label field bindings; placement and rotate are node-specific');

/** 校验整体透明度简写，或图元整体、填充和描边透明度的独立字段编码；标签透明度使用单个通道 */
export const OpacityEncodingSchema = union([
  ChannelSchema,
  strictObject({
    overall: ChannelSchema.optional(),
    fill: ChannelSchema.optional(),
    stroke: ChannelSchema.optional(),
  }),
]).describe('Overall opacity field binding shorthand, or independent overall, fill and stroke factor field encodings');

/**
 * 校验图元共享外观的字段编码，不包含位置或特定宿主的几何属性
 * @description 自定义扩展通道统一写在 `channels` 中，是否已注册及适用于当前图元由通道解析阶段校验
 */
export const VisualEncodingSchema = strictObject({
  color: ChannelSchema.optional(),
  fill: ChannelSchema.optional(),
  stroke: ChannelSchema.optional(),
  strokeWidth: ChannelSchema.optional(),
  opacity: OpacityEncodingSchema.optional(),
  dashPattern: ChannelSchema.optional(),
  zIndex: ChannelSchema.optional(),
  channels: CustomChannelBindingsSchema.optional(),
}).describe('Declared shared visual field targets; custom registered channel bindings belong under channels');

/** 校验节点宿主的外观与标签字段编码；具体图元另行组合位置和构造规则 */
export const NodeEncodingSchema = strictObject({
  ...VisualEncodingSchema.shape,
  dashed: ChannelSchema.optional(),
  label: createLabelEncodingListSchema(NodeLabelEncodingSchema),
}).describe('Declared node-host visual field targets');

/** 校验路径宿主的外观与标签字段编码；不包含顶点、端点、分组或排序规则 */
export const PathEncodingSchema = strictObject({
  ...VisualEncodingSchema.shape,
  label: createLabelEncodingListSchema(LabelEncodingSchema),
}).describe('Declared path-host visual field targets');

/** 字段名简写或显式 field/scale 绑定 */
export type IRPlotChannel = ZodInfer<typeof ChannelSchema>;

/** 单个标签的共同字段编码；不包含字符串简写和宿主专属附着字段 */
export type IRPlotLabelEncoding = ZodInfer<typeof LabelEncodingSchema>;

/** 共享绘图外观的字段编码 */
export type IRPlotVisualEncoding = ZodInfer<typeof VisualEncodingSchema>;
