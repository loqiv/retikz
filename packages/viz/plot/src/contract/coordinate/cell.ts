import type { IRBoxSize, IRNode, IRShapeValue } from '@retikz/core';
import type { NumericRange, Position } from '@retikz/math';
import { boundsOf, centerOfBounds, clamp, DEFAULT_EPSILON, isFinitePoint, lerp, point, vector2 } from '@retikz/math';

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
export const calculateContourAabbCenter = (points: ReadonlyArray<Position>): Position | null => {
  if (points.length < 3) return null;

  const bounds = boundsOf(points);
  return bounds === undefined ? null : centerOfBounds(bounds);
};

/** 将闭合轮廓顶点序列与可选圆角装配为 Core 轮廓 `CellGeometry`；顶点不足 3 个或无法计算包围盒时返回 `null` */
export const buildContourCellGeometry = (points: Array<Position>, cornerRadius?: number): CellGeometry | null => {
  const position = calculateContourAabbCenter(points);
  if (position === null) return null;

  return {
    position,
    shape: {
      type: 'contour',
      params: cornerRadius === undefined ? { points } : { points, cornerRadius },
    },
  };
};

/** 将 Core 原生 `CellGeometry` 装配为 Core `IRNode` 几何骨架；支持省略字符串形状以便图层级提升到 `defaults.node.shape` */
export const buildCellGeometryNode = (
  geometry: CellGeometry,
  options?: Readonly<{ omitStringShape?: boolean }>,
): IRNode => {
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

/** 单个圆角按 90° 对应的最小细分段数 */
const CORNER_ARC_BASE_SEGMENTS = 6;

/** `densifyCellContour` 的采样选项，控制两轴边界是否按曲线细分及逻辑角点圆角 */
export type DensifyCellContourOptions = {
  /** `x` 轴边是否为曲线；为 `true` 时按 `DEFAULT_CURVE_SAMPLES` 细分，否则每边 1 段 */
  curvedPrimary?: boolean;
  /** `y` 轴边是否为曲线；为 `true` 时按 `DEFAULT_CURVE_SAMPLES` 细分，否则每边 1 段 */
  curvedSecondary?: boolean;
  /** 逻辑角点的屏幕圆角半径（用户坐标单位）；沿四边折线按弧长退让后插圆弧，避免被曲边短采样段钳制 */
  cornerRadius?: number;
};

type SampledEdge = Readonly<{
  points: Array<Position>;
  cumulativeLengths: Array<number>;
  totalLength: number;
}>;

const pushDistinctPoint = (points: Array<Position>, candidate: Position): void => {
  const prev = points.at(-1);
  if (prev === undefined || point.distance(prev, candidate) > DEFAULT_EPSILON) {
    points.push(candidate);
  }
};

/** 构造带累计弧长的有效折线边；折叠为单点或空边时返回 null */
const buildSampledEdge = (rawPoints: Array<Position>): SampledEdge | null => {
  const points: Array<Position> = [];
  for (const vertex of rawPoints) pushDistinctPoint(points, vertex);
  if (points.length < 2) return null;

  const cumulativeLengths: Array<number> = [0];
  let totalLength = 0;
  for (let index = 1; index < points.length; index += 1) {
    totalLength += point.distance(points[index - 1], points[index]);
    cumulativeLengths.push(totalLength);
  }
  return totalLength > DEFAULT_EPSILON ? { points, cumulativeLengths, totalLength } : null;
};

/** 按弧长在折线边上插值取点 */
const pointAtEdgeDistance = (edge: SampledEdge, distance: number): Position => {
  const { points, cumulativeLengths, totalLength } = edge;
  if (distance <= 0) return points[0];
  if (distance >= totalLength) return points[points.length - 1];

  for (let index = 1; index < cumulativeLengths.length; index += 1) {
    const endDist = cumulativeLengths[index];
    if (distance <= endDist) {
      const startDist = cumulativeLengths[index - 1];
      const segLen = endDist - startDist;
      const t = segLen <= DEFAULT_EPSILON ? 0 : (distance - startDist) / segLen;
      return lerp(points[index - 1], points[index], t);
    }
  }
  return points[points.length - 1];
};

/** 对闭合折线边列表的逻辑角点按屏幕弧长退让并插入有理二次贝塞尔精确圆弧 */
const filletSampledEdges = (edges: ReadonlyArray<SampledEdge>, cornerRadius: number): Array<Position> => {
  const count = edges.length;
  const setbacks = Array<number>(count).fill(0);
  const halfAngles = Array<number>(count).fill(0);

  for (let index = 0; index < count; index += 1) {
    const prev = edges[(index - 1 + count) % count];
    const curr = edges[index];
    const corner = curr.points[0];
    if (point.distance(prev.points[prev.points.length - 1], corner) > 1e-3) continue;

    const uIn = vector2.normalize(vector2.sub(prev.points[prev.points.length - 2], corner));
    const uOut = vector2.normalize(vector2.sub(curr.points[1], corner));
    const cosAngle = clamp(vector2.dot(uIn, uOut), -1, 1);
    const sinAngle = Math.sqrt(Math.max(0, 1 - cosAngle * cosAngle));
    if (sinAngle <= 1e-5) continue;

    const halfAngle = Math.acos(cosAngle) / 2;
    const tanHalf = Math.tan(halfAngle);
    if (tanHalf <= DEFAULT_EPSILON) continue;

    halfAngles[index] = halfAngle;
    setbacks[index] = cornerRadius / tanHalf;
  }

  // 按各边原始请求总和同步计算每条边的缩放因子，保持对称性且保证任意边上两角退让之和不超过边长
  const edgeScales = edges.map((edge, index) => {
    const sum = setbacks[index] + setbacks[(index + 1) % count];
    return sum > edge.totalLength && sum > DEFAULT_EPSILON ? edge.totalLength / sum : 1;
  });
  for (let index = 0; index < count; index += 1) {
    const prevEdgeIndex = (index - 1 + count) % count;
    setbacks[index] *= Math.min(edgeScales[prevEdgeIndex], edgeScales[index]);
  }

  const result: Array<Position> = [];
  for (let index = 0; index < count; index += 1) {
    const prev = edges[(index - 1 + count) % count];
    const curr = edges[index];
    const startSetback = setbacks[index];
    const endSetback = setbacks[(index + 1) % count];

    if (startSetback > DEFAULT_EPSILON) {
      const corner = curr.points[0];
      const pIn = pointAtEdgeDistance(prev, prev.totalLength - startSetback);
      const pOut = pointAtEdgeDistance(curr, startSetback);
      const weight = Math.sin(halfAngles[index]);
      const turnAngle = Math.PI - 2 * halfAngles[index];
      const arcSegments = Math.max(4, Math.ceil((turnAngle / (Math.PI / 2)) * CORNER_ARC_BASE_SEGMENTS));

      pushDistinctPoint(result, pIn);
      for (let step = 1; step < arcSegments; step += 1) {
        const t = step / arcSegments;
        const oneMinusT = 1 - t;
        const w0 = oneMinusT * oneMinusT;
        const w1 = 2 * t * oneMinusT * weight;
        const w2 = t * t;
        const denom = w0 + w1 + w2;
        pushDistinctPoint(result, [
          (w0 * pIn[0] + w1 * corner[0] + w2 * pOut[0]) / denom,
          (w0 * pIn[1] + w1 * corner[1] + w2 * pOut[1]) / denom,
        ]);
      }
      pushDistinctPoint(result, pOut);
    } else {
      pushDistinctPoint(result, curr.points[0]);
    }

    const trimEnd = curr.totalLength - endSetback;
    for (let pointIndex = 1; pointIndex < curr.points.length - 1; pointIndex += 1) {
      const dist = curr.cumulativeLengths[pointIndex];
      if (dist > startSetback + DEFAULT_EPSILON && dist < trimEnd - DEFAULT_EPSILON) {
        pushDistinctPoint(result, curr.points[pointIndex]);
      }
    }
  }

  if (result.length > 1 && point.distance(result[0], result[result.length - 1]) <= DEFAULT_EPSILON) {
    result.pop();
  }
  return result;
};

/**
 * 将正交单元的四条边密采样并投影为闭合轮廓顶点环，供曲线或自定义坐标帧在 `projectCell` 中使用
 * @description 依次沿底、右、顶、左四边采样并跳过非有限投影点；未启用 `cornerRadius` 时每条边只输出不含起点的中间点与终点，
 *   启用正数 `cornerRadius` 时在四条折线交汇的逻辑角点按屏幕弧长退让并插入精确圆弧采样点
 * @param cell 正交单元描述
 * @param projectFn 将输出空间 `(x, y)` 投影为屏幕坐标的函数；返回 `null` 时跳过该点
 * @param options 指定各轴是否按曲线细分以及可选逻辑角点圆角半径
 * @returns 按边界顺序排列的闭合轮廓顶点列表
 * @throws {RetikzPlotError} 当 `cell` 缺少 `x` 或 `y` 区间时抛出
 */
export const densifyCellContour = (
  cell: CoordinateCell,
  projectFn: (x: number, y: number) => Position | null,
  options?: DensifyCellContourOptions,
): Array<Position> => {
  const [p0, p1] = requireCellInterval(cell, 'x');
  const [s0, s1] = requireCellInterval(cell, 'y');
  const primarySegments = options?.curvedPrimary ? DEFAULT_CURVE_SAMPLES + 1 : 1;
  const secondarySegments = options?.curvedSecondary ? DEFAULT_CURVE_SAMPLES + 1 : 1;
  const bottomLeft: Position = [p0, s0];
  const bottomRight: Position = [p1, s0];
  const topRight: Position = [p1, s1];
  const topLeft: Position = [p0, s1];

  const cornerRadius = options?.cornerRadius;
  if (cornerRadius !== undefined && Number.isFinite(cornerRadius) && cornerRadius > 0) {
    const sampleFullEdge = (from: Position, to: Position, segments: number): Array<Position> => {
      const edgePoints: Array<Position> = [];
      for (let step = 0; step <= segments; step += 1) {
        const t = step / segments;
        const vertex = projectFn(from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t);
        if (isFinitePoint(vertex)) edgePoints.push(vertex);
      }
      return edgePoints;
    };

    const rawEdges = [
      sampleFullEdge(bottomLeft, bottomRight, primarySegments),
      sampleFullEdge(bottomRight, topRight, secondarySegments),
      sampleFullEdge(topRight, topLeft, primarySegments),
      sampleFullEdge(topLeft, bottomLeft, secondarySegments),
    ];
    const validEdges = rawEdges.map(buildSampledEdge).filter((edge): edge is SampledEdge => edge !== null);
    if (validEdges.length >= 3) {
      return filletSampledEdges(validEdges, cornerRadius);
    }
    const fallback: Array<Position> = [];
    for (const edge of rawEdges) {
      for (const vertex of edge) pushDistinctPoint(fallback, vertex);
    }
    if (fallback.length > 1 && point.distance(fallback[0], fallback[fallback.length - 1]) <= DEFAULT_EPSILON) {
      fallback.pop();
    }
    return fallback;
  }

  const points: Array<Position> = [];

  // 沿某条边在 (primary, secondary) 输出空间线性采样并逐点投影；只推「不含起点」的中间点与终点
  const sampleCellEdge = (from: Position, to: Position, segments: number): void => {
    for (let step = 1; step <= segments; step += 1) {
      const t = step / segments;
      const vertex = projectFn(from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t);
      if (isFinitePoint(vertex)) points.push(vertex);
    }
  };

  // 底边（s0，primary p0→p1）→ 右边（p1，secondary s0→s1）→ 顶边（s1，primary p1→p0）→ 左边（p0，secondary s1→s0）
  sampleCellEdge(bottomLeft, bottomRight, primarySegments);
  sampleCellEdge(bottomRight, topRight, secondarySegments);
  sampleCellEdge(topRight, topLeft, primarySegments);
  sampleCellEdge(topLeft, bottomLeft, secondarySegments);

  return points;
};
