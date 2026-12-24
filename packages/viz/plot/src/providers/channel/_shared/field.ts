import type { IRNodeLabel } from '@retikz/core';
import type { DataRecord } from '@retikz/data';
import { FieldMeasurementType, readFieldPath } from '@retikz/data';
import { isFiniteNumber } from '@retikz/math';

import type { PlotFieldCollector, LabelResolver } from '../../../contract';
import { getChannelField } from '../../../contract';
import type { IRPlotChannel } from '../../../schemas';
import { createScalarFormatter } from '../../../shared';

/**
 * 读取字段编码在当前行中的原始值
 * @param channel 字段绑定；省略表示未绑定
 * @param row 当前图元使用的数据行
 * @returns 字段值；绑定或字段缺失时返回 undefined
 */
export const readChannelValue = (channel: IRPlotChannel | undefined, row: DataRecord): unknown =>
  channel === undefined ? undefined : readFieldPath(row, getChannelField(channel));

/** 按展示格式串格式化字段值（temporal 使用 d3-time-format，其余使用 d3-format）；非法格式或值回退到 String(value) */
const applyDisplayFormat = (
  value: unknown,
  displayFormat: string,
  fieldType: FieldMeasurementType | undefined,
): string => {
  if (!isFiniteNumber(value)) return String(value);
  try {
    return createScalarFormatter(displayFormat, fieldType === FieldMeasurementType.Temporal)(value);
  } catch {
    return String(value);
  }
};

/** 按可选展示格式将已读取的非空字段值格式化为标签文本（避免重复读字段路径） */
export const formatFieldLabelValue = (
  value: unknown,
  displayFormat: string | undefined,
  fieldType: FieldMeasurementType | undefined,
): string => (displayFormat !== undefined ? applyDisplayFormat(value, displayFormat, fieldType) : String(value));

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

/**
 * 将内容通道或固定文本在当前行解析为标签串
 * @description `options.resolveLabel` 最高优先；声明了 `options.field` 时读取字段并按格式串格式化，否则返回固定 `text`
 * @param text 固定文本内容
 * @param row 当前图元使用的数据行
 * @param options 可选字段编码、类型、展示格式与运行时回调配置
 * @returns 格式化文本或常量内容；字段为空或没有内容时返回 `undefined`
 */
export const resolveLabelText = (
  text: IRNodeLabel['text'] | undefined,
  row: DataRecord,
  options?: LabelResolveOptions,
): IRNodeLabel['text'] | string | undefined => {
  if (options?.resolveLabel !== undefined) return String(options.resolveLabel(row));
  if (options?.field !== undefined) {
    const value = readFieldPath(row, options.field);
    if (value === null || value === undefined) return undefined;

    return formatFieldLabelValue(value, options.displayFormat, options.fieldType);
  }
  return text;
};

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
