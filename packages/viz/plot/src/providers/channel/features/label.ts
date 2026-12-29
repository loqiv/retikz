import type { IRFont, NodeLabelPlacement } from '@retikz/core';
import type { JsonValue } from '@retikz/foundation';
import { isFiniteNumber } from '@retikz/math';

import type { AnyChannelDefinition } from '../../../contract';
import { ChannelTarget, defineChannel } from '../../../contract';
import { RetikzPlotError } from '../../../error';
import type { PlotNodeLabelPositionValue, PlotPathLabelPositionValue } from '../../../schemas';
import {
  parsePlotFontWeight,
  parsePlotNodeLabelPlacement,
  parsePlotNodeLabelPosition,
  parsePlotPathLabelPosition,
} from '../../../schemas';

const parsePositiveFontSize = (value: unknown): number | undefined =>
  isFiniteNumber(value) && value > 0 ? value : undefined;

const deliverFontLeaf =
  <TKey extends keyof IRFont>(leaf: TKey) =>
  (label: { font?: IRFont }, value: JsonValue): void => {
    label.font = { ...label.font, [leaf]: value };
  };

/** 仅面向附属标签宿主的内置视觉通道（复用统一 `defineChannel` 契约，不带 `label.` 前缀） */
export const LABEL_CHANNELS: ReadonlyArray<AnyChannelDefinition> = [
  defineChannel<JsonValue>({
    channel: 'font.size',
    bind: ctx => {
      if (ctx.scale !== undefined) {
        const numeric = ctx.mapping.numeric();
        return {
          evaluate: row => {
            const value = numeric.evaluate(row);
            return value === undefined ? undefined : parsePositiveFontSize(value);
          },
        };
      }
      return ctx.mapping.direct({ parse: parsePositiveFontSize });
    },
    deliver: {
      nodeLabel: deliverFontLeaf('size'),
      pathLabel: deliverFontLeaf('size'),
    },
  }),
  defineChannel<JsonValue>({
    channel: 'font.weight',
    bind: ctx => {
      if (ctx.scale !== undefined) {
        const numeric = ctx.mapping.numeric();
        return {
          evaluate: row => {
            const value = numeric.evaluate(row);
            return value === undefined ? undefined : parsePlotFontWeight(value);
          },
        };
      }
      return ctx.mapping.direct({ parse: parsePlotFontWeight });
    },
    deliver: {
      nodeLabel: deliverFontLeaf('weight'),
      pathLabel: deliverFontLeaf('weight'),
    },
  }),
  defineChannel<JsonValue>({
    channel: 'position',
    bind: ctx => {
      if (ctx.scale !== undefined) {
        throw new RetikzPlotError('Label position only accepts a field binding');
      }
      const parsePosition: (value: unknown) => JsonValue | undefined =
        ctx.target === ChannelTarget.NodeLabel ? parsePlotNodeLabelPosition : parsePlotPathLabelPosition;
      return ctx.mapping.direct({ parse: parsePosition });
    },
    deliver: {
      nodeLabel: (label, value) => {
        label.position = value as PlotNodeLabelPositionValue;
      },
      pathLabel: (label, value) => {
        label.position = value as PlotPathLabelPositionValue;
      },
    },
  }),
  defineChannel<NodeLabelPlacement>({
    channel: 'placement',
    bind: ctx => {
      if (ctx.scale !== undefined) {
        throw new RetikzPlotError('Label placement only accepts a field binding');
      }
      return ctx.mapping.direct({ parse: parsePlotNodeLabelPlacement });
    },
    deliver: {
      nodeLabel: (label, value) => {
        label.placement = value;
      },
    },
  }),
];
