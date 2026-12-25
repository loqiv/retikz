import { NormalizedFractionSchema } from '@retikz/foundation';
import type { RefinementCtx } from 'zod';
import { boolean, enum as zodEnum, literal, strictObject, union } from 'zod';

import { ViewTargetSelectorSchema } from '../../view';
import { GuideLineStyleSchema, GuideTickSourceSchema, hasExplicitGuideTickSource } from '../_shared';
import { AxisGridApplyTo } from './constants';
import { AxisTickDensitySchema } from './ticks';

const refineAxisGridProjection = (grid: { applyTo?: string; select?: unknown }, ctx: RefinementCtx): void => {
  if (grid.applyTo === AxisGridApplyTo.Selected && grid.select === undefined) {
    ctx.addIssue({
      code: 'custom',
      path: ['select'],
      message: 'selected axis grid requires a select target selector',
    });
  }

  if (grid.applyTo !== AxisGridApplyTo.Selected && grid.select !== undefined) {
    ctx.addIssue({
      code: 'custom',
      path: ['select'],
      message: 'axis grid select is only valid when applyTo is selected',
    });
  }
};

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

/** 坐标轴网格投影配置 */
export const AxisGridSchema = strictObject({
  applyTo: zodEnum(AxisGridApplyTo)
    .optional()
    .describe('Where this axis grid is projected; omit to use view.policy.grid or arrangement defaults'),
  select: ViewTargetSelectorSchema.optional().describe('Explicit target selector; required when applyTo is selected'),
})
  .superRefine(refineAxisGridProjection)
  .describe('Axis grid projection configuration');

/** 坐标轴网格完整配置 */
export const AxisGridComponentSchema = strictObject({
  ...AxisGridSchema.shape,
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
})
  .superRefine(refineAxisGridProjection)
  .describe('Axis grid projection, tick source, and line style configuration');
