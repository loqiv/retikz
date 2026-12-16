import { strictObject } from 'zod';
import type { infer as ZodInfer } from 'zod';

import { LinkFrameBaseSchema, LinkPresentationTextSchema } from '../foundation/schema';

/** 校验 Diagram 默认配置中支持主题化的外框字段 */
const LinkDefaultsFrameSchema = LinkFrameBaseSchema.pick({
  padding: true,
  titleDescriptionGap: true,
  headingMainGap: true,
  drawingLegendGap: true,
  background: true,
  border: true,
  cornerRadius: true,
}).describe('Sparse Diagram frame defaults without Legend placement or overflow.');

/** 校验 Diagram 默认配置中的标题或说明块级文本样式与排版字段 */
export const LinkDefaultsPresentationTextSchema = LinkPresentationTextSchema.omit({ text: true }).describe(
  'Sparse Diagram presentation text defaults without content.',
);

/** 校验 Diagram 默认配置中的标题与说明外观字段 */
const LinkDefaultsPresentationSchema = strictObject({
  title: LinkDefaultsPresentationTextSchema.optional().describe('Optional title text defaults.'),
  description: LinkDefaultsPresentationTextSchema.optional().describe('Optional description text defaults.'),
}).describe('Sparse Diagram presentation defaults without region content.');

/** 校验 Diagram 外框与展示区的稀疏默认配置片段 */
export const LinkDefaultsSchema = strictObject({
  frame: LinkDefaultsFrameSchema.optional().describe('Optional Diagram frame defaults.'),
  presentation: LinkDefaultsPresentationSchema.optional().describe('Optional Diagram presentation defaults.'),
}).describe('Sparse Diagram defaults using the formal Presentation and Frame Source paths.');

/** Diagram 默认配置中的单块文本外观片段 */
export type IRLinkDefaultsPresentationText = ZodInfer<typeof LinkDefaultsPresentationTextSchema>;

/** Diagram 外框与展示区的稀疏默认配置 */
export type IRLinkDefaults = ZodInfer<typeof LinkDefaultsSchema>;
