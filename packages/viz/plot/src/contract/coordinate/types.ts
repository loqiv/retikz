import type { JsonObject, ValueOf } from '@retikz/foundation';
import type { Position, Vector2 } from '@retikz/math';

import type { BuiltinPlotCoordinate, CoordinateConnection, PolarInterpolation } from '../../schemas';
import type { PositionScale } from '../scale';
import type { CoordinateCell, CellGeometry } from './cell';

/** 坐标系位置维度角色 */
export const DimensionRole = {
  /** 第一维度位置角色（笛卡尔水平轴或极坐标角向） */
  X: 'x',
  /** 第二维度位置角色（笛卡尔竖直轴或极坐标径向） */
  Y: 'y',
  /** 第三维度位置角色 */
  Z: 'z',
} as const;

/** 坐标系位置维度角色取值 */
export type DimensionRole = ValueOf<typeof DimensionRole>;

/** 判断字符串是否为有效的位置维度角色 */
export const isDimensionRole = (value: string): value is DimensionRole =>
  value === DimensionRole.X || value === DimensionRole.Y || value === DimensionRole.Z;

/** 坐标单元投影选项 */
export type CellProjectionOptions = {
  /** 默认沿坐标几何连接；straight 直接连接投影后的角点 */
  connection?: CoordinateConnection;
  /** 当前坐标系接受并已校验的单元投影覆盖参数（含静态 `properties.projection` 与伴生通道逐行覆盖） */
  projection?: JsonObject;
};

/** 坐标线段投影选项 */
export type SegmentProjectionOptions = {
  /** 当前坐标系接受并已校验的线段投影覆盖参数 */
  projection?: JsonObject;
};

/** 坐标折线与轮廓投影选项 */
export type PolylineProjectionOptions = {
  /** 是否将末点回连首点闭合 */
  closed?: boolean;
  /** 当前坐标系接受并已校验的轨迹投影覆盖参数 */
  projection?: JsonObject;
};

/**
 * 运行时坐标帧能力契约
 * @description 内置坐标系与自定义注册坐标系均满足此接口；内置帧可附带专属字段并由类型守卫收窄。
 *   编译阶段构造一次，供图元、引导组件与定位器共享；遇到非有限输入时投影返回 `null`
 */
export type CoordinateFrame = {
  /**
   * 是否支持绘图区背景、边框和区域锚点
   * @default true
   */
  supportsPlotArea?: boolean;
  /** 坐标系注册类型标识（内置如 `cartesian2D`，自定义为其注册的 `type`） */
  type: string;
  /** 位置角色顺序，决定从编码提取并传入 `projectRoles` 的参数顺序 */
  roles: ReadonlyArray<DimensionRole>;
  /** 二维通道投影便捷方法，委托 `projectRoles`；不适用时返回 `null` */
  project: (primaryValue: unknown, secondaryValue: unknown) => Position | null;
  /** 按 `roles` 顺序将原始角色值投影为屏幕坐标；遇到非有限值时返回 `null` */
  projectRoles: (values: ReadonlyArray<unknown>) => Position | null;
  /** 原始角色值经各角色位置比例尺映射；支持角色空间位置调整时必须提供 */
  mapRoles?: (values: ReadonlyArray<unknown>) => ReadonlyArray<number> | null;
  /** 已映射角色值投影为屏幕坐标；支持角色空间位置调整时必须提供 */
  projectMappedRoles?: (values: ReadonlyArray<number>) => Position | null;
  /** 角色空间边界约束所需的坐标边界度量；未提供时不支持要求自动约束的位置调整 */
  placementBoundary?: {
    /** 判断该角色是否循环闭合；循环角色不产生首尾边界接缝 */
    isCyclic: (role: DimensionRole) => boolean;
    /** 计算指定目标上该角色正向的屏幕单位法向量 */
    unitNormal: (role: DimensionRole, mappedRoles: ReadonlyArray<number>) => Readonly<Vector2> | null;
    /** 将屏幕图元外缘尺寸换算为该角色比例尺输出单位；无法保证约束时返回 `null` */
    glyphExtentInRoleUnits: (
      role: DimensionRole,
      mappedRoles: ReadonlyArray<number>,
      screenExtent: number,
    ) => number | null;
  };
  /**
   * 各角色的位置比例尺（可选），供引导组件绘制坐标轴
   * @description 自定义轴沿当前角色的刻度采样，其他角色固定在各自的首个刻度，缺少对应比例尺时取零。省略此表时不绘制自定义轴
   */
  roleScales?: Partial<Record<DimensionRole, PositionScale>>;
  /**
   * 映射后角色参数递增时的屏幕切向量，与 `mapRoles`、`projectMappedRoles` 同源
   * @description 返回有限非零向量，奇点或尖点返回 `null`；显式节点定向要求提供此能力
   */
  tangentAt?: (role: DimensionRole, mappedRoles: ReadonlyArray<number>) => Position | null;
  /**
   * 是否支持闭合或基线闭合的 `PathMark`（`closed: true`、`closure` 或 `encodings.closure.baseline`）
   * @default false
   */
  supportsClosedPath?: boolean;
  /**
   * 当 `PathMark` 未显式指定 `closed` 时是否默认闭合首尾
   * @default false
   */
  defaultPathClosed?: boolean;
  /**
   * 是否支持沿屏幕坐标轴单调的 `monotoneX` / `monotoneY` 曲线插值；为 `false` 时回落为 `linear`
   * @default true
   */
  supportsAxisMonotoneCurve?: boolean;
  /**
   * 将正交单元投影为可绘制几何形态（可选），提供后才支持区间类图元
   * @description 曲线或自定义坐标帧可借助 `densifyCellContour` 密采样为轮廓；未提供时区间类图元将报错
   */
  projectCell?: (cell: CoordinateCell, options?: CellProjectionOptions) => CellGeometry;
  /** 沿坐标几何连接两个已映射角色端点；无法投影时返回 `null` */
  projectSegment?: (
    from: ReadonlyArray<number>,
    to: ReadonlyArray<number>,
    options?: SegmentProjectionOptions,
  ) => Array<Position> | null;
  /** 沿坐标几何投影有序映射角色顶点序列（可选），支持闭合回连与坐标系专属投影覆盖 */
  projectPolyline?: (
    vertices: ReadonlyArray<ReadonlyArray<number>>,
    options?: PolylineProjectionOptions,
  ) => Array<Position>;
  /** 校验并规范化单元级 `properties.projection`；未提供时传入 `projection` 将报错 */
  validateCellProjection?: (projection: JsonObject) => JsonObject;
  /** 校验并规范化线段/轨迹级 `properties.projection`；未提供时传入 `projection` 将报错 */
  validateSegmentProjection?: (projection: JsonObject) => JsonObject;
  /** 伴生单元投影通道名到投影参数键的映射表（如 `polar2D` 为 `{ 'polar.pull': 'pull' }`） */
  cellProjectionChannels?: Readonly<Record<string, string>>;
};

/**
 * 二维极坐标运行时坐标帧
 * @description 将 `x` 解释为角向、`y` 解释为径向，经比例尺映射为 `[theta, radius]` 后再投影到屏幕坐标，供图元、引导组件与定位器共用
 */
export type PolarCoordinateFrame = {
  /** 判别字段：2D 极坐标 */
  type: typeof BuiltinPlotCoordinate.Polar2D;
  /** 位置角色键依次为 `x`、`y`，映射后的值依次为角度和半径 */
  roles: ReadonlyArray<DimensionRole>;
  /** 圆心（屏幕坐标） */
  center: Position;
  /** 内半径（user units，环图内半径；0 = 实心） */
  innerRadius: number;
  /** 外半径（user units，可用外半径） */
  outerRadius: number;
  /** 角向起始角（度，角向 range 起点） */
  startAngle: number;
  /** 角向终止角（度，角向 range 终点） */
  endAngle: number;
  /** 固定半径边界与插值敏感 mark 共用的已解析连接空间 */
  interpolation: PolarInterpolation;
  /** 固定半径 chord 边界使用的有序角向结构骨架，单位为度 */
  angularSkeleton: ReadonlyArray<number>;
  /** angle 位置 scale（range = [startAngle, endAngle] 度） */
  primary: PositionScale;
  /** radius 位置 scale（range = [innerRadius, outerRadius]） */
  secondary: PositionScale;
  /** 按通用 coordinate contract 暴露各 role 的位置 scale */
  roleScales: Partial<Record<DimensionRole, PositionScale>>;
  /** 将原始角向与径向数据值经比例尺映射并投影为屏幕坐标；任一映射结果非有限时返回 `null` */
  project: (primaryValue: unknown, secondaryValue: unknown) => Position | null;
  /** 按 `roles` 顺序传入角色值并投影为屏幕坐标 */
  projectRoles: (values: ReadonlyArray<unknown>) => Position | null;
  /** 将原始角色值映射为 `[thetaDeg, radius]` */
  mapRoles: (values: ReadonlyArray<unknown>) => ReadonlyArray<number> | null;
  /** 将已映射的 `[thetaDeg, radius]` 投影为屏幕坐标 */
  projectMappedRoles: (values: ReadonlyArray<number>) => Position | null;
  /** 极坐标系的角色空间边界约束度量 */
  placementBoundary: NonNullable<CoordinateFrame['placementBoundary']>;
  /** 映射后角色递增时的屏幕切向量 */
  tangentAt?: CoordinateFrame['tangentAt'];
  /** 极坐标支持闭合与基线闭合的 `PathMark` */
  supportsClosedPath?: true;
  /** 极坐标默认闭合 `PathMark` 轮廓 */
  defaultPathClosed?: true;
  /** 极坐标不支持按屏幕轴单调的 `monotoneX` / `monotoneY` 曲线 */
  supportsAxisMonotoneCurve?: false;
  /** 将已映射的极坐标对（角度为度，半径为用户坐标单位）换算为屏幕坐标 */
  projectPolar: (thetaDeg: number, radius: number) => Position | null;
  /** 沿极坐标几何连接两个已映射位置 */
  projectSegment?: CoordinateFrame['projectSegment'];
  /** 沿极坐标几何投影有序顶点序列 */
  projectPolyline?: CoordinateFrame['projectPolyline'];
  /** 校验极坐标单元投影覆盖参数 */
  validateCellProjection?: CoordinateFrame['validateCellProjection'];
  /** 校验极坐标线段与轨迹投影覆盖参数 */
  validateSegmentProjection?: CoordinateFrame['validateSegmentProjection'];
  /** 极坐标伴生单元投影通道映射 */
  cellProjectionChannels?: Readonly<Record<string, string>>;
  /** 将正交单元投影为环形扇区或直弦轮廓；`options` 仅影响本次投影 */
  projectCell: (cell: CoordinateCell, options?: CellProjectionOptions) => CellGeometry;
};

/**
 * 一维笛卡尔运行时坐标帧
 * @description 使用单一位置比例尺沿任意屏幕方向角投影，基线锚定在起点 `origin` 并沿单位方向 `(cos angle, sin angle)` 展开
 */
export type Cartesian1DCoordinateFrame = {
  /** 判别字段：一维笛卡尔直线坐标系 */
  type: typeof BuiltinPlotCoordinate.Cartesian1D;
  /** 一维坐标帧不支持绘图区背景、边框和区域锚点 */
  supportsPlotArea: false;
  /** 位置角色顺序（单通道 `['x']`） */
  roles: ReadonlyArray<DimensionRole>;
  /** 沿轴正向的屏幕方向角（度；`0` 为 `+x` 向右，正角顺时针增大） */
  angle: number;
  /** 映射参数 `s = 0` 对应的基线起点屏幕坐标 */
  origin: Position;
  /** 单一位置比例尺 */
  primary: PositionScale;
  /** 按通用坐标契约暴露 `x` 角色的位置比例尺 */
  roleScales: Partial<Record<DimensionRole, PositionScale>>;
  /** 二元投影便捷方法，忽略第二参数并委托 `projectRoles` */
  project: (primaryValue: unknown, secondaryValue: unknown) => Position | null;
  /** 将单元素 `[value]` 沿 `(origin, angle)` 投影到屏幕坐标；非有限时返回 `null` */
  projectRoles: (values: ReadonlyArray<unknown>) => Position | null;
  /** 将原始 `x` 值映射为比例尺输出标量 */
  mapRoles: (values: ReadonlyArray<unknown>) => ReadonlyArray<number> | null;
  /** 将已映射的 `x` 标量投影到一维直线上的屏幕坐标 */
  projectMappedRoles: (values: ReadonlyArray<number>) => Position | null;
  /** 直线坐标线段投影 */
  projectSegment: NonNullable<CoordinateFrame['projectSegment']>;
  /** 一维笛卡尔坐标系的角色空间边界约束度量 */
  placementBoundary: NonNullable<CoordinateFrame['placementBoundary']>;
  /** 映射后角色递增时的屏幕切向量 */
  tangentAt?: CoordinateFrame['tangentAt'];
};

/** 二维笛卡尔运行时坐标帧；封装水平 `x` 与垂直 `y` 位置比例尺、点投影及轴对齐矩形单元投影能力 */
export type CartesianCoordinateFrame = {
  /** 判别字段：二维笛卡尔坐标系 */
  type: typeof BuiltinPlotCoordinate.Cartesian2D;
  /** 位置角色顺序（`['x', 'y']`） */
  roles: ReadonlyArray<DimensionRole>;
  /** 水平 `x` 位置比例尺 */
  primary: PositionScale;
  /** 垂直 `y` 位置比例尺 */
  secondary: PositionScale;
  /** 按通用坐标契约暴露各角色的位置比例尺 */
  roleScales: Partial<Record<DimensionRole, PositionScale>>;
  /** 将 `(x, y)` 原始值投影为屏幕坐标；任一结果非有限时返回 `null` */
  project: (primaryValue: unknown, secondaryValue: unknown) => Position | null;
  /** 按 `[x, y]` 顺序投影角色值；任一结果非有限时返回 `null` */
  projectRoles: (values: ReadonlyArray<unknown>) => Position | null;
  /** 将原始 `x`、`y` 值映射为比例尺输出值 */
  mapRoles: (values: ReadonlyArray<unknown>) => ReadonlyArray<number> | null;
  /** 将已映射的 `x`、`y` 数值直接转换为屏幕坐标 */
  projectMappedRoles: (values: ReadonlyArray<number>) => Position | null;
  /** 直角坐标线段投影 */
  projectSegment: NonNullable<CoordinateFrame['projectSegment']>;
  /** 笛卡尔坐标系的角色空间边界约束度量 */
  placementBoundary: NonNullable<CoordinateFrame['placementBoundary']>;
  /** 映射后角色递增时的屏幕切向量 */
  tangentAt?: CoordinateFrame['tangentAt'];
  /** 笛卡尔二维坐标支持闭合与基线闭合的 `PathMark` */
  supportsClosedPath: true;
  /** 将正交单元闭式投影为轴对齐矩形，中心为区间中点、宽高为区间跨度 */
  projectCell: (cell: CoordinateCell) => CellGeometry;
};

/** 一维极坐标运行时坐标帧；用单一角向比例尺将 `x` 角色投影到固定半径的圆周上，不提供单元几何投影能力 */
export type Polar1DCoordinateFrame = {
  /** 判别字段：一维极坐标圆周 */
  type: typeof BuiltinPlotCoordinate.Polar1D;
  /** 一维坐标帧不提供绘图区背景、边框和区域锚点 */
  supportsPlotArea: false;
  /** 位置角色序（单通道 `['x']`） */
  roles: ReadonlyArray<DimensionRole>;
  /** 圆心（屏幕坐标） */
  center: Position;
  /** 固定圆周半径（user units） */
  radius: number;
  /** 角向起始角（度） */
  startAngle: number;
  /** 角向终止角（度） */
  endAngle: number;
  /** 角向比例尺是否连续；连续时在段内按圆弧采样 */
  continuousAngle: boolean;
  /** angle 位置比例尺 */
  primary: PositionScale;
  /** 按通用坐标契约暴露 `x` 角色的位置比例尺 */
  roleScales: Partial<Record<DimensionRole, PositionScale>>;
  /** 将已映射的极坐标对 `(thetaDeg, radius)` 换算成屏幕点 */
  projectPolar: (thetaDeg: number, radius: number) => Position | null;
  /** 二元投影便捷方法，忽略第二参数并委托 `projectRoles` */
  project: (primaryValue: unknown, secondaryValue: unknown) => Position | null;
  /** 按 `roles` 顺序传入角色值并投影到固定半径圆周 */
  projectRoles: (values: ReadonlyArray<unknown>) => Position | null;
  /** 原始 angle 值经位置比例尺映射 */
  mapRoles: (values: ReadonlyArray<unknown>) => ReadonlyArray<number> | null;
  /** 已映射 angle 投影到固定半径圆周 */
  projectMappedRoles: (values: ReadonlyArray<number>) => Position | null;
  /** 一维极坐标角色空间边界约束度量 */
  placementBoundary: NonNullable<CoordinateFrame['placementBoundary']>;
  /** 映射后角色递增时的屏幕切向 */
  tangentAt?: CoordinateFrame['tangentAt'];
  /** 沿坐标几何连接映射位置 */
  projectSegment: NonNullable<CoordinateFrame['projectSegment']>;
};

/** 具备 cell 几何投影能力的运行时坐标帧 */
export type CellProjectableCoordinate = CoordinateFrame & {
  /** 将各角色的尺度输出区间投影为可绘制单元几何 */
  projectCell: (cell: CoordinateCell, options?: CellProjectionOptions) => CellGeometry;
};
