import { isFiniteNumber } from '@retikz/math';

import { RetikzDataError } from '../error';
import { BuiltinDataFieldFormat, coerceValue, FieldMeasurementType } from '../model';
import type { FieldFormatDefinition } from './contract';
import { defineFieldFormat } from './contract';

/** 严格 YYYY/MM/DD 斜杠日期：四位年 / 两位月 / 两位日，分隔符必须是 `/` */
const SLASH_DATE_RE = /^(\d{4})\/(\d{2})\/(\d{2})$/;

/** 将严格斜杠日期（`YYYY/MM/DD`）转为 UTC 零点毫秒时间戳；格式或日历日期非法时返回 `undefined` */
const parseSlashDate = (raw: unknown): number | undefined => {
  if (typeof raw !== 'string') return undefined;

  const match = SLASH_DATE_RE.exec(raw.trim());
  if (!match) return undefined;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(0);
  date.setUTCFullYear(year, month - 1, day);
  date.setUTCHours(0, 0, 0, 0);
  const stamp = date.getTime();

  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
    ? stamp
    : undefined;
};

/** 把数字或数字字符串解析为有限数值；供秒级与毫秒级时间戳格式共用，空串或非法值返回 `undefined` */
const toEpochNumber = (raw: unknown): number | undefined => {
  if (typeof raw === 'number') return isFiniteNumber(raw) ? raw : undefined;
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (trimmed === '') return undefined;

    const parsed = Number(trimmed);

    return isFiniteNumber(parsed) ? parsed : undefined;
  }

  return undefined;
};

/** 解析宽松数字串：数字原样校验，字符串去掉前后空白与千分位逗号后转为有限数字，无法解析时返回 `undefined` */
const parseNumberString = (raw: unknown): number | undefined => {
  if (typeof raw === 'number') return isFiniteNumber(raw) ? raw : undefined;
  if (typeof raw !== 'string') return undefined;

  const cleaned = raw.trim().replace(/,/g, '');
  if (cleaned === '') return undefined;

  const parsed = Number(cleaned);

  return isFiniteNumber(parsed) ? parsed : undefined;
};

/** 解析百分比值：数字直接除以 100，字符串须以 `%` 结尾（如 `'50%'` 转为 `0.5`），非法值返回 `undefined` */
const parsePercent = (raw: unknown): number | undefined => {
  if (typeof raw === 'number') return isFiniteNumber(raw) ? raw / 100 : undefined;
  if (typeof raw !== 'string') return undefined;

  const trimmed = raw.trim();
  if (!trimmed.endsWith('%')) return undefined;

  const numeric = trimmed.slice(0, -1).trim();
  if (numeric === '') return undefined;

  const parsed = Number(numeric);

  return isFiniteNumber(parsed) ? parsed / 100 : undefined;
};

/** ISO 日期时间内置格式，复用默认的时间字段值转换 */
const isoFormat = defineFieldFormat({
  name: BuiltinDataFieldFormat.Iso,
  type: FieldMeasurementType.Temporal,
  parse: raw => coerceValue(raw, FieldMeasurementType.Temporal),
});

/** 秒级 Unix 时间戳内置格式，解析后乘以 1000 转为毫秒时间戳 */
const epochSecondsFormat = defineFieldFormat({
  name: BuiltinDataFieldFormat.EpochSeconds,
  type: FieldMeasurementType.Temporal,
  parse: raw => {
    const seconds = toEpochNumber(raw);
    if (seconds === undefined) return undefined;
    const millis = seconds * 1000;
    return isFiniteNumber(millis) ? millis : undefined;
  },
});

/** 毫秒级 Unix 时间戳内置格式，直接保留有限数值作为毫秒时间戳 */
const epochMillisFormat = defineFieldFormat({
  name: BuiltinDataFieldFormat.EpochMillis,
  type: FieldMeasurementType.Temporal,
  parse: raw => toEpochNumber(raw),
});

/** 斜杠日期内置格式，仅接受 `YYYY/MM/DD` 并按 UTC 零点解析为毫秒时间戳 */
const slashDateFormat = defineFieldFormat({
  name: BuiltinDataFieldFormat.SlashDate,
  type: FieldMeasurementType.Temporal,
  parse: parseSlashDate,
});

/** 宽松数字串内置格式，支持带千分位逗号的数字字符串 */
const numberStringFormat = defineFieldFormat({
  name: BuiltinDataFieldFormat.NumberString,
  type: FieldMeasurementType.Continuous,
  parse: parseNumberString,
});

/** 百分比内置格式，将百分比字符串或百分数值转换为小数比例 */
const percentFormat = defineFieldFormat({
  name: BuiltinDataFieldFormat.Percent,
  type: FieldMeasurementType.Continuous,
  parse: parsePercent,
});

/** 内置字段值解析格式列表，包含 ISO 日期、时间戳、斜杠日期、数字串与百分比共 6 种 */
export const BUILTIN_FORMATS: ReadonlyArray<FieldFormatDefinition> = [
  isoFormat,
  epochSecondsFormat,
  epochMillisFormat,
  slashDateFormat,
  numberStringFormat,
  percentFormat,
];

/**
 * 构建字段解析格式注册表
 * @description 默认包含全部内置格式；自定义格式不能覆盖内置名称，也不能彼此重名
 * @param custom 自定义格式列表；省略时仅包含内置格式
 * @returns 每次调用独立创建的名称到格式定义映射
 * @throws {RetikzDataError} 自定义格式名称与内置或其他自定义格式重复
 */
export const resolveFormatRegistry = (
  custom?: ReadonlyArray<FieldFormatDefinition>,
): Map<string, FieldFormatDefinition> => {
  const registry = new Map<string, FieldFormatDefinition>(BUILTIN_FORMATS.map(def => [def.name, def]));

  for (const def of custom ?? []) {
    if (registry.has(def.name)) {
      throw new RetikzDataError(`data: duplicate field format registration: "${def.name}"`);
    }

    registry.set(def.name, def);
  }

  return registry;
};
