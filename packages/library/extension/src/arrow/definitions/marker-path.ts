import type { MarkEmitContext, PathPrimitive, ScenePrimitive } from '@retikz/core';

import { markerStyleOf } from '../../marker-style';

/** 闭合标记路径的可选描边配置 */
type ClosedPathOptions = {
  /** 上下文未指定线连接样式时使用的默认拐点样式 */
  lineJoin?: PathPrimitive['lineJoin'];
};

/** 单条开放标记线段的起止坐标 */
type OpenMarkerSubpath = Readonly<{
  /** 线段在箭头局部坐标系中的起点 */
  from: [number, number];
  /** 线段在箭头局部坐标系中的终点 */
  to: [number, number];
}>;

/**
 * 根据有序顶点列表构造闭合标记路径图元
 * @description 上下文显式提供的 `lineJoin` 优先于 `options.lineJoin`
 * @param context 箭头发射上下文，提供填充、描边、透明度与阴影等样式属性
 * @param points 按绘制顺序排列的箭头局部坐标顶点列表，至少包含一个顶点
 * @param options 可选描边配置，默认为空对象
 * @returns 继承上下文样式的闭合路径图元
 */
export const buildClosedPath = (
  context: MarkEmitContext,
  points: ReadonlyArray<[number, number]>,
  options: ClosedPathOptions = {},
): ScenePrimitive => ({
  type: 'path',
  commands: [
    { kind: 'move', to: points[0] },
    ...points.slice(1).map((point): { kind: 'line'; to: [number, number] } => ({ kind: 'line', to: point })),
    { kind: 'close' },
  ],
  ...markerStyleOf(context),
  fillRule: context.fillRule,
  lineJoin: context.lineJoin ?? options.lineJoin,
});

/**
 * 根据一组独立线段构造无填充的开放描边标记路径图元
 * @description 每条子路径会依次生成一次提笔与直线绘制命令，最终路径的填充固定为 `'none'`
 * @param context 箭头发射上下文，提供描边、透明度与阴影等样式属性
 * @param subpaths 组成标记图形的开放线段列表
 * @returns 无填充的开放描边路径图元
 */
export const buildOpenStrokePath = (
  context: MarkEmitContext,
  subpaths: ReadonlyArray<OpenMarkerSubpath>,
): ScenePrimitive => ({
  type: 'path',
  commands: subpaths.flatMap(({ from, to }) => [
    { kind: 'move' as const, to: from },
    { kind: 'line' as const, to },
  ]),
  ...markerStyleOf(context),
  fill: 'none',
  fillRule: context.fillRule,
});
