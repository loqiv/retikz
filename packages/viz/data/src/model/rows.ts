import type { DataRecord } from '../_shared';
import { RetikzDataError } from '../error';
import { coerceValue, getValueCoercer } from './coerce';
import { FieldMeasurementType } from './constants';
import type { FieldSourcePathMap, FieldMeasurementTypeMap, CanonicalFieldValue } from './contract';
import { physicalFieldPathOf, prepareFieldReader, readFieldPath } from './field';

/** 记录规范行上由非空非法原始值归一化为 `undefined` 的逻辑字段集合；可枚举以便 Data 内部浅拷贝透传，不进入 JSON 序列化 */
const INVALID_NORMALIZED_FIELDS_SYMBOL = Symbol('retikz.data.invalidNormalizedFields');

type TaggedDataRecord = DataRecord & {
  [INVALID_NORMALIZED_FIELDS_SYMBOL]?: Set<string>;
};

/** `resolveDataRows` 的可选行为配置 */
export type ResolveDataRowsOptions = Readonly<{
  /** 是否在归一化热循环中同步记录由非空非法原始值转为 `undefined` 的逻辑字段，供下游诊断区分缺测与非法值 */
  trackInvalidFields?: boolean;
}>;

const markInvalidNormalizedField = (row: DataRecord, field: string): void => {
  const tagged = row as TaggedDataRecord;
  let fields = tagged[INVALID_NORMALIZED_FIELDS_SYMBOL];
  if (fields === undefined) {
    fields = new Set();
    tagged[INVALID_NORMALIZED_FIELDS_SYMBOL] = fields;
  } else if (!Object.hasOwn(tagged, INVALID_NORMALIZED_FIELDS_SYMBOL)) {
    fields = new Set(fields);
    tagged[INVALID_NORMALIZED_FIELDS_SYMBOL] = fields;
  }
  fields.add(field);
};

/**
 * 判断规范行上的 `undefined` 字段值是否源于归一化前的非空非法原始值
 * @param row 经 `resolveDataRows(..., { trackInvalidFields: true })` 产出的规范行或其浅拷贝派生行
 * @param field 逻辑字段名
 * @returns 该字段在归一化阶段因原始值非法转为 `undefined` 时返回 `true`
 */
export const isInvalidNormalizedField = (row: DataRecord, field: string): boolean =>
  (row as TaggedDataRecord)[INVALID_NORMALIZED_FIELDS_SYMBOL]?.has(field) ?? false;

/** ⚡直接内联有限数值判断，避免热循环中跨模块导出 getter 调用开销 */
const isFiniteNumeric = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);

/** 按目标字段类型校对自定义解析器返回值：分类允许字符串或有限数字，连续与时间仅允许有限数字，其余转为 `undefined` */
const asParsedValue = (value: CanonicalFieldValue, type: FieldMeasurementType): CanonicalFieldValue => {
  if (type === FieldMeasurementType.Categorical) {
    return typeof value === 'string' || isFiniteNumeric(value) ? value : undefined;
  }

  return isFiniteNumeric(value) ? value : undefined;
};

/** 判断转换或解析后的字段值是否有效：分类值非空即可，连续与时间值须为有限数字 */
const isCoercedValid = (value: unknown, type: FieldMeasurementType): boolean =>
  type === FieldMeasurementType.Categorical ? value !== undefined && value !== null : isFiniteNumeric(value);

/**
 * ⚡按字段类型与解析器把原始数据行归一化为规范行数组：
 * 预拆分平键直读与嵌套路径读取，普通对象跳过每格 `Object.hasOwn` 并将结果写入预分配数组，不修改输入行对象
 * @param rows 原始数据行数组
 * @param fieldTypeMap 逻辑字段名到测量类型的映射
 * @param fieldMap 可选逻辑字段名到原始数据路径的映射
 * @param parsers 可选逐字段自定义解析函数映射，优先于内置值转换
 * @returns 归一化后的新行数组，保留原行上的其余属性
 * @throws {RetikzDataError} 某个字段的自定义解析函数抛出异常
 */
export const resolveDataRows = (
  rows: Array<DataRecord>,
  fieldTypeMap: FieldMeasurementTypeMap,
  fieldMap?: FieldSourcePathMap,
  parsers?: Map<string, (raw: unknown) => CanonicalFieldValue>,
  options?: ResolveDataRowsOptions,
): Array<DataRecord> => {
  const trackInvalidFields = options?.trackInvalidFields === true;
  type FlatFieldPlan = { logical: string; physical: string; convert: (value: unknown) => CanonicalFieldValue };
  type TwoSegmentFieldPlan = {
    logical: string;
    physical: string;
    seg0: string;
    seg1: string;
    convert: (value: unknown) => CanonicalFieldValue;
  };
  type DeepFieldPlan = {
    logical: string;
    read: (row: DataRecord) => unknown;
    convert: (value: unknown) => CanonicalFieldValue;
  };
  const flatFields: Array<FlatFieldPlan> = [];
  const twoSegmentFields: Array<TwoSegmentFieldPlan> = [];
  const deepFields: Array<DeepFieldPlan> = [];

  for (const [logical, type] of fieldTypeMap) {
    const parser = parsers?.get(logical);
    const convert: (value: unknown) => CanonicalFieldValue =
      parser === undefined
        ? getValueCoercer(type)
        : (value: unknown) => {
            try {
              return asParsedValue(parser(value), type);
            } catch (cause) {
              if (cause instanceof RetikzDataError) throw cause;
              throw new RetikzDataError(`data: parser failed for field "${logical}"`, { cause, path: logical });
            }
          };
    const physical = physicalFieldPathOf(logical, fieldMap);
    const firstDot = physical.indexOf('.');
    if (firstDot === -1) {
      flatFields.push({ logical, physical, convert });
    } else if (physical.indexOf('.', firstDot + 1) === -1) {
      twoSegmentFields.push({
        logical,
        physical,
        seg0: physical.slice(0, firstDot),
        seg1: physical.slice(firstDot + 1),
        convert,
      });
    } else {
      deepFields.push({ logical, read: prepareFieldReader(physical), convert });
    }
  }

  const rowCount = rows.length;
  const flatLen = flatFields.length;
  const twoSegLen = twoSegmentFields.length;
  const deepLen = deepFields.length;
  const output = new Array<DataRecord>(rowCount);

  // ⚡纯平键场景走紧凑单循环，保持函数热循环体积小便于 JIT 内联与优化
  if (twoSegLen === 0 && deepLen === 0) {
    for (let i = 0; i < rowCount; i++) {
      const row = rows[i];
      const canonical: DataRecord = { ...row };
      const proto = Object.getPrototypeOf(row);
      if (proto === Object.prototype || proto === null) {
        for (let f = 0; f < flatLen; f++) {
          const plan = flatFields[f];
          const raw = row[plan.physical];
          const ownedRaw =
            raw === undefined || typeof raw === 'string' || typeof raw === 'number' || Object.hasOwn(row, plan.physical)
              ? raw
              : undefined;
          const converted = plan.convert(ownedRaw);
          canonical[plan.logical] = converted;
          if (trackInvalidFields && converted === undefined && ownedRaw !== undefined && ownedRaw !== null) {
            markInvalidNormalizedField(canonical, plan.logical);
          }
        }
      } else {
        for (let f = 0; f < flatLen; f++) {
          const plan = flatFields[f];
          const ownedRaw = Object.hasOwn(row, plan.physical) ? row[plan.physical] : undefined;
          const converted = plan.convert(ownedRaw);
          canonical[plan.logical] = converted;
          if (trackInvalidFields && converted === undefined && ownedRaw !== undefined && ownedRaw !== null) {
            markInvalidNormalizedField(canonical, plan.logical);
          }
        }
      }
      output[i] = canonical;
    }
    return output;
  }

  for (let i = 0; i < rowCount; i++) {
    const row = rows[i];
    const canonical: DataRecord = { ...row };
    const proto = flatLen > 0 || twoSegLen > 0 ? Object.getPrototypeOf(row) : undefined;
    const isPlain = proto === Object.prototype || proto === null;

    if (flatLen > 0) {
      if (isPlain) {
        for (let f = 0; f < flatLen; f++) {
          const plan = flatFields[f];
          const raw = row[plan.physical];
          const ownedRaw =
            raw === undefined || typeof raw === 'string' || typeof raw === 'number' || Object.hasOwn(row, plan.physical)
              ? raw
              : undefined;
          const converted = plan.convert(ownedRaw);
          canonical[plan.logical] = converted;
          if (trackInvalidFields && converted === undefined && ownedRaw !== undefined && ownedRaw !== null) {
            markInvalidNormalizedField(canonical, plan.logical);
          }
        }
      } else {
        for (let f = 0; f < flatLen; f++) {
          const plan = flatFields[f];
          const ownedRaw = Object.hasOwn(row, plan.physical) ? row[plan.physical] : undefined;
          const converted = plan.convert(ownedRaw);
          canonical[plan.logical] = converted;
          if (trackInvalidFields && converted === undefined && ownedRaw !== undefined && ownedRaw !== null) {
            markInvalidNormalizedField(canonical, plan.logical);
          }
        }
      }
    }

    // ⚡内联两段嵌套路径读取：普通对象上免每格三次 `Object.hasOwn` 与闭包调用
    if (twoSegLen > 0) {
      if (isPlain) {
        for (let f = 0; f < twoSegLen; f++) {
          const plan = twoSegmentFields[f];
          let raw: unknown;
          if (Object.hasOwn(row, plan.physical)) {
            raw = row[plan.physical];
          } else {
            const nested = row[plan.seg0];
            if (nested !== null && typeof nested === 'object') {
              const nestedProto = Object.getPrototypeOf(nested);
              if (nestedProto === Object.prototype || nestedProto === null) {
                const candidate = (nested as Record<string, unknown>)[plan.seg1];
                raw =
                  candidate === undefined ||
                  typeof candidate === 'string' ||
                  typeof candidate === 'number' ||
                  Object.hasOwn(nested, plan.seg1)
                    ? candidate
                    : undefined;
              } else {
                raw = Object.hasOwn(nested, plan.seg1) ? (nested as Record<string, unknown>)[plan.seg1] : undefined;
              }
            }
          }
          const converted = plan.convert(raw);
          canonical[plan.logical] = converted;
          if (trackInvalidFields && converted === undefined && raw !== undefined && raw !== null) {
            markInvalidNormalizedField(canonical, plan.logical);
          }
        }
      } else {
        for (let f = 0; f < twoSegLen; f++) {
          const plan = twoSegmentFields[f];
          let raw: unknown;
          if (Object.hasOwn(row, plan.physical)) {
            raw = row[plan.physical];
          } else if (Object.hasOwn(row, plan.seg0)) {
            const nested = row[plan.seg0];
            if (nested !== null && typeof nested === 'object' && Object.hasOwn(nested, plan.seg1)) {
              raw = (nested as Record<string, unknown>)[plan.seg1];
            }
          }
          const converted = plan.convert(raw);
          canonical[plan.logical] = converted;
          if (trackInvalidFields && converted === undefined && raw !== undefined && raw !== null) {
            markInvalidNormalizedField(canonical, plan.logical);
          }
        }
      }
    }

    for (let f = 0; f < deepLen; f++) {
      const plan = deepFields[f];
      const raw = plan.read(row);
      const converted = plan.convert(raw);
      canonical[plan.logical] = converted;
      if (trackInvalidFields && converted === undefined && raw !== undefined && raw !== null) {
        markInvalidNormalizedField(canonical, plan.logical);
      }
    }
    output[i] = canonical;
  }

  return output;
};

/** 判断原始数据值是否缺失；缺失与非法值在诊断中分别计数 */
const isMissingRaw = (raw: unknown): boolean => raw === undefined || raw === null;

/**
 * 抽样检查绑定数据，确保每个字段在样本内至少有一个可转换的有效值
 * @description 面向原始数据行；当某字段在样本内全为缺失或非法值时立即报错并给出计数，避免下游静默产出空结果
 * @param rows 原始数据行数组；为空时直接跳过校验
 * @param fieldTypeMap 需要检查的逻辑字段及目标类型映射
 * @param sampleRows 最多抽样检查的前置行数
 * @throws {RetikzDataError} 某个字段在抽样范围内不存在任何有效值
 */
export const assertBoundData = (
  rows: Array<DataRecord>,
  fieldTypeMap: FieldMeasurementTypeMap,
  sampleRows: number,
): void => {
  const limit = Math.min(rows.length, sampleRows);
  if (limit === 0) return;

  for (const [logical, type] of fieldTypeMap) {
    let valid = false;
    let invalidCount = 0;
    let missingCount = 0;

    for (let index = 0; index < limit; index++) {
      const raw = readFieldPath(rows[index], logical);
      if (isCoercedValid(coerceValue(raw, type), type)) {
        valid = true;
        break;
      }

      if (isMissingRaw(raw)) missingCount += 1;
      else invalidCount += 1;
    }

    if (!valid) {
      throw new RetikzDataError(
        `data: field "${logical}" has no valid values in the sampled data: ${invalidCount}/${limit} invalid, ${missingCount}/${limit} missing (check fieldMap / dataset)`,
      );
    }
  }
};

/**
 * 全量校验归一化后的数据行，发现任意缺失或非法字段值时立即报错
 * @param normalized 已归一化的数据行数组
 * @param fieldTypeMap 需要检查的逻辑字段及测量类型映射
 * @throws {RetikzDataError} 任意行中存在不符合目标测量类型的字段值或缺失值
 */
export const assertAllValuesValid = (normalized: Array<DataRecord>, fieldTypeMap: FieldMeasurementTypeMap): void => {
  const rowCount = normalized.length;
  for (const [logical, type] of fieldTypeMap) {
    if (type === FieldMeasurementType.Categorical) {
      for (let index = 0; index < rowCount; index++) {
        const value = normalized[index][logical];
        if (value !== undefined && value !== null) continue;
        throw new RetikzDataError(`data: field "${logical}" has missing or invalid at row ${index} (invalid:'error')`);
      }
      continue;
    }
    // ⚡按列拆分连续/时间类型循环，热路径直判 typeof + Number.isFinite，免分支与跨模块调用
    for (let index = 0; index < rowCount; index++) {
      const value = normalized[index][logical];
      if (typeof value === 'number' && Number.isFinite(value)) continue;
      const shown =
        value === undefined || value === null || (typeof value === 'number' && Number.isNaN(value))
          ? 'missing or invalid'
          : `invalid value ${JSON.stringify(value)}`;
      throw new RetikzDataError(`data: field "${logical}" has ${shown} at row ${index} (invalid:'error')`);
    }
  }
};
