import type { CoreDependencyProvider, ScenePrimitive } from '@retikz/core';
import {
  CenterAnchor,
  boundaryFromContour,
  contourCommands,
  contourToPathCommands,
  contourToPathPrimitive,
  defineShape,
  isDirectionalAnchor,
  pointsConnectionEnvelope,
  rect,
} from '@retikz/core';
import { PositiveNumberSchema } from '@retikz/foundation';
import { localToWorld, verticesToSegments } from '@retikz/math';
import type { CenteredBox, Position } from '@retikz/math';
import type { infer as ZodInfer } from 'zod';
import { strictObject, union } from 'zod';

import { BuiltinExtensionShapeName } from '../constants';

const CrossDimensionSchema = strictObject({
  /** 未指定具体轴向或方位时的兜底尺寸（用户单位） */
  default: PositiveNumberSchema.describe('Fallback dimension in user units.'),
  /** 水平轴向的尺寸覆盖值（用户单位），省略时回退到 `default` */
  horizontal: PositiveNumberSchema.optional().describe('Horizontal-axis override in user units.'),
  /** 垂直轴向的尺寸覆盖值（用户单位），省略时回退到 `default` */
  vertical: PositiveNumberSchema.optional().describe('Vertical-axis override in user units.'),
});

const CrossHeightSchema = CrossDimensionSchema.extend({
  /** 上臂从中心向上延伸的长度（用户单位），省略时依次回退到 `vertical` 与 `default` */
  top: PositiveNumberSchema.optional().describe('Top-side override in user units.'),
  /** 右臂从中心向右延伸的长度（用户单位），省略时依次回退到 `horizontal` 与 `default` */
  right: PositiveNumberSchema.optional().describe('Right-side override in user units.'),
  /** 下臂从中心向下延伸的长度（用户单位），省略时依次回退到 `vertical` 与 `default` */
  bottom: PositiveNumberSchema.optional().describe('Bottom-side override in user units.'),
  /** 左臂从中心向左延伸的长度（用户单位），省略时依次回退到 `horizontal` 与 `default` */
  left: PositiveNumberSchema.optional().describe('Left-side override in user units.'),
});

const CrossShapeParamsSchema = strictObject({
  /** 横竖臂的粗细（用户单位），支持单一正数或按轴向覆盖的对象；省略时默认取对应外接尺寸的三分之一 */
  width: union([PositiveNumberSchema, CrossDimensionSchema])
    .optional()
    .describe('Arm thickness: scalar or horizontal/vertical overrides.'),
  /** 各方向臂从十字中心向外延伸的长度（用户单位），支持单一正数或按方位与轴向逐级覆盖的对象；省略时默认取对应外接半轴 */
  height: union([PositiveNumberSchema, CrossHeightSchema])
    .optional()
    .describe('Arm extent: scalar or side overrides with horizontal/vertical fallbacks.'),
});

/**
 * 十字形状（`cross`）的参数类型
 * @description 支持通过 `width` 指定横竖臂粗细、通过 `height` 指定四向臂长，均支持统一数值或分轴/分向覆盖配置
 */
export type CrossShapeParams = ZodInfer<typeof CrossShapeParamsSchema>;

type CrossDimension = NonNullable<CrossShapeParams['width']>;

type CrossHeight = NonNullable<CrossShapeParams['height']>;

/** 按方位覆写、所属轴向覆写、配置默认值与兜底值的顺序解析十字单侧臂长 */
const getCrossSideValue = (
  value: number | CrossHeight | undefined,
  side: 'top' | 'right' | 'bottom' | 'left',
  axis: 'horizontal' | 'vertical',
  fallback: number,
): number => (typeof value === 'number' ? value : (value?.[side] ?? value?.[axis] ?? value?.default ?? fallback));

/** 按轴向覆写、配置默认值与兜底值的顺序解析臂宽 */
const getCrossAxisValue = (
  value: number | CrossDimension | CrossHeight | undefined,
  axis: 'horizontal' | 'vertical',
  fallback: number,
): number => (typeof value === 'number' ? value : (value?.[axis] ?? value?.default ?? fallback));

/** 只计算十字外接半轴与中心偏移，不构造 12 顶点数组 */
const crossMetrics = (
  params: CrossShapeParams,
  fallbackHalfWidth: number,
  fallbackHalfHeight: number,
): { halfWidth: number; halfHeight: number; offset: Position } => {
  const horizontalWidth = getCrossAxisValue(params.width, 'horizontal', (fallbackHalfHeight * 2) / 3);
  const verticalWidth = getCrossAxisValue(params.width, 'vertical', (fallbackHalfWidth * 2) / 3);
  const topHeight = getCrossSideValue(params.height, 'top', 'vertical', fallbackHalfHeight);
  const rightHeight = getCrossSideValue(params.height, 'right', 'horizontal', fallbackHalfWidth);
  const bottomHeight = getCrossSideValue(params.height, 'bottom', 'vertical', fallbackHalfHeight);
  const leftHeight = getCrossSideValue(params.height, 'left', 'horizontal', fallbackHalfWidth);
  return {
    halfWidth: Math.max((leftHeight + rightHeight) / 2, verticalWidth / 2),
    halfHeight: Math.max((topHeight + bottomHeight) / 2, horizontalWidth / 2),
    offset: [(rightHeight - leftHeight) / 2, (bottomHeight - topHeight) / 2],
  };
};

/** 计算十字轮廓相对外接矩形中心的 12 个局部顶点 */
const crossLocalVertices = (bounds: CenteredBox, params: CrossShapeParams): Array<Position> => {
  const fallbackHalfWidth = bounds.width / 2;
  const fallbackHalfHeight = bounds.height / 2;
  const horizontalWidth = getCrossAxisValue(params.width, 'horizontal', (fallbackHalfHeight * 2) / 3);
  const verticalWidth = getCrossAxisValue(params.width, 'vertical', (fallbackHalfWidth * 2) / 3);
  const topHeight = getCrossSideValue(params.height, 'top', 'vertical', fallbackHalfHeight);
  const rightHeight = getCrossSideValue(params.height, 'right', 'horizontal', fallbackHalfWidth);
  const bottomHeight = getCrossSideValue(params.height, 'bottom', 'vertical', fallbackHalfHeight);
  const leftHeight = getCrossSideValue(params.height, 'left', 'horizontal', fallbackHalfWidth);
  const halfHorizontalWidth = horizontalWidth / 2;
  const halfVerticalWidth = verticalWidth / 2;
  const offsetX = (rightHeight - leftHeight) / 2;
  const offsetY = (bottomHeight - topHeight) / 2;
  const vertices: Array<Position> = [
    [-halfVerticalWidth, -topHeight],
    [halfVerticalWidth, -topHeight],
    [halfVerticalWidth, -halfHorizontalWidth],
    [rightHeight, -halfHorizontalWidth],
    [rightHeight, halfHorizontalWidth],
    [halfVerticalWidth, halfHorizontalWidth],
    [halfVerticalWidth, bottomHeight],
    [-halfVerticalWidth, bottomHeight],
    [-halfVerticalWidth, halfHorizontalWidth],
    [-leftHeight, halfHorizontalWidth],
    [-leftHeight, -halfHorizontalWidth],
    [-halfVerticalWidth, -halfHorizontalWidth],
  ];

  return vertices.map(([x, y]) => [x - offsetX, y - offsetY]);
};

/** 将十字轮廓顶点映射到世界坐标系 */
const crossVertices = (bounds: CenteredBox, params: CrossShapeParams): Array<Position> =>
  crossLocalVertices(bounds, params).map(point => localToWorld(bounds, point));

/** 按缩放因子缩放十字臂粗细（横向臂宽沿 Y 轴、纵向臂宽沿 X 轴） */
const scaleCrossDimension = (
  value: CrossDimension | undefined,
  scaleX: number,
  scaleY: number,
): CrossDimension | undefined => {
  if (value === undefined) return undefined;
  if (scaleX === scaleY) {
    if (typeof value === 'number') return value * scaleX;
    return {
      default: value.default * scaleX,
      ...(value.horizontal === undefined ? {} : { horizontal: value.horizontal * scaleX }),
      ...(value.vertical === undefined ? {} : { vertical: value.vertical * scaleX }),
    };
  }

  const factor = Math.sqrt(scaleX * scaleY);
  if (typeof value === 'number') {
    return { default: value * factor, horizontal: value * scaleY, vertical: value * scaleX };
  }

  return {
    default: value.default * factor,
    horizontal: (value.horizontal ?? value.default) * scaleY,
    vertical: (value.vertical ?? value.default) * scaleX,
  };
};

/** 按缩放因子缩放十字四向臂长（左右与水平轴沿 X 轴、上下与垂直轴沿 Y 轴） */
const scaleCrossHeight = (value: CrossHeight | undefined, scaleX: number, scaleY: number): CrossHeight | undefined => {
  if (value === undefined) return undefined;
  if (scaleX === scaleY) {
    if (typeof value === 'number') return value * scaleX;
    return {
      default: value.default * scaleX,
      ...(value.horizontal === undefined ? {} : { horizontal: value.horizontal * scaleX }),
      ...(value.vertical === undefined ? {} : { vertical: value.vertical * scaleX }),
      ...(value.top === undefined ? {} : { top: value.top * scaleX }),
      ...(value.right === undefined ? {} : { right: value.right * scaleX }),
      ...(value.bottom === undefined ? {} : { bottom: value.bottom * scaleX }),
      ...(value.left === undefined ? {} : { left: value.left * scaleX }),
    };
  }

  const factor = Math.sqrt(scaleX * scaleY);
  if (typeof value === 'number') {
    return { default: value * factor, horizontal: value * scaleX, vertical: value * scaleY };
  }

  return {
    default: value.default * factor,
    horizontal: (value.horizontal ?? value.default) * scaleX,
    vertical: (value.vertical ?? value.default) * scaleY,
    ...(value.top === undefined ? {} : { top: value.top * scaleY }),
    ...(value.right === undefined ? {} : { right: value.right * scaleX }),
    ...(value.bottom === undefined ? {} : { bottom: value.bottom * scaleY }),
    ...(value.left === undefined ? {} : { left: value.left * scaleX }),
  };
};

/**
 * 十字形状定义（`cross`）
 * @description 绘制由横向与纵向两条交叉臂组成的 12 顶点闭合轮廓，支持对称或四向非对称的臂宽与臂长配置。
 * 未显式指定尺寸时，默认将臂宽设为外接尺寸的三分之一以使中心交汇区容纳节点内容；
 * 非对称臂长会自动计算中心偏移量，并支持标准八方向外接矩形锚点
 */
export const crossShapeDefinition = defineShape<CrossShapeParams>({
  name: BuiltinExtensionShapeName.Cross,
  paramsSchema: CrossShapeParamsSchema,
  computeCircumscribedGeometry: (halfWidth, halfHeight, params) => {
    const metrics = crossMetrics(params, halfWidth * 3, halfHeight * 3);
    const offset: Position =
      params.height === undefined || typeof params.height === 'number' ? [0, 0] : crossMetrics(params, 0, 0).offset;
    return {
      halfWidth: metrics.halfWidth,
      halfHeight: metrics.halfHeight,
      offset,
    };
  },
  computeBoundaryPoint: (bounds, toward, params) => {
    const center: Position = [bounds.x, bounds.y];
    return boundaryFromContour(verticesToSegments(crossVertices(bounds, params)), undefined, center, toward) ?? center;
  },
  resolveAnchor: (bounds, name) => {
    if (name === CenterAnchor.Center) return undefined;
    return isDirectionalAnchor(name) ? rect.anchor(bounds, name) : undefined;
  },
  computeConnectionEnvelope: (bounds, kind, params) =>
    pointsConnectionEnvelope(crossLocalVertices(bounds, params), kind),
  *emit(bounds, style, round, params): Iterable<ScenePrimitive> {
    const commands = contourToPathCommands(contourCommands(verticesToSegments(crossVertices(bounds, params))), round);
    yield contourToPathPrimitive(commands, style);
  },
  scaleParams: (params, scaleX, scaleY) => {
    const width = scaleCrossDimension(params.width, scaleX, scaleY);
    const height = scaleCrossHeight(params.height, scaleX, scaleY);
    return {
      ...(width === undefined ? {} : { width }),
      ...(height === undefined ? {} : { height }),
    };
  },
});

/** 十字形状（`cross`）的静态 Core 依赖提供者，用于向 Core 注册 `crossShapeDefinition` */
export const crossShapeProvider: CoreDependencyProvider = Object.freeze<CoreDependencyProvider>({
  key: { capability: 'shape', name: crossShapeDefinition.name },
  makeDefinition: () => crossShapeDefinition,
});
