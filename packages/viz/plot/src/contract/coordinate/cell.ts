import type { IRBoxSize, IRShapeValue } from '@retikz/core';
import type { NumericRange, Position } from '@retikz/math';

import type { DimensionRole } from '../../shared';

/** 互异的两个正交位置角色元组 */
export type DistinctRolePair =
  | readonly [typeof DimensionRole.X, typeof DimensionRole.Y | typeof DimensionRole.Z]
  | readonly [typeof DimensionRole.Y, typeof DimensionRole.X | typeof DimensionRole.Z]
  | readonly [typeof DimensionRole.Z, typeof DimensionRole.X | typeof DimensionRole.Y];

/** 坐标系无关的正交单元，按位置角色记录比例尺输出空间中的区间（端点不要求有序），供 `projectCell` 投影为 `CellGeometry` */
export type CoordinateCell = Partial<Record<DimensionRole, NumericRange>>;

/** 坐标单元投影得到的 Core 节点几何描述 */
export type CellGeometry = {
  /** 写入 Core IRNode.position 的基准位置 */
  position: Position;
  /** 语义锚点（供数据点锚点与定位器使用）；省略时等于 `position` */
  anchor?: Position;
  /** 目标 Core 节点形状；省略时使用 Core 默认矩形 */
  shape?: IRShapeValue;
  /** 可选节点最小尺寸布局（如闭式矩形宽高或等宽高标量） */
  minimumSize?: number | IRBoxSize;
  /** 透传给 Core 节点顶层的圆角半径（若已写入 `shape.params` 则省略） */
  cornerRadius?: number;
};

/** `densifyCellContour` 的采样选项，控制两轴边界是否按曲线细分、逻辑角点圆角与角色顺序 */
export type DensifyCellContourOptions = {
  /** 第一轴边是否为曲线；为 `true` 时按 `DEFAULT_CURVE_SAMPLES` 细分，否则每边 1 段 */
  curvedPrimary?: boolean;
  /** 第二轴边是否为曲线；为 `true` 时按 `DEFAULT_CURVE_SAMPLES` 细分，否则每边 1 段 */
  curvedSecondary?: boolean;
  /** 逻辑角点的屏幕圆角半径（用户坐标单位）；沿四边折线按弧长退让后插圆弧，避免被曲边短采样段钳制 */
  cornerRadius?: number;
  /** 采样使用的两个互异正交位置角色顺序；省略时默认为 `['x', 'y']` */
  roles?: DistinctRolePair;
};
