import {
  AxisLineTargetSchema,
  createPathStepSchema,
  DrawableInstanceSchema,
  GraphicElementOpacitySchema,
  GraphicStrokeSchema,
  NodeTargetSchema,
  PathDecorationSchema,
  PathGeometrySchema,
  PathLabelSchema,
  PathStyleSchema,
  PathTransformSchema,
  PositionSchema,
  TargetSchema,
} from '@retikz/core';
import type { IRAxisLineTarget, IRTarget } from '@retikz/core';
import { CenterlineRibbonPathOptionsSchema, RibbonLabelSchema } from '@retikz/extension';
import { NonBlankStringSchema } from '@retikz/foundation';
import type { ValueOf } from '@retikz/foundation';
import {
  array,
  boolean,
  discriminatedUnion,
  literal,
  never,
  number,
  object,
  strictObject,
  string,
  union,
  enum as zodEnum,
} from 'zod';
import type { ZodType, infer as ZodInfer, input as ZodInput } from 'zod';

import { CoordinateConnection, PolarInterpolation } from '../coordinate';
import { ChannelSchema, PathEncodingSchema, PositionEncodingSchema } from '../encoding';
import { markBase, PlotMark } from './_shared';

/** 开放轨迹跨缺值连接段的默认虚线模式 */
export const DEFAULT_CONNECT_NULLS_DASH_PATTERN: readonly [number, number] = [6, 4];

/** PathMark 支持的路径几何种类 */
export const PathMarkKind = {
  /** 描边折线或闭合面积路径 */
  Stroke: 'stroke',
  /** 带中心线宽度的丝带几何路径 */
  Ribbon: 'ribbon',
} as const;

/** PathMark 支持的路径几何种类取值 */
export type PathMarkKind = ValueOf<typeof PathMarkKind>;

/** `PathMark` 相邻点连接曲线类型常量 */
export const PathCurve = {
  /** 折线连接：每相邻两点用直线段连接 */
  Linear: 'linear',
  /** 阶梯线：水平段在相邻点中间切换 */
  Step: 'step',
  /** 前置阶梯：先切换到下一个 y，再沿 x 前进 */
  StepBefore: 'stepBefore',
  /** 后置阶梯：先沿 x 前进，再切换到下一个 y */
  StepAfter: 'stepAfter',
  /** 基础 B 样条：平滑但通常不穿过每个中间点 */
  Basis: 'basis',
  /** Cardinal 样条：穿过数据点，曲率较柔和 */
  Cardinal: 'cardinal',
  /** Catmull-Rom 样条：穿过数据点，局部形状跟随相邻点 */
  CatmullRom: 'catmullRom',
  /** x 单调三次插值：适合 x 递增的趋势线，减少极值过冲 */
  MonotoneX: 'monotoneX',
  /** y 单调三次插值：适合 y 递增的轨迹，减少极值过冲 */
  MonotoneY: 'monotoneY',
  /** 自然三次样条：整体连续、端点二阶导为 0 */
  Natural: 'natural',
} as const;

/** PathMark 相邻点连接方式取值 */
export type PathCurve = ValueOf<typeof PathCurve>;

/** `PathMark` 静态闭合策略常量（逐行堆叠闭合由 `encodings.closure.baseline` 直接声明） */
export const PathClosureKind = {
  /** 首尾直接闭合，形成多边形或雷达轮廓 */
  Cycle: 'cycle',
  /** 上沿回到常量基线后闭合，形成常规面积区域 */
  Baseline: 'baseline',
} as const;

/** PathMark 静态闭合策略取值 */
export type PathClosureKind = ValueOf<typeof PathClosureKind>;

/** 描边与丝带路径共享的 Core Path 宿主外观、变换与实例属性 */
const PathSharedHostPropertiesSchema = strictObject({
  ...PathStyleSchema.shape,
  ...PathTransformSchema.shape,
  ...DrawableInstanceSchema.pick({
    animations: true,
    zIndex: true,
    paintOnly: true,
    pointerEvents: true,
  }).shape,
});

/** 校验附着于描边路径宿主的标签，几何字段复用 Core 路径标签契约 */
export const MarkPathLabelSchema = strictObject({
  ...PathLabelSchema.shape,
  text: PathLabelSchema.shape.text.optional(),
  displayFormat: NonBlankStringSchema.optional(),
}).describe(
  'Plot label attached to a path-like PathLabel host; all geometry fields are inherited from core PathLabelSchema',
);

/** 校验单个或按声明顺序排列的描边路径宿主标签 */
export const MarkPathLabelListSchema = union([
  string(),
  MarkPathLabelSchema,
  array(union([string(), MarkPathLabelSchema])).min(1),
]).describe('Single or multiple path-host labels; array order is preserved');

const PlotRibbonLabelSchema = RibbonLabelSchema.extend({
  text: RibbonLabelSchema.shape.text.optional(),
  displayFormat: NonBlankStringSchema.optional(),
});

const PlotRibbonLabelsSchema = union([
  string(),
  PlotRibbonLabelSchema,
  array(union([string(), PlotRibbonLabelSchema])).min(1),
]);

/** 数据路径的中心线带状选项；宽度也可由通道提供 */
export const PlotPathRibbonSchema = CenterlineRibbonPathOptionsSchema.omit({ mode: true, label: true }).partial();

/** 开放轨迹跨缺值连接段的常量描边覆盖 */
export const PlotPathConnectNullsStyleSchema = strictObject({
  ...GraphicStrokeSchema.shape,
  dashPattern: GraphicStrokeSchema.shape.dashPattern.unwrap().default([...DEFAULT_CONNECT_NULLS_DASH_PATTERN]),
  ...GraphicElementOpacitySchema.shape,
}).describe(
  'Stroke overrides for bridges across missing projected points in an open unfilled path; dashPattern defaults to [6, 4]',
);

const PathCycleClosureSchema = strictObject({
  kind: literal(PathClosureKind.Cycle).describe('Cycle closure: connect the final point back to the first point'),
}).describe('Path cycle closure: closes the path as a polygon; set fill to render an area');

const PathBaselineClosureSchema = strictObject({
  kind: literal(PathClosureKind.Baseline).describe(
    'Baseline closure: return from the upper outline to a baseline value',
  ),
  baseline: number()
    .optional()
    .describe(
      'Constant baseline value for the return edge; omit to use 0 when it is inside the value-axis domain, otherwise the nearest value-axis domain edge. Finite-only to keep the IR JSON round-trippable',
    ),
}).describe('Path baseline closure: closes the upper outline down to a baseline; set fill to render an area');

/** 校验循环或常量基线静态闭合策略；逐行堆叠闭合请通过 `encodings.closure.baseline` 声明 */
export const PathClosureSchema = discriminatedUnion('kind', [
  PathCycleClosureSchema,
  PathBaselineClosureSchema,
]).describe(
  'Static path closure strategy: cycle or constant baseline. Providing closure makes PathMark geometrically closed; per-row stacked baseline is declared via encodings.closure.baseline',
);

/** 极坐标路径图元专属的连接插值覆盖 */
export const PathPolarPropertiesSchema = strictObject({
  interpolation: zodEnum(PolarInterpolation)
    .optional()
    .describe('Polar2D connection-space override; omit to inherit the resolved coordinate interpolation'),
}).describe('Polar2D-only path options; rejected under non-polar2D coordinates');

/** 校验描边路径主形态的固定外观、装饰、闭合、连接、极坐标与标签属性 */
export const StrokePathPropertiesSchema = strictObject({
  kind: literal(PathMarkKind.Stroke).optional().describe('Path geometry kind discriminator; omitted means stroke'),
  ...PathSharedHostPropertiesSchema.shape,
  ...PathDecorationSchema.omit({ label: true }).shape,
  ...PathGeometrySchema.pick({ cornerRadius: true }).shape,
  connection: zodEnum(CoordinateConnection)
    .optional()
    .describe(
      'Coordinate interpolation for coordinate endpoints; straight connection when an endpoint references a mark',
    ),
  closed: boolean()
    .optional()
    .describe(
      'Connect the last point back to the first, closing the path into a polygon; under polar this yields a radar outline. Defaults to true for stroke paths under polar2D, and false otherwise',
    ),
  connectNulls: union([boolean(), PlotPathConnectNullsStyleSchema])
    .optional()
    .describe(
      'False or omitted splits at invalid projected points. True or an object bridges open unfilled paths with a default dashed stroke; object fields override bridge stroke only. Closed or filled paths accept boolean only',
    ),
  closure: PathClosureSchema.optional().describe(
    'Close the path using a cycle or a constant baseline; mutually exclusive with encodings.closure.baseline. Set fill when the closed path should render as an area',
  ),
  curve: zodEnum(PathCurve).optional().describe('Connection curve between adjacent ordered points; default linear'),
  polar: PathPolarPropertiesSchema.optional(),
  label: MarkPathLabelListSchema.optional().describe('Host labels attached to the stroke path'),
}).describe('Fixed stroke path properties and construction rules');

/** 校验丝带路径主形态的固定外观、宽度选项、连接、极坐标与标签属性 */
export const RibbonPathPropertiesSchema = strictObject({
  kind: literal(PathMarkKind.Ribbon).describe('Path geometry kind discriminator: centerline ribbon geometry'),
  ...PathSharedHostPropertiesSchema.shape,
  ribbon: PlotPathRibbonSchema.optional(),
  connection: zodEnum(CoordinateConnection)
    .optional()
    .describe(
      'Coordinate interpolation for coordinate endpoints; straight connection when an endpoint references a mark',
    ),
  curve: zodEnum(PathCurve).optional().describe('Connection curve between adjacent ordered points; default linear'),
  polar: PathPolarPropertiesSchema.optional(),
  label: PlotRibbonLabelsSchema.optional().describe('Host labels attached to the ribbon centerline'),
}).describe('Fixed ribbon path properties and construction rules');

/** 校验描边路径或丝带路径的固定属性，两类主形态按 `kind` 互斥判别 */
export const PathPropertiesSchema = discriminatedUnion('kind', [
  StrokePathPropertiesSchema,
  RibbonPathPropertiesSchema,
]).describe('Fixed data path properties and construction rules (stroke or ribbon)');

/** 校验当前结果行的身份字段或固定身份 */
export const MarkKeySchema = union([
  strictObject({ field: NonBlankStringSchema }),
  strictObject({ value: union([NonBlankStringSchema, number()]) }),
]);

/** 校验同一视图内的 Mark 实例目标 */
export const MarkTargetSchema = strictObject({
  mark: NonBlankStringSchema.describe('Explicit target mark id in the current plot view'),
  key: MarkKeySchema.describe('Target identity value or field in the current connection row'),
  anchor: NodeTargetSchema.shape.anchor,
  offset: NodeTargetSchema.shape.offset,
  boundary: NodeTargetSchema.shape.boundary,
});

/** 校验坐标输入或 Mark 实例引用 */
export const PathEndpointSchema = union([PositionEncodingSchema, MarkTargetSchema]);

// Core 的部分目标允许剥离未知字段；在解析前排除 Plot 位置与图元身份，避免混合输入被静默接受
const CoreTargetFieldsSchema = object({
  x: never().optional(),
  y: never().optional(),
  z: never().optional(),
  mark: never().optional(),
});
const CoreTargetSchema: ZodType<IRTarget, ZodInput<typeof TargetSchema>> = TargetSchema.and(
  CoreTargetFieldsSchema.or(PositionSchema),
);
const CoreAxisTargetSchema: ZodType<IRAxisLineTarget, ZodInput<typeof AxisLineTargetSchema>> = AxisLineTargetSchema.and(
  CoreTargetFieldsSchema.or(PositionSchema),
);

/** 校验绘图空间目标、数据位置或图元实例引用 */
export const PlotPathStepTargetSchema = union([CoreTargetSchema, PositionEncodingSchema, MarkTargetSchema]);

/** 校验只接受绝对笛卡尔坐标或数据投影的控制点 */
export const PlotPathStepControlSchema = union([PositionSchema, PositionEncodingSchema]);

/** 校验单轴步骤可消费的局部坐标或实例目标 */
export const PlotPathStepAxisTargetSchema = union([CoreAxisTargetSchema, PositionEncodingSchema, MarkTargetSchema]);

/** 校验沿用 Core 构造约束的数据绑定路径步骤 */
const PathStepSchema = createPathStepSchema(
  PlotPathStepTargetSchema,
  PlotPathStepControlSchema,
  PlotPathStepAxisTargetSchema,
).describe('Path construction after data position projection, with Core geometry parameters');

/** 数据绑定步骤的公开解析契约，隐藏组合 schema 的内部类型展开 */
export const PlotPathStepSchema: ZodType<IRPlotPathStep, ZodInput<typeof PathStepSchema>> = PathStepSchema;

/** PathMark 外观绑定，附加中心线带宽通道 */
export const PathMarkAppearanceEncodingSchema = PathEncodingSchema.extend({
  ribbon: strictObject({ width: ChannelSchema.optional(), endWidth: ChannelSchema.optional() })
    .optional()
    .describe('Ribbon widths in drawing units after optional channel scaling'),
});

/** 校验按顶点组织的路径或逐实例完整端点，输入形态互斥 */
export const PathMarkEncodingSchema = union([
  PathMarkAppearanceEncodingSchema.extend({
    position: PositionEncodingSchema,
    steps: never().optional(),
    from: never().optional(),
    to: never().optional(),
    series: NonBlankStringSchema.optional(),
    order: NonBlankStringSchema.optional(),
    closure: strictObject({
      baseline: NonBlankStringSchema.describe(
        'Per-row lower-bound field closing the upper outline into a stacked area or band',
      ),
    })
      .optional()
      .describe('Per-row stacked baseline closure encoding; mutually exclusive with properties.closure'),
  }),
  PathMarkAppearanceEncodingSchema.extend({
    from: PathEndpointSchema,
    steps: never().optional(),
    to: PathEndpointSchema,
    position: never().optional(),
    series: never().optional(),
    order: never().optional(),
    closure: never().optional(),
  }),
  PathMarkAppearanceEncodingSchema.extend({
    steps: array(PlotPathStepSchema).min(2),
    from: never().optional(),
    to: never().optional(),
    position: never().optional(),
    series: never().optional(),
    order: never().optional(),
    closure: never().optional(),
  }),
]);

/** 校验按系列与顺序连接数据顶点的路径 */
export const PathMarkSchema = strictObject({
  type: literal(PlotMark.Path),
  ...markBase,
  encodings: PathMarkEncodingSchema,
  properties: PathPropertiesSchema.optional(),
})
  .superRefine((mark, context) => {
    const { properties } = mark;
    const binding = mark.encodings.ribbon;
    const issue = (path: Array<string | number>, message: string) =>
      context.addIssue({ code: 'custom', path, message });

    if (properties?.kind === PathMarkKind.Ribbon) {
      const width = properties.ribbon?.width;
      if (width === undefined && binding?.width === undefined)
        issue(['properties', 'ribbon', 'width'], 'Ribbon requires a width rule or width binding');
      if (binding !== undefined && (width?.kind === 'profile' || width?.kind === 'stops'))
        issue(['encodings', 'ribbon'], 'Width bindings cannot override profile or stops');
      if (binding?.endWidth !== undefined && width !== undefined && width.kind !== 'taper')
        issue(['encodings', 'ribbon', 'endWidth'], 'endWidth requires a taper width rule');
      if (mark.encodings.closure !== undefined) issue(['encodings', 'closure'], 'Ribbon cannot use encodings.closure');
      mark.encodings.steps?.forEach((step, index) => {
        if ('label' in step && step.label !== undefined)
          issue(['encodings', 'steps', index, 'label'], 'Ribbon cannot use step labels');
      });

      if (mark.encodings.steps !== undefined) {
        for (const field of ['curve', 'polar', 'connection'] as const) {
          if (properties[field] !== undefined) issue(['properties', field], `Explicit steps cannot use ${field}`);
        }
      }
      return;
    }

    if (binding !== undefined) issue(['encodings', 'ribbon'], 'Ribbon channels require kind=ribbon');
    if (properties?.closure !== undefined && mark.encodings.closure !== undefined) {
      issue(['properties', 'closure'], 'Static properties.closure cannot be combined with encodings.closure.baseline');
    }

    if (typeof properties?.connectNulls === 'object') {
      const staticFill = properties.fill;
      if (
        properties.closed === true ||
        properties.closure !== undefined ||
        mark.encodings.closure !== undefined ||
        (staticFill !== undefined && staticFill !== 'none')
      ) {
        issue(['properties', 'connectNulls'], 'connectNulls stroke configuration requires an open unfilled path');
      }
    }

    if (mark.encodings.steps === undefined) return;
    for (const field of ['curve', 'closure', 'closed', 'connectNulls', 'polar', 'connection'] as const) {
      if (properties?.[field] !== undefined) issue(['properties', field], `Explicit steps cannot use ${field}`);
    }
  })
  .describe('Data path mark; segment appearance uses its first row');

/** 与 Core PathLabelSchema 对齐的路径宿主标签配置 */
export type IRPlotMarkPathLabel = ZodInfer<typeof MarkPathLabelSchema>;

/** 单个或数组形式的路径标签声明 */
export type IRPlotMarkPathLabelList = ZodInfer<typeof MarkPathLabelListSchema>;

/** PathMark 静态闭合策略配置 */
export type IRPlotPathClosure = ZodInfer<typeof PathClosureSchema>;

/** 路径图元极坐标专属属性配置 */
export type IRPlotPathPolarProperties = ZodInfer<typeof PathPolarPropertiesSchema>;

/** 同一视图内的 Mark 实例引用目标 */
export type IRPlotMarkTarget = ZodInfer<typeof MarkTargetSchema>;

/** 路径端点目标，可为坐标位置编码或 Mark 实例引用 */
export type IRPlotPathEndpoint = ZodInfer<typeof PathEndpointSchema>;

/** 数据绑定路径步骤可引用的目标，支持绘图坐标、数据位置编码或图元实例引用 */
export type IRPlotPathStepTarget = ZodInfer<typeof PlotPathStepTargetSchema>;

/** 数据绑定路径步骤 IR */
export type IRPlotPathStep = ZodInfer<typeof PathStepSchema>;

/** 使用路径简写时可与几何独立提供的外观编码 */
export type IRPlotPathAppearanceEncoding = ZodInfer<typeof PathMarkAppearanceEncodingSchema>;

type StrokePathPropertiesParsed = ZodInfer<typeof StrokePathPropertiesSchema>;

type StrokePathPropertiesInput = Omit<StrokePathPropertiesParsed, 'connectNulls'> & {
  /** 跨缺值连接开关或桥接段描边覆盖（对象形式默认虚线 `[6, 4]`） */
  connectNulls?: boolean | ZodInput<typeof PlotPathConnectNullsStyleSchema>;
};

type RibbonPathPropertiesParsed = ZodInfer<typeof RibbonPathPropertiesSchema>;

type RibbonPathPropertiesInput = Omit<RibbonPathPropertiesParsed, 'ribbon'> & {
  /** 数据路径的中心线带状选项；带默认值的子项在输入侧可省略 */
  ribbon?: ZodInput<typeof PlotPathRibbonSchema>;
};

type PathMarkParsed = ZodInfer<typeof PathMarkSchema>;

/** 路径图元 IR，用于绘制折线、曲线、面积、丝带或闭合轮廓 */
export type IRPlotPathMark = Omit<PathMarkParsed, 'contributeToDomain' | 'properties'> & {
  /** 是否把数据空间位置纳入比例尺自动定义域推导，默认 `true` */
  contributeToDomain?: boolean;
  /** 固定路径外观、连接、曲线、闭合、极坐标与标签配置 */
  properties?: StrokePathPropertiesInput | RibbonPathPropertiesInput;
};
