import { resolveDataRows, resolveFieldTypes } from '@retikz/data';
import type { DataRecord, FieldSourcePathMap, IRDataModel } from '@retikz/data';

/** 数据源绑定示例的可写控件状态 */
export type SourceBindingValues = { source: string };

/** 物理字段名不同的财务数据源 */
export const financeFeed: Array<DataRecord> = [
  { period: '2026-01-01', amount: 118 },
  { period: '2026-02-01', amount: 127 },
  { period: '2026-03-01', amount: 149 },
  { period: '2026-04-01', amount: 145 },
  { period: '2026-05-01', amount: 163 },
  { period: '2026-06-01', amount: 181 },
];

/** 收入位于嵌套对象 pricing.amount 下的接口数据 */
export const nestedFeed: Array<DataRecord> = [
  { month: '2026-01-01', pricing: { amount: 125 } },
  { month: '2026-02-01', pricing: { amount: 134 } },
  { month: '2026-03-01', pricing: { amount: 146 } },
  { month: '2026-04-01', pricing: { amount: 140 } },
  { month: '2026-05-01', pricing: { amount: 158 } },
  { month: '2026-06-01', pricing: { amount: 176 } },
];

/** 字段同名的当前销售数据 */
export const currentSales: Array<DataRecord> = [
  { month: '2026-01-01', revenue: 120 },
  { month: '2026-02-01', revenue: 132 },
  { month: '2026-03-01', revenue: 141 },
  { month: '2026-04-01', revenue: 138 },
  { month: '2026-05-01', revenue: 156 },
  { month: '2026-06-01', revenue: 172 },
];

/** 下游消费方始终约定的逻辑字段模型 */
export const sourceBindingModel: IRDataModel = [
  { name: 'month', type: 'temporal' },
  { name: 'revenue', type: 'continuous' },
];

/** 根据控件选择输入行与物理路径映射 */
export const sourceBindingInputOf = (
  values: SourceBindingValues,
): { rows: Array<DataRecord>; fieldMap: FieldSourcePathMap | undefined } => {
  if (values.source === 'nested') {
    return { rows: nestedFeed, fieldMap: { revenue: 'pricing.amount' } };
  }
  if (values.source === 'current') return { rows: currentSales, fieldMap: undefined };
  return { rows: financeFeed, fieldMap: { month: 'period', revenue: 'amount' } };
};

/** 执行真实路径映射与字段归一化，输出统一逻辑字段 */
export const sourceBindingResultOf = (values: SourceBindingValues): Array<DataRecord> => {
  const { rows, fieldMap } = sourceBindingInputOf(values);
  const fields = new Set(['month', 'revenue']);
  const fieldTypeMap = resolveFieldTypes(sourceBindingModel, rows, fields, fieldMap);
  return resolveDataRows(rows, fieldTypeMap, fieldMap);
};
