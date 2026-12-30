import {
  allocationPointsOf,
  calculatePathBounds,
  calculateSceneEllipseBounds,
  calculateSceneTextBounds,
  transformsToMatrix,
} from '@retikz/core';
import type { EllipsePrimitive, ScenePrimitive } from '@retikz/core';
import {
  AFFINE_IDENTITY,
  DEG_TO_RAD,
  applyAffine,
  boundsOf,
  boundsToRect,
  isFinitePoint,
  mergeBounds,
  multiplyAffine,
} from '@retikz/math';
import type { AffineMatrix, AxisAlignedBounds, BoundsRect, Position } from '@retikz/math';

/** 将一组局部点经仿射矩阵映射并过滤非有限点后并入包围盒 */
const includePoints = (
  bbox: AxisAlignedBounds | undefined,
  matrix: AffineMatrix,
  points: ReadonlyArray<Position>,
): AxisAlignedBounds | undefined => {
  const transformed: Array<Position> = [];

  for (const point of points) {
    const mapped = applyAffine(matrix, point);
    if (isFinitePoint(mapped)) transformed.push(mapped);
  }

  return mergeBounds(bbox, boundsOf(transformed));
};

/** 将椭圆自身旋转与父级仿射矩阵合成后解析求解精确轴对齐包围盒，避免嵌套旋转产生二次包络放大 */
const projectEllipseBounds = (prim: EllipsePrimitive, matrix: AffineMatrix): AxisAlignedBounds | undefined => {
  const center = applyAffine(matrix, [prim.cx, prim.cy]);
  if (!isFinitePoint(center)) return undefined;

  const radians = (prim.rotate ?? 0) * DEG_TO_RAD;
  const cos = Math.cos(radians);
  const sin = Math.sin(radians);
  const [a, b, c, d] = matrix;

  // 局部半轴向量 u = (rx·cos, rx·sin)、v = (-ry·sin, ry·cos) 经父矩阵线性部映射
  const ux = a * (prim.rx * cos) + c * (prim.rx * sin);
  const uy = b * (prim.rx * cos) + d * (prim.rx * sin);
  const vx = a * (-prim.ry * sin) + c * (prim.ry * cos);
  const vy = b * (-prim.ry * sin) + d * (prim.ry * cos);
  const halfWidth = Math.hypot(ux, vx);
  const halfHeight = Math.hypot(uy, vy);
  if (!Number.isFinite(halfWidth) || !Number.isFinite(halfHeight)) return undefined;

  return {
    minX: center[0] - halfWidth,
    minY: center[1] - halfHeight,
    maxX: center[0] + halfWidth,
    maxY: center[1] + halfHeight,
  };
};

/** 单个非椭圆叶子图元（rect / text / path）的局部包围盒角点 */
const collectLeafCorners = (prim: Exclude<ScenePrimitive, { type: 'group' | 'ellipse' }>): Array<Position> => {
  switch (prim.type) {
    case 'rect':
      return allocationPointsOf(prim);
    case 'text':
      return allocationPointsOf(calculateSceneTextBounds(prim));
    case 'path': {
      const bounds = calculatePathBounds(prim.commands);
      return bounds ? allocationPointsOf(bounds) : [];
    }
  }
};

/** 把图元子树经累积矩阵并入纯几何包围盒；group 复合自身 transforms 再下钻全部后代 */
export const accumulatePrimitiveGeometryBounds = (
  prim: ScenePrimitive,
  matrix: AffineMatrix,
  bbox: AxisAlignedBounds | undefined,
): AxisAlignedBounds | undefined => {
  if (prim.type === 'group') {
    const childMatrix =
      prim.transforms && prim.transforms.length > 0
        ? multiplyAffine(matrix, transformsToMatrix(prim.transforms))
        : matrix;
    let out = bbox;

    for (const child of prim.children) out = accumulatePrimitiveGeometryBounds(child, childMatrix, out);

    return out;
  }

  if (prim.type === 'ellipse') return mergeBounds(bbox, projectEllipseBounds(prim, matrix));

  return includePoints(bbox, matrix, collectLeafCorners(prim));
};

/** 计算单个图元在其父坐标系中的局部纯几何包围盒；椭圆按未旋转外框定位，空路径或空组返回 `undefined` */
export const calculatePrimitiveGeometryBounds = (primitive: ScenePrimitive): BoundsRect | undefined => {
  switch (primitive.type) {
    case 'rect':
      return { x: primitive.x, y: primitive.y, width: primitive.width, height: primitive.height };
    case 'ellipse':
      return calculateSceneEllipseBounds(primitive, { ignoreRotate: true });
    case 'path':
      return calculatePathBounds(primitive.commands);
    case 'text':
      return calculateSceneTextBounds(primitive);
    case 'group': {
      const bounds = accumulatePrimitiveGeometryBounds(primitive, AFFINE_IDENTITY, undefined);
      return bounds === undefined ? undefined : boundsToRect(bounds);
    }
  }
};
