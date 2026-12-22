import { NonBlankStringSchema, NormalizedFractionSchema } from '@retikz/foundation';
import type { RefinementCtx } from 'zod';
import { array, boolean, enum as zodEnum, literal, null as zodNull, number, strictObject, string, union } from 'zod';

import { GuideLineStyleSchema, GuideTickSourceSchema } from '../shared';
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

  if (grid.applyTo !== undefined && grid.applyTo !== AxisGridApplyTo.Selected && grid.select !== undefined) {
    ctx.addIssue({
      code: 'custom',
      path: ['select'],
      message: 'axis grid select is only valid when applyTo is selected',
    });
  }
};

const FacetTargetValueSchema = union([string(), number(), boolean(), zodNull()]).describe(
  'JSON-safe facet value matched by an axis grid target selector',
);

const FacetTargetValueOrTupleSchema = union([FacetTargetValueSchema, array(FacetTargetValueSchema).min(1)]).describe(
  'Facet value or value tuple matched by an axis grid target selector',
);

const FacetGridTargetSelectorSchema = strictObject({
  arrangement: NonBlankStringSchema.optional().describe('Facet arrangement id to match; omit to match any facet'),
  row: FacetTargetValueOrTupleSchema.optional().describe('Facet row value to match; omit to match any row value'),
  column: FacetTargetValueOrTupleSchema.optional().describe(
    'Facet column value to match; omit to match any column value',
  ),
}).describe('Facet panel selector used by an axis grid target');

const TrackGridTargetSelectorSchema = strictObject({
  arrangement: NonBlankStringSchema.optional().describe('Track arrangement id to match; omit to match any track group'),
  id: union([NonBlankStringSchema, array(NonBlankStringSchema).min(1)])
    .optional()
    .describe('Track id or ids to match; omit to match any track'),
}).describe('Track arrangement selector used by an axis grid target');

/** 校验网格投影目标中的坐标视图、分面或共享轨道选择 */
export const GuideTargetSelectorSchema = strictObject({
  view: union([NonBlankStringSchema, array(NonBlankStringSchema).min(1)])
    .optional()
    .describe('Coordinate view id or ids to match'),
  facet: FacetGridTargetSelectorSchema.optional().describe('Facet panel target selector'),
  track: TrackGridTargetSelectorSchema.optional().describe('Track arrangement target selector'),
})
  .refine(
    selector => selector.view !== undefined || selector.facet !== undefined || selector.track !== undefined,
    'grid target selector requires view, facet, or track',
  )
  .describe('Axis grid target selector for coordinate views, facet panels, and shared tracks');

const axisGridProjectionShape = {
  applyTo: zodEnum(AxisGridApplyTo)
    .optional()
    .describe('Where this axis grid is projected; omit to use composition.resolve.grid or arrangement defaults'),
  select: GuideTargetSelectorSchema.optional().describe('Explicit target selector; required when applyTo is selected'),
} as const;

const axisGridSourceShape = {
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
} as const;

const AxisMinorGridSchema = strictObject({
  ticks: GuideTickSourceSchema.describe('Minor grid tick source'),
  density: AxisTickDensitySchema.optional().describe(
    'Visible minor grid tick density strategy; omit = all candidate minor ticks',
  ),
  bandPosition: NormalizedFractionSchema.optional().describe(
    'Position inside a band scale used by minor grid lines; omit = parent bandPosition or 0.5',
  ),
  ...GuideLineStyleSchema.shape,
}).describe('Minor axis grid line source and style configuration');

/** 校验坐标轴网格的投影配置 */
export const AxisGridSchema = strictObject(axisGridProjectionShape)
  .superRefine(refineAxisGridProjection)
  .describe('Axis grid projection configuration');

/** 校验坐标轴网格的投影、刻度来源与线条样式 */
export const AxisGridComponentSchema = strictObject({
  ...axisGridProjectionShape,
  ...axisGridSourceShape,
  minor: union([literal(false), AxisMinorGridSchema])
    .optional()
    .describe('Minor grid line configuration; false disables minor grid'),
  ...GuideLineStyleSchema.shape,
})
  .superRefine(refineAxisGridProjection)
  .describe('Axis grid projection, tick source, and line style configuration');
