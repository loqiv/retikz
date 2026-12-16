import { isFiniteNumber } from '@retikz/math';

import { FieldMeasurementType } from './constants';
import { isIsoDateString } from './field';

/** 校验 ISO 字符串日期部分是否为真实日历日期，避免 Date.parse 自动滚动非法日期 */
const isValidIsoCalendarDate = (value: string): boolean => {
  const [yearText, monthText, dayText] = value.slice(0, 10).split('-');
  const year = Number(yearText);
  const month = Number(monthText);
  const day = Number(dayText);
  const date = new Date(0);
  date.setUTCFullYear(year, month - 1, day);
  date.setUTCHours(0, 0, 0, 0);

  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
};

/** 数值 coercion：number 原样，safe-integer bigint 转 number，严格数字串转 number，其余转 undefined */
const coerceNumber = (value: unknown): number | undefined => {
  switch (typeof value) {
    case 'number':
      return isFiniteNumber(value) ? value : undefined;
    case 'bigint': {
      const numeric = Number(value);
      return Number.isSafeInteger(numeric) ? numeric : undefined;
    }
    case 'string': {
      // 仅接受十进制或科学计数法
      const NUMERIC_RE = /^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/;
      const trimmed = value.trim();
      const numeric = NUMERIC_RE.test(trimmed) ? Number(trimmed) : NaN;
      return isFiniteNumber(numeric) ? numeric : undefined;
    }
    default:
      return undefined;
  }
};

/** 分类 coercion：string / finite number 原样，boolean 转字符串，其余跳过 */
const coerceCategory = (value: unknown): string | number | undefined => {
  switch (typeof value) {
    case 'string':
      return value;
    case 'number':
      return isFiniteNumber(value) ? value : undefined;
    case 'boolean':
      return String(value);
    default:
      return undefined;
  }
};

/**
 * 把原始时间值转换为毫秒级 Unix 时间戳
 * @description 支持有效 `Date` 实例、有限数字和合法日历的 ISO 日期/时间字符串
 * @param value 待转换的原始值
 * @returns 对应的毫秒时间戳；无法解析或非法时返回 `undefined`
 */
export const coerceTimestamp = (value: unknown): number | undefined => {
  switch (typeof value) {
    case 'object': {
      const stamp = value instanceof Date ? value.getTime() : NaN;
      return Number.isNaN(stamp) ? undefined : stamp;
    }
    case 'number':
      return isFiniteNumber(value) ? value : undefined;
    case 'string': {
      const parsed =
        isIsoDateString(value) && isValidIsoCalendarDate(value) ? Date.parse(value.replace(' ', 'T')) : NaN;
      return Number.isNaN(parsed) ? undefined : parsed;
    }
    default:
      return undefined;
  }
};

/** ⚡按列选择一次转换函数，复用同一套标量转换语义 */
export const getValueCoercer = (type: FieldMeasurementType) => {
  switch (type) {
    case FieldMeasurementType.Temporal:
      return coerceTimestamp;
    case FieldMeasurementType.Categorical:
      return coerceCategory;
    default:
      return coerceNumber;
  }
};

/**
 * 按字段测量类型把原始值转换为运行时规范值
 * @description 连续字段转为有限数字，时间字段转为毫秒时间戳，分类字段转为字符串或有限数字（布尔值会转为字符串）
 * @param value 待转换的原始值
 * @param type 目标字段测量类型
 * @returns 转换后的规范值；无法解析或非法时统一返回 `undefined`
 */
export const coerceValue = (value: unknown, type: FieldMeasurementType): string | number | undefined =>
  getValueCoercer(type)(value);
