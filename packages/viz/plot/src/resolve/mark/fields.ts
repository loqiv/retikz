import type { PlotFieldCollector } from '../../contract';
import { getChannelField } from '../../contract';

/** 创建共享传入 `Set` 的 plot 字段收集器，收集时直接原地写入集合并忽略常量绑定 */
export const createFieldCollector = (fields: Set<string>): PlotFieldCollector => ({
  addField: field => {
    if (field !== undefined) fields.add(field);
  },
  addFields: (...sourceFields) => {
    for (const field of sourceFields) {
      if (field !== undefined) fields.add(field);
    }
  },
  addChannel: channel => {
    if (channel === undefined) return;
    fields.add(getChannelField(channel));
  },
});
