import { PositionSchema } from '@retikz/core';
import { PositiveNumberSchema } from '@retikz/foundation';
import { number, boolean, discriminatedUnion, literal, strictObject } from 'zod';

/** 移动起点裁剪路径命令 */
const MovePathClipCommandSchema = strictObject({
  kind: literal('move').describe('Discriminator for move path commands.'),
  to: PositionSchema.describe('Move target point.'),
});

/** 直线段裁剪路径命令 */
const LinePathClipCommandSchema = strictObject({
  kind: literal('line').describe('Discriminator for line path commands.'),
  to: PositionSchema.describe('Line target point.'),
});

/** 二次贝塞尔曲线裁剪路径命令 */
const QuadPathClipCommandSchema = strictObject({
  kind: literal('quad').describe('Discriminator for quadratic Bezier path commands.'),
  control: PositionSchema.describe('Quadratic Bezier control point.'),
  to: PositionSchema.describe('Quadratic Bezier target point.'),
});

/** 三次贝塞尔曲线裁剪路径命令 */
const CubicPathClipCommandSchema = strictObject({
  kind: literal('cubic').describe('Discriminator for cubic Bezier path commands.'),
  control1: PositionSchema.describe('First cubic Bezier control point.'),
  control2: PositionSchema.describe('Second cubic Bezier control point.'),
  to: PositionSchema.describe('Cubic Bezier target point.'),
});

/** 圆弧裁剪路径命令 */
const ArcPathClipCommandSchema = strictObject({
  kind: literal('arc').describe('Discriminator for circular arc path commands.'),
  center: PositionSchema.describe('Arc center point.'),
  radius: PositiveNumberSchema.describe('Arc radius in user units.'),
  startAngle: number().describe('Arc start angle in degrees.'),
  endAngle: number().describe('Arc end angle in degrees.'),
  counterClockwise: boolean().optional().describe('Whether to draw counter-clockwise.'),
});

/** 椭圆弧裁剪路径命令 */
const EllipseArcPathClipCommandSchema = strictObject({
  kind: literal('ellipseArc').describe('Discriminator for elliptical arc path commands.'),
  center: PositionSchema.describe('Ellipse arc center point.'),
  radiusX: PositiveNumberSchema.describe('Ellipse arc x radius in user units.'),
  radiusY: PositiveNumberSchema.describe('Ellipse arc y radius in user units.'),
  rotation: number().optional().describe('Ellipse rotation in degrees.'),
  startAngle: number().describe('Ellipse arc start angle in degrees.'),
  endAngle: number().describe('Ellipse arc end angle in degrees.'),
  counterClockwise: boolean().optional().describe('Whether to draw counter-clockwise.'),
});

/** 闭合子路径裁剪命令 */
const ClosePathClipCommandSchema = strictObject({
  kind: literal('close').describe('Discriminator for close-path commands.'),
});

/** 裁剪路径绘图命令 */
export const PathClipCommandSchema = discriminatedUnion('kind', [
  MovePathClipCommandSchema,
  LinePathClipCommandSchema,
  QuadPathClipCommandSchema,
  CubicPathClipCommandSchema,
  ArcPathClipCommandSchema,
  EllipseArcPathClipCommandSchema,
  ClosePathClipCommandSchema,
]).describe('Structured command authored in a path clip input.');
