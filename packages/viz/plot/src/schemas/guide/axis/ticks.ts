import { GraphicFillSchema, GraphicOpacitySchema, GraphicStrokeSchema, ShapeValueSchema } from '@retikz/core';
import { NonNegativeNumberSchema, PositiveIntegerSchema } from '@retikz/foundation';
import { LayoutGapSchema } from '@retikz/layout';
import type { infer as ZodInfer } from 'zod';
import { boolean, discriminatedUnion, enum as zodEnum, literal, number, strictObject, tuple, union } from 'zod';

import {
  GuideLineStyleSchema,
  GuideTextStyleSchema,
  GuideTickLabelFormatSchema,
  GuideTickSourceSchema,
} from '../_shared';
import {
  AxisTickDensityKind,
  AxisTickEndpointAffect,
  AxisTickLabelAvoidKind,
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

/** 刻度标签自动旋转避让策略 */
export const AxisTickLabelRotateStrategySchema = strictObject({
  kind: literal(AxisTickLabelAvoidKind.Rotate).describe('Auto-rotate labels across candidate angles'),
  angles: tuple([number()], number())
    .optional()
    .describe('Non-empty candidate rotation angles in degrees; omit = [0, -30, -45, -60, -90]'),
  recoverWhenFailed: boolean()
    .optional()
    .describe(
      'Whether to retain the pre-step angle when all candidate angles still overlap (false commits the last candidate); omit = true',
    ),
  sampleSize: number()
    .int()
    .min(2)
    .optional()
    .describe('Number of uniformly sampled labels (>= 2) used to pick a rotation angle; omit = all labels'),
}).describe('Axis tick label auto-rotation avoidance strategy');

/** 刻度标签法向错行避让策略 */
export const AxisTickLabelStaggerStrategySchema = strictObject({
  kind: literal(AxisTickLabelAvoidKind.Stagger).describe('Stagger overlapping labels into outward normal lanes'),
  rows: number().int().min(2).optional().describe('Maximum number of stagger lanes (>= 2); omit = 2'),
  gap: NonNegativeNumberSchema.optional().describe(
    'Normal gap between adjacent stagger lanes in user units; omit = effective tickLabelGap',
  ),
}).describe('Axis tick label normal staggering avoidance strategy');

/** 刻度标签槽宽省略避让策略 */
export const AxisTickLabelEllipsisStrategySchema = strictObject({
  kind: literal(AxisTickLabelAvoidKind.Ellipsis).describe('Constrain labels to neighbor slot width with ellipsis'),
  maxLines: PositiveIntegerSchema.optional().describe(
    'Maximum rendered lines (>= 1); omit = 1 (1 uses nowrap + ellipsis, >= 2 uses wrap + ellipsis)',
  ),
  separation: NonNegativeNumberSchema.optional().describe(
    'Minimum spacing reserved between adjacent label slots in user units; omit = 4',
  ),
}).describe('Axis tick label slot-width ellipsis avoidance strategy');

/** 刻度标签槽宽折行避让策略 */
export const AxisTickLabelWrapStrategySchema = strictObject({
  kind: literal(AxisTickLabelAvoidKind.Wrap).describe('Wrap labels to neighbor slot width without ellipsis'),
  separation: NonNegativeNumberSchema.optional().describe(
    'Minimum spacing reserved between adjacent label slots in user units; omit = 4',
  ),
}).describe('Axis tick label slot-width wrap avoidance strategy');

/** 刻度标签重叠隐藏避让策略 */
export const AxisTickLabelHideStrategySchema = strictObject({
  kind: literal(AxisTickLabelAvoidKind.Hide).describe('Deterministically hide overlapping labels'),
  strategy: zodEnum(AxisTickLabelHideStrategy).optional().describe('Overlap hiding strategy; omit = greedy'),
  preserveEnds: boolean()
    .optional()
    .describe('Preserve first and last labels on open axes, or anchor first label on closed axes; omit = true'),
  separation: NonNegativeNumberSchema.optional().describe(
    'Minimum clearance between adjacent label bounding boxes in user units; omit = 0',
  ),
}).describe('Axis tick label overlap hiding avoidance strategy');

/** 刻度标签单步避让策略判别联合 */
export const AxisTickLabelAvoidStrategySchema = discriminatedUnion('kind', [
  AxisTickLabelRotateStrategySchema,
  AxisTickLabelStaggerStrategySchema,
  AxisTickLabelEllipsisStrategySchema,
  AxisTickLabelWrapStrategySchema,
  AxisTickLabelHideStrategySchema,
]).describe('Single axis tick label overlap avoidance strategy');

/** 刻度标签越界处理策略 */
export const AxisTickLabelBoundsSchema = strictObject({
  overflow: zodEnum(AxisTickLabelOverflow)
    .optional()
    .describe('How labels outside an open straight axis span are handled; omit = flush'),
  tolerance: NonNegativeNumberSchema.optional().describe(
    'Overflow tolerance in user units when overflow is hide; omit = 1',
  ),
}).describe('Axis tick label boundary handling strategy');

const AxisTickLabelLayoutConfigSchema = strictObject({
  avoid: union([
    literal(false),
    literal('auto'),
    tuple([AxisTickLabelAvoidStrategySchema], AxisTickLabelAvoidStrategySchema),
  ])
    .optional()
    .describe('Ordered avoidance strategy chain; false disables avoidance, auto resets to geometry default'),
  bounds: union([literal(false), literal('auto'), AxisTickLabelBoundsSchema])
    .optional()
    .describe('Axis-span boundary strategy; false disables bounds, auto resets to open-straight flush'),
});

/** 刻度标签自适应布局策略 */
export const AxisTickLabelLayoutSchema = union([
  literal(false),
  literal('auto'),
  AxisTickLabelLayoutConfigSchema,
]).describe('Axis tick label adaptive layout: false disables all, auto resets to default, or configure avoid/bounds');

/** 坐标轴刻度标签配置 */
export const AxisTickLabelsSchema = strictObject({
  ...GuideTickLabelFormatSchema.shape,
  ...GuideTextStyleSchema.shape,
  gap: LayoutGapSchema.optional().describe('Normal clearance between tick end and tick label near edge, in user units'),
  orientation: zodEnum(AxisTickLabelOrientation)
    .optional()
    .describe('Explicit tick label orientation strategy; omit = horizontal with optional adaptive layout rotation'),
  rotate: number().optional().describe('Tick label rotation in degrees around the label center'),
  layout: AxisTickLabelLayoutSchema.optional().describe(
    'Adaptive tick label avoidance strategy chain and axis-span boundary handling',
  ),
}).describe('Axis tick label style. Text content comes from the resolved tick set');

/** 启用状态下的坐标轴箭头端点刻度隐藏策略 IR */
export type IRPlotAxisTickEndpoint = ZodInfer<typeof AxisTickEndpointSchema>;

/** 启用状态下的形状刻度标记配置 IR */
export type IRPlotAxisTickShapeMark = ZodInfer<typeof AxisTickShapeMarkSchema>;

/** 坐标轴刻度配置 IR */
export type IRPlotAxisTicks = ZodInfer<typeof AxisTicksSchema>;

/** 刻度标签自动旋转避让策略 IR */
export type IRPlotAxisTickLabelRotateStrategy = ZodInfer<typeof AxisTickLabelRotateStrategySchema>;

/** 刻度标签法向错行避让策略 IR */
export type IRPlotAxisTickLabelStaggerStrategy = ZodInfer<typeof AxisTickLabelStaggerStrategySchema>;

/** 刻度标签槽宽省略避让策略 IR */
export type IRPlotAxisTickLabelEllipsisStrategy = ZodInfer<typeof AxisTickLabelEllipsisStrategySchema>;

/** 刻度标签槽宽折行避让策略 IR */
export type IRPlotAxisTickLabelWrapStrategy = ZodInfer<typeof AxisTickLabelWrapStrategySchema>;

/** 刻度标签重叠隐藏避让策略 IR */
export type IRPlotAxisTickLabelHideStrategy = ZodInfer<typeof AxisTickLabelHideStrategySchema>;

/** 刻度标签单步避让策略联合 IR */
export type IRPlotAxisTickLabelAvoidStrategy = ZodInfer<typeof AxisTickLabelAvoidStrategySchema>;

/** 启用状态下的刻度标签轴端越界策略 IR */
export type IRPlotAxisTickLabelBounds = ZodInfer<typeof AxisTickLabelBoundsSchema>;

/** 启用状态下的刻度标签自适应布局策略 IR */
export type IRPlotAxisTickLabelLayout = ZodInfer<typeof AxisTickLabelLayoutConfigSchema>;

/** 启用状态下的坐标轴刻度标签配置 IR */
export type IRPlotAxisTickLabels = ZodInfer<typeof AxisTickLabelsSchema>;
