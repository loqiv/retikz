import type { AnyChannelDefinition } from '../../../contract';
import { defineChannel } from '../../../contract';
import { LinkMarkKind, PlotMark } from '../../../schemas';

const isNonNegative = (value: number): boolean => value >= 0;

const createRibbonChannel = (target: 'width' | 'endWidth'): AnyChannelDefinition =>
  defineChannel<number>({
    channel: `ribbon.${target}`,
    bind: ctx => {
      if (ctx.mark.type !== PlotMark.Link || ctx.mark.properties?.kind !== LinkMarkKind.Ribbon) return undefined;
      return ctx.mapping.numeric({ validateValue: isNonNegative });
    },
  });

/** Link 流带专属语义通道（无直接 Core 投递器，由 Link 下沉逻辑消费 `values`） */
export const RIBBON_CHANNELS: ReadonlyArray<AnyChannelDefinition> = [
  createRibbonChannel('width'),
  createRibbonChannel('endWidth'),
];
