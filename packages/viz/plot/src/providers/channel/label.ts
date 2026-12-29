import type { IRContextualColor, NodeLabelPlacement } from '@retikz/core';
import type { JsonValue } from '@retikz/foundation';
import { isFiniteNumber } from '@retikz/math';

import type { AnyChannelDefinition, ChannelBindingContext, ChannelResolution } from '../../contract';
import { defineChannel } from '../../contract';
import { RetikzPlotError } from '../../error';
import {
  parsePlotContextualColor,
  parsePlotFontWeight,
  parsePlotNodeLabelPlacement,
  parsePlotNodeLabelPosition,
  parsePlotNodeLabelRotate,
  parsePlotPathLabelPosition,
} from '../../schemas';
import type { MarkCoreHost } from '../mark';

const parsePositiveFontSize = (value: unknown): number | undefined =>
  isFiniteNumber(value) && value > 0 ? value : undefined;

const bindNumericOrDirect =
  (parse: (value: unknown) => JsonValue | undefined) =>
  (ctx: ChannelBindingContext): ChannelResolution<JsonValue> => {
    if (ctx.scale === undefined) return ctx.mapping.direct({ parse });
    const { evaluate } = ctx.mapping.numeric();
    return {
      evaluate: row => {
        const value = evaluate(row);
        return value === undefined ? undefined : parse(value);
      },
    };
  };

const labelTextColorChannel = defineChannel<IRContextualColor>({
  channel: 'textColor',
  bind: ctx => {
    const resolution = ctx.mapping.paint();
    return {
      evaluate: row => {
        const value = resolution.evaluate(row);
        return value === undefined ? undefined : parsePlotContextualColor(value);
      },
    };
  },
});

const nodeLabelRotateChannel = defineChannel<JsonValue>({
  channel: 'rotate',
  bind: ctx => {
    if (ctx.scale !== undefined) {
      throw new RetikzPlotError('Label rotate only accepts a field binding');
    }
    return ctx.mapping.direct({ parse: parsePlotNodeLabelRotate });
  },
});

const nodeLabelPositionChannel = defineChannel<JsonValue>({
  channel: 'position',
  bind: ctx => ctx.mapping.direct<JsonValue>({ parse: parsePlotNodeLabelPosition }),
});

const pathLabelPositionChannel = defineChannel<JsonValue>({
  channel: 'position',
  bind: ctx => ctx.mapping.direct<JsonValue>({ parse: parsePlotPathLabelPosition }),
});

/** 仅面向附属标签宿主的内置通用视觉通道（纯数据映射，复用统一 `defineChannel` 契约，不带 `label.` 前缀） */
export const LABEL_CHANNELS: ReadonlyArray<AnyChannelDefinition> = [
  defineChannel<JsonValue>({
    channel: 'font.size',
    bind: bindNumericOrDirect(parsePositiveFontSize),
  }),
  defineChannel<JsonValue>({
    channel: 'font.weight',
    bind: bindNumericOrDirect(parsePlotFontWeight),
  }),
  defineChannel<NodeLabelPlacement>({
    channel: 'placement',
    bind: ctx => ctx.mapping.direct({ parse: parsePlotNodeLabelPlacement }),
  }),
];

/** 按图元宿主区分解析规则的内置附属标签通道覆写表（消解同名内置键的宿主差异，不向 `ChannelBindingContext` 暴露宿主信息） */
export const BUILTIN_LABEL_CHANNELS_BY_HOST: Readonly<Record<MarkCoreHost, ReadonlyMap<string, AnyChannelDefinition>>> =
  {
    node: new Map<string, AnyChannelDefinition>([
      [nodeLabelPositionChannel.channel, nodeLabelPositionChannel],
      [nodeLabelRotateChannel.channel, nodeLabelRotateChannel],
      [labelTextColorChannel.channel, labelTextColorChannel],
    ]),
    path: new Map<string, AnyChannelDefinition>([
      [pathLabelPositionChannel.channel, pathLabelPositionChannel],
      [labelTextColorChannel.channel, labelTextColorChannel],
    ]),
  };
