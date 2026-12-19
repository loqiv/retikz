import { FieldMeasurementType } from '../../model';
import { defineDataTransform, defineDataTransformImplementation } from '../contract';
import {
  DEFAULT_DERIVE_END_FIELD,
  DEFAULT_DERIVE_START_FIELD,
  DEFAULT_END_FIELD,
  DEFAULT_JITTER_X_FIELD,
  DEFAULT_JITTER_Y_FIELD,
  DEFAULT_START_FIELD,
  applyDeriveInterval,
  applyJitter,
  applyNormalize,
  applyStack,
} from './apply';
import {
  DeriveIntervalParamsSchema,
  JitterAxis,
  JitterParamsSchema,
  NormalizeParamsSchema,
  StackParamsSchema,
} from './schema';

/** `stack` 变换语义定义：在当前模型上追加堆叠起止区间字段（默认 `y0`、`y1`） */
export const stackTransformDefinition = defineDataTransform({
  kind: 'stack',
  paramsSchema: StackParamsSchema,
  inputFields: operation => [
    operation.params.y,
    ...(operation.params.x !== undefined ? [operation.params.x] : []),
    ...(operation.params.groupBy !== undefined ? [operation.params.groupBy] : []),
  ],
  outputModel: operation => ({
    kind: 'preserve',
    outputs: [
      { field: operation.params.startField ?? DEFAULT_START_FIELD, type: FieldMeasurementType.Continuous },
      { field: operation.params.endField ?? DEFAULT_END_FIELD, type: FieldMeasurementType.Continuous },
    ],
  }),
});

/** `stack` 变换内置实现：按分组与系列顺序累加数值，派生每行堆叠区间 */
export const stackTransformImplementation = defineDataTransformImplementation({
  definition: stackTransformDefinition,
  apply: (rows, operation) => applyStack(rows, operation),
});

/** `normalize` 变换语义定义：保留原模型并输出组内归一化后的连续数值字段 */
export const normalizeTransformDefinition = defineDataTransform({
  kind: 'normalize',
  paramsSchema: NormalizeParamsSchema,
  inputFields: operation => [operation.params.field, ...(operation.params.groupBy ?? [])],
  outputModel: operation => ({
    kind: 'preserve',
    outputs: [{ field: operation.params.as ?? operation.params.field, type: FieldMeasurementType.Continuous }],
  }),
});

/** `normalize` 变换内置实现：将各行数值除以分组总和得到比例或百分比 */
export const normalizeTransformImplementation = defineDataTransformImplementation({
  definition: normalizeTransformDefinition,
  apply: (rows, operation) => applyNormalize(rows, operation),
});

/** `derive-interval` 变换语义定义：保留原模型并追加逐行派生的起止区间字段 */
export const deriveIntervalTransformDefinition = defineDataTransform({
  kind: 'derive-interval',
  paramsSchema: DeriveIntervalParamsSchema,
  inputFields: operation =>
    [operation.params.from, operation.params.startFrom, operation.params.endFrom].filter(
      (field): field is string => field !== undefined,
    ),
  outputModel: operation => ({
    kind: 'preserve',
    outputs: [
      { field: operation.params.startField ?? DEFAULT_DERIVE_START_FIELD, type: FieldMeasurementType.Continuous },
      { field: operation.params.endField ?? DEFAULT_DERIVE_END_FIELD, type: FieldMeasurementType.Continuous },
    ],
  }),
});

/** `derive-interval` 变换内置实现：基于单值与基线或双端点字段逐行生成区间 */
export const deriveIntervalTransformImplementation = defineDataTransformImplementation({
  definition: deriveIntervalTransformDefinition,
  apply: (rows, operation) => applyDeriveInterval(rows, operation),
});

/** `jitter` 变换语义定义：保留原模型并对指定坐标轴字段原地施加扰动 */
export const jitterTransformDefinition = defineDataTransform({
  kind: 'jitter',
  paramsSchema: JitterParamsSchema,
  inputFields: operation => {
    const axis = operation.params.axis ?? JitterAxis.X;
    return [
      axis === JitterAxis.X || axis === JitterAxis.Both
        ? (operation.params.xField ?? DEFAULT_JITTER_X_FIELD)
        : undefined,
      axis === JitterAxis.Y || axis === JitterAxis.Both
        ? (operation.params.yField ?? DEFAULT_JITTER_Y_FIELD)
        : undefined,
    ].filter((field): field is string => field !== undefined);
  },
  outputModel: operation => {
    const axis = operation.params.axis ?? JitterAxis.X;
    const fields = [
      axis === JitterAxis.X || axis === JitterAxis.Both
        ? (operation.params.xField ?? DEFAULT_JITTER_X_FIELD)
        : undefined,
      axis === JitterAxis.Y || axis === JitterAxis.Both
        ? (operation.params.yField ?? DEFAULT_JITTER_Y_FIELD)
        : undefined,
    ].filter((field): field is string => field !== undefined);

    return {
      kind: 'preserve',
      outputs: fields.map(field => ({ field, type: { from: field } })),
    };
  },
});

/** `jitter` 变换内置实现：基于确定性随机种子在数据空间中扰动坐标值 */
export const jitterTransformImplementation = defineDataTransformImplementation({
  definition: jitterTransformDefinition,
  apply: (rows, operation) => applyJitter(rows, operation),
});
