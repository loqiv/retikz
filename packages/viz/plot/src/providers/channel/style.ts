import type { IRContextualColor } from '@retikz/core';
import { isFiniteNumber } from '@retikz/math';

import type { AnyChannelDefinition } from '../../contract';
import { defineChannel } from '../../contract';
import { parsePlotContextualColor } from '../../schemas';
import { LegendForm } from '../../shared';

/** `opacity` 通道连续映射的默认最小不透明度，避免最小值完全透明 */
export const OPACITY_MIN = 0.2;

/** `strokeWidth` 通道连续映射的默认最小描边宽度（用户坐标单位） */
export const STROKE_WIDTH_MIN = 0.5;

/** 数值描边宽度通道的默认最大输出值 */
export const STROKE_WIDTH_MAX = 4;

const OPACITY_OPTIONS = {
  range: [OPACITY_MIN, 1],
  clamp: true,
  validateValue: (value: number) => value >= 0 && value <= 1,
} as const;

const OPACITY_LEGEND_OPTIONS = {
  ...OPACITY_OPTIONS,
  legendForm: LegendForm.Ramp,
} as const;

const STROKE_WIDTH_OPTIONS = {
  range: [STROKE_WIDTH_MIN, STROKE_WIDTH_MAX],
  clamp: true,
  validateValue: (value: number) => value >= 0,
} as const;

const parseDashPatternValue = (value: unknown): Array<number> | undefined =>
  Array.isArray(value) && value.length > 0 && value.every(item => isFiniteNumber(item) && item >= 0)
    ? value
    : undefined;

/** 内置跨宿主通用视觉通道（纯数据映射，每个通道名全仓唯一注册一次，由内置图元下沉器消费） */
export const STYLE_CHANNELS: ReadonlyArray<AnyChannelDefinition> = [
  defineChannel<number>({
    channel: 'opacity',
    bind: ctx => ctx.mapping.numeric(OPACITY_LEGEND_OPTIONS),
  }),
  defineChannel<number>({
    channel: 'opacity.fill',
    bind: ctx => ctx.mapping.numeric(OPACITY_OPTIONS),
  }),
  defineChannel<number>({
    channel: 'opacity.stroke',
    bind: ctx => ctx.mapping.numeric(OPACITY_OPTIONS),
  }),
  defineChannel<number>({
    channel: 'strokeWidth',
    bind: ctx => ctx.mapping.numeric(STROKE_WIDTH_OPTIONS),
  }),
  defineChannel<number>({
    channel: 'zIndex',
    bind: ctx => ctx.mapping.numeric({ integer: true }),
  }),
  defineChannel<Array<number>>({
    channel: 'dashPattern',
    bind: ctx => ctx.mapping.direct({ parse: parseDashPatternValue }),
  }),
  defineChannel<number>({
    channel: 'rotate',
    bind: ctx => ctx.mapping.numeric(),
  }),
  defineChannel<IRContextualColor>({
    channel: 'textColor',
    bind: ctx => {
      if (ctx.scale === undefined) {
        return ctx.mapping.direct({ parse: parsePlotContextualColor });
      }
      const resolution = ctx.mapping.paint();
      return {
        evaluate: row => {
          const value = resolution.evaluate(row);
          return value === undefined ? undefined : parsePlotContextualColor(value);
        },
        ...(resolution.descriptor !== undefined ? { descriptor: resolution.descriptor } : {}),
      };
    },
  }),
];
