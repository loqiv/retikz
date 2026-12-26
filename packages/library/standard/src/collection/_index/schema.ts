import { GraphicColorSchema, GraphicElementOpacitySchema, TextVisualSchema } from '@retikz/core';
import { NonNegativeIntegerSchema } from '@retikz/foundation';
import { array, enum as zodEnum, never, strictObject, string, union } from 'zod';

import { CollectionIndexPosition } from '../constants';

/** 集合外侧索引标签文本样式 */
export const CollectionIndexStyleSchema = strictObject({
  ...TextVisualSchema.shape,
  ...GraphicColorSchema.shape,
  ...GraphicElementOpacitySchema.shape,
}).describe('Index text appearance; cell-level styles do not affect indices.');

/** 集合外侧索引基础配置 */
const CollectionIndexBaseSchema = strictObject({
  position: zodEnum(CollectionIndexPosition)
    .default(CollectionIndexPosition.Before)
    .describe('Before means above a row or left of a column; after means below or right.'),
  style: CollectionIndexStyleSchema.optional().describe(
    'Index text appearance; cell-level styles do not affect indices.',
  ),
});

/** 集合外侧索引条配置 */
export const CollectionIndexOptionsSchema = union([
  CollectionIndexBaseSchema.extend({
    start: NonNegativeIntegerSchema.default(0).describe('First displayed index; not cell identity.'),
    labels: never().optional().describe('Not accepted in this input branch.'),
  }),
  CollectionIndexBaseSchema.extend({
    labels: array(string()).describe(
      'Outside labels in cell order; empty text hides a label. Length must match cells.',
    ),
    start: never().optional().describe('Not accepted in this input branch.'),
  }),
]).describe('Index strip placement and either automatic numbering or explicit labels.');
