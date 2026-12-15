import { resolveFieldPath } from '../model';
import { readSourceIndicesOf, SOURCE_INDICES, withGroupProvenance } from '../provenance';
import type { DataRecord } from '../shared';
import type { TransformContext } from './contract';

/** transform 分组结果，保留成员行和回写到输出行的分组字段值 */
type TransformRowGroup = {
  /** 该分组包含的原始行，保持输入顺序 */
  rows: Array<DataRecord>;
  /** groupBy 字段名到分组值的映射，会写回 summarize 输出行 */
  values: DataRecord;
};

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

      for (const field of fields) values[field] = resolveFieldPath(row, field);
      groups.push({ rows: members, values });
      return;
    }

    const primitivePartitions = new Map<unknown, Array<DataRecord>>();
    let objectPartitions: Map<string, Array<DataRecord>> | undefined;
    const partitionList: Array<Array<DataRecord>> = [];
    const field = fields[fieldIndex];

    for (const row of members) {
      const raw = resolveFieldPath(row, field);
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

/** 为同一分组的采样点复用一次内置来源索引收集，并为每个点保留独立索引数组 */
export const prepareSampleProvenance = (
  members: Array<DataRecord>,
  context: TransformContext,
): ((row: DataRecord) => DataRecord) => {
  if (context.groupProvenance !== withGroupProvenance) return row => context.groupProvenance(row, members);
  const indices = readSourceIndicesOf(members);
  return indices.length === 0 ? row => row : row => ({ ...row, [SOURCE_INDICES]: [...indices] });
};
