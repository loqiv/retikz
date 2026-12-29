import { GraphicFillSchema, GraphicOpacitySchema, GraphicStrokeSchema, ShapeValueSchema } from '@retikz/core';
import { NonNegativeNumberSchema, PositiveIntegerSchema } from '@retikz/foundation';
import { LayoutGapSchema } from '@retikz/layout';
import type { infer as ZodInfer } from 'zod';
import { array, boolean, discriminatedUnion, enum as zodEnum, literal, number, strictObject, union } from 'zod';

import {
  GuideLineStyleSchema,
  GuideTextStyleSchema,
  GuideTickLabelFormatSchema,
  GuideTickSourceSchema,
} from '../_shared';
import {
  AxisTickDensityKind,
  AxisTickEndpointAffect,
  AxisTickLabelHideStrategy,
  AxisTickLabelOrientation,
  AxisTickLabelOverflow,
  AxisTickMarkKind,
  AxisTickShapeOrientation,
} from './constants';

const AxisTickEndpointSchema = strictObject({
  hideWhenArrow: boolean().optional().describe('Hide endpoint ticks near axis arrows; omit = true'),
  distance: NonNegativeNumberSchema.optional().describe(
    'Endpoint distance threshold in user units; omit = derived from arrow and tick size',
  ),
  affect: zodEnum(AxisTickEndpointAffect).optional().describe('Which tick artifacts are hidden; omit = mark'),
});

const AxisTickEndpointPolicySchema = union([literal(false), AxisTickEndpointSchema]).describe(
  'Endpoint tick hiding policy near axis arrow endpoints',
);

const AxisTickLineMarkSchema = strictObject({
  kind: literal(AxisTickMarkKind.Line).describe('Line tick mark'),
  length: NonNegativeNumberSchema.optional().describe('Line tick length in user units'),
  line: union([literal(false), GuideLineStyleSchema])
    .optional()
    .describe('Line tick style; false hides line marks'),
}).describe('Line tick mark configuration');

const AxisTickShapeMarkSchema = strictObject({
  kind: literal(AxisTickMarkKind.Shape).describe('Core Node shape tick mark'),
  ...GraphicFillSchema.shape,
  ...GraphicStrokeSchema.shape,
  ...GraphicOpacitySchema.shape,
  shape: ShapeValueSchema.describe('Core shape reference used by this tick mark'),
  size: NonNegativeNumberSchema.optional().describe('Uniform shape tick size in user units'),
  width: NonNegativeNumberSchema.optional().describe('Shape tick width; overrides size for width'),
  height: NonNegativeNumberSchema.optional().describe('Shape tick height; overrides size for height'),
  offset: NonNegativeNumberSchema.optional().describe(
    'Shape center offset along the tick normal; omit = half effective size',
  ),
  orientation: zodEnum(AxisTickShapeOrientation).optional().describe('Shape tick rotation strategy; omit = fixed'),
  rotate: number().optional().describe('Additional rotation in degrees'),
}).describe('Core Node shape tick mark configuration');

/** 坐标轴刻度密度抽样策略 */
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

/** 坐标轴刻度标记配置 */
export const AxisTickMarkSchema = union([literal(false), AxisTickLineMarkSchema, AxisTickShapeMarkSchema]).describe(
  'Axis tick mark switch and line or shape configuration',
);

const axisTicksCommonShape = {
  ...GuideTickSourceSchema.shape,
  density: AxisTickDensitySchema.optional().describe('Visible tick density strategy; omit = all candidate ticks'),
  endpoint: AxisTickEndpointPolicySchema.optional().describe('Endpoint tick hiding policy near axis arrows'),
} as const;

/** 坐标轴刻度配置 */
export const AxisTicksSchema = union([
  strictObject({
    ...axisTicksCommonShape,
    length: NonNegativeNumberSchema.optional().describe('Tick mark length in user units'),
    line: union([literal(false), GuideLineStyleSchema])
      .optional()
      .describe('Tick line style; false hides tick marks but leaves labels available'),
  }).describe('Axis tick source with optional line-tick shorthand (length / line)'),
  strictObject({
    ...axisTicksCommonShape,
    mark: AxisTickMarkSchema.describe('Unified tick mark slot (false, line mark, or shape mark)'),
  }).describe('Axis tick source with explicit unified mark configuration'),
]).describe('Axis tick source and tick mark style');

/** 刻度标签自动旋转策略 */
export const AxisTickLabelAutoRotateSchema = strictObject({
  angles: array(number()).min(1).optional().describe('Candidate label rotation angles in degrees'),
  recoverWhenFailed: boolean()
    .optional()
    .describe('Whether to fall back to the original angle when all candidates overlap; omit = true'),
}).describe('Axis tick label auto-rotation strategy');

/** 刻度标签重叠隐藏策略 */
export const AxisTickLabelAutoHideSchema = strictObject({
  strategy: zodEnum(AxisTickLabelHideStrategy).optional().describe('Overlap hiding strategy; omit = greedy'),
  preserveEnds: boolean()
    .optional()
    .describe('Whether first and last labels should be preserved when possible; omit = true'),
  separation: NonNegativeNumberSchema.optional().describe(
    'Minimum separation between label boxes in user units; omit = 0',
  ),
}).describe('Axis tick label overlap hiding strategy');

/** 刻度标签越界处理策略 */
export const AxisTickLabelBoundsSchema = strictObject({
  overflow: zodEnum(AxisTickLabelOverflow)
    .optional()
    .describe('How labels outside the axis span are handled; omit = flush'),
  tolerance: NonNegativeNumberSchema.optional().describe('Overflow tolerance in user units; omit = 1'),
}).describe('Axis tick label boundary handling strategy');

const AxisTickLabelLayoutConfigSchema = strictObject({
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
});

/** 刻度标签自适应布局策略 */
export const AxisTickLabelLayoutSchema = union([literal(false), AxisTickLabelLayoutConfigSchema]).describe(
  'Axis tick label adaptive layout strategy',
);

/** 坐标轴刻度标签配置 */
export const AxisTickLabelsSchema = strictObject({
  ...GuideTickLabelFormatSchema.shape,
  ...GuideTextStyleSchema.shape,
  gap: LayoutGapSchema.optional().describe('Gap between tick end and tick label center, in user units'),
  orientation: zodEnum(AxisTickLabelOrientation)
    .optional()
    .describe('Explicit tick label orientation strategy; omit = horizontal with optional adaptive layout rotation'),
  rotate: number().optional().describe('Tick label rotation in degrees around the label center'),
  layout: AxisTickLabelLayoutSchema.optional().describe('Adaptive tick label rotation, hiding, and boundary handling'),
}).describe('Axis tick label style. Text content comes from the resolved tick set');

/** 启用状态下的坐标轴箭头端点刻度隐藏策略 IR */
export type IRPlotAxisTickEndpoint = ZodInfer<typeof AxisTickEndpointSchema>;

/** 启用状态下的形状刻度标记配置 IR */
export type IRPlotAxisTickShapeMark = ZodInfer<typeof AxisTickShapeMarkSchema>;

/** 坐标轴刻度配置 IR */
export type IRPlotAxisTicks = ZodInfer<typeof AxisTicksSchema>;

/** 启用状态下的刻度标签自适应布局策略 IR */
export type IRPlotAxisTickLabelLayout = ZodInfer<typeof AxisTickLabelLayoutConfigSchema>;

/** 启用状态下的坐标轴刻度标签配置 IR */
export type IRPlotAxisTickLabels = ZodInfer<typeof AxisTickLabelsSchema>;
