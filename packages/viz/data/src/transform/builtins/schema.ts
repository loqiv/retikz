import { NonBlankStringSchema, PositiveIntegerSchema, PositiveNumberSchema } from '@retikz/foundation';
import {
  array,
  boolean,
  discriminatedUnion,
  literal,
  number,
  record,
  strictObject,
  string,
  tuple,
  union,
  enum as zodEnum,
} from 'zod';
import type { infer as ZodInfer, RefinementCtx } from 'zod';

import type { IRDataReducerMetrics } from '../../operators/reducer';
import { ReducerMetricsSchema, reducerOutputFieldsOf } from '../../operators/reducer';
import { DataRegressionMethodSchema } from '../../operators/regression';
import { BUILTIN_SELECTOR_OPERATION_SCHEMAS, DataSelectorTie, SelectorOperationSchema } from '../../operators/selector';
import { DataSortOrder } from '../../order';
import { createTransformSchema } from '../contract';
import { BuiltinDataTransform, DensityBandwidthKind, PairMeasureOperationKind } from './constants';
import {
  DeriveIntervalTransformSchema,
  JitterTransformSchema,
  NormalizeTransformSchema,
  StackTransformSchema,
} from './row-schema';

/** 按指标声明顺序报告输出字段与分组字段的冲突 */
const refineMetricGroupFields = (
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
const refineSampleOutputs = (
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

/** 校验分组字段列表，按字段顺序逐层分组，每层保留首次出现顺序；省略或空列表表示所有行属于同一组 */
const GroupBySchema = array(NonBlankStringSchema)
  .optional()
  .describe(
    'Fields defining independent groups, in hierarchy order. Groups retain first-seen order at each level; absent or empty runs once over all rows.',
  );

/** 校验各组内按单字段及指定方向稳定排序的数据变换 */
export const SortParamsSchema = strictObject({
  groupBy: GroupBySchema,
  field: NonBlankStringSchema.describe('Sort field'),
  order: zodEnum(DataSortOrder).optional().describe('Sort direction; default ascending'),
}).describe(
  'Stably sort rows within each group by one field; groups follow field hierarchy and first-seen order at each level',
);

/** SortTransformSchema 的完整变换操作契约 */
export const SortTransformSchema = createTransformSchema(BuiltinDataTransform.Sort, SortParamsSchema).describe(
  'SortTransform operation',
);

/** 校验将分组数据归约为指标行的操作，指标输出字段不得覆盖分组字段 */
export const SummarizeParamsSchema = strictObject({
  groupBy: GroupBySchema,
  metrics: ReducerMetricsSchema.describe('Reducer metrics'),
})
  .superRefine((operation, ctx) => {
    refineMetricGroupFields(operation.metrics, new Set(operation.groupBy), ctx);
  })
  .describe('Group rows into metric rows');

/** SummarizeTransformSchema 的完整变换操作契约 */
export const SummarizeTransformSchema = createTransformSchema(
  BuiltinDataTransform.Summarize,
  SummarizeParamsSchema,
).describe('SummarizeTransform operation');

/** 校验按组选择代表行并可选输出一基排名的操作 */
export const SelectParamsSchema = strictObject({
  groupBy: GroupBySchema,
  selector: SelectorOperationSchema.describe('Built-in or registered rule selecting rows within each group'),
  rankAs: NonBlankStringSchema.optional().describe('Write the one-based rank on selected rows only'),
}).describe('Emit only the selected rows. Set groupBy to the fields defining each independent selection group.');

/** SelectTransformSchema 的完整变换操作契约 */
export const SelectTransformSchema = createTransformSchema(BuiltinDataTransform.Select, SelectParamsSchema).describe(
  'Keep only representative rows. groupBy defines independent selections; without it the selector runs once across the entire dataset.',
);

/** `annotate` 单行选择器允许的平局策略（仅 `first` / `last`，禁用会返回多行的 `all`） */
const AnnotateSelectorTieSchema = union([literal(DataSelectorTie.First), literal(DataSelectorTie.Last)])
  .optional()
  .describe('Single-row tie-breaking strategy; default first');

/** 校验 `annotate` 允许使用的内置单行选择器子集（保证至多选中一行） */
const AnnotateSelectorOperationSchema = discriminatedUnion('kind', [
  BUILTIN_SELECTOR_OPERATION_SCHEMAS.Min.extend({ tie: AnnotateSelectorTieSchema }),
  BUILTIN_SELECTOR_OPERATION_SCHEMAS.Max.extend({ tie: AnnotateSelectorTieSchema }),
  BUILTIN_SELECTOR_OPERATION_SCHEMAS.First,
  BUILTIN_SELECTOR_OPERATION_SCHEMAS.Last,
  BUILTIN_SELECTOR_OPERATION_SCHEMAS.Top.extend({
    n: literal(1).describe('Selected row count; fixed to one for annotation'),
    tie: AnnotateSelectorTieSchema,
  }),
  BUILTIN_SELECTOR_OPERATION_SCHEMAS.Bottom.extend({
    n: literal(1).describe('Selected row count; fixed to one for annotation'),
    tie: AnnotateSelectorTieSchema,
  }),
  BUILTIN_SELECTOR_OPERATION_SCHEMAS.Nth,
]).describe('Built-in selector operation guaranteed to select at most one row');

/** 校验单行选择器及写入注解结果的字段 */
export const AnnotateSelectorSchema = strictObject({
  selector: AnnotateSelectorOperationSchema.describe('Single-row selector'),
  as: NonBlankStringSchema.describe(
    'Column added to every row in the group: the selected row’s by-field value, or its one-based rank for first, last and nth',
  ),
}).describe('Single-row selector annotation');

/** 校验为行追加分组指标或选择器注解的操作，拒绝重复输出字段 */
export const AnnotateParamsSchema = strictObject({
  groupBy: GroupBySchema,
  metrics: ReducerMetricsSchema.optional().describe('Reducer metrics'),
  selectors: array(AnnotateSelectorSchema).min(1).optional().describe('Single-row selector annotations'),
})
  .superRefine((operation, ctx) => {
    if (operation.metrics === undefined && operation.selectors === undefined) {
      ctx.addIssue({
        code: 'custom',
        message: 'annotate transform requires metrics or selectors',
      });
    }

    const outputFields = new Set<string>();
    for (const metric of operation.metrics ?? []) {
      for (const { field } of reducerOutputFieldsOf(metric)) outputFields.add(field);
    }
    operation.selectors?.forEach((selector, selectorIndex) => {
      if (outputFields.has(selector.as)) {
        ctx.addIssue({
          code: 'custom',
          path: ['selectors', selectorIndex, 'as'],
          message: `duplicate annotate output field "${selector.as}"`,
        });
      }

      outputFields.add(selector.as);
    });
  })
  .describe(
    'Preserve input rows. Each group receives its own metrics or the value or rank of its selected representative.',
  );

/** AnnotateTransformSchema 的完整变换操作契约 */
export const AnnotateTransformSchema = createTransformSchema(
  BuiltinDataTransform.Annotate,
  AnnotateParamsSchema,
).describe(
  'Keep every input row and broadcast group metrics or a single representative’s value or rank to every row of that group.',
);

/** 按组独立分桶并保留组键、桶中点、边界与统计结果的变换配置 */
export const BinParamsSchema = strictObject({
  groupBy: GroupBySchema,
  field: NonBlankStringSchema.describe(
    'Continuous source field to bin; its value range is the binning domain unless extent is set',
  ),
  count: PositiveIntegerSchema.optional().describe(
    'Target number of bins; mutually exclusive with step / thresholds; default 10 when no strategy is set',
  ),
  step: PositiveNumberSchema.optional().describe(
    'Fixed bin width in data units; bins tile the domain from the lower bound; mutually exclusive with count / thresholds',
  ),
  thresholds: array(number())
    .min(1)
    .optional()
    .describe(
      'Explicit interior boundaries (sorted ascending); K thresholds yield K+1 edges (extent endpoints fill the ends) and K+1 bins; mutually exclusive with count / step',
    ),
  extent: tuple([number(), number()])
    .optional()
    .describe(
      'Override binning domain [min, max] for every group; default = observed min/max of field within each group',
    ),
  nice: boolean()
    .optional()
    .describe('Round bin boundaries to human-friendly values (count strategy only); default true'),
  startField: NonBlankStringSchema.optional().describe('Output field for each bin lower edge; default "binStart"'),
  endField: NonBlankStringSchema.optional().describe('Output field for each bin upper edge; default "binEnd"'),
  metrics: ReducerMetricsSchema.optional().describe(
    'Per-bin reducer metrics using shared reducer operations; default count as "binCount"',
  ),
})
  .superRefine((params, ctx) => {
    const groupFields = new Set(params.groupBy ?? []);
    for (const [path, field] of [
      ['field', params.field],
      ['startField', params.startField ?? 'binStart'],
      ['endField', params.endField ?? 'binEnd'],
    ]) {
      if (groupFields.has(field))
        ctx.addIssue({
          code: 'custom',
          path: [path],
          message: `bin output field "${field}" must not collide with a groupBy field`,
        });
    }
    const metrics = params.metrics ?? [{ kind: 'count' as const, as: 'binCount' }];
    refineMetricGroupFields(metrics, groupFields, ctx);
  })
  .describe(
    'Bin a continuous field independently within each group, emitting group keys, midpoint, edges and reducer metrics for every bin',
  );

/** BinTransformSchema 的完整变换操作契约 */
export const BinTransformSchema = createTransformSchema(BuiltinDataTransform.Bin, BinParamsSchema).describe(
  'BinTransform operation',
);

/** 从选中端点行映射字段的配置 */
export const EndpointProjectionSchema = strictObject({
  selector: SelectorOperationSchema.describe('Selector choosing the endpoint source row'),
  fields: record(NonBlankStringSchema, NonBlankStringSchema)
    .refine(fields => Object.keys(fields).length > 0, { message: 'endpoint fields must not be empty' })
    .describe(
      'Map a field suffix to an input column. The endpoint prefix is added and the first suffix letter is capitalized: x gives sourceX or targetX.',
    ),
}).describe('Relation endpoint projection: selects one row per group and maps source fields to endpoint output fields');

/** 从选中的两端行派生差值与文本字段的子算子配置 */
export const PairMeasureOperationSchema = union([
  strictObject({
    kind: literal(PairMeasureOperationKind.Difference).describe(
      'Pair measure discriminator: compute target minus source for one numeric field',
    ),
    field: NonBlankStringSchema.describe('Numeric field read from the selected source and target rows'),
    as: NonBlankStringSchema.describe('Output field for the numeric difference'),
    labelAs: NonBlankStringSchema.optional().describe(
      'Optional output field for stringified label text derived from the difference',
    ),
    labelPrefix: string().optional().describe('Optional prefix for non-negative label text, commonly "+"'),
  }).describe('Difference pair measure operation'),
]).describe('Pair measure operation computed from selected source and target rows');

/** 按组选择 source / target 并生成配对结果行的变换配置 */
export const RelateParamsSchema = strictObject({
  groupBy: GroupBySchema,
  source: EndpointProjectionSchema.describe('Source endpoint selector and field projection'),
  target: EndpointProjectionSchema.describe('Target endpoint selector and field projection'),
  measures: array(PairMeasureOperationSchema)
    .min(1)
    .optional()
    .describe('Optional pair measures derived from selected source and target rows'),
}).describe(
  'Relate transform: select source and target rows per group and emit relation rows with projected endpoint fields',
);

/** RelateTransformSchema 的完整变换操作契约 */
export const RelateTransformSchema = createTransformSchema(BuiltinDataTransform.Relate, RelateParamsSchema).describe(
  'RelateTransform operation',
);

/** Gaussian KDE 的自动或显式带宽配置 */
export const DensityBandwidthSchema = discriminatedUnion('kind', [
  strictObject({
    kind: literal(DensityBandwidthKind.Silverman).describe(
      'Bandwidth strategy discriminator: compute Gaussian KDE bandwidth with Silverman rule of thumb',
    ),
  }).describe('Silverman bandwidth strategy'),
  strictObject({
    kind: literal(DensityBandwidthKind.Value).describe(
      'Bandwidth strategy discriminator: use an explicit positive numeric bandwidth',
    ),
    value: PositiveNumberSchema.describe('Explicit positive finite KDE bandwidth in source data units'),
  }).describe('Explicit bandwidth strategy'),
]).describe('Density transform bandwidth strategy');

/** 按组生成一维 Gaussian KDE 采样行的变换配置 */
export const DensityParamsSchema = strictObject({
  field: NonBlankStringSchema.describe('Continuous source field used as the one-dimensional KDE sample value'),
  groupBy: GroupBySchema,
  bandwidth: DensityBandwidthSchema.optional().describe('KDE bandwidth strategy; default Silverman rule of thumb'),
  sampleCount: number()
    .int()
    .min(2)
    .optional()
    .describe('Number of evenly spaced density samples emitted for each group; default 64'),
  extent: tuple([number(), number()])
    .optional()
    .describe(
      'Sample between these two endpoints when the requested interval is fixed. Omit for the observed extent padded by three bandwidths.',
    ),
  xAs: NonBlankStringSchema.describe('Output field receiving each density sample position'),
  densityAs: NonBlankStringSchema.describe('Output field receiving each KDE density value'),
})
  .superRefine(refineSampleOutputs)
  .describe('Density transform: sample one-dimensional Gaussian KDE rows');

/** DensityTransformSchema 的完整变换操作契约 */
export const DensityTransformSchema = createTransformSchema(BuiltinDataTransform.Density, DensityParamsSchema).describe(
  'Emit KDE samples per group. A fixed sampling interval belongs in extent, not bandwidth or sampleCount.',
);

/** 按组拟合并生成预测采样行的变换配置 */
export const SmoothParamsSchema = strictObject({
  x: NonBlankStringSchema.describe('Continuous source field used as the independent x value'),
  y: NonBlankStringSchema.describe('Continuous source field used as the dependent y value'),
  groupBy: GroupBySchema,
  method: DataRegressionMethodSchema.optional().describe(
    'Smooth method; default ordinary least-squares linear regression',
  ),
  sampleCount: number()
    .int()
    .min(2)
    .optional()
    .describe('Number of evenly spaced trend samples emitted for each group; default 64'),
  extent: tuple([number(), number()])
    .optional()
    .describe('Optional trend sampling extent [min, max]; omitted means the observed finite x range'),
  xAs: NonBlankStringSchema.describe('Output field receiving each trend sample x position'),
  yAs: NonBlankStringSchema.describe('Output field receiving each predicted y value'),
})
  .superRefine(refineSampleOutputs)
  .describe('Smooth transform: sample regression trend rows');

/** SmoothTransformSchema 的完整变换操作契约 */
export const SmoothTransformSchema = createTransformSchema(BuiltinDataTransform.Smooth, SmoothParamsSchema).describe(
  'SmoothTransform operation',
);

/** 校验按 kind 区分的内置数据变换操作 */
export const BuiltinTransformSchema = discriminatedUnion('kind', [
  SortTransformSchema,
  SummarizeTransformSchema,
  SelectTransformSchema,
  AnnotateTransformSchema,
  StackTransformSchema,
  BinTransformSchema,
  NormalizeTransformSchema,
  DeriveIntervalTransformSchema,
  RelateTransformSchema,
  JitterTransformSchema,
  DensityTransformSchema,
  SmoothTransformSchema,
]).describe('Built-in data transform operation');

/** 排序变换（稳定排序，保行数） */
export type IRDataSortTransform = ZodInfer<typeof SortTransformSchema>;

/** 汇总变换（分组统计，改行数） */
export type IRDataSummarizeTransform = ZodInfer<typeof SummarizeTransformSchema>;

/** 选择变换（选择代表原始行，可能改行数） */
export type IRDataSelectTransform = ZodInfer<typeof SelectTransformSchema>;

/** annotate 单行 selector 配置（至多一个代表行的回填规则） */
export type IRDataAnnotateSelector = ZodInfer<typeof AnnotateSelectorSchema>;

/** 标注变换（统计回填，保行数） */
export type IRDataAnnotateTransform = ZodInfer<typeof AnnotateTransformSchema>;

/** 分箱变换（连续分箱，改行数） */
export type IRDataBinTransform = ZodInfer<typeof BinTransformSchema>;

/** relate 端点投影（每组选择 source / target 行并映射字段） */
export type IRDataEndpointProjection = ZodInfer<typeof EndpointProjectionSchema>;

/** 配对度量（从 source / target 行派生差值等字段） */
export type IRDataPairMeasureOperation = ZodInfer<typeof PairMeasureOperationSchema>;

/** 关系变换（从数据动态派生 relation rows） */
export type IRDataRelateTransform = ZodInfer<typeof RelateTransformSchema>;

/** density 带宽策略（Silverman 默认或显式正数带宽） */
export type IRDataDensityBandwidth = ZodInfer<typeof DensityBandwidthSchema>;

/** density 变换（一维 KDE 采样，改行数） */
export type IRDataDensityTransform = ZodInfer<typeof DensityTransformSchema>;

/** smooth 变换（回归趋势线采样，改行数） */
export type IRDataSmoothTransform = ZodInfer<typeof SmoothTransformSchema>;

/** 内置数据变换操作联合 IR */
export type IRDataBuiltinTransform = ZodInfer<typeof BuiltinTransformSchema>;
