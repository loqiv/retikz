import {
  collectFormatFields,
  defineFieldFormat,
  resolveDataRows,
  resolveFieldTypes,
  resolveFormatRegistry,
} from '@retikz/data';
import type { DataRecord, IRDataModel } from '@retikz/data';

/** 带 K 缩写金额的原始数据 */
export const thousandsRows: Array<DataRecord> = [
  { month: '2026-01-01', revenue: '1.2K' },
  { month: '2026-02-01', revenue: '1.5K' },
  { month: '2026-03-01', revenue: '1.8K' },
  { month: '2026-04-01', revenue: '1.6K' },
  { month: '2026-05-01', revenue: '2.1K' },
  { month: '2026-06-01', revenue: '2.4K' },
];

/** 把带“K”后缀的字符串解析为连续数值 */
export const thousands = defineFieldFormat({
  name: 'thousands',
  type: 'continuous',
  parse: raw => {
    if (typeof raw === 'number') return raw;
    if (typeof raw !== 'string') return undefined;

    const trimmed = raw.trim();
    const numeric = trimmed.endsWith('K') ? Number(trimmed.slice(0, -1)) * 1000 : Number(trimmed);
    return Number.isFinite(numeric) ? numeric : undefined;
  },
});

/** 模型中仅保存可序列化的格式名 */
export const extensionFormatModel: IRDataModel = [
  { name: 'month', type: 'temporal' },
  { name: 'revenue', format: 'thousands' },
];

/** 注册自定义格式并执行真实字段归一化 */
export const extensionFormatResultOf = (): Array<DataRecord> => {
  const fields = new Set(['month', 'revenue']);
  const registry = resolveFormatRegistry([thousands]);
  const baseTypes = resolveFieldTypes(extensionFormatModel, thousandsRows, fields);
  const { fieldTypeMap, parsers } = collectFormatFields(extensionFormatModel, baseTypes, fields, registry);
  return resolveDataRows(thousandsRows, fieldTypeMap, undefined, parsers);
};
