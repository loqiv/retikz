import type { AnyChannelDefinition } from '../../contract';
import { defineChannel } from '../../contract';

const createRibbonChannel = (target: 'width' | 'endWidth'): AnyChannelDefinition =>
  defineChannel<number>({
    channel: `ribbon.${target}`,
    bind: ctx => ctx.mapping.numeric({ validateValue: value => value >= 0 }),
  });

/** Link 流带专属语义通道（纯数据映射，由 Link 下沉逻辑消费） */
export const RIBBON_CHANNELS: ReadonlyArray<AnyChannelDefinition> = [
  createRibbonChannel('width'),
  createRibbonChannel('endWidth'),
];
