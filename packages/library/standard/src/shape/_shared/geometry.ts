import type { IRPath } from '@retikz/core';
import { pickDefined } from '@retikz/foundation';
import type { CenteredBox, Position } from '@retikz/math';

import { ShapePathSchema } from './schema';
import type { RequiredShapeAngles, ShapeAngles, ShapeBox, ShapePathProperties } from './schema';

const SHAPE_PATH_KEYS = Object.keys(ShapePathSchema.shape) as Array<keyof ShapePathProperties>;

/** 计算图形轴对齐边界盒中心与有效尺寸的输入 */
type InputShapeBoxGeometry = Readonly<{
  /** 显式指定的轴对齐边界盒，提供时优先于 `corner1` / `corner2` */
  box?: ShapeBox;
  /** 对角矩形的第一个角点坐标 */
  corner1?: Position;
  /** 对角矩形的第二个角点坐标 */
  corner2?: Position;
  /** 边界向内收缩的距离，使宽高各减少两倍该值 */
  inset?: number;
  /** 边界向外扩展的距离，使宽高各增加两倍该值 */
  outset?: number;
}>;

/** 从几何图形输入中提取已定义的公共 Core `IRPath` 字段 */
export const pickShapePathProperties = (source: ShapePathProperties) => pickDefined(source, SHAPE_PATH_KEYS);

/** 将按轮廓顺序排列的顶点串联为闭合 Core `IRPath`，并剥离 `rotate` 避免路径层重复施加旋转变换 */
export const shapeVertexPath = (source: ShapePathProperties, vertices: Array<Position>): IRPath => {
  const { rotate, ...properties } = pickShapePathProperties(source);
  void rotate;

  return {
    ...properties,
    type: 'path',
    children: [
      { type: 'step', kind: 'move', to: vertices[0] },
      ...vertices.slice(1).map(to => ({ type: 'step' as const, kind: 'line' as const, to })),
      { type: 'step', kind: 'cycle' },
    ],
  };
};

/** 将起始角、终止角与有符号扫角中的两项展开为起止角对（度），保留扫角正负方向 */
export function shapeAngles(source: RequiredShapeAngles): { startAngle: number; endAngle: number };
/** 尝试将可选角度字段展开为起止角对（度）；角度字段不足两项时返回 `undefined` */
export function shapeAngles(source: ShapeAngles): { startAngle: number; endAngle: number } | undefined;
/** 将起始角、终止角与有符号扫角展开为起止角对（度）的实现函数 */
export function shapeAngles(source: ShapeAngles): { startAngle: number; endAngle: number } | undefined {
  if (source.startAngle !== undefined && source.endAngle !== undefined)
    return { startAngle: source.startAngle, endAngle: source.endAngle };
  if (source.startAngle !== undefined && source.sweepAngle !== undefined)
    return { startAngle: source.startAngle, endAngle: source.startAngle + source.sweepAngle };
  if (source.endAngle !== undefined && source.sweepAngle !== undefined)
    return { startAngle: source.endAngle - source.sweepAngle, endAngle: source.endAngle };

  return undefined;
}

/** 计算经 `inset`/`outset` 调整后的轴对齐边界盒中心与有效尺寸（优先使用 `box`，否则由 `corner1`/`corner2` 推导） */
export const shapeBoxGeometry = (input: InputShapeBoxGeometry): CenteredBox => {
  const { box, corner1 = [0, 0], corner2 = [0, 0], outset, inset } = input;
  const origin = box ? [box.x, box.y] : [Math.min(corner1[0], corner2[0]), Math.min(corner1[1], corner2[1])];
  const width = box?.width ?? Math.abs(corner2[0] - corner1[0]);
  const height = box?.height ?? Math.abs(corner2[1] - corner1[1]);
  const delta = outset ?? -(inset ?? 0);

  return {
    x: origin[0] + width / 2,
    y: origin[1] + height / 2,
    width: width + delta * 2,
    height: height + delta * 2,
  };
};
