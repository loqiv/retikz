import { NonBlankStringSchema } from '@retikz/foundation';
import type { NumericRange } from '@retikz/math';
import type { RefinementCtx } from 'zod';
import { array } from 'zod';

import type { DataRecord } from '../_shared';
import { RetikzDataError } from '../error';
import { prepareFieldReader } from '../model';
import type { IRDataReducerMetrics, IRDataReducerOperation } from '../operators/reducer';
import { reducerOutputFieldsOf } from '../operators/reducer';
import { readSourceIndicesOf, SOURCE_INDICES, withGroupProvenance } from '../provenance';
import type { DataTransformContext, DataTransformSemanticContext } from './contract';
import { plannedReducerOutputs } from './operators';

/** 分组字段列表 */
export const GroupBySchema = array(NonBlankStringSchema)
  .optional()
  .describe(
    'Fields defining independent groups, in hierarchy order. Groups retain first-seen order at each level; absent or empty runs once over all rows.',
  );

/** 按指标声明顺序报告输出字段与分组字段的冲突 */
export const refineMetricGroupFields = (
  metrics: IRDataReducerMetrics,
  groupFields: ReadonlySet<string>,
  ctx: RefinementCtx,
): void => {
  metrics.forEach((metric, metricIndex) => {
    for (const { field, path } of reducerOutputFieldsOf(metric)) {
      if (!groupFields.has(field)) continue;

      ctx.addIssue({
        code: 'custom',
        path: ['metrics', metricIndex, ...path],
        message: `reducer output field "${field}" must not collide with a groupBy field`,
      });
    }
  });
};

/** 密度与回归采样共享区间顺序、输出重名与分组字段冲突规则 */
export const refineSampleOutputs = (
  operation: { extent?: NumericRange; groupBy?: Array<string>; xAs: string } & (
    | { densityAs: string }
    | { yAs: string }
  ),
  ctx: RefinementCtx,
): void => {
  const density = 'densityAs' in operation;
  const name = density ? 'density' : 'smooth';
  const key = density ? 'densityAs' : 'yAs';
  const output = density ? operation.densityAs : operation.yAs;
  if (operation.extent !== undefined && operation.extent[0] >= operation.extent[1]) {
    ctx.addIssue({
      code: 'custom',
      path: ['extent'],
      message: `${name} extent lower bound must be less than upper bound`,
    });
  }
  if (operation.xAs === output) {
    ctx.addIssue({ code: 'custom', path: [key], message: `${name} output fields xAs and ${key} must be different` });
  }
  operation.groupBy?.forEach((field, index) => {
    if (field === operation.xAs || field === output) {
      ctx.addIssue({
        code: 'custom',
        path: ['groupBy', index],
        message: `${name} output field must not overwrite groupBy field "${field}"`,
      });
    }
  });
};

/** 单次分组的结果单元，包含保持原输入顺序的成员行与回写到输出行的分组键值 */
type TransformRowGroup = {
  /** 该分组包含的原始行，保持输入顺序 */
  rows: Array<DataRecord>;
  /** 分组字段名到对应值的映射，供汇总、分箱等变换写回输出行 */
  values: DataRecord;
};

/** 将 `undefined`、`null` 与非有限数值归入同一缺失分组的哨兵符号 */
const MISSING_GROUP_KEY = Symbol('missing-group-key');

/** 在一次变换内共享分组键。对象按序列化结果映射到独立标记，避免与同内容的字符串合组。 */
export const createGroupKeyResolver = (): ((value: unknown) => unknown) => {
  let objects: Map<string, symbol> | undefined;
  return value => {
    if (value === undefined || value === null || (typeof value === 'number' && !Number.isFinite(value)))
      return MISSING_GROUP_KEY;
    if (typeof value !== 'object') return value;
    objects ??= new Map();
    const serialized = JSON.stringify(value);
    let key = objects.get(serialized);
    if (key === undefined) {
      key = Symbol();
      objects.set(serialized, key);
    }
    return key;
  };
};

/** ⚡按字段列表逐层分组：外层预编译字段 reader，避免逐行路径解析与跨模块 getter 开销 */
export const groupRowsByFields = (
  rows: Array<DataRecord>,
  fields: ReadonlyArray<string> = [],
): Array<TransformRowGroup> => {
  if (fields.length === 0) return [{ rows, values: {} }];

  const readers = fields.map(prepareFieldReader);
  const groupKey = createGroupKeyResolver();
  const groups: Array<TransformRowGroup> = [];

  // 按当前字段拆分父组，并按首次出现顺序递归展开下一层
  const appendGroups = (members: Array<DataRecord>, fieldIndex: number): void => {
    if (fieldIndex === fields.length) {
      const row = members[0];
      const values: DataRecord = {};

      for (let i = 0; i < fields.length; i++) values[fields[i]] = readers[i](row);
      groups.push({ rows: members, values });
      return;
    }

    const partitions = new Map<unknown, Array<DataRecord>>();
    const read = readers[fieldIndex];
    for (const row of members) {
      const key = groupKey(read(row));
      const partition = partitions.get(key);
      if (partition === undefined) partitions.set(key, [row]);
      else partition.push(row);
    }

    for (const partition of partitions.values()) appendGroups(partition, fieldIndex + 1);
  };

  appendGroups(rows, 0);
  return groups;
};

/** 在闭区间内生成包含两端点的等距采样位置 */
export const linearSamplesOf = (extent: NumericRange, sampleCount: number): Array<number> => {
  if (sampleCount === 2) return [extent[0], extent[1]];

  const step = (extent[1] - extent[0]) / (sampleCount - 1);

  return Array.from({ length: sampleCount }, (_, index) =>
    index === sampleCount - 1 ? extent[1] : extent[0] + step * index,
  );
};

/** 仅内置组来源可预收集索引，自定义回调可按采样点决定来源。 */
export const prepareSampleProvenance = (
  members: Array<DataRecord>,
  groupProvenance: DataTransformContext['groupProvenance'],
): ((row: DataRecord) => DataRecord) => {
  if (groupProvenance === withGroupProvenance) {
    const indices = readSourceIndicesOf(members);
    return indices.length === 0 ? row => row : row => ({ ...row, [SOURCE_INDICES]: [...indices] });
  }

  return row => groupProvenance(row, members);
};

/** 统计归约动态输出字段的冲突校验约束 */
type ReducerOutputConstraints = {
  /** 不得被归约输出覆盖的既有字段集合 */
  reservedFields?: ReadonlySet<string>;
  /** 报错信息中用于描述既有字段来源的文案 */
  reservedLabel?: string;
};

/** 在执行归约前校验所有指标声明的输出字段，禁止与保留字段重名或彼此重复 */
export const assertReducerMetrics = (
  metrics: ReadonlyArray<IRDataReducerOperation>,
  context: Pick<DataTransformSemanticContext, 'registries'>,
  constraints: ReducerOutputConstraints,
): void => {
  const seen = new Set<string>();

  for (const metric of metrics) {
    for (const { field } of plannedReducerOutputs(metric, context)) {
      if (constraints.reservedFields?.has(field) === true) {
        throw new RetikzDataError(
          `data: reducer output field "${field}" must not collide with ${constraints.reservedLabel ?? 'a reserved output field'}`,
        );
      }

      if (seen.has(field)) throw new RetikzDataError(`data: duplicate reducer output field "${field}"`);

      seen.add(field);
    }
  }
};
