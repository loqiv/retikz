import type { DataRecord } from '@retikz/data';

/** 下沉、位置调整与域留白共同消费的实例来源 */
export type InputMarkInstance =
  | {
      /** 实例来源种类：独立无数据实例 */
      kind: 'single';
    }
  | {
      /** 实例来源种类：逐行数据实例集合 */
      kind: 'rows';
      /** 变换后的有效数据行列表 */
      rows: Array<DataRecord>;
    };

/** 单个几何目标的真实实例身份，独立实例没有数据行 */
export type MarkInstance =
  | {
      /** 实例种类：独立无数据实例 */
      kind: 'single';
    }
  | {
      /** 实例种类：数据行实例 */
      kind: 'row';
      /** 当前实例对应的数据行 */
      row: DataRecord;
      /** 变换后的数据行索引 */
      transformedIndex: number;
    };

/** 将图元实例来源展开为稳定有序的实例列表；空行集返回空数组 */
export const markInstances = (input: InputMarkInstance): Array<MarkInstance> =>
  input.kind === 'single'
    ? [{ kind: 'single' }]
    : input.rows.map((row, transformedIndex) => ({ kind: 'row', row, transformedIndex }));

/** 取得图元声明内稳定的实例键；独立实例返回 `'single'`，行实例返回变换后行索引字符串 */
export const markInstanceKey = (instance: MarkInstance): string =>
  instance.kind === 'single' ? 'single' : String(instance.transformedIndex);

/** 区间图元摆放上下文；每个区间图元构造一次并逐行复用，提供分类带宽与子带划分信息 */
export type IntervalContext = {
  /** 按坐标角色保存的分类带宽与子带划分上下文 */
  byRole: Partial<
    Record<
      string,
      {
        /** 当前角色的类别带宽 */
        bandwidth: number;
        /** 分组子带字段；配置 `group` 分组时存在，否则使用整条带宽 */
        group?: string;
        /** 分组取值到子带序号的映射，按数据首次出现顺序排列 */
        seriesRank: Map<string | number, number>;
        /** 单个子带宽度；无分组时等于 `bandwidth` */
        subWidth: number;
      }
    >
  >;
};
