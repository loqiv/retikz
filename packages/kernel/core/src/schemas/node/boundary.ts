import type { ValueOf } from '@retikz/foundation';
import { createOpenStringSchema, JsonObjectSchema, NonBlankStringSchema } from '@retikz/foundation';
import { enum as zodEnum, literal, number, strictObject, union } from 'zod';
import type { infer as ZodInfer, input as ZodInput } from 'zod';

import { BuiltinShape, DiamondShapeRefSchema, PolygonShapeRefSchema } from './shape';

/** 连接面内置关键字：Self 是编译期保留语义，Circle 由内置 boundary provider 解析 */
export const BuiltinBoundary = {
  /** 连接面 = 节点自身视觉形状（默认） */
  Self: 'shape',
  /** 规则圆连接面；具体包围策略由 builtin boundary params.fit 决定 */
  Circle: 'circle',
} as const;

/** 连接面内置关键字联合（'shape' | 'circle'） */
export type BuiltinBoundary = ValueOf<typeof BuiltinBoundary>;

/** 内置规则连接面的拟合策略 */
export const BoundaryFit = {
  /** 使用视觉 shape 提供的安全连接包络 */
  Tight: 'tight',
  /** 使用视觉 shape 的外接 AABB 安全包围 */
  Bounds: 'bounds',
} as const;

/** 内置规则连接面的拟合策略联合 */
export type BoundaryFit = ValueOf<typeof BoundaryFit>;

/** 内置规则连接面（`circle` / `rectangle` / `ellipse`）的拟合与外扩参数 */
export const BuiltinBoundaryParamsSchema = strictObject({
  fit: zodEnum(BoundaryFit)
    .default(BoundaryFit.Tight)
    .describe('How the regular boundary fits the visual shape: shape-aware tight envelope or AABB bounds.'),
  gap: number().default(0).describe('Signed user-unit gap added to the fitted radius or both half-axes.'),
}).describe('Parameters for built-in regular connection boundaries (circle, rectangle, ellipse).');

/** 内置圆形连接面引用 */
export const CircleBoundaryRefSchema = strictObject({
  type: literal(BuiltinShape.Circle),
  params: BuiltinBoundaryParamsSchema.optional(),
}).describe('Built-in circle connection boundary reference.');

/** 内置矩形连接面引用 */
export const RectangleBoundaryRefSchema = strictObject({
  type: literal(BuiltinShape.Rectangle),
  params: BuiltinBoundaryParamsSchema.optional(),
}).describe('Built-in rectangle connection boundary reference.');

/** 内置椭圆连接面引用 */
export const EllipseBoundaryRefSchema = strictObject({
  type: literal(BuiltinShape.Ellipse),
  params: BuiltinBoundaryParamsSchema.optional(),
}).describe('Built-in ellipse connection boundary reference.');

const BUILTIN_BOUNDARY_REF_TYPES: ReadonlySet<string> = new Set([BuiltinBoundary.Self, ...Object.values(BuiltinShape)]);

/** 自定义连接面或自定义形状回退引用 */
export const CustomBoundaryRefSchema = strictObject({
  type: NonBlankStringSchema.describe(
    'Custom boundary or shape name registered via CompileOptions.boundaries or CompileOptions.shapes.',
  ),
  params: JsonObjectSchema.optional().describe('JSON parameters owned by the selected custom boundary or shape.'),
})
  .refine(value => !BUILTIN_BOUNDARY_REF_TYPES.has(value.type), {
    path: ['type'],
    error: 'Built-in boundary type must match its built-in params schema.',
  })
  .describe('Custom connection boundary selected by its registered name.');

/** 带参数的节点连接面引用 */
export const BoundaryRefSchema = union([
  CircleBoundaryRefSchema,
  RectangleBoundaryRefSchema,
  EllipseBoundaryRefSchema,
  DiamondShapeRefSchema,
  PolygonShapeRefSchema,
  CustomBoundaryRefSchema,
]);

/** 节点连接面名称或形状引用 */
export const BoundarySchema = union([
  createOpenStringSchema({ ...BuiltinShape, Self: BuiltinBoundary.Self }),
  BoundaryRefSchema,
]).describe(
  'Sets the connection surface for path endpoints and directional anchors without changing the node\'s appearance. "shape" uses the node\'s visual shape. Built-in "polygon" defaults to 6 sides (hexagon) when sides is omitted (null or invalid values are rejected), and "diamond" expands to a 4-sided polygon. For other names, a registered boundary takes precedence over a shape of the same name.',
);

/** 内置规则连接面已校验参数 */
export type BuiltinBoundaryParams = ZodInfer<typeof BuiltinBoundaryParamsSchema>;

/** 带参数的连接面引用输入类型 */
export type IRBoundaryRef = ZodInput<typeof BoundaryRefSchema>;

/** 连接面引用，支持内置名称、自定义 boundary 或 shape 名称，以及带参数的引用 */
export type IRBoundary = ZodInput<typeof BoundarySchema>;
