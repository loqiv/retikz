import { isFiniteNumber } from '@retikz/math';

import type { DataRecord } from '../_shared';
import { RetikzDataError } from '../error';
import { FieldMeasurementType } from './constants';
import type { FieldSourcePathMap, FieldMeasurementTypeMap } from './contract';
import type { IRDataModel } from './schema';

/** 查找逻辑字段对应的物理数据路径；未在 `mapping` 自有属性中声明时直接返回原字段名 */
export const physicalFieldPathOf = (field: string, mapping?: FieldSourcePathMap): string =>
  mapping !== undefined && Object.hasOwn(mapping, field) ? mapping[field] : field;

/** 按拆分后的属性名数组判断嵌套对象自有字段是否存在（保留显式 `undefined` 叶子键） */
const hasPathSegments = (row: DataRecord, segments: ReadonlyArray<string>): boolean => {
  let current: unknown = row;

  for (const key of segments) {
    if (current === null || typeof current !== 'object' || !Object.hasOwn(current, key)) return false;
    current = (current as Record<string, unknown>)[key];
  }

  return true;
};

/**
 * 判断数据行中是否声明了指定字段路径（含值为 `undefined` 或 `null` 的自有叶子键）
 * @description 与 `readFieldPath` 共用一致的平键优先与自有属性下钻规则，但将存在但值为 `undefined` 的字段与完全缺失路径区分开
 * @param row 目标数据行
 * @param path 字段名或点分路径（如 `'customer.city'`）
 * @returns 路径存在时返回 `true`，否则返回 `false`
 */
export const hasFieldPath = (row: DataRecord, path: string): boolean =>
  Object.hasOwn(row, path) ? true : hasPathSegments(row, path.split('.'));

/** ⚡为同一批行准备字段存在性检查函数：特化单段与两段路径，与 `prepareFieldReader` 保持一致规则 */
export const prepareFieldPresenceChecker = (path: string): ((row: DataRecord) => boolean) => {
  const dot = path.indexOf('.');
  if (dot === -1) return row => Object.hasOwn(row, path);
  const secondDot = path.indexOf('.', dot + 1);
  if (secondDot === -1) {
    const seg0 = path.slice(0, dot);
    const seg1 = path.slice(dot + 1);
    return row => {
      if (Object.hasOwn(row, path)) return true;
      if (!Object.hasOwn(row, seg0)) return false;
      const nested = row[seg0];
      return nested !== null && typeof nested === 'object' && Object.hasOwn(nested, seg1);
    };
  }
  const segments = path.split('.');
  return row => (Object.hasOwn(row, path) ? true : hasPathSegments(row, segments));
};

/** 按拆分后的属性名数组逐层读取嵌套对象自有字段，任一层缺失或非对象时返回 `undefined` */
const readPathSegments = (row: DataRecord, segments: Array<string>): unknown => {
  let current: unknown = row;

  for (const key of segments) {
    if (current === null || typeof current !== 'object' || !Object.hasOwn(current, key)) return undefined;
    current = (current as Record<string, unknown>)[key];
  }

  return current;
};

/**
 * 按点分路径从数据行中读取字段值
 * @description 优先匹配行顶层的精确同名自有键（兼容已扁平化写入的 `user.age` 字段），未命中时再按 `.` 分段逐层下钻
 * @param row 目标数据行
 * @param path 字段名或点分路径（如 `'customer.city'`）
 * @returns 读取到的字段值；路径中任意一级缺失时返回 `undefined`
 */
export const readFieldPath = (row: DataRecord, path: string): unknown =>
  Object.hasOwn(row, path) ? row[path] : readPathSegments(row, path.split('.'));

/** ⚡为同一批行准备读取函数：针对单段平键与两段嵌套路径特化，保留带点字面键优先且仅读自有属性语义 */
export const prepareFieldReader = (path: string): ((row: DataRecord) => unknown) => {
  const dot = path.indexOf('.');
  if (dot === -1) return row => (Object.hasOwn(row, path) ? row[path] : undefined);
  const secondDot = path.indexOf('.', dot + 1);
  if (secondDot === -1) {
    const seg0 = path.slice(0, dot);
    const seg1 = path.slice(dot + 1);
    return row => {
      if (Object.hasOwn(row, path)) return row[path];
      if (!Object.hasOwn(row, seg0)) return undefined;
      const nested = row[seg0];
      return nested !== null && typeof nested === 'object' && Object.hasOwn(nested, seg1)
        ? (nested as Record<string, unknown>)[seg1]
        : undefined;
    };
  }
  const segments = path.split('.');
  return row => (Object.hasOwn(row, path) ? row[path] : readPathSegments(row, segments));
};

/** 字段类型自动推断的内部采样上限，用于控制推断成本；需要稳定语义时应在 `data.model` 显式声明字段 `type` */
const MAX_SCAN_ROWS = 1000;

/** 字段类型自动推断最多采集的非空样本数 */
const MAX_SAMPLE_VALUES = 100;

/** 严格 ISO 日期字面量；用于 temporal 自动推断 */
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** 带时间部分的 ISO 日期时间字面量；用于 temporal 自动推断 */
const ISO_DATETIME_RE = /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})$/;

/**
 * 判断字符串是否符合内置时间推断支持的 ISO 日期或日期时间格式
 * @param value 待检测字符串
 * @returns 匹配 `YYYY-MM-DD` 或带时区的 ISO 日期时间格式时返回 `true`
 */
export const isIsoDateString = (value: string): boolean => ISO_DATE_RE.test(value) || ISO_DATETIME_RE.test(value);

/**
 * 从原始值列表中提取去重后的分类值集合
 * @description 仅保留字符串与有限数字，按首次出现顺序去重，不执行排序
 * @param values 待扫描的字段值数组
 * @returns 按首次出现顺序排列的不重复分类值数组
 */
export const inferCategoryDomain = (values: Array<unknown>): Array<string | number> => {
  const domain = new Set<string | number>();

  for (const value of values) {
    if (typeof value !== 'string' && !isFiniteNumber(value)) continue;
    domain.add(value);
  }

  return [...domain];
};

/** 根据单个非空样本值判断字段测量类型：`Date` 或 ISO 日期串判为时间，`bigint` 或有限数字判为连续，布尔值或普通字符串判为分类 */
const classifyFieldType = (value: unknown): FieldMeasurementType | undefined => {
  if (value instanceof Date) return FieldMeasurementType.Temporal;
  if (typeof value === 'bigint') return FieldMeasurementType.Continuous;
  if (typeof value === 'number') return isFiniteNumber(value) ? FieldMeasurementType.Continuous : undefined;
  if (typeof value === 'string')
    return isIsoDateString(value) ? FieldMeasurementType.Temporal : FieldMeasurementType.Categorical;
  if (typeof value === 'boolean') return FieldMeasurementType.Categorical;

  return undefined;
};

/**
 * 从数据行抽样推断指定字段的测量类型
 * @description 最多扫描前 1000 行，只将能判定测量类型的值计入 100 个样本的上限；无有效样本或混有多种类型时回退为 `FieldMeasurementType.Categorical`
 * @param rows 原始数据行数组
 * @param path 字段名或点分路径
 * @returns 推断得到的字段测量类型
 */
export const inferFieldType = (rows: Array<DataRecord>, path: string): FieldMeasurementType => {
  const observedTypes = new Set<FieldMeasurementType>();
  let sampleCount = 0;
  const read = prepareFieldReader(path);
  const scanLimit = Math.min(rows.length, MAX_SCAN_ROWS);

  for (let index = 0; index < scanLimit && sampleCount < MAX_SAMPLE_VALUES; index++) {
    const value = read(rows[index]);
    if (value === null || value === undefined) continue;

    const type = classifyFieldType(value);
    if (type === undefined) continue;

    observedTypes.add(type);
    sampleCount++;
  }

  if (sampleCount === 0) return FieldMeasurementType.Categorical;
  if (observedTypes.size > 1) return FieldMeasurementType.Categorical;

  return observedTypes.has(FieldMeasurementType.Temporal)
    ? FieldMeasurementType.Temporal
    : observedTypes.has(FieldMeasurementType.Continuous)
      ? FieldMeasurementType.Continuous
      : FieldMeasurementType.Categorical;
};

/**
 * 解析所有被引用源字段的测量类型映射
 * @description 提供了 `model` 时启用严格模式，所有被引用的字段都必须在模型中声明；模型中省略 `type` 的字段仍会从数据抽样推断
 * @param model 可选数据模型声明
 * @param rows 原始数据行数组
 * @param sourceFields 被引用的逻辑字段名集合
 * @param fieldMap 可选逻辑字段名到物理路径的映射
 * @returns 逻辑字段名到测量类型的映射
 * @throws {RetikzDataError} `model` 中存在重复字段名，或严格模式下引用了未声明字段
 */
export const resolveFieldTypes = (
  model: IRDataModel | undefined,
  rows: Array<DataRecord>,
  sourceFields: Set<string>,
  fieldMap?: FieldSourcePathMap,
): FieldMeasurementTypeMap => {
  const fieldTypeMap: FieldMeasurementTypeMap = new Map();
  if (model !== undefined) {
    const declaredNameSet = new Set<string>();
    const declaredTypeMap: FieldMeasurementTypeMap = new Map();

    for (const field of model) {
      if (declaredNameSet.has(field.name)) {
        throw new RetikzDataError(`data: duplicate field "${field.name}" in data.model`);
      }

      declaredNameSet.add(field.name);
      if (field.type !== undefined) declaredTypeMap.set(field.name, field.type);
    }

    for (const field of sourceFields) {
      if (!declaredNameSet.has(field)) {
        throw new RetikzDataError(
          `data: unknown field "${field}" (data.model is declared; all referenced source fields must be listed)`,
        );
      }

      fieldTypeMap.set(field, declaredTypeMap.get(field) ?? inferFieldType(rows, physicalFieldPathOf(field, fieldMap)));
    }
  } else {
    for (const field of sourceFields) {
      fieldTypeMap.set(field, inferFieldType(rows, physicalFieldPathOf(field, fieldMap)));
    }
  }

  return fieldTypeMap;
};
