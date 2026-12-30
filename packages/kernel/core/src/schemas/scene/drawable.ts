import { NonBlankStringSchema, JsonObjectSchema } from '@retikz/foundation';
import { strictObject, array, number, string } from 'zod';

import { ClassValueSchema } from '../theme/class';
import { ElementAnimationTrackSchema } from './animation';
import { ElementParticipationSchema } from './participation';

/** 可绘制元素公共实例属性 */
export const DrawableInstanceSchema = strictObject({
  class: ClassValueSchema.optional(),
  key: string().optional().describe('Sibling identity for reconciliation, defaulting to the string index.'),
  id: NonBlankStringSchema.optional().describe('Stable reference ID for the emitted primitive.'),
  meta: JsonObjectSchema.optional().describe('Copied unchanged to Scene primitives without affecting compilation.'),
  animations: array(ElementAnimationTrackSchema)
    .optional()
    .describe('Passed to emitted primitives without affecting layout or bounds. Not inherited across scopes.'),
  zIndex: number()
    .int()
    .optional()
    .describe('Sibling stacking order. Higher draws on top; ties keep source order. Defaults to 0.'),
  ...ElementParticipationSchema.shape,
});
