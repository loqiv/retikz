import type { ValueOf } from '@retikz/foundation';

/**
 * 内置数据变换类型标识
 * @description 作为数据变换声明的判别字段，由 Schema、定义注册表与诊断消息共用
 */
export const BuiltinDataTransform = {
  /** 按指定字段对数据行排序 */
  Sort: 'sort',
  /** 按分组字段归并数据行并计算统计指标，每组输出一行 */
  Summarize: 'summarize',
  /** 按行选择器在各组中筛选代表行，保留原始行字段与来源标记 */
  Select: 'select',
  /** 按组计算统计指标或选择器标记，并将结果回填至对应原始行 */
  Annotate: 'annotate',
  /** 按分组与系列累加数值，派生堆叠起止区间 `[y0, y1]` */
  Stack: 'stack',
  /** 将连续数值字段划分为若干区间箱，每箱输出区间边界与箱内统计值 */
  Bin: 'bin',
  /** 按组总和对数值字段做比例或百分比归一化 */
  Normalize: 'normalize',
  /** 基于单行源字段派生起止区间 `[start, end]` */
  DeriveInterval: 'derive-interval',
  /** 从数据行中按组配对并生成源-目标关系行 */
  Relate: 'relate',
  /** 基于可序列化随机种子为坐标字段添加确定性抖动偏移 */
  Jitter: 'jitter',
  /** 对连续样本执行一维核密度估计并输出密度采样行 */
  Density: 'density',
  /** 对连续二维样本执行回归平滑或趋势拟合并输出预测采样行 */
  Smooth: 'smooth',
} as const;

/** 内置数据变换类型取值 */
export type BuiltinDataTransform = ValueOf<typeof BuiltinDataTransform>;
