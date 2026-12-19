import type { DataComputation, DataRecord } from '../../_shared';
import { computeDataValue, runDataComputation } from '../../_shared';
import { readFieldPath } from '../../model';
import type { DataTransformContext } from '../contract';
import type { GroupComputation } from '../shared';
import { groupRowsByFields, synchronousGroupComputation } from '../shared';
import type { IRDataRelateTransform } from './schema';

/** 将字段后缀首字母大写，用于拼接 `sourceX` / `targetX` 形式的端点输出字段名 */
const capitalize = (value: string): string => `${value.charAt(0).toUpperCase()}${value.slice(1)}`;

/** 拼接 `relate` 变换的端点输出字段名（如 `('source', 'x')` 生成 `'sourceX'`） */
export const relationEndpointOutputField = (prefix: 'source' | 'target', suffix: string): string =>
  `${prefix}${capitalize(suffix)}`;

/** 按端点映射表从选中的源行或目标行提取字段，并加上 `source` / `target` 前缀 */
const endpointFieldsOf = (
  prefix: 'source' | 'target',
  projection: IRDataRelateTransform['params']['source'],
  row: DataRecord,
): DataRecord => {
  const out: DataRecord = {};

  for (const [suffix, sourceField] of Object.entries(projection.fields)) {
    out[relationEndpointOutputField(prefix, suffix)] = readFieldPath(row, sourceField);
  }

  return out;
};

/** 计算源行与目标行之间的配对差值，并按需生成带前缀的差值文本标签 */
const pairMeasureFieldsOf = (operation: IRDataRelateTransform, source: DataRecord, target: DataRecord): DataRecord => {
  const out: DataRecord = {};

  for (const measure of operation.params.measures ?? []) {
    const sourceValue = Number(readFieldPath(source, measure.field));
    const targetValue = Number(readFieldPath(target, measure.field));
    const delta = targetValue - sourceValue;
    out[measure.as] = delta;
    if (measure.labelAs !== undefined) {
      const prefix = measure.labelPrefix !== undefined && delta >= 0 ? measure.labelPrefix : '';
      out[measure.labelAs] = `${prefix}${delta}`;
    }
  }

  return out;
};

/** 同步与异步共用的 `relate` 生成器：按组选出源行与目标行，映射端点字段并派生配对差值 */
export function* computeRelate(
  rows: Array<DataRecord>,
  operation: IRDataRelateTransform,
  context: DataTransformContext,
  computation: GroupComputation,
): DataComputation<Array<DataRecord>> {
  const output: Array<DataRecord> = [];

  for (const group of groupRowsByFields(rows, operation.params.groupBy)) {
    const sources = yield* computeDataValue(() => computation.select(group.rows, operation.params.source.selector));
    const targets = yield* computeDataValue(() => computation.select(group.rows, operation.params.target.selector));
    if (sources.length === 0 || targets.length === 0) continue;

    const source = sources[0].row;
    const target = targets[0].row;
    output.push(
      context.groupProvenance(
        {
          ...group.values,
          ...endpointFieldsOf('source', operation.params.source, source),
          ...endpointFieldsOf('target', operation.params.target, target),
          ...pairMeasureFieldsOf(operation, source, target),
        },
        [source, target],
      ),
    );
  }

  return output;
}

/** 同步选取每组的首个源、目标结果，生成带端点字段、差值及来源的关系行 */
export const applyRelate = (
  rows: Array<DataRecord>,
  operation: IRDataRelateTransform,
  context: DataTransformContext,
): Array<DataRecord> =>
  runDataComputation(computeRelate(rows, operation, context, synchronousGroupComputation(context)));
