import {
  ArrowStyleSchema,
  DrawableInstanceSchema,
  hasNonBlankTextBlockContent,
  PathLabelPosition,
  Side,
  TextBlockSchema,
} from '@retikz/core';
import { NonBlankStringSchema, NonNegativeNumberSchema, NormalizedFractionSchema } from '@retikz/foundation';
import { LayoutGapSchema } from '@retikz/layout';
import type { infer as ZodInfer } from 'zod';
import { boolean, discriminatedUnion, enum as zodEnum, literal, number, strictObject, union } from 'zod';

import { GuideLineStyleSchema, GuideScalarValueSchema, GuideTextStyleSchema, PlotGuide } from '../_shared';
import {
  AxisCrossingCorner,
  AxisCrossingLabelPolicy,
  AxisCrossingTickPolicy,
  AxisPlacementKind,
  AxisTitleAnchor,
  AxisTitleOrientation,
} from './constants';
import { AxisGridComponentSchema } from './grid';
import { AxisTickLabelsSchema, AxisTicksSchema } from './ticks';

const AxisAutoPlacementSchema = strictObject({
  kind: literal(AxisPlacementKind.Auto).describe(
    'Placement discriminator: infer the axis position from the coordinate system and dimension',
  ),
}).describe('Automatic axis placement');

const AxisSidePlacementSchema = strictObject({
  kind: literal(AxisPlacementKind.Side).describe(
    'Placement discriminator: place the axis on a cardinal side of the plot area',
  ),
  side: zodEnum(Side).describe('Cardinal side of the plot area: top, right, bottom, or left'),
  offset: NonNegativeNumberSchema.optional().describe(
    'Additional outward offset in user units for axes sharing the same placement key; omit = 0',
  ),
}).describe('Cardinal-side axis placement');

const AxisEdgePlacementSchema = strictObject({
  kind: literal(AxisPlacementKind.Edge).describe('Placement discriminator: place the axis on a coordinate-native edge'),
  edge: NonBlankStringSchema.describe('Coordinate-native edge id; interpreted by the active coordinate definition'),
  offset: NonNegativeNumberSchema.optional().describe(
    'Additional outward offset in user units for axes sharing the same native edge; omit = 0',
  ),
}).describe('Coordinate-native edge axis placement');

/** 坐标轴标量值（字符串或数值） */
export const AxisGuideValueSchema = GuideScalarValueSchema.describe('JSON-safe axis guide value');

const AxisOriginPlacementSchema = strictObject({
  kind: literal(AxisPlacementKind.Origin).describe(
    'Placement discriminator: place the axis at a cross-dimension data value',
  ),
  origin: AxisGuideValueSchema.optional().describe(
    'Cross-dimension data value where this axis baseline is placed; omit = 0',
  ),
  tickSide: zodEnum(Side)
    .optional()
    .describe('Side where ticks, tick labels, and title are placed relative to the origin axis'),
  offset: number().optional().describe('Additional offset from the projected origin toward tickSide; omit = 0'),
}).describe('Cartesian origin axis placement');

/** 坐标轴放置模式配置 */
export const AxisPlacementSchema = discriminatedUnion('kind', [
  AxisAutoPlacementSchema,
  AxisSidePlacementSchema,
  AxisEdgePlacementSchema,
  AxisOriginPlacementSchema,
]).describe(
  'Axis placement mode: automatic coordinate default, cardinal plot-area side, coordinate-native edge, or cartesian origin',
);

const AxisArrowEndSchema = union([boolean(), ArrowStyleSchema]).describe('Axis arrow endpoint switch or visual detail');

const AxisLineArrowSchema = strictObject({
  negative: AxisArrowEndSchema.optional().describe('Arrow at the negative axis direction endpoint'),
  positive: AxisArrowEndSchema.optional().describe('Arrow at the positive axis direction endpoint'),
})
  .refine(
    arrow => Boolean(arrow.negative || arrow.positive),
    'axis line arrow requires negative or positive arrow endpoint',
  )
  .describe('Axis endpoint arrows keyed by negative / positive axis direction');

/** 坐标轴基线样式与端点箭头配置 */
export const AxisLineSchema = strictObject({
  ...GuideLineStyleSchema.shape,
  arrow: AxisLineArrowSchema.optional().describe('Axis endpoint arrows by negative / positive direction'),
}).describe('Axis baseline line style and endpoint arrows');

const AxisTitlePlacementSchema = union([zodEnum(PathLabelPosition), NormalizedFractionSchema]).describe(
  'Axis title position along the baseline: keyword or normalized number from negative to positive direction',
);

const AxisTitleShiftSchema = strictObject({
  tangent: number().optional().describe('Additional shift along the axis tangent (positive direction), in user units'),
  normal: number().optional().describe('Additional shift along the outward axis normal, in user units'),
})
  .refine(
    shift => shift.tangent !== undefined || shift.normal !== undefined,
    'axis title shift requires tangent or normal',
  )
  .describe('Axis title local offset in axis tangent/normal coordinates');

/** 坐标轴标题配置 */
export const AxisTitleSchema = strictObject({
  ...GuideTextStyleSchema.shape,
  text: TextBlockSchema.refine(hasNonBlankTextBlockContent, {
    message: 'axis title text must not be empty',
  }).describe('Axis title text block'),
  padding: LayoutGapSchema.optional().describe('Padding from the tick label band to the title center, in user units'),
  placement: AxisTitlePlacementSchema.optional().describe('Axis title position along the axis baseline; omit = midway'),
  orientation: zodEnum(AxisTitleOrientation).optional().describe('Axis title rotation strategy; omit = auto'),
  rotate: number().optional().describe('Axis title rotation in degrees around the title center'),
  anchor: zodEnum(AxisTitleAnchor)
    .optional()
    .describe('Axis title alignment anchor along the axis direction; omit = auto'),
  shift: AxisTitleShiftSchema.optional().describe('Axis title local tangent/normal offset'),
}).describe('Axis title text block and style');

const axisCrossingCommonShape = {
  value: AxisGuideValueSchema.optional().describe('Axis value treated as the crossing value; omit = 0'),
  tick: zodEnum(AxisCrossingTickPolicy)
    .optional()
    .describe('Whether to render the tick mark at the crossing value; omit = show'),
} as const;

const AxisCrossingPolicySchema = union([
  strictObject({
    ...axisCrossingCommonShape,
    label: zodEnum([AxisCrossingLabelPolicy.Show, AxisCrossingLabelPolicy.Hide])
      .optional()
      .describe('Show or hide the tick label at the crossing value; omit = show'),
  }).describe('Crossing policy showing or hiding the crossing tick label'),
  strictObject({
    ...axisCrossingCommonShape,
    label: literal(AxisCrossingLabelPolicy.Corner).describe('Place the tick label at an axis crossing corner'),
    corner: zodEnum(AxisCrossingCorner).optional().describe('Corner used for the crossing label; omit = bottom-left'),
  }).describe('Crossing policy placing the tick label in a corner around the crossing point'),
]);

const AxisCrossingSchema = union([literal(false), AxisCrossingPolicySchema]).describe(
  'Axis crossing tick and label conflict policy',
);

/** 坐标轴引导组件配置 */
export const AxisGuideSchema = strictObject({
  type: literal(PlotGuide.Axis).describe(
    'Discriminator: a coordinate axis (axis line + ticks + tick labels, with optional aligned grid lines)',
  ),
  dimension: NonBlankStringSchema.describe(
    'Coordinate position role this axis visualizes; resolved against the active CoordinateDefinition.roles at lowering time, not a fixed screen orientation',
  ),
  id: NonBlankStringSchema.optional().describe('Optional guide handle used as the axis scope id and anchor target'),
  coordinateView: NonBlankStringSchema.optional().describe(
    'Coordinate view id this axis is bound to; omit to use the plot view default view',
  ),
  zIndex: DrawableInstanceSchema.shape.zIndex.describe(
    'Core zIndex override applied to the generated axis scope; axis grid keeps the grid layer',
  ),
  placement: AxisPlacementSchema.optional().describe(
    'Axis placement mode; omit to infer an automatic placement from the active coordinate system and dimension',
  ),
  line: union([literal(false), AxisLineSchema])
    .optional()
    .describe('Axis baseline line; false hides the baseline while keeping ticks, labels, and grid available'),
  ticks: AxisTicksSchema.optional().describe(
    'Axis tick source and tick mark style. Grid lines, when enabled, sit at these same tick positions',
  ),
  crossing: AxisCrossingSchema.optional().describe('Tick and label policy at an axis crossing value'),
  tickLabels: union([literal(false), AxisTickLabelsSchema])
    .optional()
    .describe('Axis tick labels; false hides labels, an object styles and formats labels, omission inherits the theme'),
  title: union([NonBlankStringSchema, AxisTitleSchema])
    .optional()
    .describe('Axis title text or styled text block rendered near this axis; omit for no title'),
  grid: union([boolean(), AxisGridComponentSchema])
    .optional()
    .describe(
      'Whether to draw grid lines at this axis tick positions and where to project them; omission inherits theme and axis rules. Grid may override its tick source without changing axis ticks',
    ),
}).describe(
  'Axis guide: a coordinate axis (ticks + tick labels, with optional aligned grid lines), derived from the bound dimension scale',
);

/** 启用状态下的坐标轴基线样式与端点箭头 IR */
export type IRPlotAxisLine = ZodInfer<typeof AxisLineSchema>;

/** 坐标轴标题切向 / 法向局部偏移 IR */
export type IRPlotAxisTitleShift = ZodInfer<typeof AxisTitleShiftSchema>;

/** 坐标轴标题对象配置 IR */
export type IRPlotAxisTitle = ZodInfer<typeof AxisTitleSchema>;

/** 启用状态下的坐标轴交叉点刻度与标签冲突策略 IR */
export type IRPlotAxisCrossing = ZodInfer<typeof AxisCrossingPolicySchema>;

/** 坐标轴引导组件 IR，包含轴线、刻度、标签与可选网格 */
export type IRPlotAxisGuide = ZodInfer<typeof AxisGuideSchema>;
