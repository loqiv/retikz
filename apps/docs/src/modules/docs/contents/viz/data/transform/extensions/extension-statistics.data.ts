import {
  applyTransforms,
  DEFAULT_TRANSFORM_CONTEXT,
  defineRowSelector,
  defineRowSelectorImplementation,
  defineStatisticsReducer,
  defineStatisticsReducerImplementation,
  FieldMeasurementType,
  resolveRowSelectorRegistry,
  resolveStatisticsReducerRegistry,
} from '@retikz/data';
import type { DataRecord } from '@retikz/data';
import { z } from 'zod';

/** 自定义算子示例的可写控件状态 */
export type ExtensionStatisticsValues = { operator: string };

/** 自定义算子演示的分组分数数据 */
export const scoreRows: Array<DataRecord> = [
  { group: 'A', score: 62 },
  { group: 'A', score: 74 },
  { group: 'A', score: 91 },
  { group: 'B', score: 58 },
  { group: 'B', score: 77 },
  { group: 'B', score: 86 },
  { group: 'C', score: 69 },
  { group: 'C', score: 81 },
  { group: 'C', score: 95 },
];

/** 取一组有限数值的中点（自定义归约器定义） */
export const midpoint = defineStatisticsReducer({
  kind: 'midpoint',
  schema: z.strictObject({
    kind: z.literal('midpoint'),
    field: z.string().min(1),
    as: z.string().min(1),
  }),
  inputFields: operation => [operation.field],
  outputs: operation => [{ field: operation.as, type: FieldMeasurementType.Continuous }],
});

/** midpoint 归约器的本地计算实现 */
export const midpointImplementation = defineStatisticsReducerImplementation({
  definition: midpoint,
  reduce: (rows, operation) => {
    const values = rows.map(row => Number(row[operation.field])).filter(Number.isFinite);
    if (values.length === 0) return { [operation.as]: undefined };
    return { [operation.as]: (Math.min(...values) + Math.max(...values)) / 2 };
  },
});

/** 选择一组数据中最接近均值的原始行（自定义选择器定义） */
export const closestToMean = defineRowSelector({
  kind: 'closest-to-mean',
  schema: z.strictObject({
    kind: z.literal('closest-to-mean'),
    field: z.string().min(1),
  }),
  inputFields: operation => [operation.field],
});

/** closest-to-mean 选择器的本地计算实现 */
export const closestToMeanImplementation = defineRowSelectorImplementation({
  definition: closestToMean,
  select: (rows, operation) => {
    const candidates = rows
      .map(row => ({ row, value: Number(row[operation.field]) }))
      .filter(candidate => Number.isFinite(candidate.value));
    if (candidates.length === 0) return [];

    const mean = candidates.reduce((sum, candidate) => sum + candidate.value, 0) / candidates.length;
    const selected = candidates.reduce((best, candidate) =>
      Math.abs(candidate.value - mean) < Math.abs(best.value - mean) ? candidate : best,
    );

    return [{ row: selected.row }];
  },
});

/** 构造使用自定义 midpoint 归约器的 summarize 声明 */
export const midpointSummaryOperationOf = () =>
  ({
    kind: 'summarize',
    params: {
      groupBy: ['group'],
      metrics: [{ kind: 'midpoint', field: 'score', as: 'midpoint' }],
    },
  }) as const;

/** 构造使用自定义 closest-to-mean 选择器的 select 声明 */
export const closestToMeanSelectOperationOf = () =>
  ({
    kind: 'select',
    params: {
      groupBy: ['group'],
      selector: { kind: 'closest-to-mean', field: 'score' },
    },
  }) as const;

const reducerContext = {
  ...DEFAULT_TRANSFORM_CONTEXT,
  statisticsReducerRegistry: resolveStatisticsReducerRegistry([midpoint]),
};

const selectorContext = {
  ...DEFAULT_TRANSFORM_CONTEXT,
  rowSelectorRegistry: resolveRowSelectorRegistry([closestToMean]),
};

/** 执行自定义归约器或选择器，返回实际结果行 */
export const extensionStatisticsResultOf = (values: ExtensionStatisticsValues): Array<DataRecord> => {
  if (values.operator === 'selector') {
    return applyTransforms(scoreRows, [closestToMeanSelectOperationOf()], {
      context: selectorContext,
      rowSelectorImplementations: [closestToMeanImplementation],
    }).rows;
  }

  return applyTransforms(scoreRows, [midpointSummaryOperationOf()], {
    context: reducerContext,
    statisticsReducerImplementations: [midpointImplementation],
  }).rows;
};
