import { applyFieldResolver, resolveDataRows, resolveFieldTypes } from '@retikz/data';
import type { DataRecord, FieldResolver, IRDataModel } from '@retikz/data';

/** 带季度字符串的原始数据 */
export const quarterlyRows: Array<DataRecord> = [
  { quarter: '2026Q1', revenue: 128 },
  { quarter: '2026Q2', revenue: 146 },
  { quarter: '2026Q3', revenue: 139 },
  { quarter: '2026Q4', revenue: 168 },
  { quarter: '2027Q1', revenue: 181 },
  { quarter: '2027Q2', revenue: 196 },
];

/** 将季度标签解析为该季度起始的 UTC 毫秒时间戳 */
export const parseQuarter = (raw: unknown): number | undefined => {
  const match = /^(\d{4})Q([1-4])$/.exec(String(raw));
  if (!match) return undefined;
  return Date.UTC(Number(match[1]), (Number(match[2]) - 1) * 3, 1);
};

/** 仅覆盖 quarter 字段的运行时解析器 */
export const resolveQuarterField: FieldResolver = field => (field === 'quarter' ? { parse: parseQuarter } : undefined);

/** 声明基础字段测量类型 */
export const extensionResolverModel: IRDataModel = [
  { name: 'quarter', type: 'temporal' },
  { name: 'revenue', type: 'continuous' },
];

/** 叠加运行时字段解析器并执行真实字段归一化 */
export const extensionResolverResultOf = (): Array<DataRecord> => {
  const fields = new Set(['quarter', 'revenue']);
  const baseTypes = resolveFieldTypes(extensionResolverModel, quarterlyRows, fields);
  const { fieldTypeMap, parsers } = applyFieldResolver(baseTypes, {
    userSourceFields: fields,
    model: extensionResolverModel,
    dataReference: 'quarterly',
    resolveField: resolveQuarterField,
  });
  return resolveDataRows(quarterlyRows, fieldTypeMap, undefined, parsers);
};
