import type { IRTextBlock } from '@retikz/core';
import type { DataRecord } from '@retikz/data';
import { FieldMeasurementType, readFieldPath } from '@retikz/data';
import { isFiniteNumber } from '@retikz/math';

import type { PlotFieldCollector, LabelResolver } from '../../../contract';
import { getChannelField } from '../../../contract';
import { createScalarFormatter } from '../../../shared';

/** `resolveLabelText` 解析标签文本时的可选字段、格式化与运行时回调配置 */
export type LabelResolveOptions = Readonly<{
  /** 字段类型；`temporal` 使用 UTC 时间格式，其余使用数值格式 */
  fieldType?: FieldMeasurementType;
  /** 优先于声明内容的运行时标签回调 */
  resolveLabel?: LabelResolver;
  /** 可选的字段编码；缺值时不回退到固定内容 */
  field?: string;
  /** 字段值的显示格式串 */
  displayFormat?: string;
}>;

const compileLabelFormatter = (
  displayFormat: string | undefined,
  fieldType: FieldMeasurementType | undefined,
): ((value: number) => string) | undefined => {
  if (displayFormat === undefined) return undefined;
  try {
    return createScalarFormatter(displayFormat, fieldType === FieldMeasurementType.Temporal);
  } catch {
    return undefined;
  }
};

const formatLabelFieldValue = (
  value: unknown,
  getFormatter: () => ((numeric: number) => string) | undefined,
): string | undefined => {
  if (value === null || value === undefined) return undefined;
  if (isFiniteNumber(value)) {
    const formatter = getFormatter();
    if (formatter !== undefined) {
      try {
        return formatter(value);
      } catch {
        return String(value);
      }
    }
  }
  return String(value);
};

const resolveLabelValue = (
  text: IRTextBlock | undefined,
  row: DataRecord,
  options: LabelResolveOptions | undefined,
  getFormatter: () => ((numeric: number) => string) | undefined,
): IRTextBlock | undefined => {
  if (options?.resolveLabel !== undefined) return String(options.resolveLabel(row));
  if (options?.field !== undefined) {
    return formatLabelFieldValue(readFieldPath(row, options.field), getFormatter);
  }
  return text;
};

/** 惰性预编译标签文本格式串并返回逐行解析函数，避免空负载提前编译及热路径逐行重复解析 D3 format */
export const createLabelTextResolver = (
  text: IRTextBlock | undefined,
  options?: LabelResolveOptions,
): ((row: DataRecord) => IRTextBlock | undefined) => {
  const displayFormat = options?.displayFormat;
  const fieldType = options?.fieldType;
  let compiled = displayFormat === undefined;
  let formatter: ((value: number) => string) | undefined;
  const getFormatter = (): ((value: number) => string) | undefined => {
    if (!compiled) {
      compiled = true;
      formatter = compileLabelFormatter(displayFormat, fieldType);
    }
    return formatter;
  };
  return row => resolveLabelValue(text, row, options, getFormatter);
};

/**
 * 将内容通道或固定文本在当前行解析为标签串
 * @description `options.resolveLabel` 最高优先；声明了 `options.field` 时读取字段并按格式串格式化，否则返回固定 `text`
 * @param text 固定文本内容
 * @param row 当前图元使用的数据行
 * @param options 可选字段编码、类型、展示格式与运行时回调配置
 * @returns 格式化文本或常量内容；字段为空或没有内容时返回 `undefined`
 */
export const resolveLabelText = (
  text: IRTextBlock | undefined,
  row: DataRecord,
  options?: LabelResolveOptions,
): IRTextBlock | undefined =>
  resolveLabelValue(text, row, options, () => compileLabelFormatter(options?.displayFormat, options?.fieldType));

/** 创建共享传入 Set 的 plot 字段收集器，收集时直接原地写入集合并忽略常量绑定 */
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
