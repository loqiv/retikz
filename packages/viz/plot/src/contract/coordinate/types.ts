import type { IRBoxSize, IRShapeValue, PathCommand } from '@retikz/core';
import type { JsonObject } from '@retikz/foundation';
import type { NumericRange, Position, Vector2 } from '@retikz/math';

import type { CoordinateConnection } from '../../schemas';
import type { DimensionRole } from '../../shared';
import type { MappedRoleValue, PositionScale } from '../scale';

/** 坐标系位置角色规范前缀元组：1D 为 `['x']`，2D 为 `['x', 'y']`，3D 为 `['x', 'y', 'z']` */
export type CoordinateRoleTuple =
  | readonly [typeof DimensionRole.X]
  | readonly [typeof DimensionRole.X, typeof DimensionRole.Y]
  | readonly [typeof DimensionRole.X, typeof DimensionRole.Y, typeof DimensionRole.Z];

/** 单个位置角色在坐标帧上的比例尺、拓扑与局部几何能力 */
export type CoordinateRoleCapability = Readonly<{
  /** 该角色的位置比例尺（可选），供引导组件、区间图元与位置调整使用 */
  scale?: PositionScale;
  /** 该角色是否首尾循环闭合（如 360° 闭合极角）；循环角色不产生首尾边界接缝，网格与分轨按周期处理 */
  cyclic?: boolean;
  /** 固定其他角色时，该角色映射参数递增方向的屏幕切向量（有限非零向量，奇点或尖点返回 `null`） */
  tangentAt?: (mappedValues: ReadonlyArray<MappedRoleValue>) => Readonly<Vector2> | null;
  /** 该角色等值边界正向的屏幕单位法向量（用于留白与位置调整边界约束） */
  boundaryNormalAt?: (mappedValues: ReadonlyArray<MappedRoleValue>) => Readonly<Vector2> | null;
  /** 将屏幕图元外缘尺寸换算为该角色比例尺输出单位；无法保证约束时返回 `null` */
  screenExtentToRoleUnits?: (mappedValues: ReadonlyArray<MappedRoleValue>, screenExtent: number) => number | null;
}>;

/** 运行时坐标帧按规范前缀 `x` / `x, y` / `x, y, z` 聚合的位置角色能力表 */
export type CoordinateRoles =
  | Readonly<{ x: CoordinateRoleCapability; y?: never; z?: never }>
  | Readonly<{ x: CoordinateRoleCapability; y: CoordinateRoleCapability; z?: never }>
  | Readonly<{ x: CoordinateRoleCapability; y: CoordinateRoleCapability; z: CoordinateRoleCapability }>;

/** 坐标系无关的正交单元，按位置角色记录比例尺输出空间中的区间（端点不要求有序），供 `projectCell` 投影为 `CellGeometry` */
export type CoordinateCell = Partial<Record<DimensionRole, NumericRange>>;

/** 映射角色空间中的单段线段（起止端点向量长度须与 `frame.roles` 维度一致），供 `projectSegment` 投影为 Core `PathCommand` 曲线 */
export type CoordinateSegment = Readonly<{
  /** 起点映射角色向量（长度须与 `frame.roles` 维度一致） */
  from: ReadonlyArray<MappedRoleValue>;
  /** 终点映射角色向量（长度须与 `frame.roles` 维度一致） */
  to: ReadonlyArray<MappedRoleValue>;
}>;

/** 坐标单元投影得到的 Core 节点几何描述 */
export type CellGeometry = {
  /** 写入 Core IRNode.position 的基准位置 */
  position: Position;
  /** 语义锚点（供数据点锚点与定位器使用）；省略时等于 `position` */
  anchor?: Position;
  /** 目标 Core 节点形状 */
  shape: IRShapeValue;
  /** 可选节点最小尺寸布局（如闭式矩形宽高或等宽高标量） */
  minimumSize?: number | IRBoxSize;
};

/** 坐标单元投影选项 */
export type CellProjectionOptions = {
  /** 默认沿坐标几何连接；straight 直接连接投影后的角点 */
  connection?: CoordinateConnection;
  /** 作者声明的节点圆角半径（用户坐标单位）；由投影方按产出几何形态消费 */
  cornerRadius?: number;
  /** 当前坐标系接受并已校验的单元投影覆盖参数（含静态 `properties.projection` 与伴生通道逐行覆盖） */
  params?: JsonObject;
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
 * @description 内置坐标系与自定义注册坐标系均实现此统一纯空间接口；每轮布局收敛构造独立不可变帧，收敛后的最终帧供图元、引导几何、位置调整与定位器共享；遇到非有限输入时投影返回 `null`
 */
export type CoordinateFrame = {
  /** 坐标系注册类型标识（内置如 `cartesian2D`，自定义为其注册的 `type`） */
  type: string;
  /**
   * 按规范前缀 `x` / `x, y` / `x, y, z` 聚合的位置角色能力表
   * @description 键集合决定坐标系维度以及传入 `mapRoles` / `projectPoint` 的规范顺序（恒为 `x → y → z`）；每个角色按需声明 `scale`、`cyclic`、`tangentAt`、`boundaryNormalAt` 与 `screenExtentToRoleUnits`
   */
  roles: CoordinateRoles;
  /** 原始角色值经各角色位置比例尺映射为有限数值向量；遇到非有限值时返回 `null` */
  mapRoles: (roleValues: ReadonlyArray<unknown>) => ReadonlyArray<MappedRoleValue> | null;
  /** 已映射角色数值向量投影为屏幕点坐标；遇到非有限值时返回 `null` */
  projectPoint: (mappedValues: ReadonlyArray<MappedRoleValue>) => Position | null;
  /**
   * 当前坐标系绘图区背景与边框的 Core 节点几何描述（三态）
   * @description 省略时默认支持绘图区并回退为 `plotArea` 轴对齐矩形；提供几何时覆写绘图区形状；设为 `null` 表示该坐标系无二维绘图区（关闭绘图区背景、边框、区域锚点与 `PathMark`）
   */
  plotAreaGeometry?: CellGeometry | null;
  /**
   * 正交单元投影为 Core 节点几何的闭式或自定义覆写（三态）
   * @description 省略时对二维坐标帧自动启用多点采样多边形兜底；提供函数时覆写默认采样（退化单元返回 `null`）；设为 `null` 时显式禁用单元投影
   */
  projectCell?: ((cell: CoordinateCell, options?: CellProjectionOptions) => CellGeometry | null) | null;
  /**
   * 映射角色空间线段投影为 Core `PathCommand` 曲线的闭式或自定义覆写（三态）
   * @description 省略时对任意维度自动启用参数采样与曲线拟合兜底（含二维默认正交网格）；提供函数时覆写默认拟合（不可投影时返回 `null`）；设为 `null` 时显式禁用线段投影
   */
  projectSegment?:
    | ((segment: CoordinateSegment, options?: SegmentProjectionOptions) => ReadonlyArray<PathCommand> | null)
    | null;
  /**
   * 有序映射角色顶点序列投影为 Core `PathCommand` 曲线的闭式或自定义覆写（三态）
   * @description 省略时沿用 `projectSegment` 或默认采样逐段无缝拼接；提供函数时覆写整条折线投影（退化时返回 `null`）；设为 `null` 时显式禁用折线投影
   */
  projectPolyline?:
    | ((
        vertices: ReadonlyArray<ReadonlyArray<MappedRoleValue>>,
        options?: PolylineProjectionOptions,
      ) => ReadonlyArray<PathCommand> | null)
    | null;
};
