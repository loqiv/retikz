import type { IRNode, IRNodeLabel, IRPath, IRPathLabel } from '@retikz/core';
import type { JsonValue, ValueOf } from '@retikz/foundation';

import type { IRPlotChannel, IRPlotMark } from '../../schemas';
import type { LegendForm } from '../guide';
import type {
  ChannelDefinitionResolveContext,
  ChannelOutputSpace,
  ChannelResolution,
  LabelChannelDeliveryContext,
  NodeChannelDeliveryContext,
  PathChannelDeliveryContext,
} from './types';

/** 视觉通道解析时的消费目标 */
export const ChannelTarget = {
  /** 图元或坐标系级语义消费，不直接写入固定 Core IR 宿主 */
  Mark: 'mark',
  /** 直接投递到 Core 节点宿主 */
  Node: 'node',
  /** 直接投递到 Core 路径宿主 */
  Path: 'path',
  /** 直接投递到 Core 节点标签宿主 */
  NodeLabel: 'nodeLabel',
  /** 直接投递到 Core 路径标签宿主 */
  PathLabel: 'pathLabel',
} as const;

/** 视觉通道解析时的消费目标取值 */
export type ChannelTarget = ValueOf<typeof ChannelTarget>;

type RequireAtLeastOne<TObject, TKeys extends keyof TObject = keyof TObject> = TKeys extends keyof TObject
  ? Required<Pick<TObject, TKeys>> & Partial<Omit<TObject, TKeys>>
  : never;

/**
 * 视觉通道按 Core IR 宿主声明的直接投递器（声明 `deliver` 时至少指定一个宿主）
 * @template T 通道解析产出的视觉值类型
 */
export type ChannelDelivery<T extends JsonValue = JsonValue> = RequireAtLeastOne<{
  /** 将逐行解析值直接写入 Core 节点属性 */
  node?: (node: IRNode, value: T, context: NodeChannelDeliveryContext) => void;
  /** 将逐行解析值直接写入 Core 路径属性 */
  path?: (path: IRPath, value: T, context: PathChannelDeliveryContext) => void;
  /** 将逐行解析值直接写入 Core 节点标签属性 */
  nodeLabel?: (label: IRNodeLabel, value: T, context: LabelChannelDeliveryContext) => void;
  /** 将逐行解析值直接写入 Core 路径标签属性 */
  pathLabel?: (label: IRPathLabel, value: T, context: LabelChannelDeliveryContext) => void;
}>;

/**
 * 视觉通道定义（运行时对象，不进 IR）
 * @description 内置与自定义视觉通道共用同一注册、解析和投递契约。
 *   省略 `deliver` 表示纯语义通道，解析结果存入 `MarkChannels.values` 由图元或坐标系按语义消费；
 *   声明 `deliver` 的宿主键即决定该通道可挂载的目标图元与标签宿主。
 * @template T 通道解析产出的视觉值类型
 */
export type ChannelDefinition<T extends JsonValue = JsonValue> = {
  /** 通道全局唯一注册键 */
  channel: string;
  /** 输出空间与默认数值范围或符号调色板 */
  output?: ChannelOutputSpace;
  /** 图例呈现形式；无图例的通道省略 */
  legend?: LegendForm;
  /** 结合数据上下文、字段绑定与当前目标宿主解析逐行值及可选图例描述符；无有效映射时返回 `undefined` */
  resolve: (
    context: ChannelDefinitionResolveContext,
    binding: IRPlotChannel,
    target: ChannelTarget,
    mark: IRPlotMark,
  ) => ChannelResolution<T> | undefined;
  /** 按 Core IR 宿主声明的直接投递器；省略表示由图元或坐标系从 `values` 按语义消费 */
  deliver?: ChannelDelivery<T>;
};

/** 注册表与运行时选项注入用的通用宽类型通道定义（以 `never` 保持异构视觉值类型的安全协变存入） */
export type AnyChannelDefinition = Omit<ChannelDefinition<JsonValue>, 'deliver'> & {
  /** 按 Core IR 宿主声明的直接投递器；以 `never` 保持异构视觉值类型的安全协变存入 */
  deliver?: ChannelDelivery<never>;
};

/**
 * 定义视觉通道，保留 `resolve` 与 `deliver` 的输出强类型关联
 * @template T 通道解析产出的视觉值类型
 * @param definition 包含注册键、解析函数与可选 Core 宿主投递器的视觉通道定义
 * @returns 原样返回传入的视觉通道定义对象
 */
export const defineChannel = <T extends JsonValue = JsonValue>(
  definition: ChannelDefinition<T>,
): ChannelDefinition<T> => definition;
