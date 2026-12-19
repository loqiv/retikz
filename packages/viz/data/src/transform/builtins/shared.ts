import type { DataRecord } from '../../_shared';
import { readFieldPath } from '../../model';
import { readSourceIndicesOf, SOURCE_INDICES, withGroupProvenance } from '../../provenance';
import type { DataTransformContext } from '../contract';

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
