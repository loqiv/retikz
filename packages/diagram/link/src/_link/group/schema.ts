import {
  ChildSchema,
  GraphicElementOpacitySchema,
  NodeLabelSchema,
  NodeSchema,
  ScopePropertiesSchema,
  Side,
} from '@retikz/core';
import { NonNegativeNumberSchema } from '@retikz/foundation';
import type { ValueOf } from '@retikz/foundation';
import { SurfaceSchema } from '@retikz/standard/presentation';
import { array, enum as zodEnum, literal, strictObject } from 'zod';
import type { infer as ZodInfer, input as ZodInput } from 'zod';

import { LINK_NAMESPACE } from '../constants';

export const LINK_GROUP_SHELL_TYPE = 'group-shell' as const;

/** 分组标题区中标题与描述的排列方向 */
export const GroupCaptionDirection = {
  /** 标题与描述水平并排 */
  Horizontal: 'horizontal',
  /** 标题与描述垂直堆叠 */
  Vertical: 'vertical',
} as const;

export type GroupCaptionDirection = ValueOf<typeof GroupCaptionDirection>;

/** 校验分组标题区单条文本项，复用 Core Node 文本样式与排版字段 */
export const GroupCaptionTextSchema = strictObject({
  text: NodeSchema.shape.text.unwrap().describe('Required Core Node text content for this caption item.'),
  align: NodeSchema.shape.layout.unwrap().shape.textAlign.describe('Text alignment within the caption item.'),
  lineHeight: NodeSchema.shape.layout.unwrap().shape.lineHeight.describe('Text line height.'),
  maxTextWidth: NodeSchema.shape.layout.unwrap().shape.maxTextWidth.describe('Maximum text width before wrapping.'),
  textColor: NodeSchema.shape.style.unwrap().shape.textColor.describe('Local text color override.'),
  font: NodeSchema.shape.style.unwrap().shape.font.describe('Local font configuration.'),
  opacity: GraphicElementOpacitySchema.shape.opacity.describe('Text opacity.'),
}).describe('A Group caption text item composed only from the Core Node text surface.');

/** 校验分组标题区相对主体内容的上下位置 */
export const GroupCaptionSideSchema = zodEnum([Side.Top, Side.Bottom]).describe(
  'Whether the caption is arranged above or below the Group body.',
);

/** 校验分组标题区内标题与描述的排列方向 */
export const GroupCaptionDirectionSchema = zodEnum(GroupCaptionDirection).describe(
  'Physical direction used to arrange caption title and description.',
);

/** 校验位于分组外框内部的结构化标题区，至少包含 `title` 或 `description` 之一 */
export const GroupCaptionSchema = strictObject({
  side: GroupCaptionSideSchema.optional().describe('Caption side relative to the body; defaults to top.'),
  direction: GroupCaptionDirectionSchema.optional().describe(
    'Title and description direction; defaults to horizontal.',
  ),
  itemGap: NonNegativeNumberSchema.optional().describe('Gap between title and description in user units.'),
  bodyGap: NonNegativeNumberSchema.optional().describe('Gap between a non-empty body and the caption in user units.'),
  title: GroupCaptionTextSchema.optional().describe('Optional primary caption title.'),
  description: GroupCaptionTextSchema.optional().describe('Optional secondary caption description.'),
})
  .refine(caption => caption.title !== undefined || caption.description !== undefined, {
    message: 'Group caption requires title or description.',
  })
  .describe('Optional structured caption placed inside the Group Surface.');

/** 校验内部使用的可见分组外框复合组件 */
export const LinkGroupShellSchema = strictObject({
  namespace: literal(LINK_NAMESPACE),
  type: literal(LINK_GROUP_SHELL_TYPE),
  ...ScopePropertiesSchema.shape,
  caption: GroupCaptionSchema.optional(),
  labels: array(NodeLabelSchema).nonempty().optional(),
  padding: SurfaceSchema.shape.padding.unwrap().optional(),
  background: SurfaceSchema.shape.background,
  border: SurfaceSchema.shape.border,
  cornerRadius: SurfaceSchema.shape.cornerRadius.unwrap().optional(),
  overflow: SurfaceSchema.shape.overflow.unwrap().optional(),
  children: array(ChildSchema).optional(),
});

/** 分组标题区中的单条文本项 */
export type IRGroupCaptionText = ZodInfer<typeof GroupCaptionTextSchema>;

/** 分组外框内的结构化标题区 */
export type IRGroupCaption = ZodInfer<typeof GroupCaptionSchema>;

/** 内部可见分组外框 IR */
export type IRLinkGroupShell = Omit<ZodInfer<typeof LinkGroupShellSchema>, 'position'> &
  Pick<ZodInput<typeof LinkGroupShellSchema>, 'position'>;
