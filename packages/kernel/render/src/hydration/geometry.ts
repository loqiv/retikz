import { allocationPointsOf, calculatePathBounds, calculateSceneTextBounds, transformsToMatrix } from '@retikz/core';
import type { EllipsePrimitive, Scene, ScenePrimitive } from '@retikz/core';
import type { PropertyPath } from '@retikz/foundation';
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
import type { AffineMatrix, AxisAlignedBounds, Position } from '@retikz/math';

/** 语义元素的聚合几何信息（场景坐标系） */
export type HydrationGeometry = {
  /** 同 ID 全部图元的并集轴对齐包围盒 */
  bounds: {
    /** 聚合包围盒左边界的场景横坐标 */
    x: number;
    /** 聚合包围盒上边界的场景纵坐标 */
    y: number;
    /** 聚合包围盒宽度，采用场景单位 */
    width: number;
    /** 聚合包围盒高度，采用场景单位 */
    height: number;
  };
  /** 并集包围盒中心坐标 */
  center: Position;
};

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
const leafCorners = (prim: Exclude<ScenePrimitive, { type: 'group' | 'ellipse' }>): Array<Position> => {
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

/** 把图元子树经累积矩阵并入包围盒；group 复合自身 transforms 再下钻全部后代 */
const accumulateSubtree = (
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

    for (const child of prim.children) out = accumulateSubtree(child, childMatrix, out);

    return out;
  }

  if (prim.type === 'ellipse') return mergeBounds(bbox, projectEllipseBounds(prim, matrix));

  return includePoints(bbox, matrix, leafCorners(prim));
};

const toHydrationGeometry = (bbox: AxisAlignedBounds | undefined): HydrationGeometry | undefined => {
  if (bbox === undefined) return undefined;

  const bounds = boundsToRect(bbox);
  // 用 x + width / 2 计算中心，避免同号大坐标在 (min + max) / 2 时上溢为 Infinity
  return {
    bounds,
    center: [bounds.x + bounds.width / 2, bounds.y + bounds.height / 2],
  };
};

/** 沿 Scene primitive path 定位图元及其父级累积变换 */
const primitiveAtPath = (
  scene: Scene,
  path: PropertyPath,
): Readonly<{ primitive: ScenePrimitive; matrix: AffineMatrix }> | undefined => {
  let primitives = scene.primitives;
  let matrix = AFFINE_IDENTITY;

  for (let depth = 1; depth < path.length; depth += 2) {
    const candidate: unknown = Reflect.get(primitives, path[depth]);
    if (typeof candidate !== 'object' || candidate === null) return undefined;

    const primitive = candidate as ScenePrimitive;
    if (depth === path.length - 1) return Object.freeze({ primitive, matrix });
    if (primitive.type !== 'group') return undefined;
    if (primitive.transforms && primitive.transforms.length > 0) {
      matrix = multiplyAffine(matrix, transformsToMatrix(primitive.transforms));
    }

    primitives = primitive.children;
  }

  return undefined;
};

/** 按 topology 选定的 occurrence paths 聚合语义 owner 几何 */
export const geometryAtPaths = (scene: Scene, paths: ReadonlyArray<PropertyPath>): HydrationGeometry | undefined => {
  let bbox: AxisAlignedBounds | undefined;

  for (const path of paths) {
    const located = primitiveAtPath(scene, path);
    if (located !== undefined) bbox = accumulateSubtree(located.primitive, located.matrix, bbox);
  }

  return toHydrationGeometry(bbox);
};

/**
 * 计算同 id 全部图元的并集几何（scene user units）
 * @description 走 scene 树（累积 group transform），命中 id 的图元（叶子或 group）取其整棵子树几何并集——
 *   覆盖「纯几何 Node 多平铺 shape 共享 id」与「文本 / rotate Node 单 GroupPrimitive 持 id」两种 stamp 形态。
 *   无匹配 / 无可解析几何 → undefined
 */
export const calculateHydrationGeometry = (scene: Scene, id: string): HydrationGeometry | undefined => {
  let bbox: AxisAlignedBounds | undefined;

  const accumulatePrimitiveGeometry = (prims: ReadonlyArray<ScenePrimitive>, matrix: AffineMatrix): void => {
    for (const prim of prims) {
      if (prim.id === id) bbox = accumulateSubtree(prim, matrix, bbox);
      if (prim.type === 'group') {
        const childMatrix =
          prim.transforms && prim.transforms.length > 0
            ? multiplyAffine(matrix, transformsToMatrix(prim.transforms))
            : matrix;
        accumulatePrimitiveGeometry(prim.children, childMatrix);
      }
    }
  };

  accumulatePrimitiveGeometry(scene.primitives, AFFINE_IDENTITY);

  return toHydrationGeometry(bbox);
};
