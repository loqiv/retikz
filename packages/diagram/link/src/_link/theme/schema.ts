import { strictObject } from 'zod';
import type { infer as ZodInfer } from 'zod';

import { LinkFrameBaseSchema, LinkPresentationTextSchema } from '../foundation/schema';

/** Link 外框默认配置 */
const LinkDefaultsFrameSchema = LinkFrameBaseSchema.pick({
  padding: true,
  titleDescriptionGap: true,
  headingMainGap: true,
  drawingLegendGap: true,
  background: true,
  border: true,
  cornerRadius: true,
}).describe('Sparse Diagram frame defaults without Legend placement or overflow.');

/** Link 展示区文本默认配置 */
export const LinkDefaultsPresentationTextSchema = LinkPresentationTextSchema.omit({ text: true }).describe(
  'Sparse Diagram presentation text defaults without content.',
);

/** Link 展示区默认配置 */
const LinkDefaultsPresentationSchema = strictObject({
  title: LinkDefaultsPresentationTextSchema.optional().describe('Optional title text defaults.'),
  description: LinkDefaultsPresentationTextSchema.optional().describe('Optional description text defaults.'),
}).describe('Sparse Diagram presentation defaults without region content.');

/** Link 外框与展示区默认配置 */
export const LinkDefaultsSchema = strictObject({
  frame: LinkDefaultsFrameSchema.optional().describe('Optional Diagram frame defaults.'),
  presentation: LinkDefaultsPresentationSchema.optional().describe('Optional Diagram presentation defaults.'),
}).describe('Sparse Diagram defaults using the formal Presentation and Frame Source paths.');

/** Diagram 默认配置中的单块文本外观片段 */
export type IRLinkDefaultsPresentationText = ZodInfer<typeof LinkDefaultsPresentationTextSchema>;

/** Diagram 外框与展示区的稀疏默认配置 */
export type IRLinkDefaults = ZodInfer<typeof LinkDefaultsSchema>;
