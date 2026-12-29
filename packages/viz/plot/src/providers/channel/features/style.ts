import type { IRContextualColor } from '@retikz/core';
import type { JsonValue } from '@retikz/foundation';
import { isFiniteNumber } from '@retikz/math';

import type { AnyChannelDefinition } from '../../../contract';
import { ChannelTarget, defineChannel } from '../../../contract';
import { RetikzPlotError } from '../../../error';
import type { PlotNodeLabelRotateValue } from '../../../schemas';
import { parsePlotContextualColor, parsePlotNodeLabelRotate } from '../../../schemas';
import { LegendForm } from '../../../shared';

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
const STROKE_WIDTH_OPTIONS = {
  range: [STROKE_WIDTH_MIN, STROKE_WIDTH_MAX],
  clamp: true,
  validateValue: (value: number) => value >= 0,
} as const;

const deliverLabelOpacity = (label: { opacity?: number }, value: number): void => {
  label.opacity = value;
};

const deliverLabelTextColor = (label: { textColor?: IRContextualColor }, value: IRContextualColor): void => {
  label.textColor = value;
};

const parseDashPatternValue = (value: unknown): Array<number> | undefined =>
  Array.isArray(value) && value.length > 0 && value.every(item => isFiniteNumber(item) && item >= 0)
    ? value
    : undefined;

/** 内置跨宿主通用视觉通道（每个通道名全仓唯一注册一次，按 `deliver` 键支持多宿主投递） */
export const STYLE_CHANNELS: ReadonlyArray<AnyChannelDefinition> = [
  defineChannel<number>({
    channel: 'opacity',
    legend: LegendForm.Ramp,
    bind: ctx => ctx.mapping.numeric(OPACITY_OPTIONS),
    deliver: {
      node: (node, value, ctx) => {
        node.style = ctx.mergeGraphicStyle(node.style, { opacity: { overall: value } });
      },
      path: (path, value, ctx) => {
        path.style = ctx.mergeGraphicStyle(path.style, { opacity: { overall: value } });
      },
      nodeLabel: deliverLabelOpacity,
      pathLabel: deliverLabelOpacity,
    },
  }),
  defineChannel<number>({
    channel: 'opacity.fill',
    bind: ctx => ctx.mapping.numeric(OPACITY_OPTIONS),
    deliver: {
      node: (node, value, ctx) => {
        node.style = ctx.mergeGraphicStyle(node.style, { opacity: { fill: value } });
      },
      path: (path, value, ctx) => {
        path.style = ctx.mergeGraphicStyle(path.style, { opacity: { fill: value } });
      },
    },
  }),
  defineChannel<number>({
    channel: 'opacity.stroke',
    bind: ctx => ctx.mapping.numeric(OPACITY_OPTIONS),
    deliver: {
      node: (node, value, ctx) => {
        node.style = ctx.mergeGraphicStyle(node.style, { opacity: { stroke: value } });
      },
      path: (path, value, ctx) => {
        path.style = ctx.mergeGraphicStyle(path.style, { opacity: { stroke: value } });
      },
    },
  }),
  defineChannel<number>({
    channel: 'strokeWidth',
    bind: ctx => ctx.mapping.numeric(STROKE_WIDTH_OPTIONS),
    deliver: {
      node: (node, value) => {
        node.style = { ...node.style, strokeWidth: value };
      },
      path: (path, value) => {
        path.style = { ...path.style, strokeWidth: value };
      },
    },
  }),
  defineChannel<number>({
    channel: 'zIndex',
    bind: ctx => ctx.mapping.numeric({ integer: true }),
    deliver: {
      node: (node, value) => {
        node.zIndex = value;
      },
      path: (path, value) => {
        path.zIndex = value;
      },
    },
  }),
  defineChannel<Array<number>>({
    channel: 'dashPattern',
    bind: ctx => ctx.mapping.direct({ parse: parseDashPatternValue }),
    deliver: {
      node: (node, value) => {
        node.style = { ...node.style, dashPattern: value };
      },
      path: (path, value) => {
        path.style = { ...path.style, dashPattern: value };
      },
    },
  }),
  defineChannel<JsonValue>({
    channel: 'rotate',
    bind: ctx => {
      if (ctx.target === ChannelTarget.NodeLabel) {
        if (ctx.scale !== undefined) {
          throw new RetikzPlotError('Label rotate only accepts a field binding');
        }
        return ctx.mapping.direct({ parse: parsePlotNodeLabelRotate });
      }
      return ctx.mapping.numeric();
    },
    deliver: {
      node: (node, value) => {
        if (typeof value === 'number') node.rotate = value;
      },
      nodeLabel: (label, value) => {
        label.rotate = value as PlotNodeLabelRotateValue;
      },
    },
  }),
  defineChannel<IRContextualColor>({
    channel: 'textColor',
    bind: ctx => {
      if (ctx.target === ChannelTarget.NodeLabel || ctx.target === ChannelTarget.PathLabel) {
        const resolution = ctx.mapping.paint();
        return {
          evaluate: row => {
            const value = resolution.evaluate(row);
            return value === undefined ? undefined : parsePlotContextualColor(value);
          },
        };
      }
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
    deliver: {
      node: (node, value) => {
        node.style = { ...node.style, textColor: value };
      },
      nodeLabel: deliverLabelTextColor,
      pathLabel: deliverLabelTextColor,
    },
  }),
];
