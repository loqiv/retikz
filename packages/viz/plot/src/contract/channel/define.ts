import type { IRNode, IRNodeLabel, IRPath, IRPathLabel } from '@retikz/core';
import type { JsonValue } from '@retikz/foundation';

import type { IRPlotChannel } from '../../schemas';
import type { LegendForm } from '../../shared';
import type { ChannelBindingContext, ChannelDeliveryContext, ChannelResolution } from './types';

type RequireAtLeastOne<TObject, TKeys extends keyof TObject = keyof TObject> = TKeys extends keyof TObject
  ? Required<Pick<TObject, TKeys>> & Partial<Omit<TObject, TKeys>>
  : never;

/**
 * 视觉通道按 Core IR 宿主声明的直接投递器（声明 `deliver` 时至少指定一个宿主）
 * @template T 通道解析产出的视觉值类型
 */
export type ChannelDelivery<T extends JsonValue = JsonValue> = RequireAtLeastOne<{
  /** 将逐行求值结果直接写入 Core 节点属性 */
  node?: (node: IRNode, value: T, context: ChannelDeliveryContext) => void;
  /** 将逐行求值结果直接写入 Core 路径属性 */
  path?: (path: IRPath, value: T, context: ChannelDeliveryContext) => void;
  /** 将逐行求值结果直接写入 Core 节点标签属性 */
  nodeLabel?: (label: IRNodeLabel, value: T, context: ChannelDeliveryContext) => void;
  /** 将逐行求值结果直接写入 Core 路径标签属性 */
  pathLabel?: (label: IRPathLabel, value: T, context: ChannelDeliveryContext) => void;
}>;

/**
 * 视觉通道定义（运行时对象，不进 IR）
 * @description 内置与自定义视觉通道共用同一注册、绑定和投递契约。
 *   省略 `deliver` 表示纯语义通道，求值器存入 `MarkChannels.values` 由图元或坐标系按语义消费；
 *   声明 `deliver` 的宿主键即决定该通道可挂载的目标图元与标签宿主
 * @template T 通道解析产出的视觉值类型
 */
export type ChannelDefinition<T extends JsonValue = JsonValue> = {
  /** 通道全局唯一注册键 */
  channel: string;
  /** 图例呈现形式；无图例的通道省略 */
  legend?: LegendForm;
  /** 结合已预处理的绑定上下文产出逐行求值器与可选图例描述符；无有效映射时返回 `undefined` */
  bind: (context: ChannelBindingContext) => ChannelResolution<T> | undefined;
  /** 按 Core IR 宿主声明的直接投递器；省略表示由图元或坐标系从 `values` 按语义消费 */
  deliver?: ChannelDelivery<T>;
};

/** 注册表与运行时选项注入用的通用宽类型通道定义（以 `never` 保持异构视觉值类型的安全协变存入） */
export type AnyChannelDefinition = Omit<ChannelDefinition<JsonValue>, 'deliver'> & {
  /** 按 Core IR 宿主声明的直接投递器；以 `never` 保持异构视觉值类型的安全协变存入 */
  deliver?: ChannelDelivery<never>;
};

/**
 * 定义视觉通道，保留 `bind` 与 `deliver` 的输出强类型关联
 * @template T 通道解析产出的视觉值类型
 * @param definition 包含注册键、绑定函数与可选 Core 宿主投递器的视觉通道定义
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

/** 判断未知值是否符合 `IRPlotChannel` 通道绑定形态（裸字段字符串或 `{ field, scale }`） */
export const isPlotChannel = (value: unknown): value is IRPlotChannel =>
  typeof value === 'string' ||
  (typeof value === 'object' &&
    value !== null &&
    'field' in value &&
    typeof value.field === 'string' &&
    'scale' in value &&
    typeof value.scale === 'string');
