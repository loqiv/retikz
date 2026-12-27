import { PathBaseSchema } from '@retikz/core';
import type { input as ZodInput } from 'zod';
import { literal, never, union } from 'zod';

import { BoundaryRibbonPathOptionsSchema, CenterlineRibbonPathOptionsSchema } from './schema';

/** 流带路径配置 */
export const RibbonPathSchema = union([
  PathBaseSchema.extend({
    kind: literal('ribbon'),
    label: never().optional(),
    kindOptions: CenterlineRibbonPathOptionsSchema,
    children: PathBaseSchema.shape.children.unwrap(),
  }),
  PathBaseSchema.extend({
    kind: literal('ribbon'),
    label: never().optional(),
    kindOptions: BoundaryRibbonPathOptionsSchema,
    children: never().optional(),
  }),
]).describe('Complete ribbon subject: centerline requires children; boundary forbids children.');

/** 完整流带路径的作者输入 IR 类型，对应 `RibbonPathSchema` 的输入形态 */
export type IRRibbonPath = ZodInput<typeof RibbonPathSchema>;
