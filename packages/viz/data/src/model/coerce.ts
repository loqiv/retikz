import { FieldMeasurementType } from './constants';
import { isIsoDateString } from './field';

/** 严格十进制或科学计数法数字正则（模块级复用，避免热路径重复构建语义） */
const NUMERIC_RE = /^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/;

/** 平年各月天数表（1-indexed） */
const DAYS_IN_MONTH = [0, 31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31] as const;

/** ⚡纯整数校验公历年月日是否合法，避免 `slice().split('-')` 与 `new Date(0)` 分配 */
const isValidCalendarDate = (year: number, month: number, day: number): boolean => {
  if (month < 1 || month > 12 || day < 1) return false;
  if (month === 2) {
    const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
    return day <= (leap ? 29 : 28);
  }
  return day <= DAYS_IN_MONTH[month];
};

/** 读取指定位置的十进制数字字符，非数字返回 `-1` */
const digitAt = (value: string, index: number): number => {
  const code = value.charCodeAt(index) - 48;
  return code >= 0 && code <= 9 ? code : -1;
};

/** 校验 ISO 字符串日期部分是否为真实日历日期，避免 Date.parse 自动滚动非法日期 */
const isValidIsoCalendarDate = (value: string): boolean => {
  const y0 = digitAt(value, 0);
  const y1 = digitAt(value, 1);
  const y2 = digitAt(value, 2);
  const y3 = digitAt(value, 3);
  const m0 = digitAt(value, 5);
  const m1 = digitAt(value, 6);
  const d0 = digitAt(value, 8);
  const d1 = digitAt(value, 9);
  if (y0 < 0 || y1 < 0 || y2 < 0 || y3 < 0 || m0 < 0 || m1 < 0 || d0 < 0 || d1 < 0) return false;
  const year = y0 * 1000 + y1 * 100 + y2 * 10 + y3;
  const month = m0 * 10 + m1;
  const day = d0 * 10 + d1;
  return isValidCalendarDate(year, month, day);
};

/** ⚡高频 `YYYY-MM-DDTHH:mm:ss.sssZ`（`Date.prototype.toISOString`）快路径：零正则、零临时对象直算 `Date.UTC` */
const parseIsoUtcMillisFast = (value: string): number | undefined => {
  const len = value.length;
  if (len === 10 && value.charCodeAt(4) === 45 && value.charCodeAt(7) === 45) {
    const y0 = digitAt(value, 0);
    const y1 = digitAt(value, 1);
    const y2 = digitAt(value, 2);
    const y3 = digitAt(value, 3);
    const m0 = digitAt(value, 5);
    const m1 = digitAt(value, 6);
    const d0 = digitAt(value, 8);
    const d1 = digitAt(value, 9);
    if ((y0 | y1 | y2 | y3 | m0 | m1 | d0 | d1) < 0) return undefined;
    const year = y0 * 1000 + y1 * 100 + y2 * 10 + y3;
    const month = m0 * 10 + m1;
    const day = d0 * 10 + d1;
    return year >= 100 && isValidCalendarDate(year, month, day) ? Date.UTC(year, month - 1, day) : undefined;
  }

  if (
    len === 24 &&
    value.charCodeAt(4) === 45 &&
    value.charCodeAt(7) === 45 &&
    (value.charCodeAt(10) === 84 || value.charCodeAt(10) === 32) &&
    value.charCodeAt(13) === 58 &&
    value.charCodeAt(16) === 58 &&
    value.charCodeAt(19) === 46 &&
    value.charCodeAt(23) === 90
  ) {
    const y0 = digitAt(value, 0);
    const y1 = digitAt(value, 1);
    const y2 = digitAt(value, 2);
    const y3 = digitAt(value, 3);
    const m0 = digitAt(value, 5);
    const m1 = digitAt(value, 6);
    const d0 = digitAt(value, 8);
    const d1 = digitAt(value, 9);
    const h0 = digitAt(value, 11);
    const h1 = digitAt(value, 12);
    const mi0 = digitAt(value, 14);
    const mi1 = digitAt(value, 15);
    const s0 = digitAt(value, 17);
    const s1 = digitAt(value, 18);
    const ms0 = digitAt(value, 20);
    const ms1 = digitAt(value, 21);
    const ms2 = digitAt(value, 22);
    if ((y0 | y1 | y2 | y3 | m0 | m1 | d0 | d1 | h0 | h1 | mi0 | mi1 | s0 | s1 | ms0 | ms1 | ms2) < 0) return undefined;
    const year = y0 * 1000 + y1 * 100 + y2 * 10 + y3;
    const month = m0 * 10 + m1;
    const day = d0 * 10 + d1;
    const hour = h0 * 10 + h1;
    const minute = mi0 * 10 + mi1;
    const second = s0 * 10 + s1;
    const ms = ms0 * 100 + ms1 * 10 + ms2;
    if (year < 100 || hour > 23 || minute > 59 || second > 59 || !isValidCalendarDate(year, month, day))
      return undefined;
    return Date.UTC(year, month - 1, day, hour, minute, second, ms);
  }

  return undefined;
};

/** ⚡纯 ASCII 非负整数串快路径：免 `trim()` 分配与正则匹配 */
const parseAsciiUnsignedIntFast = (value: string): number | undefined => {
  const len = value.length;
  if (len === 0 || len > 15) return undefined;
  let acc = 0;
  for (let i = 0; i < len; i++) {
    const code = value.charCodeAt(i) - 48;
    if (code < 0 || code > 9) return undefined;
    acc = acc * 10 + code;
  }
  return acc;
};

/** 把原始值转换为有限数值：有限数字原样保留，安全整数范围内的 `bigint` 与严格数字串转为数字，其余返回 `undefined` */
const coerceNumber = (value: unknown): number | undefined => {
  switch (typeof value) {
    case 'number':
      return Number.isFinite(value) ? value : undefined;
    case 'bigint': {
      const numeric = Number(value);
      return Number.isSafeInteger(numeric) ? numeric : undefined;
    }
    case 'string': {
      const fast = parseAsciiUnsignedIntFast(value);
      if (fast !== undefined) return fast;
      const trimmed = value.trim();
      const numeric = NUMERIC_RE.test(trimmed) ? Number(trimmed) : NaN;
      return Number.isFinite(numeric) ? numeric : undefined;
    }
    default:
      return undefined;
  }
};

/** 把原始值转换为分类值：字符串和有限数字原样保留，布尔值转为字符串，其余返回 `undefined` */
const coerceCategory = (value: unknown): string | number | undefined => {
  switch (typeof value) {
    case 'string':
      return value;
    case 'number':
      return Number.isFinite(value) ? value : undefined;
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
      return Number.isFinite(value) ? value : undefined;
    case 'string': {
      const fast = parseIsoUtcMillisFast(value);
      if (fast !== undefined) return fast;
      const parsed =
        isIsoDateString(value) && isValidIsoCalendarDate(value) ? Date.parse(value.replace(' ', 'T')) : NaN;
      return Number.isNaN(parsed) ? undefined : parsed;
    }
    default:
      return undefined;
  }
};

/** ⚡按列选择一次转换函数，复用同一套标量转换语义 */
export const VALUE_COERCER_BY_TYPE = {
  [FieldMeasurementType.Continuous]: coerceNumber,
  [FieldMeasurementType.Temporal]: coerceTimestamp,
  [FieldMeasurementType.Categorical]: coerceCategory,
} as const satisfies Record<FieldMeasurementType, (value: unknown) => string | number | undefined>;

/**
 * 按字段测量类型把原始值转换为运行时规范值
 * @description 连续字段转为有限数字，时间字段转为毫秒时间戳，分类字段转为字符串或有限数字（布尔值会转为字符串）
 * @param value 待转换的原始值
 * @param type 目标字段测量类型
 * @returns 转换后的规范值；无法解析或非法时统一返回 `undefined`
 */
export const coerceValue = (value: unknown, type: FieldMeasurementType): string | number | undefined =>
  VALUE_COERCER_BY_TYPE[type](value);
