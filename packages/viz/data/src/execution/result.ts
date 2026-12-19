import { isFiniteNumber } from '@retikz/math';

import { RetikzDataError } from '../error';
import type { FieldModel, DataTransformResult, DataView, IRDataModel } from '../model';
import { createDataView, prepareFieldReader } from '../model';
import { copyRowWithoutSourceIndices, readSourceIndex, readSourceIndices } from '../provenance';
import type { DataTransformResolution } from '../transform';
import type { DataInputBinding, InputDataTransformStage } from './contract';

/** 比较两个字段的分类顺序声明是否等价，避免热路径 `JSON.stringify` */
const isFieldOrderEqual = (left: FieldModel[number]['order'], right: FieldModel[number]['order']): boolean => {
  if (left === right) return true;
  if (!Array.isArray(left) || !Array.isArray(right) || left.length !== right.length) return false;
  return left.every((value, index) => value === right[index]);
};

/**
 * 校验实际输出字段模型是否与预期模型完全一致
 * @description 核对字段集合、已确定的测量类型及分类顺序，不重复执行原始值解析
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

/**
 * 校验变换结果的字段模型与所有已确定类型字段的值域
 * @description 忽略 `undefined` 与 `NaN` 缺失值；分类字段须为字符串或有限数字，连续与时间字段须为有限数字
 * @param expected 预期输出字段模型
 * @param result 待校验的变换计算结果
 * @throws {RetikzDataError} 模型不匹配，或任意行的字段值不符合其声明的测量类型
 */
export const assertDataTransformResult = (expected: FieldModel, result: DataTransformResult): void => {
  assertDataTransformModel(expected, result.model);

  for (const field of result.model) {
    if (field.type === undefined) continue;

    const read = prepareFieldReader(field.name);
    for (const row of result.rows) {
      const value = read(row);
      if (value === undefined || (typeof value === 'number' && Number.isNaN(value))) continue;

      const valid = isFiniteNumber(value) || (field.type === 'categorical' && typeof value === 'string');
      if (!valid) throw new RetikzDataError(`data: result value does not match field "${field.name}"`);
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
 * 将规范结果或原生数据源绑定解析为变换阶段输入，统一校验模型约束、值域并清除上游行来源标记
 * @template TSource 原生数据源句柄类型，关联数据绑定与执行器支持的源
 * @param binding 规范结果（`result`）或原生数据源（`source`）输入绑定
 * @param model 可选声明数据模型；`source` 绑定必须提供完整模型，两者均禁止声明字段 `format`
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
