import type { IRPaintValue } from '@retikz/core';

import type { AnyChannelDefinition } from '../../contract';
import { defineChannel } from '../../contract';

/** 内置 paint 通道定义集合（纯数据映射通道，由内置图元下沉器按着色语义消费） */
export const PAINT_CHANNELS: ReadonlyArray<AnyChannelDefinition> = ['color', 'fill', 'stroke'].map(channel =>
  defineChannel<IRPaintValue>({
    channel,
    bind: ctx => ctx.mapping.paint(),
  }),
);
