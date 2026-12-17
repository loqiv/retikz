import { assertAllValuesValid, assertBoundData, resolveDataRows, resolveFieldTypes } from '@retikz/data';
import type { DataRecord, IRDataModel } from '@retikz/data';

/** 校验策略示例的可写控件状态 */
export type ValidationPolicyValues = { dataset: string; policy: string };

/** 全部有效的数据 */
export const cleanRows: Array<DataRecord> = [
  { month: 'Jan', revenue: 120 },
  { month: 'Feb', revenue: 132 },
  { month: 'Mar', revenue: 141 },
  { month: 'Apr', revenue: 138 },
  { month: 'May', revenue: 156 },
  { month: 'Jun', revenue: 172 },
];

/** 同时包含有效值与非法值的数据 */
export const dirtyRows: Array<DataRecord> = [
  { month: 'Jan', revenue: 120 },
  { month: 'Feb', revenue: 'bad' },
  { month: 'Mar' },
  { month: 'Apr', revenue: 138 },
  { month: 'May', revenue: null },
  { month: 'Jun', revenue: 172 },
];

/** 目标字段没有任何有效样本的数据 */
export const allInvalidRows: Array<DataRecord> = [
  { month: 'Jan', revenue: 'bad' },
  { month: 'Feb', revenue: null },
  { month: 'Mar' },
  { month: 'Apr', revenue: 'n/a' },
];

/** 校验示例使用的字段模型 */
export const validationModel: IRDataModel = [
  { name: 'month', type: 'categorical' },
  { name: 'revenue', type: 'continuous' },
];

/** 按数据场景返回原始行 */
export const validationRowsOf = (dataset: string): Array<DataRecord> => {
  if (dataset === 'clean') return cleanRows;
  if (dataset === 'allInvalid') return allInvalidRows;
  return dirtyRows;
};

/** 执行真实的抽样校验、归一化或全量严格校验；失败时抛出 RetikzDataError */
export const runValidationPolicy = (values: ValidationPolicyValues): Array<DataRecord> => {
  const rows = validationRowsOf(values.dataset);
  const fieldTypeMap = resolveFieldTypes(validationModel, rows, new Set(['month', 'revenue']));

  if (values.policy === 'sample') assertBoundData(rows, fieldTypeMap, 100);

  const normalized = resolveDataRows(rows, fieldTypeMap);
  if (values.policy === 'error') assertAllValuesValid(normalized, fieldTypeMap);

  return normalized;
};
