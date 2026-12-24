import type { IRPlotChannel } from '../../schemas';

/**
 * 获取字段通道绑定的字段路径
 * @param channel 通道绑定（字段名字符串或 `{ field, scale }` 对象）
 * @returns 对应的数据字段路径
 */
export const getChannelField = (channel: IRPlotChannel): string =>
  typeof channel === 'string' ? channel : channel.field;

/**
 * 获取字段通道绑定中显式指定的比例尺名称
 * @param channel 通道绑定（字段名字符串或 `{ field, scale }` 对象）
 * @returns 显式绑定的比例尺名称；使用字段名简写时返回 `undefined`
 */
export const getChannelScale = (channel: IRPlotChannel): string | undefined =>
  typeof channel === 'string' ? undefined : channel.scale;

/** 判断未知值是否符合 `IRPlotChannel` 通道绑定形态（裸字段字符串或 `{ field, scale }`） */
export const isPlotChannel = (value: unknown): value is IRPlotChannel =>
  typeof value === 'string' ||
  (typeof value === 'object' &&
    value !== null &&
    'field' in value &&
    typeof value.field === 'string' &&
    'scale' in value &&
    typeof value.scale === 'string');
