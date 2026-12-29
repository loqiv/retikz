import { NormalizedFractionSchema } from '@retikz/foundation';
import type { infer as ZodInfer } from 'zod';
import { boolean, enum as zodEnum, literal, strictObject, union } from 'zod';

import { ViewTargetSelectorSchema } from '../../view';
import { GuideLineStyleSchema, GuideTickSourceSchema, hasExplicitGuideTickSource } from '../_shared';
import { AxisGridApplyTo } from './constants';
import { AxisTickDensitySchema } from './ticks';

const AxisMinorGridSchema = strictObject({
  ...GuideLineStyleSchema.shape,
  ticks: GuideTickSourceSchema.refine(
    hasExplicitGuideTickSource,
    'minor axis grid ticks requires count, values, or interval',
  ).describe('Minor grid tick source'),
  density: AxisTickDensitySchema.optional().describe(
    'Visible minor grid tick density strategy; omit = all candidate minor ticks',
  ),
  bandPosition: NormalizedFractionSchema.optional().describe(
    'Position inside a band scale used by minor grid lines; omit = parent bandPosition or 0.5',
  ),
}).describe('Minor axis grid line source and style configuration');

const UnselectedAxisGridApplyToSchema = zodEnum([AxisGridApplyTo.Local, AxisGridApplyTo.All, AxisGridApplyTo.None])
  .optional()
  .describe('Where this axis grid is projected; omit to use view.policy.grid or arrangement defaults');

const selectedAxisGridShape = {
  applyTo: literal(AxisGridApplyTo.Selected).describe('Project this axis grid only to targets matched by select'),
  select: ViewTargetSelectorSchema.describe('Explicit target selector; required when applyTo is selected'),
} as const;

/** 坐标轴网格投影配置 */
export const AxisGridSchema = union([
  strictObject({
    applyTo: UnselectedAxisGridApplyToSchema,
  }).describe('Default, local, all, or disabled axis grid projection'),
  strictObject(selectedAxisGridShape).describe('Explicitly targeted axis grid projection'),
]).describe('Axis grid projection configuration');

const axisGridComponentSharedShape = {
  ...GuideLineStyleSchema.shape,
  ticks: GuideTickSourceSchema.optional().describe('Grid tick source. Omit to reuse the visible axis ticks'),
  density: AxisTickDensitySchema.optional().describe(
    'Visible grid tick density strategy; omit = all candidate grid ticks',
  ),
  includeDomain: boolean()
    .optional()
    .describe(
      'Whether to append missing scale-range endpoints as plot-area boundaries after grid source and density; omit = false',
    ),
  bandPosition: NormalizedFractionSchema.optional().describe(
    'Position inside a band scale used by grid lines; omit = 0.5',
  ),
  minor: union([literal(false), AxisMinorGridSchema])
    .optional()
    .describe('Minor grid line configuration; false disables minor grid'),
} as const;

/** 坐标轴网格完整配置 */
export const AxisGridComponentSchema = union([
  strictObject({
    applyTo: UnselectedAxisGridApplyToSchema,
    ...axisGridComponentSharedShape,
  }).describe('Axis grid configuration without explicit target selection'),
  strictObject({
    ...selectedAxisGridShape,
    ...axisGridComponentSharedShape,
  }).describe('Axis grid configuration projected to explicitly selected targets'),
]).describe('Axis grid projection, tick source, and line style configuration');

/** 启用状态下的次网格配置 IR */
export type IRPlotAxisMinorGrid = ZodInfer<typeof AxisMinorGridSchema>;

/** 对象形态的坐标轴网格配置 IR */
export type IRPlotAxisGrid = ZodInfer<typeof AxisGridComponentSchema>;
