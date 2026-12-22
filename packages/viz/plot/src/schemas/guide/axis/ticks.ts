import { GraphicFillSchema, GraphicOpacitySchema, GraphicStrokeSchema, ShapeValueSchema } from '@retikz/core';
import { NonBlankStringSchema, NonNegativeNumberSchema, PositiveIntegerSchema } from '@retikz/foundation';
import { LayoutGapSchema } from '@retikz/layout';
import { array, boolean, discriminatedUnion, enum as zodEnum, literal, number, strictObject, union } from 'zod';

import {
  GuideLineStyleSchema,
  GuideTextStyleSchema,
  GuideTickLabelFormatSchema,
  GuideTickSourceSchema,
} from '../shared';
import {
  AxisTickDensityKind,
  AxisTickEndpointAffect,
  AxisTickLabelHideStrategy,
  AxisTickLabelOrientation,
  AxisTickLabelOverflow,
  AxisTickMarkKind,
  AxisTickShapeOrientation,
} from './constants';

/** 校验从候选刻度筛选可见刻度的密度策略 */
export const AxisTickDensitySchema = discriminatedUnion('kind', [
  strictObject({ kind: literal(AxisTickDensityKind.All).describe('Render all candidate ticks') }),
  strictObject({
    kind: literal(AxisTickDensityKind.Sample).describe('Deterministically sample candidate ticks'),
    maxCount: PositiveIntegerSchema.optional().describe('Hard upper bound for visible ticks'),
    minGap: NonNegativeNumberSchema.optional().describe('Minimum projected gap between adjacent visible ticks'),
    preserveEnds: boolean()
      .optional()
      .describe('Whether to always preserve first and last candidate ticks; omit = true'),
  }).refine(
    density => density.maxCount !== undefined || density.minGap !== undefined,
    'sample tick density requires maxCount or minGap',
  ),
]).describe('Candidate tick to visible tick density strategy');

const AxisTickEndpointPolicySchema = union([
  literal(false),
  strictObject({
    hideWhenArrow: boolean().optional().describe('Hide endpoint ticks near axis arrows; omit = true'),
    distance: NonNegativeNumberSchema.optional().describe(
      'Endpoint distance threshold in user units; omit = derived from arrow and tick size',
    ),
    affect: zodEnum(AxisTickEndpointAffect).optional().describe('Which tick artifacts are hidden; omit = mark'),
  }),
]).describe('Endpoint tick hiding policy near axis arrow endpoints');

const AxisTickLineMarkSchema = strictObject({
  kind: literal(AxisTickMarkKind.Line).describe('Line tick mark'),
  length: NonNegativeNumberSchema.optional().describe('Line tick length in user units'),
  line: union([literal(false), GuideLineStyleSchema])
    .optional()
    .describe('Line tick style; false hides line marks'),
}).describe('Line tick mark configuration');

const axisTickShapeMarkBase = {
  size: NonNegativeNumberSchema.optional().describe('Uniform shape tick size in user units'),
  width: NonNegativeNumberSchema.optional().describe('Shape tick width; overrides size for width'),
  height: NonNegativeNumberSchema.optional().describe('Shape tick height; overrides size for height'),
  offset: NonNegativeNumberSchema.optional().describe(
    'Shape center offset along the tick normal; omit = half effective size',
  ),
  orientation: zodEnum(AxisTickShapeOrientation).optional().describe('Shape tick rotation strategy; omit = fixed'),
  rotate: number().optional().describe('Additional rotation in degrees'),
  ...GraphicFillSchema.shape,
  ...GraphicStrokeSchema.shape,
  ...GraphicOpacitySchema.shape,
};

const AxisTickBuiltinShapeMarkSchema = strictObject({
  kind: zodEnum([
    AxisTickMarkKind.Circle,
    AxisTickMarkKind.Square,
    AxisTickMarkKind.Triangle,
    AxisTickMarkKind.Diamond,
  ]).describe('Builtin shape tick mark kind'),
  ...axisTickShapeMarkBase,
}).describe('Builtin shape tick mark configuration');

const AxisTickCustomShapeMarkSchema = strictObject({
  kind: literal(AxisTickMarkKind.Custom).describe('Custom core Node shape tick mark'),
  shape: ShapeValueSchema.describe('Core shape reference used by this tick mark'),
  ...axisTickShapeMarkBase,
}).describe('Custom shape tick mark configuration');

/** 校验刻度标记开关及其形状配置 */
export const AxisTickMarkSchema = union([
  literal(false),
  AxisTickLineMarkSchema,
  AxisTickBuiltinShapeMarkSchema,
  AxisTickCustomShapeMarkSchema,
]).describe('Axis tick mark switch and shape configuration');

/** 校验坐标轴刻度来源、密度与标记样式 */
export const AxisTicksSchema = strictObject({
  ...GuideTickSourceSchema.shape,
  length: NonNegativeNumberSchema.optional().describe('Tick mark length in user units'),
  line: union([literal(false), GuideLineStyleSchema])
    .optional()
    .describe('Tick line style; false hides tick marks but leaves labels available'),
  density: AxisTickDensitySchema.optional().describe('Visible tick density strategy; omit = all candidate ticks'),
  endpoint: AxisTickEndpointPolicySchema.optional().describe('Endpoint tick hiding policy near axis arrows'),
  mark: AxisTickMarkSchema.optional().describe(
    'Unified tick mark slot; omit uses length / line shorthand as a line mark',
  ),
})
  .superRefine((ticks, ctx) => {
    if (ticks.mark !== undefined && ticks.length !== undefined) {
      ctx.addIssue({
        code: 'custom',
        path: ['length'],
        message: 'ticks.length cannot be used together with ticks.mark',
      });
    }

    if (ticks.mark !== undefined && ticks.line !== undefined) {
      ctx.addIssue({
        code: 'custom',
        path: ['line'],
        message: 'ticks.line cannot be used together with ticks.mark',
      });
    }
  })
  .describe('Axis tick source and tick mark style');

/** 校验刻度标签自动尝试的旋转角度与失败恢复策略 */
export const AxisTickLabelAutoRotateSchema = strictObject({
  angles: array(number()).min(1).optional().describe('Candidate label rotation angles in degrees'),
  recoverWhenFailed: boolean()
    .optional()
    .describe('Whether to fall back to the original angle when all candidates overlap; omit = true'),
}).describe('Axis tick label auto-rotation strategy');

/** 校验刻度标签重叠隐藏与首末项保留策略 */
export const AxisTickLabelAutoHideSchema = strictObject({
  strategy: zodEnum(AxisTickLabelHideStrategy).optional().describe('Overlap hiding strategy; omit = greedy'),
  preserveEnds: boolean()
    .optional()
    .describe('Whether first and last labels should be preserved when possible; omit = true'),
  separation: NonNegativeNumberSchema.optional().describe(
    'Minimum separation between label boxes in user units; omit = 0',
  ),
}).describe('Axis tick label overlap hiding strategy');

/** 校验刻度标签越界处理及容差 */
export const AxisTickLabelBoundsSchema = strictObject({
  overflow: zodEnum(AxisTickLabelOverflow)
    .optional()
    .describe('How labels outside the axis span are handled; omit = flush'),
  tolerance: NonNegativeNumberSchema.optional().describe('Overflow tolerance in user units; omit = 1'),
}).describe('Axis tick label boundary handling strategy');

/** 校验刻度标签自适应旋转、隐藏、边界与采样策略 */
export const AxisTickLabelLayoutSchema = union([
  literal(false),
  strictObject({
    rotate: union([literal(false), AxisTickLabelAutoRotateSchema])
      .optional()
      .describe('Auto-rotation strategy; false disables auto rotation'),
    hide: union([literal(false), AxisTickLabelAutoHideSchema])
      .optional()
      .describe('Overlap hiding strategy; false keeps all labels'),
    bounds: union([literal(false), AxisTickLabelBoundsSchema])
      .optional()
      .describe('Axis-span boundary strategy; false disables boundary handling'),
    sampleSize: PositiveIntegerSchema.optional().describe('Number of labels sampled while choosing auto rotation'),
  }),
]).describe('Axis tick label adaptive layout strategy');

/** 校验刻度标签样式，文本内容由最终刻度集合产生 */
export const AxisTickLabelsSchema = strictObject({
  ...GuideTickLabelFormatSchema.shape,
  gap: LayoutGapSchema.optional().describe('Gap between tick end and tick label center, in user units'),
  orientation: zodEnum(AxisTickLabelOrientation)
    .optional()
    .describe('Explicit tick label orientation strategy; omit = horizontal with optional adaptive layout rotation'),
  rotate: number().optional().describe('Tick label rotation in degrees around the label center'),
  anchor: NonBlankStringSchema.optional().describe('Semantic text anchor hint reserved for theme/layout resolvers'),
  layout: AxisTickLabelLayoutSchema.optional().describe('Adaptive tick label rotation, hiding, and boundary handling'),
  ...GuideTextStyleSchema.shape,
}).describe('Axis tick label style. Text content comes from the resolved tick set');
