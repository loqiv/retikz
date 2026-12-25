import type { IRNode, IRNodeLabel, IRPath, IRPathLabel } from '@retikz/core';
import type { JsonValue } from '@retikz/foundation';

import type { ChannelDeliveryContext, ChannelValueResolver } from '../../contract';
import { RetikzPlotError } from '../../error';
import type { ResolvedLabelChannelDeliveryBinding, ResolvedMarkChannelBindings } from '../../resolve';

/** pipeline 内部使用的单条已绑定 Core 宿主通道投递项 */
type ChannelDeliveryEntry<TTarget> = Readonly<{
  /** 通道名 */
  channel: string;
  /** 逐行求值器 */
  resolver: ChannelValueResolver<JsonValue>;
  /** 将单行解析结果写入目标 Core 节点、路径或附属标签 */
  deliver: (target: TTarget, value: JsonValue, context: ChannelDeliveryContext) => void;
}>;

/** pipeline 内部使用的图元及附属标签通道投递集合 */
export type MarkChannelDeliveries = Readonly<{
  /** 面向 Core Node 宿主的可投递视觉通道列表 */
  nodeDeliveries?: ReadonlyArray<ChannelDeliveryEntry<IRNode>>;
  /** 面向 Core Path 宿主的可投递视觉通道列表 */
  pathDeliveries?: ReadonlyArray<ChannelDeliveryEntry<IRPath>>;
  /** 面向 Core Node 附属标签宿主的可投递通道（按标签索引分组） */
  nodeLabelDeliveries?: Readonly<Record<number, ReadonlyArray<ChannelDeliveryEntry<IRNodeLabel>>>>;
  /** 面向 Core Path 附属标签宿主的可投递通道（按标签索引分组） */
  pathLabelDeliveries?: Readonly<Record<number, ReadonlyArray<ChannelDeliveryEntry<IRPathLabel>>>>;
}>;

/** 同步完整 draft 到目标标签对象（含属性增改与删除），保证异常隔离与直接写入语义完全一致 */
const commitIsolatedLabelDraft = <TLabel extends IRNodeLabel | IRPathLabel>(output: TLabel, draft: TLabel): void => {
  const target = output as Record<string, unknown>;
  const next = draft as Record<string, unknown>;
  for (const key of Object.keys(target)) {
    if (!Object.hasOwn(next, key)) delete target[key];
  }
  Object.assign(target, next);
};

const bindMarkDelivery = <TTarget extends IRNode | IRPath>(
  channel: string,
  resolver: ChannelValueResolver<JsonValue>,
  writer: (target: TTarget, value: never, context: ChannelDeliveryContext) => void,
): ChannelDeliveryEntry<TTarget> => ({
  channel,
  resolver,
  deliver: (target, value, deliveryContext) => {
    try {
      writer(target, value as never, deliveryContext);
    } catch (cause) {
      if (cause instanceof RetikzPlotError) throw cause;
      const mark = deliveryContext.mark;
      throw new RetikzPlotError(`Mark "${mark.id ?? mark.type}" channel "${channel}": channel delivery failed`, {
        cause,
      });
    }
  },
});

const bindLabelDelivery = <TTarget extends IRNodeLabel | IRPathLabel>(
  binding: ResolvedLabelChannelDeliveryBinding,
  writer: (target: TTarget, value: never, context: ChannelDeliveryContext) => void,
): ChannelDeliveryEntry<TTarget> => ({
  channel: binding.channel,
  resolver: binding.resolver,
  deliver: (output, value, deliveryContext) => {
    if (binding.isBuiltin) {
      try {
        writer(output, value as never, deliveryContext);
      } catch (cause) {
        throw new RetikzPlotError(`${binding.location}: label channel delivery failed`, { cause });
      }
      return;
    }
    const draft = structuredClone(output);
    try {
      writer(draft, value as never, deliveryContext);
    } catch (cause) {
      throw new RetikzPlotError(`${binding.location}: label channel delivery failed`, { cause });
    }
    commitIsolatedLabelDraft(output, draft);
  },
});

/** 将 `resolve/channel` 产出的纯领域通道绑定集合绑定到对应 `ChannelDefinition.deliver[host]` 写入器 */
export const bindMarkChannelDeliveries = (bindings: ResolvedMarkChannelBindings): MarkChannelDeliveries => {
  if (bindings.host === 'node') {
    const nodeDeliveries: Array<ChannelDeliveryEntry<IRNode>> = [];
    for (const binding of bindings.mark) {
      const deliverNode = binding.definition.deliver?.node;
      if (deliverNode === undefined) continue;
      nodeDeliveries.push(bindMarkDelivery(binding.channel, binding.resolver, deliverNode));
    }

    const nodeLabelDeliveries: Record<number, Array<ChannelDeliveryEntry<IRNodeLabel>>> = {};
    let hasNodeLabelDeliveries = false;
    if (bindings.labels !== undefined) {
      for (const [indexKey, entries] of Object.entries(bindings.labels)) {
        const index = Number(indexKey);
        const bucket: Array<ChannelDeliveryEntry<IRNodeLabel>> = [];
        for (const binding of entries) {
          const writer = binding.definition.deliver?.nodeLabel;
          if (writer === undefined) continue;
          bucket.push(bindLabelDelivery(binding, writer));
        }
        if (bucket.length > 0) {
          nodeLabelDeliveries[index] = bucket;
          hasNodeLabelDeliveries = true;
        }
      }
    }

    return {
      nodeDeliveries,
      ...(hasNodeLabelDeliveries ? { nodeLabelDeliveries } : {}),
    };
  }

  const pathDeliveries: Array<ChannelDeliveryEntry<IRPath>> = [];
  for (const binding of bindings.mark) {
    const deliverPath = binding.definition.deliver?.path;
    if (deliverPath === undefined) continue;
    pathDeliveries.push(bindMarkDelivery(binding.channel, binding.resolver, deliverPath));
  }

  const pathLabelDeliveries: Record<number, Array<ChannelDeliveryEntry<IRPathLabel>>> = {};
  let hasPathLabelDeliveries = false;
  if (bindings.labels !== undefined) {
    for (const [indexKey, entries] of Object.entries(bindings.labels)) {
      const index = Number(indexKey);
      const bucket: Array<ChannelDeliveryEntry<IRPathLabel>> = [];
      for (const binding of entries) {
        const writer = binding.definition.deliver?.pathLabel;
        if (writer === undefined) continue;
        bucket.push(bindLabelDelivery(binding, writer));
      }
      if (bucket.length > 0) {
        pathLabelDeliveries[index] = bucket;
        hasPathLabelDeliveries = true;
      }
    }
  }

  return {
    pathDeliveries,
    ...(hasPathLabelDeliveries ? { pathLabelDeliveries } : {}),
  };
};
