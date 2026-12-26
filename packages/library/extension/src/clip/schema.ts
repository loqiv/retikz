import { ClipFillRuleSchema, ClipSchema, PositionSchema } from '@retikz/core';
import { PositiveNumberSchema } from '@retikz/foundation';
import type { infer as ZodInfer } from 'zod';
import { array, literal, number, strictObject } from 'zod';

import { PathClipCommandSchema } from './command-schema';

/** 圆形裁剪区域配置 */
export const CircleClipSchema = strictObject({
  kind: literal('circle').describe('Discriminator for circular clip regions.'),
  params: strictObject({
    cx: number().describe('Circle center x.'),
    cy: number().describe('Circle center y.'),
    r: PositiveNumberSchema.describe('Circle radius in user units.'),
  }).describe('Parameters owned by this clip kind.'),
}).describe('Circular clip region.');

/** 椭圆裁剪区域配置 */
export const EllipseClipSchema = strictObject({
  kind: literal('ellipse').describe('Discriminator for elliptical clip regions.'),
  params: strictObject({
    cx: number().describe('Ellipse center x.'),
    cy: number().describe('Ellipse center y.'),
    rx: PositiveNumberSchema.describe('Ellipse x radius in user units.'),
    ry: PositiveNumberSchema.describe('Ellipse y radius in user units.'),
  }).describe('Parameters owned by this clip kind.'),
}).describe('Elliptical clip region.');

/** 多边形裁剪区域配置 */
export const PolygonClipSchema = strictObject({
  kind: literal('polygon').describe('Discriminator for polygon clip regions.'),
  params: strictObject({
    points: array(PositionSchema).min(3).describe('Polygon vertices as [x, y] tuples.'),
  }).describe('Parameters owned by this clip kind.'),
}).describe('Polygon clip region.');

/** 自定义路径裁剪区域配置 */
export const PathClipSchema = strictObject({
  kind: literal('path').describe('Discriminator for path clip regions.'),
  params: strictObject({
    commands: array(PathClipCommandSchema).min(1).describe('Structured path commands for the clip region.'),
    fillRule: ClipFillRuleSchema.optional().describe('Fill rule for the path clip.'),
  }).describe('Parameters owned by this clip kind.'),
}).describe('Path clip region.');

/** 复合裁剪区域配置 */
export const CompoundClipSchema = strictObject({
  kind: literal('compound').describe('Discriminator for compound clip regions.'),
  params: strictObject({
    children: array(ClipSchema)
      .min(1)
      .describe('Child clip operations resolved through the active Core clip registry.'),
    fillRule: ClipFillRuleSchema.optional().describe('Fill rule for the accumulated compound clip path.'),
  }).describe('Parameters owned by this clip kind.'),
}).describe('Compound clip region.');

/** 圆形裁剪区域的 IR 数据结构 */
export type IRCircleClip = ZodInfer<typeof CircleClipSchema>;

/** 椭圆裁剪区域的 IR 数据结构 */
export type IREllipseClip = ZodInfer<typeof EllipseClipSchema>;

/** 多边形裁剪区域的 IR 数据结构 */
export type IRPolygonClip = ZodInfer<typeof PolygonClipSchema>;

/** 自定义路径裁剪区域的 IR 数据结构 */
export type IRPathClip = ZodInfer<typeof PathClipSchema>;

/** 复合裁剪区域的 IR 数据结构 */
export type IRCompoundClip = ZodInfer<typeof CompoundClipSchema>;
