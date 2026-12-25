import { transformsToMatrix } from '@retikz/core';
import type { Scene, ScenePrimitive } from '@retikz/core';
import type { PropertyPath } from '@retikz/foundation';
import { AFFINE_IDENTITY, boundsToRect, multiplyAffine } from '@retikz/math';
import type { AffineMatrix, AxisAlignedBounds, Position } from '@retikz/math';

import { accumulatePrimitiveGeometryBounds } from '../_shared';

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
    if (located !== undefined) bbox = accumulatePrimitiveGeometryBounds(located.primitive, located.matrix, bbox);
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
      if (prim.id === id) bbox = accumulatePrimitiveGeometryBounds(prim, matrix, bbox);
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
