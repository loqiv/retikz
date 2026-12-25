import type { IRNode, IRNodeLabel, IRPath, IRPathLabel } from '@retikz/core';
import { mergeGraphicStyle } from '@retikz/core';
import type { DataRecord } from '@retikz/data';
import type { JsonValue } from '@retikz/foundation';

import type { ChannelDeliveryContext, ChannelValueEvaluator, ChannelWriters } from '../../../contract';
import { RetikzPlotError } from '../../../error';
import type { LabelChannelDeliveryBinding, MarkChannelBindings } from '../../../resolve';
import type { IRPlotMark } from '../../../schemas';

/** pipeline 内部向已绑定投递器传入的轻量交付输入（`mergeGraphicStyle` 由 `delivery.ts` 统一注入） */
export type MarkDeliveryInput = Readonly<{
  /** 正在下沉的 mark */
  mark: IRPlotMark;
  /** 当前数据行 */
  row: DataRecord;
}>;

/** pipeline 内部使用的单条已绑定 Core 宿主通道投递项 */
export type ChannelDeliveryEntry<TTarget> = Readonly<{
  /** 通道名 */
  channel: string;
  /** 逐行求值器 */
  evaluate: ChannelValueEvaluator<JsonValue>;
  /** 将单行解析结果写入目标 Core 节点、路径或附属标签 */
  deliver: (target: TTarget, value: JsonValue, input: MarkDeliveryInput) => void;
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

const toDeliveryContext = (input: MarkDeliveryInput): ChannelDeliveryContext => ({
  mark: input.mark,
  row: input.row,
  mergeGraphicStyle,
});

const bindMarkDelivery = <TTarget extends IRNode | IRPath>(
  channel: string,
  evaluate: ChannelValueEvaluator<JsonValue>,
  writer: (target: TTarget, value: never, context: ChannelDeliveryContext) => void,
): ChannelDeliveryEntry<TTarget> => ({
  channel,
  evaluate,
  deliver: (target, value, input) => {
    try {
      writer(target, value as never, toDeliveryContext(input));
    } catch (cause) {
      if (cause instanceof RetikzPlotError) throw cause;
      const mark = input.mark;
      throw new RetikzPlotError(`Mark "${mark.id ?? mark.type}" channel "${channel}": channel delivery failed`, {
        cause,
      });
    }
  },
});

const bindLabelDelivery = <TTarget extends IRNodeLabel | IRPathLabel>(
  binding: LabelChannelDeliveryBinding,
  writer: (target: TTarget, value: never, context: ChannelDeliveryContext) => void,
): ChannelDeliveryEntry<TTarget> => ({
  channel: binding.channel,
  evaluate: binding.evaluate,
  deliver: (output, value, input) => {
    const draft = structuredClone(output);
    try {
      writer(draft, value as never, toDeliveryContext(input));
    } catch (cause) {
      throw new RetikzPlotError(`${binding.location}: label channel delivery failed`, { cause });
    }
    commitIsolatedLabelDraft(output, draft);
  },
});

const collectMarkDeliveries = <TTarget extends IRNode | IRPath>(
  markBindings: MarkChannelBindings['mark'],
  pickWriter: (
    deliver: ChannelWriters<never> | undefined,
  ) => ((target: TTarget, value: never, context: ChannelDeliveryContext) => void) | undefined,
): Array<ChannelDeliveryEntry<TTarget>> => {
  const deliveries: Array<ChannelDeliveryEntry<TTarget>> = [];
  for (const binding of markBindings) {
    const writer = pickWriter(binding.definition.deliver);
    if (writer === undefined) continue;
    deliveries.push(bindMarkDelivery<TTarget>(binding.channel, binding.evaluate, writer));
  }
  return deliveries;
};

const collectLabelDeliveriesByIndex = <TTarget extends IRNodeLabel | IRPathLabel>(
  labelBindings: MarkChannelBindings['labels'],
  pickWriter: (
    deliver: ChannelWriters<never> | undefined,
  ) => ((target: TTarget, value: never, context: ChannelDeliveryContext) => void) | undefined,
): Record<number, Array<ChannelDeliveryEntry<TTarget>>> | undefined => {
  if (labelBindings === undefined) return undefined;
  const result: Record<number, Array<ChannelDeliveryEntry<TTarget>>> = {};
  let hasEntries = false;

  for (const [indexKey, entries] of Object.entries(labelBindings)) {
    const index = Number(indexKey);
    const bucket: Array<ChannelDeliveryEntry<TTarget>> = [];
    for (const binding of entries) {
      const writer = pickWriter(binding.definition.deliver);
      if (writer === undefined) continue;
      bucket.push(bindLabelDelivery<TTarget>(binding, writer));
    }
    if (bucket.length > 0) {
      result[index] = bucket;
      hasEntries = true;
    }
  }

  return hasEntries ? result : undefined;
};

/** 将 `resolve/channel` 产出的纯领域通道绑定集合绑定到对应 `ChannelDefinition.deliver[host]` 写入器 */
export const bindMarkChannelDeliveries = (bindings: MarkChannelBindings): MarkChannelDeliveries => {
  if (bindings.host === 'node') {
    const nodeDeliveries = collectMarkDeliveries<IRNode>(bindings.mark, deliver => deliver?.node);
    const nodeLabelDeliveries = collectLabelDeliveriesByIndex<IRNodeLabel>(
      bindings.labels,
      deliver => deliver?.nodeLabel,
    );
    return {
      nodeDeliveries,
      ...(nodeLabelDeliveries !== undefined ? { nodeLabelDeliveries } : {}),
    };
  }

  const pathDeliveries = collectMarkDeliveries<IRPath>(bindings.mark, deliver => deliver?.path);
  const pathLabelDeliveries = collectLabelDeliveriesByIndex<IRPathLabel>(
    bindings.labels,
    deliver => deliver?.pathLabel,
  );
  return {
    pathDeliveries,
    ...(pathLabelDeliveries !== undefined ? { pathLabelDeliveries } : {}),
  };
};
