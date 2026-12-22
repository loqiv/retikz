import { ArrowStyleSchema, PathLabelPosition, Side, TextBlockSchema } from '@retikz/core';
import { NonBlankStringSchema, NonNegativeNumberSchema, NormalizedFractionSchema } from '@retikz/foundation';
import { LayoutGapSchema } from '@retikz/layout';
import type { infer as ZodInfer } from 'zod';
import {
  boolean,
  discriminatedUnion,
  enum as zodEnum,
  literal,
  number,
  object,
  strictObject,
  string,
  union,
} from 'zod';

import { textBlockHasContent } from '../../../shared';
import { PlotLayerSchema } from '../../plot/layer';
import { GuideLineStyleSchema, GuideTextStyleSchema, PlotGuide } from '../shared';
import {
  AxisCrossingCorner,
  AxisCrossingLabelPolicy,
  AxisCrossingTickPolicy,
  AxisPlacementKind,
  AxisTickLabelOverflow,
  AxisTitleAnchor,
  AxisTitleBaseline,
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

/** 校验可 JSON 序列化的坐标轴辅助值 */
export const AxisGuideValueSchema = union([string(), number()]).describe('JSON-safe axis guide value');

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

/** 校验坐标轴的自动放置、图区方位、坐标原生边或笛卡尔原点模式 */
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

/** 校验轴基线样式与端点箭头 */
export const AxisLineSchema = GuideLineStyleSchema.extend({
  arrow: AxisLineArrowSchema.optional().describe('Axis endpoint arrows by negative / positive direction'),
})
  .strict()
  .describe('Axis baseline line style and endpoint arrows');

const AxisTitleTextSchema = TextBlockSchema.refine(textBlockHasContent, {
  message: 'axis title text must not be empty',
});

const AxisTitlePlacementSchema = union([zodEnum(PathLabelPosition), NormalizedFractionSchema]).describe(
  'Axis title position along the baseline: keyword or normalized number from negative to positive direction',
);

const AxisTitleAnchorAlignSchema = zodEnum([AxisTitleAnchor.Start, AxisTitleAnchor.Center, AxisTitleAnchor.End]);

const AxisTitleAnchorBaselineSchema = zodEnum(AxisTitleBaseline);

const AxisTitleAnchorObjectSchema = strictObject({
  align: AxisTitleAnchorAlignSchema.optional().describe('Horizontal title anchor relative to the axis direction'),
  baseline: AxisTitleAnchorBaselineSchema.optional().describe(
    'Vertical title baseline hint reserved for text renderers',
  ),
})
  .refine(
    anchor => anchor.align !== undefined || anchor.baseline !== undefined,
    'axis title anchor object requires align or baseline',
  )
  .describe('Structured axis title text anchor');

const AxisTitleAnchorSchema = union([zodEnum(AxisTitleAnchor), AxisTitleAnchorObjectSchema]).describe(
  'Axis title anchor: auto/start/center/end shorthand or structured anchor object',
);

const AxisTitleShiftSchema = strictObject({
  along: number().optional().describe('Additional shift along the axis positive direction, in user units'),
  normal: number().optional().describe('Additional shift along the outward axis normal, in user units'),
})
  .refine(shift => shift.along !== undefined || shift.normal !== undefined, 'axis title shift requires along or normal')
  .describe('Axis title local offset in axis tangent/normal coordinates');

const AxisTitleLayoutSchema = union([
  literal(false),
  strictObject({
    reserveSpace: boolean().optional().describe('Whether this title should participate in layout reservation'),
    avoidTickLabels: boolean().optional().describe('Whether auto layout should avoid tick label bands'),
    avoidLineMarks: boolean().optional().describe('Whether auto layout should avoid axis line endpoint marks'),
    overflow: zodEnum(AxisTickLabelOverflow).optional().describe('How title overflow near axis endpoints is handled'),
  }),
]).describe('Axis title adaptive layout policy');

/** 校验坐标轴标题文本、外观及放置方式 */
export const AxisTitleSchema = strictObject({
  text: AxisTitleTextSchema.describe('Axis title text block'),
  padding: LayoutGapSchema.optional().describe('Padding from the tick label band to the title center, in user units'),
  placement: AxisTitlePlacementSchema.optional().describe('Axis title position along the axis baseline; omit = midway'),
  orientation: zodEnum(AxisTitleOrientation).optional().describe('Axis title rotation strategy; omit = auto'),
  rotate: number().optional().describe('Axis title rotation in degrees around the title center'),
  anchor: AxisTitleAnchorSchema.optional().describe('Axis title anchor relative to the title position'),
  shift: AxisTitleShiftSchema.optional().describe('Axis title local tangent/normal offset'),
  layout: AxisTitleLayoutSchema.optional().describe('Axis title adaptive layout policy'),
  ...GuideTextStyleSchema.shape,
}).describe('Axis title text block and style');

const AxisCrossingSchema = union([
  literal(false),
  strictObject({
    value: AxisGuideValueSchema.optional().describe('Axis value treated as the crossing value; omit = 0'),
    tick: zodEnum(AxisCrossingTickPolicy)
      .optional()
      .describe('Whether to render the tick mark at the crossing value; omit = show'),
    label: zodEnum(AxisCrossingLabelPolicy)
      .optional()
      .describe('How to render the tick label at the crossing value; omit = show'),
    corner: zodEnum(AxisCrossingCorner).optional().describe('Corner used when label is corner; omit = bottom-left'),
  }).refine(crossing => crossing.corner === undefined || crossing.label === AxisCrossingLabelPolicy.Corner, {
    path: ['corner'],
    error: 'axis crossing corner is only valid when label is corner',
  }),
]).describe('Axis crossing tick and label conflict policy');

/** 校验由绑定维度比例尺派生的坐标轴、标签与可选对齐网格 */
export const AxisGuideSchema = object({
  type: literal(PlotGuide.Axis).describe(
    'Discriminator: a coordinate axis (axis line + ticks + tick labels, with optional aligned grid lines)',
  ),
  dimension: NonBlankStringSchema.describe(
    'Coordinate position role this axis visualizes; resolved against the active CoordinateDefinition.roles at lowering time, not a fixed screen orientation',
  ),
  id: NonBlankStringSchema.optional().describe('Optional guide handle used as the axis scope id and anchor target'),
  coordinateView: NonBlankStringSchema.optional().describe(
    'Coordinate view id this axis is bound to; omit to use the plot composition default view',
  ),
  layer: PlotLayerSchema.optional().describe(
    'Semantic plot layer override applied to the generated axis scope; axis grid keeps the grid layer',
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

/** 坐标轴引导组件 IR，包含轴线、刻度、标签与可选网格 */
export type IRPlotAxisGuide = ZodInfer<typeof AxisGuideSchema>;
