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

/** 视觉通道字段或比例尺绑定 */
export const ChannelSchema = union([
  NonBlankStringSchema,
  strictObject({
    field: NonBlankStringSchema.describe('Data field path in the current mark data view'),
    scale: NonBlankStringSchema.describe('Explicit named scale used by this target'),
  }),
]).describe('Field encoding: a non-blank field name, or a field and explicit scale pair');

/** 自定义扩展通道绑定映射 */
export const CustomChannelBindingsSchema = record(NonBlankStringSchema, ChannelSchema).describe(
  'Explicit map of custom registered channel bindings; unregistered channel names fail during channel resolution',
);

/** 标签字体字段编码 */
export const LabelFontEncodingSchema = strictObject({
  size: ChannelSchema.optional().describe('Font size field, optionally mapped through an explicit numeric scale'),
  weight: ChannelSchema.optional().describe('Font weight field, optionally mapped through an explicit numeric scale'),
}).describe('Independent font size and weight field bindings; unencoded leaves retain fixed settings and inheritance');

/** 标签内容与外观字段编码 */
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

/** 节点标签字段编码 */
export const NodeLabelEncodingSchema = strictObject({
  ...LabelEncodingSchema.shape,
  placement: NonBlankStringSchema.optional().describe('Inside or outside placement field for node labels only'),
  rotate: NonBlankStringSchema.optional(),
}).describe('Node label field bindings; placement and rotate are node-specific');

/** 图元不透明度字段编码 */
export const OpacityEncodingSchema = union([
  ChannelSchema,
  strictObject({
    overall: ChannelSchema.optional(),
    fill: ChannelSchema.optional(),
    stroke: ChannelSchema.optional(),
  }),
]).describe('Overall opacity field binding shorthand, or independent overall, fill and stroke factor field encodings');

/** 图元共享视觉外观字段编码 */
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

/** 节点类图元视觉与标签编码 */
export const NodeEncodingSchema = strictObject({
  ...VisualEncodingSchema.shape,
  dashed: ChannelSchema.optional(),
  label: createLabelEncodingListSchema(NodeLabelEncodingSchema),
}).describe('Declared node-host visual field targets');

/** 路径类图元视觉与标签编码 */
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
