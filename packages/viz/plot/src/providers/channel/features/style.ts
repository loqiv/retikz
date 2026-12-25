import type { IRContextualColor } from '@retikz/core';
import { ContextualColorSchema, mergeGraphicStyle, NodeLabelSchema } from '@retikz/core';
import { readFieldPath } from '@retikz/data';
import type { JsonValue } from '@retikz/foundation';
import { isFiniteNumber } from '@retikz/math';
import type { infer as ZodInfer } from 'zod';

import type { AnyChannelDefinition } from '../../../contract';
import { ChannelTarget, defineChannel, getChannelField, getChannelScale } from '../../../contract';
import { RetikzPlotError } from '../../../error';
import { LegendForm } from '../../../shared';
import {
  createMarkValueResolver,
  OPACITY_MIN,
  parseDashPatternValue,
  resolveNumericChannel,
  STROKE_WIDTH_MAX,
  STROKE_WIDTH_MIN,
} from '../_shared';
import { createColorChannelDefinition } from './paint';

const OPACITY_RANGE = { range: [OPACITY_MIN, 1], clamp: true } as const;
const STROKE_WIDTH_RANGE = { range: [STROKE_WIDTH_MIN, STROKE_WIDTH_MAX], clamp: true } as const;

const isLabelTarget = (target: ChannelTarget): boolean =>
  target === ChannelTarget.NodeLabel || target === ChannelTarget.PathLabel;

type NodeLabelRotateValue = ZodInfer<typeof NodeLabelSchema.shape.rotate>;

const deliverLabelOpacity = (label: { opacity?: number }, value: number): void => {
  label.opacity = value;
};

const deliverLabelTextColor = (label: { textColor?: IRContextualColor }, value: IRContextualColor): void => {
  label.textColor = value;
};

const parseIntegerNumber = (value: unknown): number | undefined =>
  isFiniteNumber(value) ? Math.trunc(value) : undefined;

const colorTextResolver = createColorChannelDefinition({ channel: 'textColor' });

/** 内置跨宿主通用视觉通道（每个通道名全仓唯一注册一次，按 `deliver` 键支持多宿主投递） */
export const STYLE_CHANNELS: ReadonlyArray<AnyChannelDefinition> = [
  defineChannel<number>({
    channel: 'opacity',
    legend: LegendForm.Ramp,
    resolve: (ctx, binding, target) => {
      if (isLabelTarget(target)) {
        const silentCtx = ctx.diagnostics === undefined ? ctx : { ...ctx, diagnostics: undefined };
        const resolution = resolveNumericChannel(silentCtx, binding, 'label.opacity', OPACITY_RANGE);
        if (resolution === undefined) return undefined;
        return {
          resolver: row => {
            const value = resolution.resolver(row);
            return value !== undefined && value >= 0 && value <= 1 ? value : undefined;
          },
        };
      }
      return resolveNumericChannel(ctx, binding, 'opacity', OPACITY_RANGE);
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
    channel: 'opacity.fill',
    resolve: (ctx, binding) => resolveNumericChannel(ctx, binding, 'opacity.fill', OPACITY_RANGE),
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
    channel: 'opacity.stroke',
    resolve: (ctx, binding) => resolveNumericChannel(ctx, binding, 'opacity.stroke', OPACITY_RANGE),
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
    resolve: (ctx, binding) => resolveNumericChannel(ctx, binding, 'strokeWidth', STROKE_WIDTH_RANGE),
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
    resolve: (ctx, binding) => {
      if (getChannelScale(binding) !== undefined) {
        return resolveNumericChannel(ctx, binding, 'zIndex', {
          integer: true,
          validateValue: value => parseIntegerNumber(value) !== undefined,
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
    resolve: (ctx, binding) =>
      createMarkValueResolver<Array<number>>(binding, ctx.model, {
        channelName: 'dashPattern',
        parse: parseDashPatternValue,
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
    resolve: (ctx, binding, target) => {
      if (target === ChannelTarget.NodeLabel) {
        if (getChannelScale(binding) !== undefined) {
          throw new RetikzPlotError('Label rotate only accepts a field binding');
        }
        const field = getChannelField(binding);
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
        label.rotate = value as NodeLabelRotateValue;
      },
    },
  }),
  defineChannel<IRContextualColor>({
    channel: 'textColor',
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
      if (getChannelScale(binding) === undefined) {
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
      node: (node, value) => {
        node.style = { ...node.style, textColor: value };
      },
      nodeLabel: deliverLabelTextColor,
      pathLabel: deliverLabelTextColor,
    },
  }),
];
