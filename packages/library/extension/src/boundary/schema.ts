import { BoundaryFit, Side } from '@retikz/core';
import { NonNegativeNumberSchema } from '@retikz/foundation';
import type { infer as ZodInfer } from 'zod';
import { array, number, strictObject, enum as zodEnum } from 'zod';

/** 多槽位端口支持的矩形边方向 */
const BoundaryPortSideSchema = zodEnum([Side.Top, Side.Right, Side.Bottom, Side.Left]);

/** 含统一留白的基础连接面参数 */
const GapBoundaryParamsSchema = strictObject({
  gap: number().default(0).describe('Signed user-unit gap added to both half-axes of the boundary box.'),
});

/** 四向主轴端口连接面参数 */
export const CardinalBoundaryParamsSchema = GapBoundaryParamsSchema.describe(
  'Cardinal four-way midpoint port boundary parameters.',
);

/** 左右双端口连接面参数 */
export const HorizontalPortsBoundaryParamsSchema = strictObject({
  gap: number().default(0).describe('Signed user-unit gap added to both half-axes of the boundary box.'),
  bias: number()
    .min(-1)
    .max(1)
    .default(0)
    .describe('Normalized vertical port offset in [-1, 1], from top (-1) to bottom (1).'),
}).describe('Horizontal left/right port boundary parameters.');

/** 上下双端口连接面参数 */
export const VerticalPortsBoundaryParamsSchema = strictObject({
  gap: number().default(0).describe('Signed user-unit gap added to both half-axes of the boundary box.'),
  bias: number()
    .min(-1)
    .max(1)
    .default(0)
    .describe('Normalized horizontal port offset in [-1, 1], from left (-1) to right (1).'),
}).describe('Vertical top/bottom port boundary parameters.');

/** 八向罗盘端口连接面参数 */
export const CompassBoundaryParamsSchema = GapBoundaryParamsSchema.describe(
  'Compass eight-way port boundary parameters.',
);

/** 胶囊外包络连接面参数 */
export const CapsuleBoundaryParamsSchema = strictObject({
  fit: zodEnum(BoundaryFit)
    .default(BoundaryFit.Tight)
    .describe('How the capsule envelope fits the visual shape: shape-aware tight envelope or AABB bounds.'),
  gap: number().default(0).describe('Signed user-unit gap added to both half-axes of the fitted capsule.'),
}).describe('Capsule (stadium) connection boundary parameters.');

/** 圆角矩形连接面参数 */
export const RoundedRectBoundaryParamsSchema = strictObject({
  radius: NonNegativeNumberSchema.default(8).describe('Corner radius in user units; clamped to half the shorter side.'),
  gap: number().default(0).describe('Signed user-unit gap added to both half-axes of the boundary box.'),
}).describe('Rounded rectangle connection boundary parameters.');

/** 多槽位边框端口连接面参数 */
export const SidePortsBoundaryParamsSchema = strictObject({
  count: number()
    .int()
    .min(1)
    .max(16)
    .default(3)
    .describe('Number of evenly spaced port slots along each enabled side (1 to 16).'),
  sides: array(BoundaryPortSideSchema)
    .min(1)
    .default([Side.Top, Side.Right, Side.Bottom, Side.Left])
    .refine(items => new Set(items).size === items.length, { message: 'sides must not contain duplicate entries.' })
    .describe('Enabled box sides hosting evenly spaced ports.'),
  gap: number().default(0).describe('Signed user-unit gap added to both half-axes of the boundary box.'),
}).describe('Multi-slot perimeter port boundary parameters.');

/** 四向独立边距矩形连接面参数 */
export const PaddedRectBoundaryParamsSchema = strictObject({
  top: number().default(0).describe('Signed user-unit margin applied to the top side.'),
  right: number().default(0).describe('Signed user-unit margin applied to the right side.'),
  bottom: number().default(0).describe('Signed user-unit margin applied to the bottom side.'),
  left: number().default(0).describe('Signed user-unit margin applied to the left side.'),
}).describe('Per-side padded rectangle connection boundary parameters.');

/** 中心点连接面参数 */
export const CenterBoundaryParamsSchema = strictObject({
  offsetX: number().default(0).describe('Horizontal offset from the node center in user units.'),
  offsetY: number().default(0).describe('Vertical offset from the node center in user units.'),
}).describe('Center point connection boundary parameters.');

/** 校验并补齐默认值后的四向主轴端口连接面参数 */
export type CardinalBoundaryParams = ZodInfer<typeof CardinalBoundaryParamsSchema>;

/** 校验并补齐默认值后的左右双端口连接面参数 */
export type HorizontalPortsBoundaryParams = ZodInfer<typeof HorizontalPortsBoundaryParamsSchema>;

/** 校验并补齐默认值后的上下双端口连接面参数 */
export type VerticalPortsBoundaryParams = ZodInfer<typeof VerticalPortsBoundaryParamsSchema>;

/** 校验并补齐默认值后的八向罗盘端口连接面参数 */
export type CompassBoundaryParams = ZodInfer<typeof CompassBoundaryParamsSchema>;

/** 校验并补齐默认值后的胶囊外包络连接面参数 */
export type CapsuleBoundaryParams = ZodInfer<typeof CapsuleBoundaryParamsSchema>;

/** 校验并补齐默认值后的圆角矩形连接面参数 */
export type RoundedRectBoundaryParams = ZodInfer<typeof RoundedRectBoundaryParamsSchema>;

/** 校验并补齐默认值后的多槽位端口连接面参数 */
export type SidePortsBoundaryParams = ZodInfer<typeof SidePortsBoundaryParamsSchema>;

/** 校验并补齐默认值后的四向独立边距矩形连接面参数 */
export type PaddedRectBoundaryParams = ZodInfer<typeof PaddedRectBoundaryParamsSchema>;

/** 校验并补齐默认值后的中心点连接面参数 */
export type CenterBoundaryParams = ZodInfer<typeof CenterBoundaryParamsSchema>;
