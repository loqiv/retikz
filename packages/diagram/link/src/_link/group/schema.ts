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
import { array, enum as zodEnum, literal, strictObject, union } from 'zod';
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

/** 分组标题区文本项配置 */
export const GroupCaptionTextSchema = strictObject({
  text: NodeSchema.shape.text.unwrap().describe('Required Core Node text content for this caption item.'),
  align: NodeSchema.shape.layout.unwrap().shape.textAlign.describe('Text alignment within the caption item.'),
  lineHeight: NodeSchema.shape.layout.unwrap().shape.lineHeight.describe('Text line height.'),
  maxTextWidth: NodeSchema.shape.layout.unwrap().shape.maxTextWidth.describe('Maximum text width before wrapping.'),
  textColor: NodeSchema.shape.style.unwrap().shape.textColor.describe('Local text color override.'),
  font: NodeSchema.shape.style.unwrap().shape.font.describe('Local font configuration.'),
  opacity: GraphicElementOpacitySchema.shape.opacity.describe('Text opacity.'),
}).describe('A Group caption text item composed only from the Core Node text surface.');

/** 分组标题区上下停靠位置 */
export const GroupCaptionSideSchema = zodEnum([Side.Top, Side.Bottom]).describe(
  'Whether the caption is arranged above or below the Group body.',
);

/** 分组标题区排列方向 */
export const GroupCaptionDirectionSchema = zodEnum(GroupCaptionDirection).describe(
  'Physical direction used to arrange caption title and description.',
);

const groupCaptionCommonShape = {
  side: GroupCaptionSideSchema.optional().describe('Caption side relative to the body; defaults to top.'),
  direction: GroupCaptionDirectionSchema.optional().describe(
    'Title and description direction; defaults to horizontal.',
  ),
  itemGap: NonNegativeNumberSchema.optional().describe('Gap between title and description in user units.'),
  bodyGap: NonNegativeNumberSchema.optional().describe('Gap between a non-empty body and the caption in user units.'),
};

/** 分组外框内部标题区配置（至少包含 `title` 或 `description`） */
export const GroupCaptionSchema = union([
  strictObject({
    ...groupCaptionCommonShape,
    title: GroupCaptionTextSchema.describe('Primary caption title.'),
    description: GroupCaptionTextSchema.optional().describe('Optional secondary caption description.'),
  }).describe('Group caption with a primary title and optional description.'),
  strictObject({
    ...groupCaptionCommonShape,
    description: GroupCaptionTextSchema.describe('Secondary caption description (without a title).'),
  }).describe('Group caption with a description only.'),
]).describe('Optional structured caption placed inside the Group Surface; requires title or description.');

/** Link 分组外框组件配置 */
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
