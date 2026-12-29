import type { IRPaintValue } from '@retikz/core';

import type { AnyChannelDefinition, ChannelDefinition, ChannelDelivery } from '../../../contract';
import { defineChannel } from '../../../contract';

/** 颜色类通道定义的配置选项 */
export type ColorChannelDefinitionOptions = {
  /** 创建的颜色类通道名称 */
  channel: string;
  /** 图例呈现形式；无图例时省略 */
  legend?: ChannelDefinition<IRPaintValue>['legend'];
  /** 可选 Core IR 宿主投递器；省略表示纯语义颜色通道 */
  deliver?: ChannelDelivery<IRPaintValue>;
};

/**
 * 创建颜色类视觉通道定义（如 `color`、`fill`、`stroke`）
 * @description 仅解析字段编码，通过通道比例尺取色（连续或时间字段须显式引用颜色比例尺），不接管静态 `properties`
 * @param options 通道名称及可选的图例形态与宿主投递配置
 * @returns 使用颜色比例尺解析字段的视觉通道定义
 */
export const createColorChannelDefinition = (options: ColorChannelDefinitionOptions): ChannelDefinition<IRPaintValue> =>
  defineChannel<IRPaintValue>({
    channel: options.channel,
    ...(options.legend === undefined ? {} : { legend: options.legend }),
    ...(options.deliver === undefined ? {} : { deliver: options.deliver }),
    bind: ctx => ctx.mapping.paint(),
  });

/** 内置 paint 通道定义集合（纯语义通道，由图元按自身着色语义从 `values` 消费） */
export const PAINT_CHANNELS: ReadonlyArray<AnyChannelDefinition> = [
  createColorChannelDefinition({ channel: 'color' }),
  createColorChannelDefinition({ channel: 'fill' }),
  createColorChannelDefinition({ channel: 'stroke' }),
];
