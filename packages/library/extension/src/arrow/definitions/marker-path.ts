import type { MarkEmitContext, PathPrimitive, ScenePrimitive } from '@retikz/core';
import type { Position } from '@retikz/math';

import { markerStyleOf } from '../../marker-style';

/** 单条开放标记线段的起止坐标 */
type OpenMarkerSubpath = Readonly<{
  /** 线段在箭头局部坐标系中的起点 */
  from: Position;
  /** 线段在箭头局部坐标系中的终点 */
  to: Position;
}>;

/** 根据有序顶点列表构造闭合标记路径图元。至少包含一个顶点，且上下文的 `lineJoin` 优先于传入默认值 */
export const buildClosedPath = (
  context: MarkEmitContext,
  points: ReadonlyArray<Position>,
  lineJoin?: PathPrimitive['lineJoin'],
): ScenePrimitive => ({
  type: 'path',
  commands: [
    { kind: 'move', to: points[0] },
    ...points.slice(1).map((point): { kind: 'line'; to: Position } => ({ kind: 'line', to: point })),
    { kind: 'close' },
  ],
  ...markerStyleOf(context),
  fillRule: context.fillRule,
  lineJoin: context.lineJoin ?? lineJoin,
});

/** 根据一组独立线段构造无填充（`fill: 'none'`）的开放描边标记路径图元 */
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
