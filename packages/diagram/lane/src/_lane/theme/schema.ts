import { strictObject } from 'zod';
import type { infer as ZodInfer } from 'zod';

import { LaneFrameBaseSchema, LanePresentationTextSchema } from '../foundation/schema';

/** Lane 外框默认配置 */
const LaneDefaultsFrameSchema = LaneFrameBaseSchema.pick({
  padding: true,
  titleDescriptionGap: true,
  headingMainGap: true,
  drawingLegendGap: true,
  background: true,
  border: true,
  cornerRadius: true,
}).describe('Sparse Diagram frame defaults without Legend placement or overflow.');

/** Lane 展示区文本默认配置 */
export const LaneDefaultsPresentationTextSchema = LanePresentationTextSchema.omit({ text: true }).describe(
  'Sparse Diagram presentation text defaults without content.',
);

/** Lane 展示区默认配置 */
const LaneDefaultsPresentationSchema = strictObject({
  title: LaneDefaultsPresentationTextSchema.optional().describe('Optional title text defaults.'),
  description: LaneDefaultsPresentationTextSchema.optional().describe('Optional description text defaults.'),
}).describe('Sparse Diagram presentation defaults without region content.');

/** Lane 外框与展示区默认配置 */
export const LaneDefaultsSchema = strictObject({
  frame: LaneDefaultsFrameSchema.optional().describe('Optional Diagram frame defaults.'),
  presentation: LaneDefaultsPresentationSchema.optional().describe('Optional Diagram presentation defaults.'),
}).describe('Sparse Diagram defaults using the formal Presentation and Frame Source paths.');

/** Diagram 默认配置中的单块文本外观片段 */
export type IRLaneDefaultsPresentationText = ZodInfer<typeof LaneDefaultsPresentationTextSchema>;

/** Diagram 外框与展示区的稀疏默认配置 */
export type IRLaneDefaults = ZodInfer<typeof LaneDefaultsSchema>;
