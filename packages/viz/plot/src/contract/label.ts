import type { IRPlotChannel, IRPlotLabelEncoding } from '../schemas';
import { isChannelBinding } from './channel';

/** 将字符串内容简写、单个标签对象或标签数组统一为保留声明顺序的标签列表 */
export const labelEntries = <T extends { text?: unknown }>(
  source: T | string | ReadonlyArray<T | string> | undefined,
): Array<T | { text: string }> => {
  if (source === undefined) return [];
  const entries = Array.isArray(source) ? source : [source];
  return entries.map(entry => (typeof entry === 'string' ? { text: entry } : entry));
};

/** 展开标签编码中除 `text` 外的字体叶子（以 `font.<leaf>` 表示）与视觉通道绑定 */
export const labelEncodingBindings = (label: IRPlotLabelEncoding): Array<[string, IRPlotChannel]> => {
  const bindings: Array<[string, IRPlotChannel]> = [];
  for (const [target, binding] of Object.entries<IRPlotLabelEncoding[string] | undefined>(label)) {
    if (binding === undefined || target === 'text') continue;
    if (target === 'font') {
      for (const [leaf, field] of Object.entries<IRPlotChannel | undefined>(label.font ?? {})) {
        if (field !== undefined) bindings.push([`font.${leaf}`, field]);
      }
    } else if (isChannelBinding(binding)) {
      bindings.push([target, binding]);
    }
  }
  return bindings;
};
