import type { Awaitable } from '@retikz/foundation';
import { NonBlankStringSchema } from '@retikz/foundation';
import type { RefinementCtx } from 'zod';
import { array } from 'zod';

import type { DataRecord } from '../_shared';
import { RetikzDataError } from '../error';
import { readFieldPath } from '../model';
import type { IRDataReducerMetrics, IRDataReducerOperation } from '../operators/reducer';
import { reducerOutputFieldsOf, resolveReducerComputation } from '../operators/reducer';
import type { IRDataSelectorOperation, RowSelection } from '../operators/selector';
import { resolveSelectorComputation } from '../operators/selector';
import { readSourceIndicesOf, SOURCE_INDICES, withGroupProvenance } from '../provenance';
import type { DataTransformContext, DataTransformSemanticContext } from './contract';
import { plannedReducerOutputs } from './operators';

/** 校验分组字段列表，按字段顺序逐层分组，每层保留首次出现顺序；省略或空列表表示所有行属于同一组 */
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
  operation: { extent?: [number, number]; groupBy?: Array<string>; xAs: string } & (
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

/** 按字段列表逐层分组，每层保留父组内键值首次出现顺序，组内成员保持输入顺序 */
export const groupRowsByFields = (
  rows: Array<DataRecord>,
  fields: ReadonlyArray<string> = [],
): Array<TransformRowGroup> => {
  if (fields.length === 0) return [{ rows, values: {} }];

  const groups: Array<TransformRowGroup> = [];

  // 按当前字段拆分父组，并按首次出现顺序递归展开下一层
  const appendGroups = (members: Array<DataRecord>, fieldIndex: number): void => {
    if (fieldIndex === fields.length) {
      const row = members[0];
      const values: DataRecord = {};

      for (const field of fields) values[field] = readFieldPath(row, field);
      groups.push({ rows: members, values });
      return;
    }

    const primitivePartitions = new Map<unknown, Array<DataRecord>>();
    let objectPartitions: Map<string, Array<DataRecord>> | undefined;
    const partitionList: Array<Array<DataRecord>> = [];
    const field = fields[fieldIndex];

    for (const row of members) {
      const raw = readFieldPath(row, field);
      if (raw !== null && typeof raw === 'object') {
        objectPartitions ??= new Map();
        const objectKey = JSON.stringify(raw);
        let partition = objectPartitions.get(objectKey);
        if (partition === undefined) {
          partition = [row];
          objectPartitions.set(objectKey, partition);
          partitionList.push(partition);
        } else {
          partition.push(row);
        }
        continue;
      }

      const key =
        raw === undefined || raw === null || (typeof raw === 'number' && !Number.isFinite(raw))
          ? MISSING_GROUP_KEY
          : raw;
      let partition = primitivePartitions.get(key);
      if (partition === undefined) {
        partition = [row];
        primitivePartitions.set(key, partition);
        partitionList.push(partition);
      } else {
        partition.push(row);
      }
    }

    for (const partition of partitionList) appendGroups(partition, fieldIndex + 1);
  };

  appendGroups(rows, 0);
  return groups;
};

/** 在闭区间内生成包含两端点的等距采样位置 */
export const linearSamplesOf = (extent: readonly [number, number], sampleCount: number): Array<number> => {
  if (sampleCount === 2) return [extent[0], extent[1]];

  const step = (extent[1] - extent[0]) / (sampleCount - 1);

  return Array.from({ length: sampleCount }, (_, index) =>
    index === sampleCount - 1 ? extent[1] : extent[0] + step * index,
  );
};

/** 为同一分组的采样输出行预收集一次组级来源索引，避免每个采样点重复扫描原成员行，并在挂载时拷贝数组防止共享修改 */
export const prepareSampleProvenance = (
  members: Array<DataRecord>,
  context: DataTransformContext,
): ((row: DataRecord) => DataRecord) => {
  if (context.groupProvenance !== withGroupProvenance) return row => context.groupProvenance(row, members);
  const indices = readSourceIndicesOf(members);
  return indices.length === 0 ? row => row : row => ({ ...row, [SOURCE_INDICES]: [...indices] });
};

/** 分组变换共用的算子调度接口，解耦算法编排与底层同步/异步实现 */
export type GroupComputation = Readonly<{
  /** 对当前分组执行统计归约，允许同步或异步结果 */
  reduce: (rows: Array<DataRecord>, operation: IRDataReducerOperation) => Awaitable<DataRecord>;
  /** 对当前分组执行行选择，允许同步或异步结果 */
  select: (rows: Array<DataRecord>, operation: IRDataSelectorOperation) => Awaitable<Array<RowSelection>>;
}>;

/** 为单次同步分组变换构建带缓存的算子调度器，同一 `operation` 对象只解析一次 */
export const synchronousGroupComputation = (context: DataTransformContext): GroupComputation => {
  const reducers = new Map<IRDataReducerOperation, ReturnType<typeof resolveReducerComputation>>();
  const selectors = new Map<IRDataSelectorOperation, ReturnType<typeof resolveSelectorComputation>>();
  return {
    reduce: (rows, operation) => {
      let reduce = reducers.get(operation);
      if (reduce === undefined) {
        reduce = resolveReducerComputation(operation, context);
        reducers.set(operation, reduce);
      }
      return reduce(rows);
    },
    select: (rows, operation) => {
      let select = selectors.get(operation);
      if (select === undefined) {
        select = resolveSelectorComputation(operation, context);
        selectors.set(operation, select);
      }
      return select(rows);
    },
  };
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
