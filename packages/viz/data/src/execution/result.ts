import type { DataRecord } from '../_shared';
import { RetikzDataError } from '../error';
import type { FieldModel, DataView, IRDataModel } from '../model';
import { createDataView, prepareFieldReader } from '../model';
import { copyRowWithoutSourceIndices, readSourceIndex, readSourceIndices } from '../provenance';
import type { DataTransformResolution } from '../transform';
import type { DataInputBinding, DataTransformResult, InputDataTransformStage } from './contract';

/** 比较两个字段的分类顺序声明是否等价，避免热路径 `JSON.stringify` */
const isFieldOrderEqual = (left: FieldModel[number]['order'], right: FieldModel[number]['order']): boolean => {
  if (left === right) return true;
  if (!Array.isArray(left) || !Array.isArray(right) || left.length !== right.length) return false;
  return left.every((value, index) => value === right[index]);
};

/**
 * 按字段名校验输出模型，允许字段重排及补足未定的测量类型
 * @description 字段集合、已确定的测量类型及分类顺序必须匹配，不重复解析原始值
 * @param expected 语义计划推导出的预期字段模型
 * @param actual 计算结果返回的实际字段模型
 * @throws {RetikzDataError} 字段数量不一致、存在重复字段，或字段类型与分类顺序不匹配
 */
export const assertDataTransformModel = (expected: FieldModel, actual: FieldModel): void => {
  const fieldsByName = new Map(actual.map(field => [field.name, field]));
  if (fieldsByName.size !== actual.length || actual.length !== expected.length)
    throw new RetikzDataError('data: result field model does not match the expected output');

  for (const field of expected) {
    const found = fieldsByName.get(field.name);
    if (
      found === undefined ||
      (field.type !== undefined && found.type !== field.type) ||
      !isFieldOrderEqual(found.order, field.order)
    ) {
      throw new RetikzDataError(`data: result model does not match field "${field.name}"`);
    }
  }
};

/** 按模型字段顺序精确定位首个不合法字段并抛出错误（仅在行主序校验发现异常的冷路径调用） */
const throwFirstInvalidField = (rows: ReadonlyArray<DataRecord>, model: FieldModel): never => {
  for (const field of model) {
    if (field.type === undefined) continue;
    const isCategorical = field.type === 'categorical';
    const read = prepareFieldReader(field.name);
    for (const row of rows) {
      const value = read(row);
      if (value === undefined) continue;
      if (typeof value === 'number') {
        if (Number.isFinite(value) || Number.isNaN(value)) continue;
      } else if (isCategorical && typeof value === 'string') {
        continue;
      }
      throw new RetikzDataError(`data: result value does not match field "${field.name}"`);
    }
  }
  throw new RetikzDataError('data: result value does not match field model');
};

/**
 * ⚡校验变换结果的字段模型与所有已确定类型字段的值域：
 * 平键字段采用行主序循环（每行仅做一次原型判定并命中 CPU 缓存），异常冷路径再按模型顺序精准报错。
 * @description 忽略 `undefined` 与 `NaN` 缺失值；分类字段须为字符串或有限数字，连续与时间字段须为有限数字
 * @param expected 预期输出字段模型
 * @param result 待校验的变换计算结果
 * @throws {RetikzDataError} 模型不匹配，或任意行的字段值不符合其声明的测量类型
 */
export const assertDataTransformResult = (expected: FieldModel, result: DataTransformResult): void => {
  assertDataTransformModel(expected, result.model);

  const rows = result.rows;
  const rowCount = rows.length;
  if (rowCount === 0) return;

  const flatContinuous: Array<string> = [];
  const flatCategorical: Array<string> = [];
  const dotted: Array<{ name: string; isCategorical: boolean; read: (row: DataRecord) => unknown }> = [];

  for (const field of result.model) {
    if (field.type === undefined) continue;
    const isCategorical = field.type === 'categorical';
    if (!field.name.includes('.')) {
      if (isCategorical) flatCategorical.push(field.name);
      else flatContinuous.push(field.name);
    } else {
      dotted.push({ name: field.name, isCategorical, read: prepareFieldReader(field.name) });
    }
  }

  const contLen = flatContinuous.length;
  const catLen = flatCategorical.length;

  if (contLen > 0 || catLen > 0) {
    for (let i = 0; i < rowCount; i++) {
      const row = rows[i];
      const proto = Object.getPrototypeOf(row);
      if (proto === Object.prototype || proto === null) {
        // ⚡将普通对象原型分支外提至行级，消除内层每格三元条件判断
        for (let c = 0; c < contLen; c++) {
          const name = flatContinuous[c];
          const value = row[name];
          if (value === undefined) continue;
          if (typeof value === 'number') {
            if (Number.isFinite(value) || Number.isNaN(value)) continue;
            if (!Object.hasOwn(row, name)) continue;
          } else if (!Object.hasOwn(row, name)) {
            continue;
          }
          throwFirstInvalidField(rows, result.model);
        }

        for (let c = 0; c < catLen; c++) {
          const name = flatCategorical[c];
          const value = row[name];
          if (value === undefined || typeof value === 'string') continue;
          if (typeof value === 'number') {
            if (Number.isFinite(value) || Number.isNaN(value)) continue;
            if (!Object.hasOwn(row, name)) continue;
          } else if (!Object.hasOwn(row, name)) {
            continue;
          }
          throwFirstInvalidField(rows, result.model);
        }
      } else {
        for (let c = 0; c < contLen; c++) {
          const name = flatContinuous[c];
          if (!Object.hasOwn(row, name)) continue;
          const value = row[name];
          if (value === undefined) continue;
          if (typeof value === 'number' && (Number.isFinite(value) || Number.isNaN(value))) continue;
          throwFirstInvalidField(rows, result.model);
        }

        for (let c = 0; c < catLen; c++) {
          const name = flatCategorical[c];
          if (!Object.hasOwn(row, name)) continue;
          const value = row[name];
          if (value === undefined || typeof value === 'string') continue;
          if (typeof value === 'number' && (Number.isFinite(value) || Number.isNaN(value))) continue;
          throwFirstInvalidField(rows, result.model);
        }
      }
    }
  }

  for (const { name, isCategorical, read } of dotted) {
    for (let i = 0; i < rowCount; i++) {
      const value = read(rows[i]);
      if (value === undefined) continue;
      if (typeof value === 'number') {
        if (Number.isFinite(value) || Number.isNaN(value)) continue;
      } else if (isCategorical && typeof value === 'string') {
        continue;
      }
      throw new RetikzDataError(`data: result value does not match field "${name}"`);
    }
  }
};

/**
 * 校验变换结果并构造 `DataView`；即使行数组为空仍保留完整字段模型与分类顺序
 * @param resolution 用于核对最终输出模型的语义计划
 * @param result 包含规范数据行与字段模型的计算结果
 * @returns 校验通过后构造的 `DataView`
 * @throws {RetikzDataError} 结果字段模型或值域与预期不符时抛出
 */
export const ingestDataTransformResult = (
  resolution: DataTransformResolution,
  result: DataTransformResult,
): DataView => {
  const expected = resolution.stages.at(-1)?.outputModel ?? resolution.inputModel;
  assertDataTransformResult(expected, result);
  return createDataView(result.rows, result.model);
};

/**
 * 接入 `result` 时校验模型和已定类型的行值，移除上游行来源标记。接入 `source` 时仅检查模型声明，物化或外部阶段返回结果后才校验行值
 * @template TSource 原生数据源句柄类型，关联数据绑定与执行器支持的源
 * @param binding 规范结果（`result`）或原生数据源（`source`）输入绑定
 * @param model `source` 必须声明完整字段集合，`result` 可省略。按名称匹配字段，允许重排和补足未定类型。两者均禁止声明 `format`
 * @returns 可直接传给 `describeDataTransformInput` / `executeDataTransforms` 的阶段输入
 * @throws {RetikzDataError} 模型含源 `format`、`source` 缺少显式模型，或 `result` 与模型/值域不符时抛出
 */
export const resolveCanonicalDataInput = <TSource>(
  binding: Exclude<DataInputBinding<TSource>, { kind: 'rows' }>,
  model?: IRDataModel,
): InputDataTransformStage<TSource> => {
  if (model?.some(field => field.format !== undefined))
    throw new RetikzDataError('data: canonical result/source bindings cannot use source formats');

  if (binding.kind === 'source') {
    if (model === undefined)
      throw new RetikzDataError('data: native source binding requires an explicit complete data.model');
    return { kind: 'source', source: binding.source, model };
  }

  if (model !== undefined) assertDataTransformModel(model, binding.result.model);
  assertDataTransformResult(binding.result.model, binding.result);

  // 新结果引用的局部来源只能指向该结果，不能沿用上游的 Symbol 下标
  const rows = binding.result.rows.map(copyRowWithoutSourceIndices);
  return {
    kind: 'result',
    result: {
      rows,
      model: binding.result.model,
      ...(binding.result.lineage === undefined ? {} : { lineage: binding.result.lineage }),
    },
  };
};

/** 检查取消信号是否已触发，`signal.aborted` 为 `true` 时立即抛出取消错误 */
export const assertDataExecutionActive = (signal?: AbortSignal): void => {
  if (signal?.aborted) throw new RetikzDataError('data: execution cancelled', { cause: signal.reason });
};

/** 检查实际输入是否为计算结果且任意行携带 `SOURCE_INDEX` 或 `SOURCE_INDICES` 来源标记 */
export const hasDataProvenance = <TSource>(input: InputDataTransformStage<TSource>): boolean =>
  input.kind === 'result' &&
  input.result.rows.some(row => readSourceIndex(row) !== undefined || readSourceIndices(row) !== undefined);
