import type { JsonValue } from '@retikz/foundation';

import type { IRPlotChannel } from '../../schemas';
import type { ChannelBindingContext, ChannelResolution } from './types';

/**
 * 纯数据映射视觉通道定义（运行时对象，不进 IR）
 * @description 内置视觉通道、标签通道、坐标系伴生通道与用户自定义通道共用同一纯映射契约，
 *   只负责将数据字段映射为逐行视觉值与可选图例描述符；Core 场景树下沉由 `MarkLowerDefinition` 统一承担
 * @template T 通道解析产出的视觉值类型
 */
export type ChannelDefinition<T extends JsonValue = JsonValue> = {
  /** 通道全局唯一注册键 */
  channel: string;
  /** 结合已预处理的绑定上下文产出逐行求值器与可选图例描述符；无有效映射时返回 `undefined` */
  bind: (context: ChannelBindingContext) => ChannelResolution<T> | undefined;
};

/** 注册表与运行时选项注入用的通用宽类型通道定义 */
export type AnyChannelDefinition = ChannelDefinition<JsonValue>;

/**
 * 定义视觉通道，保留 `bind` 输出的强类型推断
 * @template T 通道解析产出的视觉值类型
 * @param definition 包含注册键与绑定函数的纯数据映射视觉通道定义
 * @returns 原样返回传入的视觉通道定义对象
 */
export const defineChannel = <T extends JsonValue = JsonValue>(
  definition: ChannelDefinition<T>,
): ChannelDefinition<T> => definition;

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
