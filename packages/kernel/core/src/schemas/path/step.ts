import type { ValueOf } from '@retikz/foundation';
import { NormalizedFractionSchema, PositiveNumberSchema } from '@retikz/foundation';
import type { ZodType, infer as ZodInfer } from 'zod';
import { array, discriminatedUnion, literal, number, strictObject, union, enum as zodEnum } from 'zod';

import {
  DEFAULT_BEND_ANGLE,
  DEFAULT_BEND_IN_ANGLE,
  DEFAULT_BEND_LOOSENESS,
  DEFAULT_BEND_OUT_ANGLE,
} from '../../shared/geometry';
import { PositionSchema } from '../position/position';
import { NodeTargetSchema } from '../position/target';
import { CornerRadiusSchema } from '../style/primitives';
import { PathLabelSchema } from './label';
import { TargetSchema } from './target';

/** 折线路径采用的水平与垂直分段顺序 */
export const FoldStepVia = {
  /** 先水平后垂直 */
  HorizontalThenVertical: '-|',
  /** 先垂直后水平 */
  VerticalThenHorizontal: '|-',
  /** 水平、垂直、水平三段连接 */
  HorizontalVerticalHorizontal: '-|-',
  /** 垂直、水平、垂直三段连接 */
  VerticalHorizontalVertical: '|-|',
} as const;

export type FoldStepVia = ValueOf<typeof FoldStepVia>;

/** bend step 相对起终点方向的弯曲侧 */
export const BendDirection = {
  /** 向视觉左侧弯曲 */
  Left: 'left',
  /** 向视觉右侧弯曲 */
  Right: 'right',
} as const;

/** bend step 弯曲侧取值 */
export type BendDirection = ValueOf<typeof BendDirection>;

/** 圆或椭圆路径的闭合方式 */
export const CirclePathCloseMode = {
  /** 完整圆或椭圆，不指定起止角 */
  Closed: 'closed',
  /** 以弦连接弧段两端 */
  Chord: 'chord',
  /** 保持弧段开放 */
  Open: 'open',
  /** 连接到圆心形成扇形 */
  Sector: 'sector',
} as const;

/** 圆或椭圆路径的闭合方式取值 */
export type CirclePathCloseMode = ValueOf<typeof CirclePathCloseMode>;

/** 局部圆弧或椭圆弧可用的闭合方式（不包含整圈 `closed`） */
const PartialArcCloseModeSchema = zodEnum([
  CirclePathCloseMode.Chord,
  CirclePathCloseMode.Open,
  CirclePathCloseMode.Sector,
]);

/** 移动路径游标步骤 */
export const MoveStepSchema = strictObject({
  type: literal('step'),
  kind: literal('move'),
  to: TargetSchema,
}).describe('Move action: relocate the path cursor without drawing');

/** 直线绘制步骤 */
export const LineStepSchema = strictObject({
  type: literal('step'),
  kind: literal('line'),
  to: TargetSchema,
  label: PathLabelSchema.optional(),
}).describe('Line action: straight-line segment from cursor to target');

/** 单轴直线目标位置 */
export const AxisLineTargetSchema = union([PositionSchema, NodeTargetSchema]);

/** 单轴投影直线步骤 */
export const AxisLineStepSchema = strictObject({
  type: literal('step'),
  kind: literal('axis-line'),
  axis: zodEnum(['horizontal', 'vertical']).describe('Local host axis preserved by the projected segment.'),
  to: AxisLineTargetSchema,
  label: PathLabelSchema.optional(),
}).describe('Axis-line action: project a target to one local host axis and draw one straight segment.');

/** 折线路径步骤共用的终点和标签字段 */
const foldStepCommonShape = {
  type: literal('step'),
  kind: literal('fold').describe('Folded orthogonal segment from cursor to target.'),
  to: TargetSchema,
  label: PathLabelSchema.optional().describe(
    'Edge label attached to this folded segment; positioned along the corresponding leg by `position`.',
  ),
};

/** 两段正交折线步骤 */
const TwoLegFoldStepSchema = strictObject({
  ...foldStepCommonShape,
  via: zodEnum([FoldStepVia.HorizontalThenVertical, FoldStepVia.VerticalThenHorizontal]).describe(
    'Two-leg direction: `-|` is horizontal then vertical; `|-` is vertical then horizontal.',
  ),
});

/** 三段正交折线步骤 */
const ThreeLegFoldStepSchema = strictObject({
  ...foldStepCommonShape,
  via: zodEnum([FoldStepVia.HorizontalVerticalHorizontal, FoldStepVia.VerticalHorizontalVertical]).describe(
    'Three-leg direction: `-|-` is H-V-H; `|-|` is V-H-V.',
  ),
  fraction: NormalizedFractionSchema.optional().describe(
    'Normalized position of the middle leg. Omitted fields compile as 0.5.',
  ),
});

/** 两段或三段正交折线步骤 */
export const FoldStepSchema = discriminatedUnion('via', [TwoLegFoldStepSchema, ThreeLegFoldStepSchema]).describe(
  'Fold action: a strict two-leg or three-leg orthogonal segment selected by `via`.',
);

/** 闭合当前子路径步骤 */
export const CycleStepSchema = strictObject({
  type: literal('step'),
  kind: literal('cycle'),
}).describe('Close the current subpath back to its most recent move target.');

/** 二次贝塞尔曲线步骤 */
export const CurveStepSchema = strictObject({
  type: literal('step'),
  kind: literal('curve'),
  to: TargetSchema,
  control: PositionSchema,
  label: PathLabelSchema.optional(),
}).describe('Curve action: quadratic Bezier; one control point shapes the bend');

/** 三次贝塞尔曲线步骤 */
export const CubicStepSchema = strictObject({
  type: literal('step'),
  kind: literal('cubic'),
  to: TargetSchema,
  control1: PositionSchema.describe('First control point (influences the start tangent)'),
  control2: PositionSchema.describe('Second control point (influences the end tangent)'),
  label: PathLabelSchema.optional(),
}).describe('Cubic action: cubic Bezier; two control points give precise tangent control at both ends');

/** 对称弯曲角度 */
export const BendAngleSchema = number()
  .gt(-180)
  .lt(180)
  .describe('Symmetric bend angle in degrees; negative values reverse the side. Defaults to 30.')
  .default(DEFAULT_BEND_ANGLE);

/** 弯曲出射切线角 */
export const BendOutAngleSchema = number()
  .describe(
    'Absolute outgoing tangent angle in screen coordinates (positive toward +y). Used in tangent bend mode (mutually exclusive with bendDirection/bendAngle). Defaults to 0.',
  )
  .default(DEFAULT_BEND_OUT_ANGLE);

/** 弯曲入射切线角 */
export const BendInAngleSchema = number()
  .describe(
    'Absolute incoming tangent angle in screen coordinates, measured from the endpoint toward its control point. Used in tangent bend mode (mutually exclusive with bendDirection/bendAngle). Defaults to 180.',
  )
  .default(DEFAULT_BEND_IN_ANGLE);

/** 切线弯曲松弛度倍率 */
export const BendLoosenessSchema = PositiveNumberSchema.describe(
  'Control-point distance multiplier used only in tangent bend mode (with outAngle or inAngle). Defaults to 1.',
).default(DEFAULT_BEND_LOOSENESS);

const bendStepCommonShape = {
  type: literal('step'),
  kind: literal('bend'),
  to: TargetSchema,
  label: PathLabelSchema.optional(),
};

const bendLoosenessField = BendLoosenessSchema.unwrap().optional();

/** 对称弯曲曲线步骤 */
const SymmetricBendStepSchema = strictObject({
  ...bendStepCommonShape,
  bendDirection: zodEnum(BendDirection)
    .optional()
    .describe('Bend side relative to the from-to direction; defaults to "left".'),
  bendAngle: BendAngleSchema.unwrap().optional(),
}).describe('Symmetric bend: shorthand arc-like cubic parameterized by bendDirection and bendAngle.');

/** 切线弯曲曲线步骤（指定出射角，可选入射角与松弛度） */
const TangentOutBendStepSchema = strictObject({
  ...bendStepCommonShape,
  outAngle: BendOutAngleSchema.unwrap(),
  inAngle: BendInAngleSchema.unwrap().optional(),
  looseness: bendLoosenessField,
}).describe('Tangent bend with outAngle (optional inAngle and looseness); cannot mix with bendDirection/bendAngle.');

/** 切线弯曲曲线步骤（仅指定入射角，出射角默认 0） */
const TangentInBendStepSchema = strictObject({
  ...bendStepCommonShape,
  inAngle: BendInAngleSchema.unwrap(),
  looseness: bendLoosenessField,
}).describe(
  'Tangent bend with inAngle (outAngle defaults to 0, optional looseness); cannot mix with bendDirection/bendAngle.',
);

/** 弯曲曲线简写步骤（对称弯曲与切线弯曲互斥） */
export const BendStepSchema = union([
  SymmetricBendStepSchema,
  TangentOutBendStepSchema,
  TangentInBendStepSchema,
]).describe(
  'Bend action: mutually exclusive symmetric bend (bendDirection/bendAngle) or tangent bend (outAngle/inAngle/looseness).',
);
const StepAnisotropicRadiusSchema = strictObject({
  x: PositiveNumberSchema.describe('Horizontal radius in user units.'),
  y: PositiveNumberSchema.describe('Vertical radius in user units.'),
});

const StepRadiusSchema = union([PositiveNumberSchema, StepAnisotropicRadiusSchema]);

/** 圆弧或椭圆弧步骤 */
export const ArcStepSchema = strictObject({
  type: literal('step'),
  kind: literal('arc'),
  startAngle: number().describe('Degrees clockwise from +x (90° points down).'),
  endAngle: number().describe('Arc end angle in degrees; sweep direction inferred from startAngle vs endAngle'),
  radius: StepRadiusSchema.describe('Arc radius. Number creates a circular arc; `{ x, y }` creates an elliptical arc.'),
  center: TargetSchema.optional().describe('Explicit arc center. Omitted fields use the current cursor as center.'),
  label: PathLabelSchema.optional(),
}).describe(
  'Arc action: circular or elliptical arc around a center (cursor by default, or explicit). Pen is left at the arc endpoint.',
);

const circlePathStepCommonShape = {
  type: literal('step'),
  kind: literal('circlePath').describe(
    'Circle centered at the cursor. Without angles, emits a full circle; with angles, emits a partial arc closed by `closed`.',
  ),
  radius: PositiveNumberSchema.describe('Circle radius in user units'),
  label: PathLabelSchema.optional(),
};

/** 整圆路径步骤 */
const FullCirclePathStepSchema = strictObject({
  ...circlePathStepCommonShape,
  closed: literal(CirclePathCloseMode.Closed)
    .optional()
    .describe('Closing mode for a full circle; omitted defaults to closed.'),
}).describe('Full circle subpath centered at the cursor. The next step starts at the center.');

/** 局部圆弧路径步骤 */
const PartialCirclePathStepSchema = strictObject({
  ...circlePathStepCommonShape,
  startAngle: number().describe(
    'Partial-circle start angle in degrees (same convention as arc: 0°=+x, 90°=+y screen-down).',
  ),
  endAngle: number().describe(
    'Partial-circle end angle in degrees; sweep direction inferred from startAngle vs endAngle.',
  ),
  closed: PartialArcCloseModeSchema.optional().describe(
    'Closing mode for a partial circle arc: chord, sector, or open. Defaults to chord.',
  ),
}).describe(
  'Partial circle subpath. The next step starts at the center after a sector, at the arc start after a chord, or at the arc end when open.',
);

/** 整圆或局部圆弧路径步骤 */
export const CirclePathStepSchema = union([PartialCirclePathStepSchema, FullCirclePathStepSchema]).describe(
  'Circle subpath: either a full circle (no angles) or a partial arc (both startAngle and endAngle required, closed cannot be "closed").',
);

const ellipsePathStepCommonShape = {
  type: literal('step'),
  kind: literal('ellipsePath').describe(
    'Ellipse subpath centered only at the current cursor. For an elliptical arc centered on another point or named target, use arc with center.',
  ),
  radius: StepAnisotropicRadiusSchema.describe('Ellipse radius object `{ x, y }` in user units.'),
  label: PathLabelSchema.optional(),
};

/** 整椭圆路径步骤 */
const FullEllipsePathStepSchema = strictObject({
  ...ellipsePathStepCommonShape,
  closed: literal(CirclePathCloseMode.Closed)
    .optional()
    .describe('Closing mode for a full ellipse; omitted defaults to closed.'),
}).describe('Full ellipse subpath centered at the cursor. The next step starts at the center.');

/** 局部椭圆弧路径步骤 */
const PartialEllipsePathStepSchema = strictObject({
  ...ellipsePathStepCommonShape,
  startAngle: number().describe('Partial-ellipse start angle in degrees (parametric, same convention as arc).'),
  endAngle: number().describe('Partial-ellipse end angle in degrees.'),
  closed: PartialArcCloseModeSchema.optional().describe(
    'Closing mode for a partial ellipse arc: chord, sector, or open. Defaults to chord.',
  ),
}).describe(
  'Partial ellipse subpath. The next step starts at the center after a sector, at the arc start after a chord, or at the arc end when open.',
);

/** 整椭圆或局部椭圆弧路径步骤 */
export const EllipsePathStepSchema = union([PartialEllipsePathStepSchema, FullEllipsePathStepSchema]).describe(
  'Ellipse subpath: either a full ellipse (no angles) or a partial arc (both startAngle and endAngle required, closed cannot be "closed").',
);

/** 轴对齐矩形路径步骤 */
export const RectangleStepSchema = strictObject({
  type: literal('step'),
  kind: literal('rectangle'),
  from: TargetSchema,
  to: TargetSchema.describe('Opposite corner; either corner may come first.'),
  cornerRadius: CornerRadiusSchema.optional().describe(
    'Single corner radius in user units or theme radius token ($radius.none..full) applied to all four corners; omitted = sharp corners. Clamped to half the smaller side at compile time.',
  ),
}).describe('Draw an axis-aligned rectangle between from and to, independent of the cursor.');

/** 平滑曲线默认张力倍率 */
export const DEFAULT_SMOOTH_TENSION = 1;

/** 平滑曲线张力倍率 */
export const SmoothTensionSchema = PositiveNumberSchema.default(DEFAULT_SMOOTH_TENSION).describe(
  'Tangent-length multiplier controlling curve slackness; defaults to 1.',
);

/** 经给定点列的平滑曲线步骤 */
export const SmoothStepSchema = strictObject({
  type: literal('step'),
  kind: literal('smooth'),
  points: array(TargetSchema)
    .min(1)
    .describe(
      'Through-points after the cursor, in order. The cursor is the implicit first knot and ends at the last point.',
    ),
  tension: SmoothTensionSchema.unwrap().optional().describe(SmoothTensionSchema.description!),
  label: PathLabelSchema.optional().describe(
    'Edge label attached to the generated curve; positioned along the produced cubic commands by Bezier parameter (same as curve / cubic step labels).',
  ),
}).describe('Smooth action: a curve passing through the cursor and the given points, compiled to cubic Beziers.');

/** 单个路径绘制步骤 */
export const StepSchema = union([
  MoveStepSchema,
  LineStepSchema,
  AxisLineStepSchema,
  FoldStepSchema,
  CycleStepSchema,
  CurveStepSchema,
  CubicStepSchema,
  BendStepSchema,
  ArcStepSchema,
  CirclePathStepSchema,
  EllipsePathStepSchema,
  RectangleStepSchema,
  SmoothStepSchema,
]);

/** 椭圆半轴半径对象，供 `arc` 与 `ellipsePath` 步骤复用 */
export type IRStepAnisotropicRadius = ZodInfer<typeof StepAnisotropicRadiusSchema>;

/** 路径步骤半径：数值表示正圆，对象表示椭圆 */
export type IRStepRadius = ZodInfer<typeof StepRadiusSchema>;

/** 移动游标步骤：移动当前位置但不绘制 */
export type IRMoveStep = ZodInfer<typeof MoveStepSchema>;

/** 直线步骤：从当前游标绘制直线到目标点 */
export type IRLineStep = ZodInfer<typeof LineStepSchema>;

/** 单轴直线目标：笛卡尔坐标或节点目标 */
export type IRAxisLineTarget = ZodInfer<typeof AxisLineTargetSchema>;

/** 单轴直线步骤：将目标投影到当前局部坐标轴后绘制直线 */
export type IRAxisLineStep = ZodInfer<typeof AxisLineStepSchema>;

/** 正交折线步骤：由 `via` 指定两段或三段水平/垂直折线 */
export type IRFoldStep = ZodInfer<typeof FoldStepSchema>;

/** 二次贝塞尔曲线步骤（单个控制点） */
export type IRCurveStep = ZodInfer<typeof CurveStepSchema>;

/** 三次贝塞尔曲线步骤（两个控制点） */
export type IRCubicStep = ZodInfer<typeof CubicStepSchema>;

/** 弯曲曲线简写步骤：按方向与角度或出入射角生成三次贝塞尔曲线 */
export type IRBendStep = ZodInfer<typeof BendStepSchema>;

/** 圆弧或椭圆弧步骤：按起止角度与半径从当前游标出发绘制弧段 */
export type IRArcStep = ZodInfer<typeof ArcStepSchema>;

/** 圆形路径步骤：以游标为圆心绘制整圆或局部圆弧 */
export type IRCirclePathStep = ZodInfer<typeof CirclePathStepSchema>;

/** 椭圆路径步骤：以游标为中心绘制整椭圆或局部椭圆弧 */
export type IREllipsePathStep = ZodInfer<typeof EllipsePathStepSchema>;

/** 路径中的单个绘制或游标移动步骤 */
export type IRStep = ZodInfer<typeof StepSchema>;

/**
 * 复用内置路径步骤结构与校验约束，仅替换位置、控制点与单轴目标槽位
 * @description 常用于数据绑定等上层路径模板；返回不含节点 `type` 字段的步骤联合 schema
 * @template TTarget 普通路径目标槽位的 schema 类型
 * @template TControl 贝塞尔控制点槽位的 schema 类型
 * @template TAxisTarget 单轴直线目标槽位的 schema 类型
 * @param target 替换 `to`、`from`、`center` 等普通目标位置的 schema
 * @param control 替换贝塞尔曲线 `control`、`control1`、`control2` 的 schema
 * @param axisTarget 替换 `axisLine` 步骤 `to` 字段的 schema
 * @returns 替换位置槽位后的路径步骤联合 schema
 */
export const createPathStepSchema = <TTarget extends ZodType, TControl extends ZodType, TAxisTarget extends ZodType>(
  target: TTarget,
  control: TControl,
  axisTarget: TAxisTarget,
) =>
  union([
    MoveStepSchema.omit({ type: true }).extend({ to: target }),
    LineStepSchema.omit({ type: true }).extend({ to: target }),
    AxisLineStepSchema.omit({ type: true }).extend({ to: axisTarget }),
    discriminatedUnion('via', [
      TwoLegFoldStepSchema.omit({ type: true }).extend({ to: target }),
      ThreeLegFoldStepSchema.omit({ type: true }).extend({ to: target }),
    ]),
    CycleStepSchema.omit({ type: true }),
    CurveStepSchema.omit({ type: true }).extend({ to: target, control }),
    CubicStepSchema.omit({ type: true }).extend({ to: target, control1: control, control2: control }),
    union([
      SymmetricBendStepSchema.omit({ type: true }).extend({ to: target }),
      TangentOutBendStepSchema.omit({ type: true }).extend({ to: target }),
      TangentInBendStepSchema.omit({ type: true }).extend({ to: target }),
    ]),
    ArcStepSchema.omit({ type: true }).extend({ center: target.optional() }),
    union([PartialCirclePathStepSchema.omit({ type: true }), FullCirclePathStepSchema.omit({ type: true })]),
    union([PartialEllipsePathStepSchema.omit({ type: true }), FullEllipsePathStepSchema.omit({ type: true })]),
    RectangleStepSchema.omit({ type: true }).extend({ from: target, to: target }),
    SmoothStepSchema.omit({ type: true }).extend({ points: array(target).min(1) }),
  ]);
