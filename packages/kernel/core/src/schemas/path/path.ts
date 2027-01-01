import { PositiveNumberSchema } from '@retikz/foundation';
import { strictObject, union, literal, number, array } from 'zod';
import type { infer as ZodInfer } from 'zod';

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
import { StepSchema } from './step';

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
const PathStepsSchema = array(StepSchema, { error: 'Paths require `children` steps.' })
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
  children: PathStepsSchema,
});

/** 路径箭头、标签与标记配置 */
export const PathDecorationSchema = strictObject({
  arrow: PathArrowSchema.optional().describe(
    'Endpoint arrows shorten the path. Set each arrowhead’s shape and fillRule on its start or end entry, independently of path style.',
  ),
  label: union([PathLabelSchema, array(PathLabelSchema).min(1)])
    .optional()
    .describe('Label attached to this path.'),
  marks: array(PathMarkPlacementSchema)
    .optional()
    .describe(
      'Marks placed by step parameters or cumulative length on original or rounded geometry; direction follows the path tangent.',
    ),
});

/** 路径视觉样式配置 */
export const PathStyleSchema = strictObject({
  ...GraphicColorSchema.shape,
  color: GraphicColorSchema.shape.color.describe(
    'Master color for [0, 1] tint weights and fallback for unset path stroke, arrows, marks, and labels (default path style omits stroke, so setting color recolors the whole path).',
  ),
  ...GraphicFillSchema.shape,
  ...GraphicOpacitySchema.shape,
  ...GraphicEffectsSchema.shape,
  ...GraphicStrokeSchema.shape,
  ...PathFillSchema.shape,
}).describe('Path visual overrides; fields independently override inherited defaults.');

/** 由有序步骤、装饰与视觉样式组成的路径配置 */
export const PathSchema = strictObject({
  type: literal('path').describe('Discriminator marking this child as a path.'),
  ...DrawableInstanceSchema.shape,
  ...PathGeometrySchema.shape,
  ...PathDecorationSchema.shape,
  style: PathStyleSchema.optional().describe(
    'Path visual overrides; fields independently override inherited defaults.',
  ),
});

/** 路径整条缩放类型：number（等比）或 {x,y}（非等比） */
export type IRPathScale = ZodInfer<typeof PathScaleSchema>;

/** 按顺序执行步骤并绘制的路径 */
export type IRPath = ZodInfer<typeof PathSchema>;

export type IRPathStyle = ZodInfer<typeof PathStyleSchema>;
