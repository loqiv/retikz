import type { ValueOf } from '@retikz/foundation';
import { PositiveNumberSchema, createOpenStringSchema, JsonObjectSchema } from '@retikz/foundation';
import { strictObject, union, literal, number, array, never } from 'zod';
import type { infer as ZodInfer } from 'zod';

import { createExcludedNameSchema } from '../_shared';
import { DrawableInstanceSchema } from '../scene/drawable';
import {
  GraphicStrokeSchema,
  GraphicColorSchema,
  GraphicFillSchema,
  GraphicOpacitySchema,
  GraphicEffectsSchema,
} from '../style/graphic';
import { CornerRadiusSchema, PathFillRuleSchema } from '../style/primitives';
import { PathArrowSchema } from './arrow';
import { PathLabelSchema } from './label';
import { PathMarkPlacementSchema } from './mark';
import type { IRStep } from './step';
import { StepSchema } from './step';

/** 路径编译 kind 关键字 */
export const BuiltinPath = {
  /** 标准描边路径 */
  Stroke: 'stroke',
} as const;

/** 路径编译 kind 关键字类型 */
export type BuiltinPath = ValueOf<typeof BuiltinPath>;

const PathAnisotropicScaleSchema = strictObject({
  x: PositiveNumberSchema,
  y: PositiveNumberSchema,
});

/** 路径等比或双轴缩放配置 */
export const PathScaleSchema = union([PositiveNumberSchema, PathAnisotropicScaleSchema]).describe(
  'Scale about the path bounding-box center; a number scales both axes equally.',
);

/** 路径填充规则配置 */
export const PathFillSchema = strictObject({
  fillRule: PathFillRuleSchema.optional().describe(
    'How self-intersecting / nested sub-paths are filled. `nonzero` (default) winds-by-direction; `evenodd` toggles fill on each crossing — useful for ring / donut shapes.',
  ),
});

/** 路径整体旋转与缩放配置 */
export const PathTransformSchema = strictObject({
  rotate: number()
    .optional()
    .describe(
      'Rotate the whole path around its bounding-box center. Endpoints resolve before rotation wraps the resulting geometry.',
    ),
  scale: PathScaleSchema.optional().describe(
    'Scale the whole path around its bounding-box center. Applied with rotate around the same center.',
  ),
});

/** 有效路径步骤序列配置 */
const PathStepsSchema = array(StepSchema, { error: 'Stroke paths require `children` steps.' })
  .refine(steps => steps.length >= 2 || (steps.length === 1 && steps[0].kind === 'rectangle'), {
    message: 'Path requires at least 2 steps, or a single self-contained rectangle step.',
  })
  .describe(
    'Sequence of step actions defining the path; the first should usually be a `move`, or a single self-contained `rectangle`.',
  );

/** 路径步骤、圆角与几何变换配置 */
export const PathGeometrySchema = strictObject({
  ...PathTransformSchema.shape,
  cornerRadius: CornerRadiusSchema.optional().describe(
    'Geometric corner radius in user units or theme radius token ($radius.none..full) applied to line-to-line joints. Distinct from `lineJoin`, which only styles stroke corners. Omitted fields keep sharp joints.',
  ),
  children: PathStepsSchema.optional(),
});

/** 路径箭头、标签与标记配置 */
export const PathDecorationSchema = strictObject({
  arrow: PathArrowSchema.optional().describe(
    'Endpoint arrows shorten the path. Set each arrowhead’s shape and fillRule on its start or end entry, independently of path style.',
  ),
  label: union([PathLabelSchema, array(PathLabelSchema).min(1)])
    .optional()
    .describe('Host label attached to this path-like relation.'),
  marks: array(PathMarkPlacementSchema)
    .optional()
    .describe(
      'Marks placed by step parameters or cumulative length on original or rounded geometry; direction follows the path tangent.',
    ),
});

/** 路径类型标识与扩展选项 */
const PathStructureSchema = strictObject({
  type: literal('path').describe('Discriminator marking this child as a path.'),
  kind: createOpenStringSchema(BuiltinPath).optional().describe('Path provider name. Omitted means built-in `stroke`.'),
  kindOptions: JsonObjectSchema.optional().describe('JSON-safe option object consumed by the selected path provider.'),
});

/** 路径视觉样式配置 */
export const PathStyleSchema = strictObject({
  ...GraphicColorSchema.shape,
  color: GraphicColorSchema.shape.color.describe(
    'Master color for [0, 1] tint weights and fallback for unset path stroke, arrows, marks, and labels (built-in path defaults omit stroke, so setting color recolors the whole path).',
  ),
  ...GraphicFillSchema.shape,
  ...GraphicOpacitySchema.shape,
  ...GraphicEffectsSchema.shape,
  ...GraphicStrokeSchema.shape,
  ...PathFillSchema.shape,
}).describe('Path visual overrides; fields independently override inherited defaults.');

/** 路径共享宿主配置（供内置描边与自定义路径定义扩展） */
export const PathBaseSchema = strictObject({
  ...PathStructureSchema.shape,
  ...DrawableInstanceSchema.shape,
  ...PathGeometrySchema.shape,
  ...PathDecorationSchema.shape,
  style: PathStyleSchema.optional().describe(
    'Path visual overrides; fields independently override inherited defaults.',
  ),
});

/** 内置描边路径配置 */
export const StrokePathSchema = PathBaseSchema.extend({
  kind: literal(BuiltinPath.Stroke).optional().describe('Built-in stroke path. May be omitted.'),
  children: PathStepsSchema,
  kindOptions: never({ error: '`kindOptions` is not valid for the built-in `stroke` path.' })
    .optional()
    .describe('Not accepted by the built-in stroke path.'),
}).describe('Complete source subject schema for the built-in stroke path.');

/** 自定义路径提供者配置 */
export const CustomPathSchema = PathBaseSchema.extend({
  kind: createExcludedNameSchema(
    Object.values(BuiltinPath),
    "Built-in path kind 'stroke' must match the built-in stroke path schema.",
  ).describe('Custom path provider name registered via CompileOptions.paths.'),
  kindOptions: JsonObjectSchema.optional().describe('JSON-safe option object consumed by the selected path provider.'),
}).describe('Custom path selected by its registered kind.');

/** 路径配置（内置描边路径与自定义路径提供者的双轨联合） */
export const PathSchema = union([StrokePathSchema, CustomPathSchema]).describe(
  'Built-in stroke path (requires children and forbids kindOptions) or custom path provider.',
);

/** 路径整条缩放类型：number（等比）或 {x,y}（非等比） */
export type IRPathScale = ZodInfer<typeof PathScaleSchema>;

/** Path 共享宿主 schema 的输出类型：供 kind 派生与特殊形态使用 */
export type IRPathBase = ZodInfer<typeof PathBaseSchema>;

/** 路径：由若干 step 动作（move/line/...）组成并携带 children */
export type IRPath = Omit<IRPathBase, 'children'> & {
  /** 按执行顺序排列的路径步骤 */
  children: Array<IRStep>;
};

export type IRPathStyle = ZodInfer<typeof PathStyleSchema>;
