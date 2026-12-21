import { JsonValueSchema, NonBlankStringSchema } from '@retikz/foundation';
import type { ValueOf } from '@retikz/foundation';
import { discriminatedUnion, enum as zodEnum, literal, looseObject, number, strictObject, union } from 'zod';
import type { infer as ZodInfer, input as ZodInput } from 'zod';

/**
 * 内置坐标系类型常量
 * @description 成员值即 IR 中 `coordinate.type` 的判别字符串，也可直接书写对应字面量（如 `'cartesian2D'`）
 */
export const BuiltinPlotCoordinate = {
  /** 二维笛卡尔空间（x 水平、y 垂直） */
  Cartesian2D: 'cartesian2D',
  /** 二维极坐标空间（angle 为角向、radius 为径向；默认由 x 映射 angle、y 映射 radius） */
  Polar2D: 'polar2D',
  /** 一维笛卡尔直线（单维沿轴线展开，另一屏幕维度固定在基线上，适用于 rug 或时间轴） */
  Cartesian1D: 'cartesian1D',
  /** 一维极坐标圆周（单角向维度分布在固定半径的圆周上，适用于周期或循环数据） */
  Polar1D: 'polar1D',
} as const;

/** 内置坐标系类型取值 */
export type BuiltinPlotCoordinate = ValueOf<typeof BuiltinPlotCoordinate>;

/**
 * Polar2D 相邻位置的连接空间
 * @description polar 先在角度/半径输出空间插值再投影；chord 先投影顶点再以屏幕直线连接
 */
export const PolarInterpolation = {
  /** 极坐标输出空间连续插值 */
  Polar: 'polar',
  /** 屏幕空间顶点直连 */
  Chord: 'chord',
} as const;

/** Polar2D 相邻位置的连接空间取值 */
export type PolarInterpolation = ValueOf<typeof PolarInterpolation>;

/**
 * 一维笛卡尔坐标系方向关键字常量
 * @description 为高频轴向提供语义化关键字：`horizontal` 等价 `0°`（水平向右），`vertical` 等价 `-90°`（竖直向上）；任意角度可直接写有限数值度数
 */
export const Cartesian1DDirectionKeyword = {
  /** 水平向右（等价 `0°`，沿 `+x` 展开） */
  Horizontal: 'horizontal',
  /** 竖直向上（等价 `-90°`，沿 `-y` 展开） */
  Vertical: 'vertical',
} as const;

/** 一维笛卡尔坐标系方向关键字取值 */
export type Cartesian1DDirectionKeyword = ValueOf<typeof Cartesian1DDirectionKeyword>;

/**
 * 几何连线的连接模式常量
 * @description 跨坐标系的图元连线方式：控制 PathMark 与 IntervalMark 是在坐标空间沿几何插值，还是先投影端点再以屏幕直线直连
 */
export const CoordinateConnection = {
  /** 沿当前坐标系几何插值并投影连接（数据坐标端点的默认方式） */
  Coordinate: 'coordinate',
  /** 先投影端点或角点，再以屏幕空间直线直接连接（mark 锚点引用必须使用此方式） */
  Straight: 'straight',
} as const;

/** 几何连线的连接模式取值：沿坐标空间插值或投影后直线连接 */
export type CoordinateConnection = ValueOf<typeof CoordinateConnection>;

/** 校验二维笛卡尔坐标系及其 x、y 位置比例尺绑定 */
export const Cartesian2DSchema = strictObject({
  type: literal(BuiltinPlotCoordinate.Cartesian2D).describe(
    'Discriminator: 2D cartesian space, x horizontal / y vertical',
  ),
  x: NonBlankStringSchema.optional().describe(
    'Scale name for the x (horizontal) channel; omit to derive a default scale from the bound field type',
  ),
  y: NonBlankStringSchema.optional().describe(
    'Scale name for the y (vertical) channel; omit to derive a default scale from the bound field type',
  ),
}).describe('2D cartesian coordinate system; owns the positional scale bindings for x and y');

/** 校验二维极坐标系的角度、半径比例尺与角度范围、内半径几何 */
export const Polar2DSchema = strictObject({
  type: literal(BuiltinPlotCoordinate.Polar2D).describe(
    'Discriminator: 2D polar space, angle around the center / radius outward',
  ),
  angle: NonBlankStringSchema.optional().describe(
    'Scale name for the angle role; omit to derive from the bound field type. Its range is set to [startAngle, endAngle] degrees at lowering',
  ),
  radius: NonBlankStringSchema.optional().describe(
    'Scale name for the radius role; omit to derive from the bound field type. Its range is set to [innerRadius, outerRadius] units at lowering',
  ),
  startAngle: number()
    .default(0)
    .describe(
      "Angular range start in degrees; 0 = +x (3 o'clock), sweeping toward +y under screen y-down, matching core polar",
    ),
  endAngle: number().default(360).describe('Angular range end in degrees; defaults to a full 360-degree circle'),
  innerRadius: number()
    .min(0)
    .lt(1)
    .default(0)
    .describe('Donut hole radius as a fraction of the outer radius, 0..1 exclusive; 0 = solid disk (no hole)'),
  interpolation: zodEnum(PolarInterpolation)
    .optional()
    .describe(
      'Connection space for fixed-radius boundaries and interpolation-sensitive marks; omit to infer polar for continuous angular scales and chord for discrete angular scales',
    ),
}).describe(
  '2D polar coordinate system; owns the angle / radius scale bindings and the angular sweep / inner-radius geometry',
);

/** 校验沿任意方向直线展开的一维笛卡尔坐标系，在可用矩形中居中内接 */
export const Cartesian1DSchema = strictObject({
  type: literal(BuiltinPlotCoordinate.Cartesian1D).describe(
    'Discriminator: 1D cartesian line; one position dimension unfolded along a directed line centered inside the available layout rect',
  ),
  x: NonBlankStringSchema.optional().describe(
    'Scale name for the single position dimension; omit to derive a default scale from the bound field type. Scale-agnostic — supports linear / log / sqrt / time / band',
  ),
  direction: union([
    zodEnum(Cartesian1DDirectionKeyword),
    number().describe('Direction angle in degrees; 0 = +x (right), positive rotates clockwise toward +y'),
  ])
    .optional()
    .describe(
      'Line direction — horizontal (= 0 deg, left-to-right), vertical (= -90 deg, bottom-to-top), or any finite angle in degrees; omit = horizontal (default applied during lowering)',
    ),
}).describe(
  '1D cartesian coordinate system: a single position dimension on a centered straight line (rug / timeline / 1D strip / slanted scale)',
);

/** 校验将单个角度维度投影到固定半径圆周的一维极坐标系 */
export const Polar1DSchema = strictObject({
  type: literal(BuiltinPlotCoordinate.Polar1D).describe(
    'Discriminator: 1D polar circle; one angular position dimension on a fixed-radius circle (cyclic / periodic data)',
  ),
  angle: NonBlankStringSchema.optional().describe(
    'Scale name for the single angular dimension; omit to derive from the bound field type. Its range is set to [startAngle, endAngle] degrees at lowering. Reuses the polar x→angle alias',
  ),
  radius: number()
    .gt(0)
    .max(1)
    .optional()
    .describe(
      'Circle radius as a fraction of the available radius, 0 < r ≤ 1; omit = 1 (outer circle, default applied during lowering)',
    ),
  startAngle: number()
    .optional()
    .describe(
      "Angular range start in degrees; omit = 0 (default applied during lowering). 0 = +x (3 o'clock), sweeping toward +y under screen y-down, matching core polar",
    ),
  endAngle: number()
    .optional()
    .describe('Angular range end in degrees; omit = 360 (full circle, default applied during lowering)'),
}).describe(
  '1D polar coordinate system: a single angular dimension mapped onto a fixed-radius circle (clock face / weekday wheel / periodic rug); reuses the polar angular projection',
);

const CustomCoordinateObjectSchema = looseObject({
  type: NonBlankStringSchema.refine(type => !Object.values(BuiltinPlotCoordinate).some(builtin => builtin === type), {
    message: 'custom coordinate type must not collide with a built-in coordinate type',
  }).describe(
    'Discriminator: custom coordinate operation type; must be a non-blank, non-built-in identifier registered through options.definitions.coordinates',
  ),
});

/** 校验自定义坐标操作的开放配置，具体约束由匹配的运行时定义处理 */
export const CustomCoordinateSchema = CustomCoordinateObjectSchema.catchall(JsonValueSchema).describe(
  'Custom coordinate operation: type is any non-built-in identifier; its config is validated at lowering time against the matching CoordinateDefinition supplied via options.definitions.coordinates. Position roles come from the definition, not the operation.',
);

/** 校验内置一维、二维笛卡尔或极坐标配置 */
export const PlotCoordinateSchema = discriminatedUnion('type', [
  Cartesian2DSchema,
  Polar2DSchema,
  Cartesian1DSchema,
  Polar1DSchema,
]).describe('Built-in coordinate-system union: cartesian2D | polar2D | cartesian1D | polar1D');

/** 校验内置坐标配置或运行时定义支持的自定义坐标操作 */
export const PlotCoordinateOperationSchema = union([PlotCoordinateSchema, CustomCoordinateSchema]).describe(
  'Coordinate operation union: built-in coordinate configs plus custom type open config operations validated by a runtime CoordinateDefinition',
);

/** 内置坐标系配置（cartesian2D、polar2D、cartesian1D 或 polar1D） */
export type IRPlotCoordinate = ZodInput<typeof PlotCoordinateSchema>;

/** 自定义坐标系配置，其投影行为由运行时 `CoordinateDefinition` 提供 */
export type IRPlotCustomCoordinate = ZodInfer<typeof CustomCoordinateSchema>;

/** 坐标系配置，包含内置坐标系或自定义坐标系 */
export type IRPlotCoordinateOperation = IRPlotCoordinate | IRPlotCustomCoordinate;

/** 一维笛卡尔坐标系方向取值：横纵关键字或屏幕坐标系顺时针度数 */
export type Cartesian1DDirection = Cartesian1DDirectionKeyword | number;

/** 一维笛卡尔直线坐标系配置（cartesian1D） */
export type IRPlotCartesian1DCoordinate = ZodInfer<typeof Cartesian1DSchema>;

/** 一维极坐标圆周坐标系配置（polar1D） */
export type IRPlotPolar1DCoordinate = ZodInfer<typeof Polar1DSchema>;

/** 二维极坐标系配置（polar2D） */
export type IRPlotPolar2DCoordinate = ZodInput<typeof Polar2DSchema>;
