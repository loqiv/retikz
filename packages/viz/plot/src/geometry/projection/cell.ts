import type { NumericRange, Position } from '@retikz/math';
import { boundsOf, centerOfBounds, clamp, DEFAULT_EPSILON, isFinitePoint, lerp, point, vector2 } from '@retikz/math';

import type { CellGeometry, CellProjectionOptions, CoordinateCell, CoordinateFrame } from '../../contract';
import { coordinateRoleNames } from '../../contract';
import { RetikzPlotError } from '../../error';
import { CoordinateConnection } from '../../schemas';
import { DimensionRole } from '../../shared';

/** 互异的两个正交位置角色元组 */
export type DistinctRolePair =
  | readonly [typeof DimensionRole.X, typeof DimensionRole.Y | typeof DimensionRole.Z]
  | readonly [typeof DimensionRole.Y, typeof DimensionRole.X | typeof DimensionRole.Z]
  | readonly [typeof DimensionRole.Z, typeof DimensionRole.X | typeof DimensionRole.Y];

/** `densifyCellContour` 的采样选项，控制两轴每条边的内部采样点数、逻辑角点圆角与角色顺序 */
export type DensifyCellContourOptions = Readonly<{
  /**
   * 每条边起止端点之间的内部采样点数（`0` 到 `4096` 之间的整数；`0` 表示单段直线，省略默认 `0`）。
   * 传入标量时同时应用于两轴；传入对象时可分别指定 `primary` 与 `secondary` 轴，省略的轴默认 `0`
   */
  samples?: number | Readonly<{ primary?: number; secondary?: number }>;
  /** 逻辑角点的屏幕圆角半径（用户坐标单位）；沿四边折线按弧长退让后插圆弧，避免被曲边短采样段钳制 */
  cornerRadius?: number;
  /** 采样使用的两个互异正交位置角色顺序；省略时默认为 `['x', 'y']` */
  roles?: DistinctRolePair;
}>;

/** 曲线边默认细分插值点数（不含起止端点） */
export const DEFAULT_CURVE_SAMPLES = 16;

/** 单条曲线边允许的最大内部采样点数，防止极大安全整数触发非终止循环或同步卡死 */
export const MAX_CURVE_SAMPLES = 4096;

/** 单个圆角按 90° 对应的最小细分段数 */
const CORNER_ARC_BASE_SEGMENTS = 6;

/** `densifyCellContour` 的默认正交位置角色顺序 */
const DEFAULT_CELL_ROLES: DistinctRolePair = [DimensionRole.X, DimensionRole.Y];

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

const parseAxisSamples = (samples: number | undefined, axis: 'primary' | 'secondary'): number => {
  const value = samples ?? 0;
  if (!Number.isSafeInteger(value) || value < 0 || value > MAX_CURVE_SAMPLES) {
    throw new RetikzPlotError(
      `plot: densifyCellContour ${axis} samples must be an integer between 0 and ${MAX_CURVE_SAMPLES}, got ${value}`,
    );
  }
  return value;
};

/** 读取正交单元在指定位置角色上的输出空间区间；缺少该角色区间时抛出 `RetikzPlotError` */
export const requireCellInterval = (cell: CoordinateCell, role: DimensionRole): NumericRange => {
  const interval = cell[role];
  if (interval === undefined) throw new RetikzPlotError(`plot: cell is missing "${role}" interval`);
  return interval;
};

/** 将闭合轮廓顶点序列与可选圆角装配为 Core 轮廓 `CellGeometry`；顶点不足 3 个或无法计算包围盒时返回 `null` */
export const buildContourCellGeometry = (points: Array<Position>, cornerRadius?: number): CellGeometry | null => {
  if (points.length < 3) return null;

  const bounds = boundsOf(points);
  if (bounds === undefined) return null;

  return {
    position: centerOfBounds(bounds),
    shape: {
      type: 'contour',
      params: cornerRadius === undefined ? { points } : { points, cornerRadius },
    },
  };
};

/**
 * 将正交单元的四条边密采样并投影为闭合轮廓顶点环，供曲线或自定义坐标帧在 `projectCell` 中使用
 * @description 依次沿底、右、顶、左四边采样并跳过非有限投影点；未启用 `cornerRadius` 时每条边只输出不含起点的中间点与终点，
 *   启用正数 `cornerRadius` 时在四条折线交汇的逻辑角点按屏幕弧长退让并插入精确圆弧采样点
 * @param cell 正交单元描述
 * @param projectFn 将输出空间 `(primary, secondary)` 投影为屏幕坐标的函数；返回 `null` 时跳过该点
 * @param options 指定两轴每边内部采样点数、可选逻辑角点圆角半径及采样角色顺序
 * @returns 按边界顺序排列的闭合轮廓顶点列表
 * @throws {RetikzPlotError} 当 `cell` 缺少所需角色区间或 `samples` 不是 `0..4096` 之间的整数时抛出
 */
export const densifyCellContour = (
  cell: CoordinateCell,
  projectFn: (x: number, y: number) => Position | null,
  options?: DensifyCellContourOptions,
): Array<Position> => {
  const [primaryRole, secondaryRole] = options?.roles ?? DEFAULT_CELL_ROLES;
  const [p0, p1] = requireCellInterval(cell, primaryRole);
  const [s0, s1] = requireCellInterval(cell, secondaryRole);
  const rawSamples = options?.samples;
  const primarySegments =
    parseAxisSamples(typeof rawSamples === 'number' ? rawSamples : rawSamples?.primary, 'primary') + 1;
  const secondarySegments =
    parseAxisSamples(typeof rawSamples === 'number' ? rawSamples : rawSamples?.secondary, 'secondary') + 1;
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

/**
 * 判断坐标帧是否支持正交单元投影
 * @description 坐标帧将 `projectCell` 设为 `null` 时返回 `false`；提供函数时返回 `true`；省略时对二维坐标帧自动启用默认多点采样多边形兜底
 * @param frame 待检查的运行时坐标帧
 * @returns 是否可通过 `projectCoordinateCell` 将 `CoordinateCell` 投影为 `CellGeometry`
 */
export const canProjectCell = (frame: CoordinateFrame): boolean =>
  frame.projectCell !== null && (frame.projectCell !== undefined || coordinateRoleNames(frame.roles).length === 2);

/**
 * 将正交单元投影为 Core 节点几何描述
 * @description 优先调用坐标帧自带的闭式或自定义 `projectCell`；未提供时，对满足 `canProjectCell` 的二维坐标帧使用 `densifyCellContour` 按四边采样生成闭合 `contour` 多边形（`connection: 'straight'` 直连四角并透传 `cornerRadius`，`connection: 'coordinate'` 按 `DEFAULT_CURVE_SAMPLES` 沿边采样并在逻辑角点按折线弧长退让生成圆角）
 * @param frame 当前运行时坐标帧
 * @param cell 角色输出空间中的正交单元
 * @param options 可选的连接模式、坐标系投影覆盖与圆角参数
 * @returns 投影后的 Core 节点几何描述；单元退化或不可渲染时返回 `null`
 * @throws {RetikzPlotError} 当坐标帧不支持单元投影、`cell` 缺少所需角色区间，或自定义投影回调抛错时抛出
 */
export const projectCoordinateCell = (
  frame: CoordinateFrame,
  cell: CoordinateCell,
  options?: CellProjectionOptions,
): CellGeometry | null => {
  if (typeof frame.projectCell === 'function') {
    const projectCell = frame.projectCell;
    try {
      return projectCell.call(frame, cell, options);
    } catch (cause) {
      if (cause instanceof RetikzPlotError) throw cause;
      throw new RetikzPlotError(`plot: coordinate "${frame.type}" projectCell failed`, { cause });
    }
  }

  if (!canProjectCell(frame)) {
    throw new RetikzPlotError(`plot: coordinate "${frame.type}" does not support cell projection`);
  }

  const isStraight = options?.connection === CoordinateConnection.Straight;
  const cornerRadius = options?.cornerRadius;

  try {
    const scratch: [number, number] = [0, 0];
    const points = densifyCellContour(
      cell,
      (primary, secondary) => {
        scratch[0] = primary;
        scratch[1] = secondary;
        return frame.projectPoint(scratch);
      },
      {
        samples: isStraight ? 0 : DEFAULT_CURVE_SAMPLES,
        ...(isStraight || cornerRadius === undefined ? {} : { cornerRadius }),
      },
    );
    return buildContourCellGeometry(points, isStraight ? cornerRadius : undefined);
  } catch (cause) {
    if (cause instanceof RetikzPlotError) throw cause;
    throw new RetikzPlotError(`plot: coordinate "${frame.type}" projectPoint failed`, { cause });
  }
};
