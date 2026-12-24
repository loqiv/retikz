import type { DataRecord } from '@retikz/data';

import type { IRPlotChannel, IRPlotLabelEncoding } from '../../schemas';
import { isPlotChannel } from '../channel';

/**
 * 从当前数据行生成标签文本的运行时回调，不写入 IR
 * @param row 当前图元使用的数据行
 * @returns 该行的标签文本
 */
export type LabelResolver = (row: DataRecord) => string;

type LabelEncodingWithNodeTargets = IRPlotLabelEncoding & {
  placement?: string;
  rotate?: string;
};

/** 将字符串内容简写、单个标签对象或标签数组统一为保留声明顺序的标签列表 */
export const expandLabelEntries = <T extends { text?: unknown }>(
  source: T | string | ReadonlyArray<T | string> | undefined,
): Array<T | { text: string }> => {
  if (source === undefined) return [];
  const entries = Array.isArray(source) ? source : [source];
  return entries.map(entry => (typeof entry === 'string' ? { text: entry } : entry));
};

/** 展开标签编码中除 `text` 外的字体叶子（以 `font.<leaf>` 表示）、内置视觉目标与自定义 `channels` 通道绑定 */
export const collectLabelEncodingBindings = (label: LabelEncodingWithNodeTargets): Array<[string, IRPlotChannel]> => {
  const bindings: Array<[string, IRPlotChannel]> = [];
  if (label.font !== undefined) {
    for (const [leaf, field] of Object.entries<IRPlotChannel | undefined>(label.font)) {
      if (field !== undefined) bindings.push([`font.${leaf}`, field]);
    }
  }
  for (const target of ['textColor', 'opacity', 'position', 'placement', 'rotate'] as const) {
    const binding = label[target];
    if (binding !== undefined && isPlotChannel(binding)) bindings.push([target, binding]);
  }
  if (label.channels !== undefined) {
    for (const [target, binding] of Object.entries(label.channels)) {
      if (isPlotChannel(binding)) bindings.push([target, binding]);
    }
  }
  return bindings;
};
