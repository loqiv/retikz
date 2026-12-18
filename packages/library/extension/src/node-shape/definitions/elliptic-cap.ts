import type { PathCommand } from '@retikz/core';
import { NonNegativeNumberSchema } from '@retikz/foundation';
import { vector2, worldToLocal } from '@retikz/math';
import type { BoundsHalfAxes, CenteredBox, Position } from '@retikz/math';
import type { infer as ZodInfer } from 'zod';
import { enum as zodEnum, strictObject } from 'zod';

/** 轴向半椭圆端形状共享的参数校验 schema */
export const EllipticCapShapeParamsSchema = strictObject({
  /**
   * 两个半椭圆端盖所在的主轴方向
   * @default 'vertical'
   */
  axis: zodEnum(['vertical', 'horizontal']).optional().describe('Main axis of the elliptic caps.'),
  /**
   * 单个半椭圆端盖沿主轴方向的深度（用户单位），为 `0` 时退化为矩形，绘制时会钳制在对应外接半轴以内
   * @default 8
   */
  capDepth: NonNegativeNumberSchema.optional().describe('Depth of each elliptic cap in user units.'),
});

/** 轴向半椭圆端形状共享的参数类型 */
export type EllipticCapShapeParams = ZodInfer<typeof EllipticCapShapeParamsSchema>;

const axisOf = (params: EllipticCapShapeParams): 'vertical' | 'horizontal' => params.axis ?? 'vertical';

const capDepthOf = (params: EllipticCapShapeParams): number => params.capDepth ?? 8;

/** 求局部原点出发的射线与线段的最近正向交点参数，平行或无交点时返回 `undefined` */
const rayLineParameter = (direction: Position, from: Position, to: Position): number | undefined => {
  const edge = vector2.sub(to, from);
  const determinant = vector2.cross(edge, direction);
  if (Math.abs(determinant) < 1e-12) return undefined;

  const rayParameter = vector2.cross(edge, from) / determinant;
  const edgeParameter = vector2.cross(direction, from) / determinant;

  return rayParameter > 1e-12 && edgeParameter >= -1e-9 && edgeParameter <= 1 + 1e-9 ? rayParameter : undefined;
};

/** 求局部原点出发的射线与轴对齐椭圆的所有正向交点参数，无交点或半轴非正时返回空数组 */
const rayEllipseParameters = (
  direction: Position,
  center: Position,
  radiusX: number,
  radiusY: number,
): Array<number> => {
  if (radiusX <= 0 || radiusY <= 0) return [];

  const a = (direction[0] * direction[0]) / (radiusX * radiusX) + (direction[1] * direction[1]) / (radiusY * radiusY);
  const b =
    (-2 * direction[0] * center[0]) / (radiusX * radiusX) + (-2 * direction[1] * center[1]) / (radiusY * radiusY);
  const c = (center[0] * center[0]) / (radiusX * radiusX) + (center[1] * center[1]) / (radiusY * radiusY) - 1;
  const discriminant = b * b - 4 * a * c;
  if (a <= 0 || discriminant < 0) return [];

  const root = Math.sqrt(discriminant);

  return [(-b - root) / (2 * a), (-b + root) / (2 * a)].filter(value => value > 1e-12);
};

/** 计算从中心指向目标方向的射线在半椭圆端外轮廓上的局部边界交点。端盖深度为 `0` 时按矩形边界求解，目标点与中心重合时返回 `[0, 0]` */
export const ellipticCapLocalBoundary = (
  bounds: CenteredBox,
  toward: Position,
  params: EllipticCapShapeParams,
): Position => {
  const direction = worldToLocal(bounds, toward);
  if (Math.hypot(...direction) < 1e-12) return [0, 0];

  const halfWidth = bounds.width / 2;
  const halfHeight = bounds.height / 2;
  const candidates: Array<number> = [];

  const consider = (value: number | undefined): void => {
    if (value !== undefined && Number.isFinite(value) && value > 1e-12) candidates.push(value);
  };

  if (axisOf(params) === 'vertical') {
    const depth = Math.min(capDepthOf(params), halfHeight);
    if (depth === 0) {
      const scale = Math.min(
        direction[0] === 0 ? Number.POSITIVE_INFINITY : halfWidth / Math.abs(direction[0]),
        direction[1] === 0 ? Number.POSITIVE_INFINITY : halfHeight / Math.abs(direction[1]),
      );
      return Number.isFinite(scale) ? [direction[0] * scale, direction[1] * scale] : [0, 0];
    }

    const bodyHalfHeight = halfHeight - depth;
    consider(rayLineParameter(direction, [-halfWidth, -bodyHalfHeight], [-halfWidth, bodyHalfHeight]));
    consider(rayLineParameter(direction, [halfWidth, -bodyHalfHeight], [halfWidth, bodyHalfHeight]));

    for (const centerY of [-bodyHalfHeight, bodyHalfHeight]) {
      for (const parameter of rayEllipseParameters(direction, [0, centerY], halfWidth, depth)) {
        const y = direction[1] * parameter;
        if ((centerY <= 0 && y <= centerY + 1e-9) || (centerY >= 0 && y >= centerY - 1e-9)) consider(parameter);
      }
    }
  } else {
    const depth = Math.min(capDepthOf(params), halfWidth);
    if (depth === 0) {
      const scale = Math.min(
        direction[0] === 0 ? Number.POSITIVE_INFINITY : halfWidth / Math.abs(direction[0]),
        direction[1] === 0 ? Number.POSITIVE_INFINITY : halfHeight / Math.abs(direction[1]),
      );
      return Number.isFinite(scale) ? [direction[0] * scale, direction[1] * scale] : [0, 0];
    }

    const bodyHalfWidth = halfWidth - depth;
    consider(rayLineParameter(direction, [-bodyHalfWidth, -halfHeight], [bodyHalfWidth, -halfHeight]));
    consider(rayLineParameter(direction, [-bodyHalfWidth, halfHeight], [bodyHalfWidth, halfHeight]));

    for (const centerX of [-bodyHalfWidth, bodyHalfWidth]) {
      for (const parameter of rayEllipseParameters(direction, [centerX, 0], depth, halfHeight)) {
        const x = direction[0] * parameter;
        if ((centerX <= 0 && x <= centerX + 1e-9) || (centerX >= 0 && x >= centerX - 1e-9)) consider(parameter);
      }
    }
  }

  const nearest = Math.min(...candidates);

  return Number.isFinite(nearest) ? [direction[0] * nearest, direction[1] * nearest] : [0, 0];
};

/** 生成轴向半椭圆端形状的闭合外轮廓路径命令，并按需在近端端盖追加分隔弧。端盖深度为 `0` 时退化为闭合矩形且不追加分隔弧 */
export const ellipticCapCommands = (
  bounds: CenteredBox,
  params: EllipticCapShapeParams,
  round: (value: number) => number,
  includeDivider: boolean,
): Array<PathCommand> => {
  const halfWidth = bounds.width / 2;
  const halfHeight = bounds.height / 2;
  const point = ([x, y]: Position): Position => [round(bounds.x + x), round(bounds.y + y)];
  if (axisOf(params) === 'vertical') {
    const depth = Math.min(capDepthOf(params), halfHeight);
    if (depth === 0) {
      return [
        { kind: 'move', to: point([-halfWidth, -halfHeight]) },
        { kind: 'line', to: point([halfWidth, -halfHeight]) },
        { kind: 'line', to: point([halfWidth, halfHeight]) },
        { kind: 'line', to: point([-halfWidth, halfHeight]) },
        { kind: 'close' },
      ];
    }

    const bodyHalfHeight = halfHeight - depth;
    const commands: Array<PathCommand> = [
      { kind: 'move', to: point([-halfWidth, -bodyHalfHeight]) },
      {
        kind: 'ellipseArc',
        center: point([0, -bodyHalfHeight]),
        radiusX: round(halfWidth),
        radiusY: round(depth),
        startAngle: 180,
        endAngle: 360,
      },
      { kind: 'line', to: point([halfWidth, bodyHalfHeight]) },
      {
        kind: 'ellipseArc',
        center: point([0, bodyHalfHeight]),
        radiusX: round(halfWidth),
        radiusY: round(depth),
        startAngle: 0,
        endAngle: 180,
      },
      { kind: 'close' },
    ];
    if (includeDivider) {
      commands.push(
        { kind: 'move', to: point([halfWidth, -bodyHalfHeight]) },
        {
          kind: 'ellipseArc',
          center: point([0, -bodyHalfHeight]),
          radiusX: round(halfWidth),
          radiusY: round(depth),
          startAngle: 0,
          endAngle: 180,
        },
      );
    }

    return commands;
  }

  const depth = Math.min(capDepthOf(params), halfWidth);
  if (depth === 0) {
    return [
      { kind: 'move', to: point([-halfWidth, -halfHeight]) },
      { kind: 'line', to: point([halfWidth, -halfHeight]) },
      { kind: 'line', to: point([halfWidth, halfHeight]) },
      { kind: 'line', to: point([-halfWidth, halfHeight]) },
      { kind: 'close' },
    ];
  }

  const bodyHalfWidth = halfWidth - depth;
  const commands: Array<PathCommand> = [
    { kind: 'move', to: point([-bodyHalfWidth, -halfHeight]) },
    {
      kind: 'ellipseArc',
      center: point([-bodyHalfWidth, 0]),
      radiusX: round(depth),
      radiusY: round(halfHeight),
      startAngle: 270,
      endAngle: 90,
      counterClockwise: true,
    },
    { kind: 'line', to: point([bodyHalfWidth, halfHeight]) },
    {
      kind: 'ellipseArc',
      center: point([bodyHalfWidth, 0]),
      radiusX: round(depth),
      radiusY: round(halfHeight),
      startAngle: 90,
      endAngle: -90,
      counterClockwise: true,
    },
    { kind: 'close' },
  ];
  if (includeDivider) {
    commands.push(
      { kind: 'move', to: point([-bodyHalfWidth, halfHeight]) },
      {
        kind: 'ellipseArc',
        center: point([-bodyHalfWidth, 0]),
        radiusX: round(depth),
        radiusY: round(halfHeight),
        startAngle: 90,
        endAngle: 270,
        counterClockwise: true,
      },
    );
  }

  return commands;
};

/** 计算可容纳指定内容矩形的轴向半椭圆端外接半轴，沿主轴增加单个端盖深度 */
export const circumscribeEllipticCaps = (
  innerHalfWidth: number,
  innerHalfHeight: number,
  params: EllipticCapShapeParams,
): Readonly<BoundsHalfAxes> =>
  axisOf(params) === 'vertical'
    ? { halfWidth: innerHalfWidth, halfHeight: innerHalfHeight + capDepthOf(params) }
    : { halfWidth: innerHalfWidth + capDepthOf(params), halfHeight: innerHalfHeight };

/** 按面积缩放比例调整显式提供的 `capDepth`，未指定时保持缺省状态 */
export const scaleEllipticCapParams = (
  params: EllipticCapShapeParams,
  scaleX: number,
  scaleY: number,
): EllipticCapShapeParams => ({
  ...params,
  ...(params.capDepth === undefined ? {} : { capDepth: params.capDepth * Math.sqrt(scaleX * scaleY) }),
});
