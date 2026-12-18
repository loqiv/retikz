import type { Awaitable } from '@retikz/foundation';

import type { DataRecord } from '../_shared';
import { buildImplementationRegistry, runDataComputationAsync } from '../_shared';
import { RetikzDataError } from '../error';
import { FieldMeasurementType } from '../model';
import type { DataRegressionFitOptions, DataRegressionModel, DataRegressionPair } from '../operators/regression';
import { BuiltinDataRegressionMethod, resolveRegressionOperator } from '../operators/regression';
import { expandSmoothRegressionMethods } from './auto-regression';
import { JitterAxis } from './constants';
import type {
  AnyDataTransformDefinition,
  AnyDataTransformImplementation,
  DataTransformOutputDescriptor,
  DataTransformSemanticContext,
} from './contract';
import {
  DataTransformBindingClass,
  DataTransformFieldEffect,
  DataTransformPhase,
  defineDataTransform,
  defineDataTransformImplementation,
} from './contract';
import { applyDensity, densityInputFields } from './density';
import type { GroupComputation } from './group';
import {
  applyAnnotate,
  applyBin,
  applyRelate,
  applySelect,
  applySummarize,
  assertReducerMetrics,
  binMetricOperations,
  binOutputFields,
  computeAnnotate,
  computeBin,
  computeRelate,
  computeSelect,
  computeSummarize,
  relationEndpointOutputField,
} from './group';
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
  applySort,
  applyStack,
} from './row';
import {
  AnnotateParamsSchema,
  BinParamsSchema,
  DensityParamsSchema,
  DeriveIntervalParamsSchema,
  JitterParamsSchema,
  NormalizeParamsSchema,
  RelateParamsSchema,
  SelectParamsSchema,
  SmoothParamsSchema,
  SortParamsSchema,
  StackParamsSchema,
  SummarizeParamsSchema,
} from './schema';
import { applySmooth, computeSmooth, smoothInputFields } from './smooth';
import {
  resolvePlannedReducer,
  resolvePlannedSelector,
  plannedReducerFields,
  plannedSelectorFields,
  plannedReducerOutputs,
} from './statistic-plan';
import type { IRDataBinTransform } from './types';

/** `sort` 变换语义定义：读取排序与可选分组字段，仅重排行顺序而不改变字段模型 */
const sortTransformDefinition = defineDataTransform({
  kind: 'sort',
  paramsSchema: SortParamsSchema,
  inputFields: operation => [operation.params.field, ...(operation.params.groupBy ?? [])],
  outputModel: () => ({ kind: 'preserve', outputs: [] }),
  schedule: {
    phase: DataTransformPhase.RowOrder,
    bindingClass: DataTransformBindingClass.Order,
    fieldEffect: DataTransformFieldEffect.Reorder,
  },
});

/** `sort` 变换内置实现：在各分组内按目标字段稳定排序 */
const sortTransformImplementation = defineDataTransformImplementation({
  definition: sortTransformDefinition,
  apply: (rows, operation) => applySort(rows, operation),
});

/** `summarize` 变换语义定义：校验归约指标不与分组字段重名，并将输出模型替换为分组键加指标字段 */
const summarizeTransformDefinition = defineDataTransform({
  kind: 'summarize',
  paramsSchema: SummarizeParamsSchema,
  assert: (operation, context) =>
    assertReducerMetrics(operation.params.metrics, context, {
      reservedFields: new Set(operation.params.groupBy ?? []),
      reservedLabel: 'a groupBy field',
    }),
  operators: (operation, context) => operation.params.metrics.map(metric => resolvePlannedReducer(metric, context)),
  inputFields: (operation, context) => [
    ...(operation.params.groupBy ?? []),
    ...operation.params.metrics.flatMap(metric => plannedReducerFields(metric, context)),
  ],
  outputModel: (operation, context) => {
    const outputs = operation.params.metrics.flatMap(metric => plannedReducerOutputs(metric, context));
    return {
      kind: 'replace',
      fields: [
        ...(operation.params.groupBy ?? []).map(field => ({ field, type: { from: field } as const })),
        ...outputs,
      ],
    };
  },
});

/** `summarize` 变换内置实现：按组聚合统计指标，每组输出一行 */
const summarizeTransformImplementation = defineDataTransformImplementation({
  definition: summarizeTransformDefinition,
  apply: (rows, operation, context) => applySummarize(rows, operation, context),
});

/** `select` 变换语义定义：按选择器筛选代表行，保留原字段模型并可选追加排名字段 */
const selectTransformDefinition = defineDataTransform({
  kind: 'select',
  paramsSchema: SelectParamsSchema,
  operators: (operation, context) => [resolvePlannedSelector(operation.params.selector, context)],
  inputFields: (operation, context) => [
    ...(operation.params.groupBy ?? []),
    ...plannedSelectorFields(operation.params.selector, context),
  ],
  outputModel: operation => ({
    kind: 'preserve',
    outputs:
      operation.params.rankAs === undefined
        ? []
        : [{ field: operation.params.rankAs, type: FieldMeasurementType.Continuous }],
  }),
});

/** `select` 变换内置实现：按组筛选代表行并按需写入一基排名 */
const selectTransformImplementation = defineDataTransformImplementation({
  definition: selectTransformDefinition,
  apply: (rows, operation, context) => applySelect(rows, operation, context),
});

/** `annotate` 变换语义定义：校验指标与选择器输出字段不冲突，保留原模型并追加全部回填字段 */
const annotateTransformDefinition = defineDataTransform({
  kind: 'annotate',
  paramsSchema: AnnotateParamsSchema,
  assert: (operation, context) =>
    assertReducerMetrics(operation.params.metrics ?? [], context, {
      reservedFields: new Set((operation.params.selectors ?? []).map(selector => selector.as)),
      reservedLabel: 'an annotate selector output field',
    }),
  operators: (operation, context) => [
    ...(operation.params.metrics ?? []).map(metric => resolvePlannedReducer(metric, context)),
    ...(operation.params.selectors ?? []).map(annotation => resolvePlannedSelector(annotation.selector, context)),
  ],
  inputFields: (operation, context) => [
    ...(operation.params.groupBy ?? []),
    ...(operation.params.metrics ?? []).flatMap(metric => plannedReducerFields(metric, context)),
    ...(operation.params.selectors ?? []).flatMap(selector => plannedSelectorFields(selector.selector, context)),
  ],
  outputModel: (operation, context) => ({
    kind: 'preserve',
    outputs: [
      ...(operation.params.metrics ?? []).flatMap(metric => plannedReducerOutputs(metric, context)),
      ...(operation.params.selectors ?? []).map(annotation => {
        const selector = annotation.selector;
        return {
          field: annotation.as,
          type: 'by' in selector ? ({ from: selector.by } as const) : FieldMeasurementType.Continuous,
        };
      }),
    ],
  }),
});

/** `annotate` 变换内置实现：将分组统计与代表行结果回填到组内每一行 */
const annotateTransformImplementation = defineDataTransformImplementation({
  definition: annotateTransformDefinition,
  apply: (rows, operation, context) => applyAnnotate(rows, operation, context),
});

/** `stack` 变换语义定义：在当前模型上追加堆叠起止区间字段（默认 `y0`、`y1`） */
const stackTransformDefinition = defineDataTransform({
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
  schedule: {
    phase: DataTransformPhase.CumulativeDerive,
    bindingClass: DataTransformBindingClass.Field,
    fieldEffect: DataTransformFieldEffect.Preserve,
  },
});

/** `stack` 变换内置实现：按分组与系列顺序累加数值，派生每行堆叠区间 */
const stackTransformImplementation = defineDataTransformImplementation({
  definition: stackTransformDefinition,
  apply: (rows, operation) => applyStack(rows, operation),
});

/** 构造 `bin` 变换的替换型输出模型：包含分组键、分箱中点字段、区间上下界及箱内统计指标 */
const binOutputModel = (operation: IRDataBinTransform, context: DataTransformSemanticContext) => {
  const metrics = binMetricOperations(operation);
  const metricDescriptors = metrics.flatMap(metric => plannedReducerOutputs(metric, context));
  const output = binOutputFields(operation);
  const fields: Array<DataTransformOutputDescriptor> = [
    ...(operation.params.groupBy ?? []).map(field => ({ field, type: { from: field } as const })),
    { field: operation.params.field, type: { from: operation.params.field } },
    { field: output.startField, type: FieldMeasurementType.Continuous },
    { field: output.endField, type: FieldMeasurementType.Continuous },
    ...metricDescriptors,
  ];

  return { kind: 'replace' as const, fields };
};

/** `bin` 变换语义定义：声明分箱输入、统计指标算子及替换型输出模型 */
const binTransformDefinition = defineDataTransform({
  kind: 'bin',
  paramsSchema: BinParamsSchema,
  assert: (operation, context) => {
    const groupFields = new Set(operation.params.groupBy ?? []);
    for (const metric of binMetricOperations(operation)) {
      for (const { field } of plannedReducerOutputs(metric, context)) {
        if (groupFields.has(field))
          throw new RetikzDataError(`data: reducer output field "${field}" must not collide with a groupBy field`);
      }
    }
  },
  operators: (operation, context) =>
    binMetricOperations(operation).map(metric => resolvePlannedReducer(metric, context)),
  inputFields: (operation, context) => [
    operation.params.field,
    ...(operation.params.groupBy ?? []),
    ...binMetricOperations(operation).flatMap(metric => plannedReducerFields(metric, context)),
  ],
  outputModel: binOutputModel,
  schedule: {
    phase: DataTransformPhase.RowShape,
    bindingClass: DataTransformBindingClass.Field,
    fieldEffect: DataTransformFieldEffect.Replace,
  },
});

/** `bin` 变换内置实现：按组对连续字段分箱并汇总各箱指标 */
const binTransformImplementation = defineDataTransformImplementation({
  definition: binTransformDefinition,
  apply: (rows, operation, context) => applyBin(rows, operation, context),
});

/** `normalize` 变换语义定义：保留原模型并输出组内归一化后的连续数值字段 */
const normalizeTransformDefinition = defineDataTransform({
  kind: 'normalize',
  paramsSchema: NormalizeParamsSchema,
  inputFields: operation => [operation.params.field, ...(operation.params.groupBy ?? [])],
  outputModel: operation => ({
    kind: 'preserve',
    outputs: [{ field: operation.params.as ?? operation.params.field, type: FieldMeasurementType.Continuous }],
  }),
  schedule: {
    phase: DataTransformPhase.FieldDerive,
    bindingClass: DataTransformBindingClass.Field,
    fieldEffect: DataTransformFieldEffect.Preserve,
  },
});

/** `normalize` 变换内置实现：将各行数值除以分组总和得到比例或百分比 */
const normalizeTransformImplementation = defineDataTransformImplementation({
  definition: normalizeTransformDefinition,
  apply: (rows, operation) => applyNormalize(rows, operation),
});

/** `derive-interval` 变换语义定义：保留原模型并追加逐行派生的起止区间字段 */
const deriveIntervalTransformDefinition = defineDataTransform({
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
  schedule: {
    phase: DataTransformPhase.CumulativeDerive,
    bindingClass: DataTransformBindingClass.Field,
    fieldEffect: DataTransformFieldEffect.Preserve,
  },
});

/** `derive-interval` 变换内置实现：基于单值与基线或双端点字段逐行生成区间 */
const deriveIntervalTransformImplementation = defineDataTransformImplementation({
  definition: deriveIntervalTransformDefinition,
  apply: (rows, operation) => applyDeriveInterval(rows, operation),
});

/** `relate` 变换语义定义：声明源/目标端点选择器算子，并将输出模型替换为分组键、端点字段与配对度量 */
const relateTransformDefinition = defineDataTransform({
  kind: 'relate',
  paramsSchema: RelateParamsSchema,
  operators: (operation, context) => [
    resolvePlannedSelector(operation.params.source.selector, context),
    resolvePlannedSelector(operation.params.target.selector, context),
  ],
  inputFields: (operation, context) => [
    ...(operation.params.groupBy ?? []),
    ...plannedSelectorFields(operation.params.source.selector, context),
    ...plannedSelectorFields(operation.params.target.selector, context),
    ...Object.values(operation.params.source.fields),
    ...Object.values(operation.params.target.fields),
    ...(operation.params.measures ?? []).map(measure => measure.field),
  ],
  outputModel: operation => ({
    kind: 'replace',
    fields: [
      ...(operation.params.groupBy ?? []).map(field => ({ field, type: { from: field } }) as const),
      ...Object.entries(operation.params.source.fields).map(([field, sourceField]) => ({
        field: relationEndpointOutputField('source', field),
        type: { from: sourceField },
      })),
      ...Object.entries(operation.params.target.fields).map(([field, sourceField]) => ({
        field: relationEndpointOutputField('target', field),
        type: { from: sourceField },
      })),
      ...(operation.params.measures ?? []).flatMap(measure => [
        { field: measure.as, type: FieldMeasurementType.Continuous } as const,
        ...(measure.labelAs !== undefined
          ? [{ field: measure.labelAs, type: FieldMeasurementType.Categorical } as const]
          : []),
      ]),
    ],
  }),
});

/** `relate` 变换内置实现：按组选取源行与目标行并生成关系记录 */
const relateTransformImplementation = defineDataTransformImplementation({
  definition: relateTransformDefinition,
  apply: (rows, operation, context) => applyRelate(rows, operation, context),
});

/** `jitter` 变换语义定义：保留原模型并对指定坐标轴字段原地施加扰动 */
const jitterTransformDefinition = defineDataTransform({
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
  schedule: {
    phase: DataTransformPhase.FieldAdjust,
    bindingClass: DataTransformBindingClass.Field,
    fieldEffect: DataTransformFieldEffect.Preserve,
  },
});

/** `jitter` 变换内置实现：基于确定性随机种子在数据空间中扰动坐标值 */
const jitterTransformImplementation = defineDataTransformImplementation({
  definition: jitterTransformDefinition,
  apply: (rows, operation) => applyJitter(rows, operation),
});

/** `density` 变换语义定义：将输出模型替换为分组键、采样横坐标及核密度估计值字段 */
const densityTransformDefinition = defineDataTransform({
  kind: 'density',
  paramsSchema: DensityParamsSchema,
  inputFields: operation => densityInputFields(operation),
  outputModel: operation => ({
    kind: 'replace',
    fields: [
      ...(operation.params.groupBy ?? []).map(field => ({ field, type: { from: field } }) as const),
      { field: operation.params.xAs, type: FieldMeasurementType.Continuous },
      { field: operation.params.densityAs, type: FieldMeasurementType.Continuous },
    ],
  }),
});

/** `density` 变换内置实现：按组执行一维高斯核密度估计并等距采样 */
const densityTransformImplementation = defineDataTransformImplementation({
  definition: densityTransformDefinition,
  apply: (rows, operation, context) => applyDensity(rows, operation, context),
});

/** `smooth` 变换语义定义：声明回归方法算子（`auto` 展开为扁平候选列表），并将输出模型替换为分组键与预测采样坐标字段 */
const smoothTransformDefinition = defineDataTransform({
  kind: 'smooth',
  paramsSchema: SmoothParamsSchema,
  operators: (operation, context) =>
    expandSmoothRegressionMethods(operation.params.method ?? { kind: BuiltinDataRegressionMethod.Linear }).map(method =>
      resolveRegressionOperator(method, context.dataRegressionRegistry),
    ),
  inputFields: operation => smoothInputFields(operation),
  outputModel: operation => ({
    kind: 'replace',
    fields: [
      ...(operation.params.groupBy ?? []).map(field => ({ field, type: { from: field } }) as const),
      { field: operation.params.xAs, type: FieldMeasurementType.Continuous },
      { field: operation.params.yAs, type: FieldMeasurementType.Continuous },
    ],
  }),
});

/** `smooth` 变换内置实现：按组拟合回归模型并等距输出趋势预测点 */
const smoothTransformImplementation = defineDataTransformImplementation({
  definition: smoothTransformDefinition,
  apply: (rows, operation, context) => applySmooth(rows, operation, context),
});

/** 内置数据变换语义定义列表，与自定义变换共用同一套注册与分派流程 */
export const BUILTIN_DATA_TRANSFORMS: ReadonlyArray<AnyDataTransformDefinition> = [
  sortTransformDefinition,
  summarizeTransformDefinition,
  selectTransformDefinition,
  annotateTransformDefinition,
  stackTransformDefinition,
  binTransformDefinition,
  normalizeTransformDefinition,
  deriveIntervalTransformDefinition,
  relateTransformDefinition,
  jitterTransformDefinition,
  densityTransformDefinition,
  smoothTransformDefinition,
];

/**
 * 构建数据变换定义注册表，合并内置与自定义定义并校验名称冲突
 * @param custom 自定义变换定义列表；省略时仅包含内置定义
 * @returns 每次调用独立创建的名称到定义映射
 * @throws {RetikzDataError} 变换名称重复时抛出
 */
export const resolveDataTransformRegistry = (
  custom?: ReadonlyArray<AnyDataTransformDefinition>,
): Map<string, AnyDataTransformDefinition> => {
  const registry = new Map(BUILTIN_DATA_TRANSFORMS.map(def => [def.kind, def] as const));

  for (const def of custom ?? []) {
    const { kind } = def;
    if (registry.has(kind)) {
      throw new RetikzDataError(`data: duplicate transform registration: "${kind}"`);
    }

    registry.set(kind, def);
  }

  return registry;
};

/** 内置同步变换计算实现列表，与 `BUILTIN_DATA_TRANSFORMS` 语义定义一一对应 */
export const BUILTIN_DATA_TRANSFORM_IMPLEMENTATIONS: ReadonlyArray<AnyDataTransformImplementation<Array<DataRecord>>> =
  [
    sortTransformImplementation,
    summarizeTransformImplementation,
    selectTransformImplementation,
    annotateTransformImplementation,
    stackTransformImplementation,
    binTransformImplementation,
    normalizeTransformImplementation,
    deriveIntervalTransformImplementation,
    relateTransformImplementation,
    jitterTransformImplementation,
    densityTransformImplementation,
    smoothTransformImplementation,
  ];

/** 基于给定的异步分组算子与回归拟合器构造内置变换的异步计算实现列表 */
export const createAsyncBuiltinTransformImplementations = (
  computation: GroupComputation,
  regression: {
    fit: (pairs: Array<DataRegressionPair>, options?: DataRegressionFitOptions) => Awaitable<DataRegressionModel>;
  },
): ReadonlyArray<AnyDataTransformImplementation> => [
  sortTransformImplementation,
  defineDataTransformImplementation({
    definition: summarizeTransformDefinition,
    apply: (rows, operation, context) =>
      runDataComputationAsync(computeSummarize(rows, operation, context, computation)),
  }),
  defineDataTransformImplementation({
    definition: selectTransformDefinition,
    apply: (rows, operation, context) => runDataComputationAsync(computeSelect(rows, operation, context, computation)),
  }),
  defineDataTransformImplementation({
    definition: annotateTransformDefinition,
    apply: (rows, operation, context) =>
      runDataComputationAsync(computeAnnotate(rows, operation, context, computation)),
  }),
  stackTransformImplementation,
  defineDataTransformImplementation({
    definition: binTransformDefinition,
    apply: (rows, operation, context) => runDataComputationAsync(computeBin(rows, operation, context, computation)),
  }),
  normalizeTransformImplementation,
  deriveIntervalTransformImplementation,
  defineDataTransformImplementation({
    definition: relateTransformDefinition,
    apply: (rows, operation, context) => runDataComputationAsync(computeRelate(rows, operation, context, computation)),
  }),
  jitterTransformImplementation,
  densityTransformImplementation,
  defineDataTransformImplementation({
    definition: smoothTransformDefinition,
    apply: (rows, operation, context) => runDataComputationAsync(computeSmooth(rows, operation, context, regression)),
  }),
];

/**
 * 构建数据变换计算实现注册表，校验每个实现与已注册语义定义一一对应
 * @template TImplementation 自定义变换实现类型，默认限定为同步实现
 * @param definitions 已注册的变换语义定义映射；省略时使用 `resolveDataTransformRegistry()`
 * @param custom 自定义变换计算实现列表；省略时仅包含内置实现
 * @returns 名称到计算实现的映射，保留同步或异步结果类型
 * @throws {RetikzDataError} 实现重复注册、对应定义未注册，或关联的语义定义对象不一致
 */
export const resolveDataTransformImplementationRegistry = <
  TImplementation extends AnyDataTransformImplementation = AnyDataTransformImplementation<Array<DataRecord>>,
>(
  definitions: ReadonlyMap<string, AnyDataTransformDefinition> = resolveDataTransformRegistry(),
  custom: ReadonlyArray<TImplementation> = [],
): Map<string, TImplementation | AnyDataTransformImplementation<Array<DataRecord>>> =>
  buildImplementationRegistry(definitions, [...BUILTIN_DATA_TRANSFORM_IMPLEMENTATIONS, ...custom]);
