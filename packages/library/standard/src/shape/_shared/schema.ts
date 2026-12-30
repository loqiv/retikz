import {
  PathBaseSchema,
  DrawableInstanceSchema,
  PathGeometrySchema,
  PathTransformSchema,
  PathDecorationSchema,
} from '@retikz/core';
import { NonNegativeNumberSchema, PositiveNumberSchema } from '@retikz/foundation';
import type { Position } from '@retikz/math';
import { enum as zodEnum, number, strictObject } from 'zod';
import type { RefinementCtx, input as ZodInput } from 'zod';

import { ShapeCloseMode } from './constants';

/** 几何图形共用路径配置 */
export const ShapePathSchema = strictObject({
  ...DrawableInstanceSchema.shape,
  ...PathTransformSchema.shape,
  cornerRadius: PathGeometrySchema.shape.cornerRadius,
  ...PathDecorationSchema.shape,
  style: PathBaseSchema.shape.style,
});

/** 局部弧段轮廓闭合策略 */
export const ShapeClosedSchema = zodEnum(ShapeCloseMode).describe(
  'Closure of a partial outline: open, chord, or sector.',
);

/** 多边形与星形首顶点方向角 */
export const ShapeVertexAngleSchema = number().default(-90).describe('Angle of the first outer vertex in degrees.');

/** 图形拟合用轴对齐边界盒 */
export const ShapeBoxSchema = strictObject({
  /** 边界盒起点横坐标（屏幕坐标系下为左上角） */
  x: number(),
  /** 边界盒起点纵坐标（屏幕坐标系下为左上角） */
  y: number(),
  /** 边界盒宽度，必须大于 `0` */
  width: PositiveNumberSchema,
  /** 边界盒高度，必须大于 `0` */
  height: PositiveNumberSchema,
}).describe('Axis-aligned bounding box used to fit the shape.');

/** 边界盒内缩与外扩调整配置 */
export const ShapeBoxAdjustmentSchema = strictObject({
  /** 向内均匀收缩边界盒的距离，非负数，与 `outset` 互斥 */
  inset: NonNegativeNumberSchema.optional().describe('Uniform inward box adjustment.'),
  /** 向外均匀扩张边界盒的距离，非负数，与 `inset` 互斥 */
  outset: NonNegativeNumberSchema.optional().describe('Uniform outward box adjustment.'),
});

/** 几何图形角度参数配置 */
export const ShapeAnglesSchema = strictObject({
  /** 起始角（度） */
  startAngle: number().optional().describe('Start angle in degrees.'),
  /** 终止角（度） */
  endAngle: number().optional().describe('End angle in degrees.'),
  /** 有符号扫角（度），正值沿屏幕顺时针扫描，负值沿逆时针扫描 */
  sweepAngle: number().optional().describe('Signed sweep in degrees; supply exactly two angle fields.'),
});

/** 椭圆双半轴长度配置 */
export const ShapeRadiusAxesSchema = strictObject({
  /** 水平方向半轴长度，允许为 `0` */
  x: NonNegativeNumberSchema,
  /** 垂直方向半轴长度，允许为 `0` */
  y: NonNegativeNumberSchema,
});

/** 标准几何图形可透传到 Core Path 的公共属性集合 */
export type ShapePathProperties = ZodInput<typeof ShapePathSchema>;

/** 用于拟合圆形或椭圆的轴对齐边界盒输入类型 */
export type ShapeBox = ZodInput<typeof ShapeBoxSchema>;

/** 几何图形可选角度字段的输入类型，包含起始角、终止角与有符号扫角 */
export type ShapeAngles = ZodInput<typeof ShapeAnglesSchema>;

/**
 * 必须恰好指定两项的有向弧角度组合类型
 * @description 用于圆弧与扇形等有向弧图形，要求在 `startAngle`、`endAngle` 与 `sweepAngle` 中恰好提供两项以唯一确定起止角与扫描方向
 */
export type RequiredShapeAngles =
  | { startAngle: number; endAngle: number; sweepAngle?: never }
  | { startAngle: number; endAngle?: never; sweepAngle: number }
  | { startAngle?: never; endAngle: number; sweepAngle: number };

/**
 * 几何图形工厂函数使用的输入属性类型
 * @description 省略固定的 `namespace` 与 `type` 判别字段，并对联合类型做分发处理以保留各互斥几何分支
 * @template TShape 原始几何图形的 IR 类型
 */
export type InputShapeConfig<TShape> = TShape extends object ? Omit<TShape, 'namespace' | 'type'> : never;

const countShapeAngles = (shape: ShapeAngles): number =>
  Number(shape.startAngle !== undefined) +
  Number(shape.endAngle !== undefined) +
  Number(shape.sweepAngle !== undefined);

/** 判断图形输入是否恰好提供了 `startAngle`、`endAngle`、`sweepAngle` 中的两项并收窄为 `RequiredShapeAngles` */
export const hasRequiredShapeAngles = <TShape extends ShapeAngles>(
  shape: TShape,
): shape is TShape & RequiredShapeAngles => countShapeAngles(shape) === 2;

/** 校验有向弧图形恰好提供两项角度字段，并指向缺失或冗余的字段路径 */
export const refineRequiredShapeAngles = (input: ShapeAngles, ctx: RefinementCtx): void => {
  const count = countShapeAngles(input);
  if (count === 2) return;
  if (count === 3) {
    ctx.addIssue({
      code: 'custom',
      path: ['sweepAngle'],
      message: 'Supply exactly two of startAngle, endAngle, and sweepAngle (omit the redundant third field).',
      continue: false,
    });
    return;
  }

  const missingField = input.startAngle === undefined ? 'startAngle' : 'endAngle';
  ctx.addIssue({
    code: 'custom',
    path: [missingField],
    message: 'Supply exactly two of startAngle, endAngle, and sweepAngle.',
    continue: false,
  });
};

/** 校验支持完整轮廓图形的角度组合（须为 0 项或 2 项），且未提供角度时不允许指定 `closed` */
export const refineShapeAngles = (input: ShapeAngles & { closed?: string }, ctx: RefinementCtx): void => {
  const count = countShapeAngles(input);
  if (count === 1) {
    const missingField = input.startAngle === undefined ? 'startAngle' : 'endAngle';
    ctx.addIssue({
      code: 'custom',
      path: [missingField],
      message: 'Supply exactly two of startAngle, endAngle, and sweepAngle (or omit all three for a full shape).',
    });
  } else if (count === 3) {
    ctx.addIssue({
      code: 'custom',
      path: ['sweepAngle'],
      message: 'Supply at most two of startAngle, endAngle, and sweepAngle.',
    });
  }
  if (count === 0 && input.closed !== undefined)
    ctx.addIssue({ code: 'custom', path: ['closed'], message: 'Partial closure requires angles.' });
};

/** 校验边界盒调整配置：禁止同时提供 `inset` 与 `outset`，且调整后宽高均须严格大于 `0` */
export const refineShapeBox = (
  input: ZodInput<typeof ShapeBoxAdjustmentSchema> & {
    box?: ShapeBox;
    corner1?: Position;
    corner2?: Position;
  },
  ctx: RefinementCtx,
): void => {
  if (input.inset !== undefined && input.outset !== undefined) {
    ctx.addIssue({ code: 'custom', path: ['outset'], message: 'Use inset or outset, not both.' });
    return;
  }
  const width = input.box?.width ?? Math.abs((input.corner2?.[0] ?? 0) - (input.corner1?.[0] ?? 0));
  const height = input.box?.height ?? Math.abs((input.corner2?.[1] ?? 0) - (input.corner1?.[1] ?? 0));
  const delta = input.outset ?? -(input.inset ?? 0);
  if (width + 2 * delta <= 0 || height + 2 * delta <= 0) {
    if (input.inset !== undefined && width > 0 && height > 0) {
      ctx.addIssue({
        code: 'custom',
        path: ['inset'],
        message: 'Inset reduces box width or height to non-positive dimensions.',
      });
    } else {
      ctx.addIssue({
        code: 'custom',
        path: [input.box !== undefined ? 'box' : 'corner2'],
        message: 'Adjusted box must have positive width and height.',
      });
    }
  }
};
