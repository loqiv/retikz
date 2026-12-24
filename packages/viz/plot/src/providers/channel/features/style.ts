import type { IRContextualColor, IRNodeLabel, IRPathLabel } from '@retikz/core';
import { ContextualColorSchema, mergeGraphicStyle, NodeLabelSchema } from '@retikz/core';
import { readFieldPath } from '@retikz/data';
import type { JsonValue } from '@retikz/foundation';
import { isFiniteNumber } from '@retikz/math';

import type { AnyChannelDefinition } from '../../../contract';
import { channelField, channelScale, ChannelTarget, defineChannel, LegendForm } from '../../../contract';
import { RetikzPlotError } from '../../../error';
import {
  createMarkValueResolver,
  dashPatternValue,
  OPACITY_MIN,
  resolveNumericChannel,
  STROKE_WIDTH_MAX,
  STROKE_WIDTH_MIN,
} from '../_shared';
import { createColorChannelDefinition } from './paint';

const OPACITY_OUTPUT = { outputKind: 'number', range: [OPACITY_MIN, 1], clamp: true } as const;
const STROKE_WIDTH_OUTPUT = {
  outputKind: 'number',
  range: [STROKE_WIDTH_MIN, STROKE_WIDTH_MAX],
  clamp: true,
} as const;

const isLabelTarget = (target: ChannelTarget): boolean =>
  target === ChannelTarget.NodeLabel || target === ChannelTarget.PathLabel;

const deliverLabelOpacity = (label: IRNodeLabel | IRPathLabel, value: number): void => {
  label.opacity = value;
};

const deliverLabelTextColor = (label: IRNodeLabel | IRPathLabel, value: IRContextualColor): void => {
  label.textColor = value;
};

const integerNumber = (value: unknown): number | undefined => (isFiniteNumber(value) ? Math.trunc(value) : undefined);

const colorTextResolver = createColorChannelDefinition({ channel: 'textColor' });

/** 内置跨宿主通用视觉通道（每个通道名全仓唯一注册一次，按 `deliver` 键支持多宿主投递） */
export const STYLE_CHANNELS: ReadonlyArray<AnyChannelDefinition> = [
  defineChannel<number>({
    channel: 'opacity',
    output: OPACITY_OUTPUT,
    legend: LegendForm.Ramp,
    resolve: (ctx, binding, target) => {
      if (isLabelTarget(target)) {
        const silentCtx = ctx.diagnostics === undefined ? ctx : { ...ctx, diagnostics: undefined };
        const resolution = resolveNumericChannel(silentCtx, binding, 'label.opacity', {
          range: OPACITY_OUTPUT.range,
          clamp: OPACITY_OUTPUT.clamp,
        });
        if (resolution === undefined) return undefined;
        return {
          resolver: row => {
            const value = resolution.resolver(row);
            return value !== undefined && value >= 0 && value <= 1 ? value : undefined;
          },
        };
      }
      return resolveNumericChannel(ctx, binding, 'opacity', {
        range: OPACITY_OUTPUT.range,
        clamp: OPACITY_OUTPUT.clamp,
      });
    },
    deliver: {
      node: (node, value) => {
        node.style = mergeGraphicStyle(node.style, { opacity: { overall: value } });
      },
      path: (path, value) => {
        path.style = mergeGraphicStyle(path.style, { opacity: { overall: value } });
      },
      nodeLabel: deliverLabelOpacity,
      pathLabel: deliverLabelOpacity,
    },
  }),
  defineChannel<number>({
    channel: 'fillOpacity',
    output: OPACITY_OUTPUT,
    resolve: (ctx, binding) =>
      resolveNumericChannel(ctx, binding, 'fillOpacity', {
        range: OPACITY_OUTPUT.range,
        clamp: OPACITY_OUTPUT.clamp,
      }),
    deliver: {
      node: (node, value) => {
        node.style = mergeGraphicStyle(node.style, { opacity: { fill: value } });
      },
      path: (path, value) => {
        path.style = mergeGraphicStyle(path.style, { opacity: { fill: value } });
      },
    },
  }),
  defineChannel<number>({
    channel: 'strokeOpacity',
    output: OPACITY_OUTPUT,
    resolve: (ctx, binding) =>
      resolveNumericChannel(ctx, binding, 'strokeOpacity', {
        range: OPACITY_OUTPUT.range,
        clamp: OPACITY_OUTPUT.clamp,
      }),
    deliver: {
      node: (node, value) => {
        node.style = mergeGraphicStyle(node.style, { opacity: { stroke: value } });
      },
      path: (path, value) => {
        path.style = mergeGraphicStyle(path.style, { opacity: { stroke: value } });
      },
    },
  }),
  defineChannel<number>({
    channel: 'strokeWidth',
    output: STROKE_WIDTH_OUTPUT,
    resolve: (ctx, binding) =>
      resolveNumericChannel(ctx, binding, 'strokeWidth', {
        range: STROKE_WIDTH_OUTPUT.range,
        clamp: STROKE_WIDTH_OUTPUT.clamp,
      }),
    deliver: {
      node: (node, value, context) => {
        if (context.nodeKind === 'pointGlyph' || context.nodeKind === 'cell') {
          node.style = { ...node.style, strokeWidth: value };
        }
      },
      path: (path, value) => {
        path.style = { ...path.style, strokeWidth: value };
      },
    },
  }),
  defineChannel<number>({
    channel: 'zIndex',
    output: { outputKind: 'number', range: [0, 0] },
    resolve: (ctx, binding) => {
      if (channelScale(binding) !== undefined) {
        return resolveNumericChannel(ctx, binding, 'zIndex', {
          integer: true,
          validateValue: value => integerNumber(value) !== undefined,
        });
      }
      return resolveNumericChannel(ctx, binding, 'zIndex', { integer: true });
    },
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
    output: { outputKind: 'array' },
    resolve: (ctx, binding) =>
      createMarkValueResolver<Array<number>>(binding, ctx.model, {
        channelName: 'dashPattern',
        parse: dashPatternValue,
        diagnostics: ctx.diagnostics,
      }),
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
    output: { outputKind: 'number', range: [0, 0] },
    resolve: (ctx, binding, target) => {
      if (target === ChannelTarget.NodeLabel) {
        if (channelScale(binding) !== undefined) {
          throw new RetikzPlotError('Label rotate only accepts a field binding');
        }
        const field = channelField(binding);
        return {
          resolver: row => {
            const raw = readFieldPath(row, field);
            if (raw === undefined || raw === null) return undefined;
            const parsed = NodeLabelSchema.shape.rotate.safeParse(raw);
            return parsed.success && parsed.data !== undefined ? parsed.data : undefined;
          },
        };
      }
      return resolveNumericChannel(ctx, binding, 'rotate');
    },
    deliver: {
      node: (node, value) => {
        if (typeof value === 'number') node.rotate = value;
      },
      nodeLabel: (label, value) => {
        label.rotate = value as IRNodeLabel['rotate'];
      },
    },
  }),
  defineChannel<IRContextualColor>({
    channel: 'textColor',
    output: { outputKind: 'color' },
    resolve: (ctx, binding, target, mark) => {
      if (isLabelTarget(target)) {
        const silentCtx = ctx.diagnostics === undefined ? ctx : { ...ctx, diagnostics: undefined };
        const resolution = colorTextResolver.resolve(silentCtx, binding, target, mark);
        if (resolution === undefined) return undefined;
        return {
          resolver: row => {
            const value = resolution.resolver(row);
            if (value === undefined) return undefined;
            const parsed = NodeLabelSchema.shape.textColor.safeParse(value);
            return parsed.success && parsed.data !== undefined ? parsed.data : undefined;
          },
        };
      }
      if (channelScale(binding) === undefined) {
        return createMarkValueResolver<IRContextualColor>(binding, ctx.model, {
          channelName: 'textColor',
          parse: value => {
            const parsed = ContextualColorSchema.safeParse(value);
            return parsed.success ? parsed.data : undefined;
          },
          diagnostics: ctx.diagnostics,
        });
      }
      const resolution = colorTextResolver.resolve(ctx, binding, target, mark);
      if (resolution === undefined) return undefined;
      return {
        resolver: row => {
          const value = resolution.resolver(row);
          if (value === undefined) return undefined;
          const parsed = ContextualColorSchema.safeParse(value);
          return parsed.success ? parsed.data : undefined;
        },
        ...(resolution.descriptor !== undefined ? { descriptor: resolution.descriptor } : {}),
      };
    },
    deliver: {
      node: (node, value, context) => {
        if (context.nodeKind === 'pointText') node.style = { ...node.style, textColor: value };
      },
      nodeLabel: deliverLabelTextColor,
      pathLabel: deliverLabelTextColor,
    },
  }),
];
