import {
  DrawableInstanceSchema,
  LabelVisualStyleSchema,
  NodeTextAlign,
  NonZeroVector2Schema,
  PathSchema,
  PathTransformSchema,
  PositionSchema,
  TextBlockSchema,
} from '@retikz/core';
import {
  NonNegativeIntegerSchema,
  NonNegativeNumberSchema,
  NormalizedFractionSchema,
  PositiveNumberSchema,
} from '@retikz/foundation';
import { array, boolean, enum as zodEnum, literal, number, strictObject, tuple, union } from 'zod';
import type { input as ZodInput } from 'zod';

import { STANDARD_NAMESPACE } from '../_shared';
import {
  RibbonAlignment,
  RibbonArcBend,
  RibbonArcSide,
  RibbonArcSweep,
  RibbonArrowTip,
  RibbonCapKind,
  RibbonCrossSection,
  RibbonCurve,
  RibbonLabelPlacement,
  RibbonLabelRotate,
  RibbonLabelSide,
  RibbonSegmentCurve,
  RibbonStrokeSides,
  RibbonWidthInterpolation,
  StandardRibbonType,
} from './constants';

const DEFAULT_RIBBON_WIDTH = 24;

/** 端面截口的无向轴 */
const RibbonSectionDirectionSchema = union([
  zodEnum(['auto', 'vertical', 'horizontal']),
  number(),
  NonZeroVector2Schema,
]).describe('Cut axis in degrees or vector form. Auto uses the local normal or the tangent to a centered arc.');

const FlatCapSchema = strictObject({
  kind: literal(RibbonCapKind.Flat).describe('Cut directly across the endpoint.'),
});

const SquareCapSchema = strictObject({
  kind: literal(RibbonCapKind.Square).describe('Extend both edges with a rectangular cap.'),
  length: NonNegativeNumberSchema.optional().describe('Outward extension, defaulting to half the endpoint width.'),
});

const RoundCapSchema = strictObject({
  kind: literal(RibbonCapKind.Round).describe('Close the end with an outward semicircle.'),
});

const CenterArcCapSchema = strictObject({
  kind: literal(RibbonCapKind.Arc).describe('Follow a circle around a known center.'),
  center: PositionSchema.describe('Circle center in local coordinates, also a possible shared chord focus.'),
  side: zodEnum(RibbonArcSide)
    .default(RibbonArcSide.Inner)
    .describe('Route the ribbon toward or away from the center.'),
});

const BulgeArcCapSchema = strictObject({
  kind: literal(RibbonCapKind.Arc).describe('Set arc curvature by signed sagitta.'),
  bulge: number().describe('Signed height from the chord, positive outward and negative inward.'),
});

const RadiusArcCapSchema = strictObject({
  kind: literal(RibbonCapKind.Arc).describe('Join the attachments with a fixed-radius arc.'),
  radius: PositiveNumberSchema.describe('Circle radius, at least half the distance between attachments.'),
  bend: zodEnum(RibbonArcBend).default(RibbonArcBend.Outward).describe('Side of the cut on which the arc bows.'),
  sweep: zodEnum(RibbonArcSweep).default(RibbonArcSweep.Short).describe('Select the minor or major arc.'),
});

const ArrowCapSchema = strictObject({
  kind: literal(RibbonCapKind.Arrow).describe('Terminate the ribbon with an arrowhead.'),
  length: PositiveNumberSchema.optional().describe('Axial distance from the arrow base to its tip.'),
  wing: PositiveNumberSchema.optional().describe('Lateral span of the arrow wings.'),
  tip: zodEnum(RibbonArrowTip)
    .default(RibbonArrowTip.Align)
    .describe('Align the tip with the endpoint or extend beyond it.'),
});

const ChevronCapSchema = strictObject({
  kind: literal(RibbonCapKind.Chevron).describe('Cut a V-shaped notch into the ribbon.'),
  depth: NonNegativeNumberSchema.optional().describe('Notch depth, defaulting to 35% of the endpoint width.'),
});

/** 端面简写和各类断面的独立参数 */
export const RibbonCapSchema = union([
  zodEnum([RibbonCapKind.Flat, RibbonCapKind.Square, RibbonCapKind.Round, RibbonCapKind.Arrow, RibbonCapKind.Chevron]),
  FlatCapSchema,
  SquareCapSchema,
  RoundCapSchema,
  CenterArcCapSchema,
  BulgeArcCapSchema,
  RadiusArcCapSchema,
  ArrowCapSchema,
  ChevronCapSchema,
]).describe('Cap profile. Specify an arc by exactly one of center, bulge or radius.');

const PointFieldsSchema = strictObject({
  position: PositionSchema.describe('Key point in local Cartesian coordinates.'),
  width: NonNegativeNumberSchema.optional().describe('Full ribbon width at this point, overriding the global width.'),
  tangent: union([number(), NonZeroVector2Schema])
    .optional()
    .describe(
      'Explicit forward tangent as clockwise degrees from +x or a nonzero vector, including loop turn direction.',
    ),
});

const incomingSegmentFields = {
  curve: zodEnum(RibbonSegmentCurve)
    .optional()
    .describe('Connection from the previous point, overriding the global curve.'),
  tension: PositiveNumberSchema.optional().describe('Tension override for the incoming segment.'),
};

const WaypointFieldsSchema = PointFieldsSchema.extend(incomingSegmentFields);

const StartFieldsSchema = PointFieldsSchema.extend({
  direction: RibbonSectionDirectionSchema.default('auto').describe(
    'Cut axis guiding the departure curve. A straight segment stays straight.',
  ),
  cap: RibbonCapSchema.default(RibbonCapKind.Flat).describe('Profile connecting the two ribbon edges at the start.'),
});

const EndFieldsSchema = PointFieldsSchema.extend({
  direction: RibbonSectionDirectionSchema.default('auto').describe(
    'Cut axis guiding the arrival curve. A straight segment stays straight.',
  ),
  cap: RibbonCapSchema.default(RibbonCapKind.Flat).describe('Profile connecting the two ribbon edges at the end.'),
  ...incomingSegmentFields,
});

/** 流带起点：坐标简写或带宽度、切线、截口与断面的完整声明 */
export const RibbonStartSchema = union([PositionSchema, StartFieldsSchema]).describe(
  'Start endpoint in local Cartesian coordinates, with optional width, tangent, cut axis and cap.',
);

/** 流带终点：坐标简写或带宽度、切线、截口、断面与末段入段曲线的完整声明 */
export const RibbonEndSchema = union([PositionSchema, EndFieldsSchema]).describe(
  'End endpoint in local Cartesian coordinates, with optional width, tangent, cut axis, cap and incoming curve.',
);

/** 流带起止点之间的可选中间经由点 */
export const RibbonViaSchema = union([PositionSchema, WaypointFieldsSchema]).describe(
  'Intermediate waypoint between start and end, optionally overriding its incoming curve and tension.',
);

const SegmentPositionSchema = strictObject({
  segment: NonNegativeIntegerSchema.describe(
    'Zero-based segment index (0 is start to via[0], or start to end when via is omitted).',
  ),
  offset: NormalizedFractionSchema.default(0.5).describe('Arc-length fraction within this segment.'),
});

const AlongPositionSchema = union([NormalizedFractionSchema, SegmentPositionSchema])
  .default(0.5)
  .describe('Arc-length fraction of the whole spine or of one segment.');

const LabelBaseSchema = strictObject({
  ...LabelVisualStyleSchema.shape,
  text: TextBlockSchema.describe('Text block attached to the ribbon.'),
  align: zodEnum(NodeTextAlign).default(NodeTextAlign.Middle).describe('Horizontal text anchor at the label position.'),
  rotate: union([zodEnum(RibbonLabelRotate), number()])
    .default(RibbonLabelRotate.None)
    .describe('Orient by the ribbon geometry or specify clockwise degrees.'),
  keepUpright: boolean().default(true).describe('Flip upside-down text by half a turn.'),
});

const LabelDistanceSchema = NonNegativeNumberSchema.default(6).describe(
  'Gap from the edge or cap support line to the text box.',
);

const InsideLabelSchema = LabelBaseSchema.extend({
  position: AlongPositionSchema,
  placement: literal(RibbonLabelPlacement.Inside)
    .default(RibbonLabelPlacement.Inside)
    .describe('Center the label within the band.'),
});

const OutsideLabelSchema = LabelBaseSchema.extend({
  position: AlongPositionSchema,
  placement: literal(RibbonLabelPlacement.Outside).describe('Place the label beyond a side edge.'),
  side: zodEnum(RibbonLabelSide).default(RibbonLabelSide.Left).describe('Side relative to forward travel.'),
  distance: LabelDistanceSchema,
});

const EndpointLabelSchema = LabelBaseSchema.extend({
  position: zodEnum(['start', 'end']).describe('Use the outermost support line of the selected cap.'),
  placement: zodEnum(RibbonLabelPlacement)
    .default(RibbonLabelPlacement.Outside)
    .describe('Side of the support line occupied by the text.'),
  distance: LabelDistanceSchema,
});

/** 沿带带内、沿带带外或端面支撑线上的标签 */
export const RibbonLabelSchema = union([InsideLabelSchema, OutsideLabelSchema, EndpointLabelSchema]).describe(
  'Label attached along the band or to the support line of a finished cap.',
);

/** 按全带弧长定位的宽度控制点 */
export const RibbonWidthStopSchema = strictObject({
  offset: NormalizedFractionSchema.describe('Fraction of total spine length measured from the start.'),
  width: NonNegativeNumberSchema.describe('Full width at this offset, including zero for a pinch.'),
}).describe('Width constraint independent of the spine waypoints.');

const WidthStopsSchema = array(RibbonWidthStopSchema).superRefine((stops, context) => {
  for (let index = 1; index < stops.length; index++) {
    if (stops[index].offset <= stops[index - 1].offset) {
      context.addIssue({
        code: 'custom',
        path: [index, 'offset'],
        message: 'Width stop offsets must be strictly increasing.',
      });
    }
  }
});

const RibbonWidthConfigSchema = strictObject({
  value: NonNegativeNumberSchema.default(DEFAULT_RIBBON_WIDTH).describe(
    'Default full width applied when an endpoint has no explicit width or stop.',
  ),
  stops: WidthStopsSchema.optional().describe('Additional width constraints in strictly increasing offset order.'),
  interpolation: zodEnum(RibbonWidthInterpolation)
    .default(RibbonWidthInterpolation.Smooth)
    .describe('Interpolate width along arc length. Smooth uses cubic smoothstep.'),
});

/** 流带全局带宽：数值简写或含默认值、弧长停靠点与插值方式的配置对象 */
export const RibbonWidthSchema = union([NonNegativeNumberSchema, RibbonWidthConfigSchema]).describe(
  'Global ribbon width as a constant number (defaults to 24) or an object with fallback value, arc-length stops, and interpolation.',
);

/** 标准流带的持久化配置 */
export const RibbonSchema = strictObject({
  namespace: literal(STANDARD_NAMESPACE).describe('Composite namespace for Standard drawing capabilities.'),
  type: literal(StandardRibbonType.Ribbon).describe('Discriminator for a single ribbon.'),
  ...DrawableInstanceSchema.shape,
  ...PathTransformSchema.shape,
  start: RibbonStartSchema,
  end: RibbonEndSchema,
  via: array(RibbonViaSchema).optional().describe('Optional intermediate waypoints between start and end.'),
  curve: zodEnum(RibbonCurve)
    .default(RibbonCurve.SCurve)
    .describe(
      'Default segment connection. Under direction auto, s-curve infers horizontal or vertical tangents from the dominant axis.',
    ),
  tension: PositiveNumberSchema.optional().describe(
    'Curve tension. Defaults to 0.5 for S-curves, 2/3 for chords and 1 for smooth curves.',
  ),
  focus: PositionSchema.optional().describe('Chord convergence point, inferred from a shared arc center when omitted.'),
  width: RibbonWidthSchema.default(DEFAULT_RIBBON_WIDTH),
  align: zodEnum(RibbonAlignment)
    .default(RibbonAlignment.Center)
    .describe('Distribute width relative to the forward spine.'),
  crossSection: zodEnum(RibbonCrossSection)
    .default(RibbonCrossSection.Normal)
    .describe('Expand along local normals or interpolate between the two cut axes.'),
  label: union([RibbonLabelSchema, tuple([RibbonLabelSchema]).rest(RibbonLabelSchema)])
    .optional()
    .describe('Labels on the band, beside it or at either end.'),
  style: PathSchema.shape.style.describe(
    'Ribbon paint. Fill defaults to scoped fill, authored color or subtle foreground. Stroke inherits scoped stroke or defaults to none.',
  ),
  strokeSides: zodEnum(RibbonStrokeSides)
    .default(RibbonStrokeSides.All)
    .describe('Stroke the complete outline, only the two side edges, or only the two end caps.'),
}).describe('A variable-width ribbon between start and end in local Cartesian coordinates.');

export type IRRibbonStart = ZodInput<typeof RibbonStartSchema>;

export type IRRibbonEnd = ZodInput<typeof RibbonEndSchema>;

export type IRRibbonVia = ZodInput<typeof RibbonViaSchema>;

export type IRRibbonCap = ZodInput<typeof RibbonCapSchema>;

export type IRRibbonLabel = ZodInput<typeof RibbonLabelSchema>;

export type IRRibbonWidthStop = ZodInput<typeof RibbonWidthStopSchema>;

export type IRRibbonWidth = ZodInput<typeof RibbonWidthSchema>;

export type IRRibbon = ZodInput<typeof RibbonSchema>;

/** 由流带工厂补齐命名空间和组件类型的输入 */
export type InputRibbonConfig = Omit<IRRibbon, 'namespace' | 'type'>;
