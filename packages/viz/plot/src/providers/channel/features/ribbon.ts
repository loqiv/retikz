import type { AnyChannelDefinition } from '../../../contract';
import { defineChannel } from '../../../contract';
import { RetikzPlotError } from '../../../error';
import { LinkMarkKind, PlotMark } from '../../../schemas';
import { resolveNumericChannel } from '../_shared';

const createRibbonChannel = (target: 'width' | 'endWidth'): AnyChannelDefinition =>
  defineChannel<number>({
    channel: `ribbon.${target}`,
    resolve: (context, binding, _target, mark) => {
      if (mark.type !== PlotMark.Link || mark.properties?.kind !== LinkMarkKind.Ribbon) return undefined;
      const resolution = resolveNumericChannel(context, binding, `ribbon.${target}`);
      if (resolution === undefined) throw new RetikzPlotError(`Link ribbon.${target} cannot resolve its field`);
      return resolution;
    },
  });

/** Link 流带专属语义通道（无直接 Core 投递器，由 Link 下沉逻辑消费 `values`） */
export const RIBBON_CHANNELS: ReadonlyArray<AnyChannelDefinition> = [
  createRibbonChannel('width'),
  createRibbonChannel('endWidth'),
];
