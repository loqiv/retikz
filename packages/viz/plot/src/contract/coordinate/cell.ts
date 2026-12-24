import type { IRBoxSize, IRNode, IRShapeValue } from '@retikz/core';
import type { NumericRange, Position } from '@retikz/math';
import { boundsOf, centerOfBounds, isFinitePoint } from '@retikz/math';

import { RetikzPlotError } from '../../error';
import type { DimensionRole } from './types';

/** 曲线边默认细分插值点数（不含起止端点） */
export const DEFAULT_CURVE_SAMPLES = 16;

/** 坐标系无关的正交单元，按位置角色记录比例尺输出空间中的区间（端点不要求有序），供 `projectCell` 投影为 `CellGeometry` */
export type CoordinateCell = Partial<Record<DimensionRole, NumericRange>>;

/** 坐标单元投影得到的 Core 节点几何描述 */
export type CellGeometry = {
  /** 写入 Core IRNode.position 的基准位置 */
  position: Position;
  /** 语义锚点（供 datumAnchor 与 locator 使用）；省略时等于 `position` */
  anchor?: Position;
  /** 目标 Core 节点形状；省略时使用 Core 默认矩形 */
  shape?: IRShapeValue;
  /** 可选节点最小尺寸布局（如闭式矩形宽高或等宽高标量） */
  minimumSize?: number | IRBoxSize;
  /** 透传给 Core 节点顶层的圆角半径（若已写入 `shape.params` 则省略） */
  cornerRadius?: number;
};

/** 读取正交单元在指定位置角色上的输出空间区间；缺少该角色区间时抛出 `RetikzPlotError` */
export const requireCellInterval = (cell: CoordinateCell, role: DimensionRole): NumericRange => {
  const interval = cell[role];
  if (interval === undefined) throw new RetikzPlotError(`plot: cell is missing "${role}" interval`);
  return interval;
};

/** 计算轮廓顶点集的轴对齐包围盒（AABB）中心；顶点少于 3 个或无法形成包围盒时返回 `null` */
export const contourAabbCenter = (points: ReadonlyArray<Position>): Position | null => {
  if (points.length < 3) return null;

  const bounds = boundsOf(points);
  return bounds === undefined ? null : centerOfBounds(bounds);
};

/** 将闭合轮廓顶点序列与可选圆角装配为 Core 轮廓 `CellGeometry`；顶点不足 3 个或无法计算包围盒时返回 `null` */
export const contourCellGeometry = (points: ReadonlyArray<Position>, cornerRadius?: number): CellGeometry | null => {
  const position = contourAabbCenter(points);
  if (position === null) return null;

  const params: { points: Array<Position>; cornerRadius?: number } = { points: [...points] };
  if (cornerRadius !== undefined) params.cornerRadius = cornerRadius;
  return {
    position,
    shape: {
      type: 'contour',
      params,
    },
  };
};

/** 将 Core 原生 `CellGeometry` 装配为 Core `IRNode` 几何骨架；支持省略字符串形状以便图层级提升到 `defaults.node.shape` */
export const cellGeometryNode = (geometry: CellGeometry, options?: Readonly<{ omitStringShape?: boolean }>): IRNode => {
  const node: IRNode = {
    type: 'node',
    position: geometry.position,
  };
  if (geometry.shape !== undefined && !(options?.omitStringShape === true && typeof geometry.shape === 'string')) {
    node.shape = geometry.shape;
  }
  if (geometry.minimumSize !== undefined) {
    node.layout = { minimumSize: geometry.minimumSize };
  }
  if (geometry.cornerRadius !== undefined) {
    node.cornerRadius = geometry.cornerRadius;
  }
  return node;
};

/** 沿某条边在 (primary, secondary) 输出空间线性采样并逐点投影；只推「不含起点」的中间点与终点 */
const sampleCellEdge = (
  fromPrimary: number,
  fromSecondary: number,
  toPrimary: number,
  toSecondary: number,
  segments: number,
  projectFn: (primary: number, secondary: number) => Position | null,
  points: Array<Position>,
): void => {
  for (let step = 1; step <= segments; step += 1) {
    const t = step / segments;
    const primary = fromPrimary + (toPrimary - fromPrimary) * t;
    const secondary = fromSecondary + (toSecondary - fromSecondary) * t;
    const point = projectFn(primary, secondary);
    if (isFinitePoint(point)) points.push(point);
  }
};

/** `densifyCellContour` 的采样选项，指定曲线轴与角色键映射 */
export type DensifyCellContourOptions = {
  /**
   * 主输出区间所在的角色名
   * @default 'x'
   */
  primaryRole?: DimensionRole;
  /**
   * 次输出区间所在的角色名
   * @default 'y'
   */
  secondaryRole?: DimensionRole;
  /** 主轴边是否为曲线；为 `true` 时按 `DEFAULT_CURVE_SAMPLES` 细分，否则每边 1 段 */
  curvedPrimary?: boolean;
  /** 次轴边是否为曲线；为 `true` 时按 `DEFAULT_CURVE_SAMPLES` 细分，否则每边 1 段 */
  curvedSecondary?: boolean;
};

/**
 * 将正交单元的四条边密采样并投影为闭合轮廓顶点环，供曲线或自定义坐标帧在 `projectCell` 中使用
 * @description 依次沿底、右、顶、左四边采样并跳过非有限投影点；每条边只输出不含起点的中间点与终点，避免相邻边重复顶点
 * @param cell 正交单元描述
 * @param projectFn 将输出空间 `(primary, secondary)` 投影为屏幕坐标的函数；返回 `null` 时跳过该点
 * @param options 指定主次角色名及各轴是否按曲线细分
 * @returns 按边界顺序排列的闭合轮廓顶点列表
 * @throws {RetikzPlotError} 当 `cell` 缺少 `primaryRole` 或 `secondaryRole` 区间时抛出
 */
export const densifyCellContour = (
  cell: CoordinateCell,
  projectFn: (primary: number, secondary: number) => Position | null,
  options?: DensifyCellContourOptions,
): Array<Position> => {
  const [p0, p1] = requireCellInterval(cell, options?.primaryRole ?? 'x');
  const [s0, s1] = requireCellInterval(cell, options?.secondaryRole ?? 'y');
  const primarySegments = options?.curvedPrimary ? DEFAULT_CURVE_SAMPLES + 1 : 1;
  const secondarySegments = options?.curvedSecondary ? DEFAULT_CURVE_SAMPLES + 1 : 1;
  const points: Array<Position> = [];

  // 底边（s0，primary p0→p1）→ 右边（p1，secondary s0→s1）→ 顶边（s1，primary p1→p0）→ 左边（p0，secondary s1→s0）
  sampleCellEdge(p0, s0, p1, s0, primarySegments, projectFn, points);
  sampleCellEdge(p1, s0, p1, s1, secondarySegments, projectFn, points);
  sampleCellEdge(p1, s1, p0, s1, primarySegments, projectFn, points);
  sampleCellEdge(p0, s1, p0, s0, secondarySegments, projectFn, points);

  return points;
};
