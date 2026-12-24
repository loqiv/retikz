import {
  GraphicStrokeSchema,
  DrawableInstanceSchema,
  GraphicColorSchema,
  GraphicFillSchema,
  GraphicOpacitySchema,
  PathFillSchema,
} from '@retikz/core';
import { strictObject } from 'zod';
import type { infer as ZodInfer } from 'zod';

/** 开放路径描边外观样式 */
export const StandardPathStrokeStyleSchema = strictObject({
  ...GraphicColorSchema.shape,
  ...GraphicOpacitySchema.shape,
  ...GraphicStrokeSchema.shape,
  zIndex: DrawableInstanceSchema.shape.zIndex,
}).describe('Standard presentation stroke style composed from Core graphic and path fragments.');

/** 闭合边框路径描边与填充样式 */
export const StandardPathBorderStyleSchema = strictObject({
  ...StandardPathStrokeStyleSchema.shape,
  ...GraphicFillSchema.shape,
  ...PathFillSchema.shape,
}).describe('Standard presentation border style composed from Core graphic, stroke, and fill fragments.');

/** 开放路径描边样式的持久化输入类型 */
export type IRStandardPathStrokeStyle = ZodInfer<typeof StandardPathStrokeStyleSchema>;

/** 闭合边框路径描边与填充样式的持久化输入类型 */
export type IRStandardPathBorderStyle = ZodInfer<typeof StandardPathBorderStyleSchema>;
