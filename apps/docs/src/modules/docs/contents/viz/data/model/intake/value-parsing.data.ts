import { collectFormatFields, resolveDataRows, resolveFieldTypes } from '@retikz/data';
import type { DataRecord, IRDataModel } from '@retikz/data';

/** 值解析示例的可写控件状态 */
export type ValueParsingValues = { inputShape: string };

/** 已使用标准存储形态的数据 */
export const canonicalRows: Array<DataRecord> = [
  { month: '2026-01-01', revenue: 120 },
  { month: '2026-02-01', revenue: 132 },
  { month: '2026-03-01', revenue: 141 },
  { month: '2026-04-01', revenue: 138 },
  { month: '2026-05-01', revenue: 156 },
  { month: '2026-06-01', revenue: 172 },
];

/** 可由内置转换统一的混合存储形态 */
export const mixedRows: Array<DataRecord> = [
  { month: new Date('2026-01-01T00:00:00Z'), revenue: '119' },
  { month: Date.UTC(2026, 1, 1), revenue: 131 },
  { month: '2026-03-01', revenue: '145' },
  { month: new Date('2026-04-01T00:00:00Z'), revenue: 142 },
  { month: Date.UTC(2026, 4, 1), revenue: '166' },
  { month: '2026-06-01', revenue: 178 },
];

/** 需要声明式格式解析的报表数据 */
export const reportRows: Array<DataRecord> = [
  { month: '2026/01/01', revenue: '62%' },
  { month: '2026/02/01', revenue: '65%' },
  { month: '2026/03/01', revenue: '68%' },
  { month: '2026/04/01', revenue: '64%' },
  { month: '2026/05/01', revenue: '71%' },
  { month: '2026/06/01', revenue: '74%' },
];

/** 仅声明测量类型的基础模型 */
export const standardModel: IRDataModel = [
  { name: 'month', type: 'temporal' },
  { name: 'revenue', type: 'continuous' },
];

/** 使用内置格式解析报表数据的模型 */
export const reportModel: IRDataModel = [
  { name: 'month', format: 'slashDate' },
  { name: 'revenue', format: 'percent' },
];

/** 按存储形态返回原始数据与字段模型 */
export const valueParsingInputOf = (values: ValueParsingValues): { rows: Array<DataRecord>; model: IRDataModel } => {
  if (values.inputShape === 'canonical') return { rows: canonicalRows, model: standardModel };
  if (values.inputShape === 'report') return { rows: reportRows, model: reportModel };
  return { rows: mixedRows, model: standardModel };
};

/** 收集格式解析器并执行真实字段归一化 */
export const valueParsingResultOf = (values: ValueParsingValues): Array<DataRecord> => {
  const { rows, model } = valueParsingInputOf(values);
  const fields = new Set(['month', 'revenue']);
  const baseTypes = resolveFieldTypes(model, rows, fields);
  const { fieldTypeMap, parsers } = collectFormatFields(model, baseTypes, fields);
  return resolveDataRows(rows, fieldTypeMap, undefined, parsers);
};
