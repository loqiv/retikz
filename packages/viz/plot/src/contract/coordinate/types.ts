import type { PathCommand } from '@retikz/core';
import type { JsonObject, ValueOf } from '@retikz/foundation';
import type { Position, Vector2 } from '@retikz/math';

import type { CoordinateConnection } from '../../schemas';
import type { PositionScale } from '../scale';
import type { CellGeometry, CoordinateCell } from './cell';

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
  params?: JsonObject;
  /** 作者声明的节点圆角半径（用户坐标单位）；由投影方按产出几何形态消费 */
  cornerRadius?: number;
};

/** 坐标线段投影选项 */
export type SegmentProjectionOptions = {
  /** 当前坐标系接受并已校验的线段投影覆盖参数 */
  params?: JsonObject;
};

/** 坐标折线与轮廓投影选项 */
export type PolylineProjectionOptions = {
  /** 是否将末点回连首点闭合 */
  closed?: boolean;
  /** 当前坐标系接受并已校验的轨迹投影覆盖参数 */
  params?: JsonObject;
};

/**
 * 运行时坐标帧能力契约
 * @description 内置坐标系与自定义注册坐标系均实现此统一纯空间接口；编译阶段构造一次，供图元、引导几何、位置调整与定位器共享；遇到非有限输入时投影返回 `null`
 */
export type CoordinateFrame = {
  /**
   * 是否支持绘图区背景、边框和区域锚点
   * @default true
   */
  supportsPlotArea?: boolean;
  /** 当前坐标系绘图区背景与边框的 Core 节点几何描述；省略且 `supportsPlotArea !== false` 时回退为 `plotArea` 轴对齐矩形 */
  plotAreaGeometry?: CellGeometry;
  /** 坐标系注册类型标识（内置如 `cartesian2D`，自定义为其注册的 `type`） */
  type: string;
  /** 位置角色顺序，决定从编码提取并传入 `projectRoles` 的参数顺序 */
  roles: ReadonlyArray<DimensionRole>;
  /** 二维通道投影便捷方法，委托 `projectRoles`；不适用时返回 `null` */
  project: (primaryValue: unknown, secondaryValue: unknown) => Position | null;
  /** 按 `roles` 顺序将原始角色值投影为屏幕坐标；遇到非有限值时返回 `null` */
  projectRoles: (values: ReadonlyArray<unknown>) => Position | null;
  /** 原始角色值经各角色位置比例尺映射；支持角色空间位置调整与默认单元采样时必须提供 */
  mapRoles?: (values: ReadonlyArray<unknown>) => ReadonlyArray<number> | null;
  /** 已映射角色值投影为屏幕坐标；支持角色空间位置调整与默认单元采样时必须提供 */
  projectMappedRoles?: (values: ReadonlyArray<number>) => Position | null;
  /** 角色空间位置调整边界约束所需的坐标边界度量；未提供时不支持要求自动约束的位置调整 */
  adjustmentBoundary?: {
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
   * 各角色的位置比例尺（可选），供引导组件与区间图元构造使用
   * @description 通用曲轴沿当前角色的刻度采样，其他角色固定在各自的首个刻度，缺少对应比例尺时取零。省略此表时不绘制通用曲轴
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
   * 是否支持区间单元投影；显式设为 `false` 时关闭二维默认多点采样兜底
   * @description 省略时，具备 `projectCell` 或二维 `projectMappedRoles` 的坐标帧自动支持单元投影
   */
  supportsCellProjection?: boolean;
  /**
   * 是否支持任意维度映射空间线段与折线投影（含二维默认正交网格兜底）；显式设为 `false` 时关闭默认采样拟合兜底
   * @description 省略时，具备 `projectSegment` 或 `projectMappedRoles` 的坐标帧自动支持默认线段/折线投影
   */
  supportsSegmentProjection?: boolean;
  /**
   * 将正交单元闭式或自定义投影为 Core 节点几何（可选），用于覆写默认多点采样多边形兜底
   * @description 退化或不可渲染单元返回 `null`
   */
  projectCell?: (cell: CoordinateCell, options?: CellProjectionOptions) => CellGeometry | null;
  /** 沿坐标几何连接两个已映射角色端点并输出 Core `PathCommand` 曲线（可选），用于覆写默认采样拟合；无法投影时返回 `null` */
  projectSegment?: (
    from: ReadonlyArray<number>,
    to: ReadonlyArray<number>,
    options?: SegmentProjectionOptions,
  ) => ReadonlyArray<PathCommand> | null;
  /** 沿坐标几何投影有序映射角色顶点序列并输出 Core `PathCommand` 曲线（可选），支持闭合回连与坐标系专属投影覆盖；退化或不可投影时返回 `null` */
  projectPolyline?: (
    vertices: ReadonlyArray<ReadonlyArray<number>>,
    options?: PolylineProjectionOptions,
  ) => ReadonlyArray<PathCommand> | null;
  /** 解析并校验单元级 `properties.projection`；未提供时传入 `projection` 将报错 */
  parseCellProjection?: (params: JsonObject) => JsonObject;
  /** 解析并校验线段/轨迹级 `properties.projection`；未提供时传入 `projection` 将报错 */
  parseSegmentProjection?: (params: JsonObject) => JsonObject;
  /** 伴生单元投影通道名到投影参数键的映射表（如 `polar2D` 为 `{ 'polar.pull': 'pull' }`） */
  cellProjectionChannels?: Readonly<Record<string, string>>;
};
