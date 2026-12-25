import type { PathCommand, PathPrimitive, PatternEmitContext, ScenePrimitive } from '@retikz/core';
import { definePattern } from '@retikz/core';
import { NonNegativeNumberSchema } from '@retikz/foundation';
import { strictObject } from 'zod';

import { BuiltinExtensionPatternName } from './constants';

const DEFAULT_STROKE_WIDTH = 1;

const radiusPatternParamsSchema = (description: string) =>
  strictObject({
    radius: NonNegativeNumberSchema.optional().describe(description),
  });

/** 按需在图案图元列表底层前置一个平铺单元大小的背景矩形 */
const withBackground = <TParams extends Record<string, unknown>>(
  context: PatternEmitContext<TParams>,
  tileSize: number,
  motif: ReadonlyArray<ScenePrimitive>,
): Array<ScenePrimitive> =>
  context.background === undefined
    ? [...motif]
    : [{ type: 'rect', x: 0, y: 0, width: tileSize, height: tileSize, fill: context.background }, ...motif];

/** 从图案绘制上下文提取描边样式字段。未提供 `stroke` 时回退 `color`，未提供 `strokeWidth` 时回退 `1` */
const strokeStyleOf = <TParams extends Record<string, unknown>>(
  context: PatternEmitContext<TParams>,
): Pick<
  PathPrimitive,
  | 'stroke'
  | 'strokeWidth'
  | 'opacity'
  | 'strokeOpacity'
  | 'shadow'
  | 'blendMode'
  | 'dashPattern'
  | 'dashOffset'
  | 'lineCap'
  | 'lineJoin'
> => ({
  stroke: context.stroke ?? context.color,
  strokeWidth: context.strokeWidth ?? DEFAULT_STROKE_WIDTH,
  opacity: context.opacity,
  strokeOpacity: context.strokeOpacity,
  shadow: context.shadow,
  blendMode: context.blendMode,
  ...(context.dashPattern === undefined ? {} : { dashPattern: context.dashPattern }),
  ...(context.dashOffset === undefined ? {} : { dashOffset: context.dashOffset }),
  ...(context.lineCap === undefined ? {} : { lineCap: context.lineCap }),
  ...(context.lineJoin === undefined ? {} : { lineJoin: context.lineJoin }),
});

/** 填充纹样仅在显式指定描边时附加线条样式 */
const fillStyleOf = <TParams extends Record<string, unknown>>(context: PatternEmitContext<TParams>) => ({
  fill: context.fill ?? context.color,
  opacity: context.opacity,
  fillOpacity: context.fillOpacity,
  shadow: context.shadow,
  blendMode: context.blendMode,
  ...(context.stroke === undefined ? {} : strokeStyleOf(context)),
});

/** 构造无填充的线框纹样路径图元 */
const strokeMotifPath = <TParams extends Record<string, unknown>>(
  context: PatternEmitContext<TParams>,
  commands: Array<PathCommand>,
): PathPrimitive => ({
  type: 'path',
  commands,
  fill: 'none',
  ...strokeStyleOf(context),
});

/** 2×2 交替填充棋盘格图案定义，完整平铺单元边长为 `size` 的两倍，默认 `size` 为 `8` */
export const checkerboardPatternDefinition = definePattern({
  name: BuiltinExtensionPatternName.Checkerboard,
  defaultSize: 8,
  emit: context => {
    const cell = context.round(context.size);
    const tileSize = context.round(cell * 2);
    const shared = fillStyleOf(context);

    return {
      tileSize,
      motif: withBackground(context, tileSize, [
        { type: 'rect', x: 0, y: 0, width: cell, height: cell, ...shared },
        { type: 'rect', x: cell, y: cell, width: cell, height: cell, ...shared },
      ]),
    };
  },
});

/** 错行砌砖线框图案定义，单块砖宽高比为 2 比 1，完整平铺单元边长为 `size` 的两倍，默认 `size` 为 `8` */
export const bricksPatternDefinition = definePattern({
  name: BuiltinExtensionPatternName.Bricks,
  defaultSize: 8,
  emit: context => {
    const row = context.round(context.size);
    const tileSize = context.round(row * 2);
    const y1 = context.round(row * 0.5);
    const y2 = context.round(row * 1.5);
    const x1 = context.round(row * 0.5);
    const x2 = context.round(row * 1.5);
    const commands: Array<PathCommand> = [
      { kind: 'move', to: [0, y1] },
      { kind: 'line', to: [tileSize, y1] },
      { kind: 'move', to: [0, y2] },
      { kind: 'line', to: [tileSize, y2] },
      { kind: 'move', to: [x1, y1] },
      { kind: 'line', to: [x1, y2] },
      { kind: 'move', to: [x2, 0] },
      { kind: 'line', to: [x2, y1] },
      { kind: 'move', to: [x2, y2] },
      { kind: 'line', to: [x2, tileSize] },
    ];

    return {
      tileSize,
      motif: withBackground(context, tileSize, [strokeMotifPath(context, commands)]),
    };
  },
});

/** 45 度错位点阵图案定义，在平铺单元对角四分点放置圆点，默认 `size` 为 `10`，圆点半径默认取单元边长的八分之一 */
export const staggeredDotsPatternDefinition = definePattern({
  name: BuiltinExtensionPatternName.StaggeredDots,
  defaultSize: 10,
  paramsSchema: radiusPatternParamsSchema('Dot radius in user units; defaults to size / 8.'),
  emit: context => {
    const s = context.size;
    const radius = context.round(context.params.radius ?? s / 8);
    const q1 = context.round(s * 0.25);
    const q3 = context.round(s * 0.75);
    const shared = {
      rx: radius,
      ry: radius,
      ...fillStyleOf(context),
    };

    return withBackground(context, s, [
      { type: 'ellipse', cx: q1, cy: q1, ...shared },
      { type: 'ellipse', cx: q3, cy: q3, ...shared },
    ]);
  },
});

/** 五角星平铺图案定义，在平铺单元中心绘制实心五角星，默认 `size` 为 `12` */
export const starsPatternDefinition = definePattern({
  name: BuiltinExtensionPatternName.Stars,
  defaultSize: 12,
  paramsSchema: radiusPatternParamsSchema('Outer star radius in user units; defaults to size * 0.34.'),
  emit: context => {
    const s = context.size;
    const center = s / 2;
    const outerRadius = context.params.radius ?? s * 0.34;
    const innerRadius = outerRadius * 0.42;
    const commands: Array<PathCommand> = [];

    for (let index = 0; index < 10; index++) {
      const angle = -Math.PI / 2 + (index * Math.PI) / 5;
      const radius = index % 2 === 0 ? outerRadius : innerRadius;
      commands.push({
        kind: index === 0 ? 'move' : 'line',
        to: [context.round(center + Math.cos(angle) * radius), context.round(center + Math.sin(angle) * radius)],
      });
    }
    commands.push({ kind: 'close' });

    return withBackground(context, s, [
      {
        type: 'path',
        commands,
        ...fillStyleOf(context),
        fillRule: context.fillRule,
      },
    ]);
  },
});

/** 蜂窝六边形网格图案定义，通过正方形平铺单元的边缘斜线实现无缝平铺，默认 `size` 为 `12` */
export const honeycombPatternDefinition = definePattern({
  name: BuiltinExtensionPatternName.Honeycomb,
  defaultSize: 12,
  emit: context => {
    const s = context.size;
    const r = context.round;
    const x1 = r(s / 6);
    const x2 = r(s / 4);
    const x3 = r(s / 3);
    const x4 = r((2 * s) / 3);
    const x5 = r((3 * s) / 4);
    const x6 = r((5 * s) / 6);
    const yTop = r(s * 0.25);
    const yBot = r(s * 0.75);
    const end = r(s);

    const commands: Array<PathCommand> = [
      // 水平边
      { kind: 'move', to: [0, yTop] },
      { kind: 'line', to: [x1, yTop] },
      { kind: 'move', to: [x6, yTop] },
      { kind: 'line', to: [end, yTop] },
      { kind: 'move', to: [x3, yBot] },
      { kind: 'line', to: [x4, yBot] },
      // 中段斜边
      { kind: 'move', to: [x1, yTop] },
      { kind: 'line', to: [x3, yBot] },
      { kind: 'move', to: [x4, yBot] },
      { kind: 'line', to: [x6, yTop] },
      // 跨越上下边界的无缝衔接斜边
      { kind: 'move', to: [x2, 0] },
      { kind: 'line', to: [x1, yTop] },
      { kind: 'move', to: [x3, yBot] },
      { kind: 'line', to: [x2, end] },
      { kind: 'move', to: [x5, 0] },
      { kind: 'line', to: [x6, yTop] },
      { kind: 'move', to: [x4, yBot] },
      { kind: 'line', to: [x5, end] },
    ];

    return withBackground(context, s, [strokeMotifPath(context, commands)]);
  },
});

/** 连续波浪纹图案定义，由两段三次贝塞尔曲线组成首尾切线平滑衔接的正弦波形，默认 `size` 为 `12` */
export const wavesPatternDefinition = definePattern({
  name: BuiltinExtensionPatternName.Waves,
  defaultSize: 12,
  emit: context => {
    const s = context.size;
    const r = context.round;
    const mid = r(s * 0.5);
    const amp = s * 0.22 * 1.33;
    const crestY = r(s * 0.5 - amp);
    const troughY = r(s * 0.5 + amp);

    const commands: Array<PathCommand> = [
      { kind: 'move', to: [0, mid] },
      { kind: 'cubic', control1: [r(s * 0.18), crestY], control2: [r(s * 0.32), crestY], to: [r(s * 0.5), mid] },
      { kind: 'cubic', control1: [r(s * 0.68), troughY], control2: [r(s * 0.82), troughY], to: [r(s), mid] },
    ];

    return withBackground(context, s, [strokeMotifPath(context, commands)]);
  },
});

/** 锯齿人字折线纹图案定义，在平铺单元内绘制单峰折线并首尾无缝衔接，默认 `size` 为 `10` */
export const chevronPatternDefinition = definePattern({
  name: BuiltinExtensionPatternName.Chevron,
  defaultSize: 10,
  emit: context => {
    const s = context.size;
    const r = context.round;
    const lowY = r(s * 0.75);
    const highY = r(s * 0.25);

    const commands: Array<PathCommand> = [
      { kind: 'move', to: [0, lowY] },
      { kind: 'line', to: [r(s * 0.5), highY] },
      { kind: 'line', to: [r(s), lowY] },
    ];

    return withBackground(context, s, [strokeMotifPath(context, commands)]);
  },
});

/** 三角网格图案定义，由水平线与正负 45 度斜线在正方形平铺单元内无缝拼接而成，默认 `size` 为 `10` */
export const trianglesPatternDefinition = definePattern({
  name: BuiltinExtensionPatternName.Triangles,
  defaultSize: 10,
  emit: context => {
    const s = context.size;
    const r = context.round;
    const q1 = r(s * 0.25);
    const q3 = r(s * 0.75);
    const end = r(s);

    const commands: Array<PathCommand> = [
      // 水平网格线
      { kind: 'move', to: [0, q1] },
      { kind: 'line', to: [end, q1] },
      { kind: 'move', to: [0, q3] },
      { kind: 'line', to: [end, q3] },
      // 正 45 度连续斜线，在周期边界处与水平线及负 45 度斜线共点衔接
      { kind: 'move', to: [q1, 0] },
      { kind: 'line', to: [end, q3] },
      { kind: 'move', to: [0, q3] },
      { kind: 'line', to: [q1, end] },
      // 负 45 度连续斜线
      { kind: 'move', to: [q3, 0] },
      { kind: 'line', to: [0, q3] },
      { kind: 'move', to: [end, q3] },
      { kind: 'line', to: [q3, end] },
    ];

    return withBackground(context, s, [strokeMotifPath(context, commands)]);
  },
});

/** 十字平铺图案定义，在平铺单元中心绘制等臂十字线框，默认 `size` 为 `10`，配合 45 度旋转可形成叉号平铺效果 */
export const crossesPatternDefinition = definePattern({
  name: BuiltinExtensionPatternName.Crosses,
  defaultSize: 10,
  paramsSchema: radiusPatternParamsSchema('Half arm length in user units; defaults to size * 0.225.'),
  emit: context => {
    const s = context.size;
    const r = context.round;
    const center = s * 0.5;
    const halfArm = context.params.radius ?? s * 0.225;
    const min = r(center - halfArm);
    const max = r(center + halfArm);
    const mid = r(center);

    const commands: Array<PathCommand> = [
      { kind: 'move', to: [min, mid] },
      { kind: 'line', to: [max, mid] },
      { kind: 'move', to: [mid, min] },
      { kind: 'line', to: [mid, max] },
    ];

    return withBackground(context, s, [strokeMotifPath(context, commands)]);
  },
});
