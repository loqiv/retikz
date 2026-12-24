import { BuiltinDataScale, ScaleOperationSchema } from '@retikz/data';
import { createOpenStringSchema, NonBlankStringSchema } from '@retikz/foundation';
import type { OpenString } from '@retikz/foundation';
import { discriminatedUnion, strictObject, union } from 'zod';
import type { infer as ZodInfer, input as ZodInput } from 'zod';

import { BandScaleSchema, OrdinalScaleSchema, PointScaleSchema } from './categorical';
import {
  DivergingColorScaleSchema,
  QuantileColorScaleSchema,
  QuantizeColorScaleSchema,
  SequentialColorScaleSchema,
  ThresholdColorScaleSchema,
} from './color';
import {
  LinearScaleSchema,
  LogScaleSchema,
  PowScaleSchema,
  RadialScaleSchema,
  SqrtScaleSchema,
  SymlogScaleSchema,
  TimeScaleSchema,
} from './continuous';
import { DomainPaddingSchema } from './domain';

/** 内置比例尺类型集合，用于自定义比例尺排除内置保留标识 */
export const BUILTIN_SCALE_TYPES = new Set<string>(Object.values(BuiltinDataScale));

/** 校验内置或已注册的自定义比例尺类型名称 */
export const PlotScaleTypeSchema = createOpenStringSchema(BuiltinDataScale).describe(
  'Built-in scale type or a custom registered scale type',
);

/** 校验内置连续、离散、时间、颜色与分箱比例尺 */
export const ScaleSchema = discriminatedUnion('type', [
  LinearScaleSchema,
  TimeScaleSchema,
  LogScaleSchema,
  PowScaleSchema,
  SqrtScaleSchema,
  SymlogScaleSchema,
  RadialScaleSchema,
  BandScaleSchema,
  PointScaleSchema,
  OrdinalScaleSchema,
  SequentialColorScaleSchema,
  DivergingColorScaleSchema,
  QuantizeColorScaleSchema,
  ThresholdColorScaleSchema,
  QuantileColorScaleSchema,
]).describe(
  'Scale union: linear / band / point / ordinal / time / log / pow / sqrt / symlog / radial / sequential / diverging / quantize / threshold / quantile',
);

/** 校验带名称的自定义比例尺开放配置，具体结构由运行时定义校验 */
export const CustomScaleSchema = strictObject({
  type: PlotScaleTypeSchema.refine(type => !BUILTIN_SCALE_TYPES.has(type), {
    message: 'custom scale type must not collide with a built-in scale type',
  }).describe(
    'Discriminator: custom scale op type; any non-blank, non-built-in identifier registered through options.definitions.scales',
  ),
  name: NonBlankStringSchema.describe(
    'Scale name; referenced by a coordinate role or a non-positional channel scale ref',
  ),
  domain: ScaleOperationSchema.shape.domain,
  range: ScaleOperationSchema.shape.range,
  reverse: ScaleOperationSchema.shape.reverse,
  params: ScaleOperationSchema.shape.params,
  domainPadding: DomainPaddingSchema.optional(),
}).describe(
  'Custom scale op: type is any non-built-in identifier plus a name; its config is validated at lowering time against the matching ScaleDefinition supplied via options.definitions.scales',
);

/** 校验内置或自定义比例尺操作 */
export const PlotScaleOperationSchema = union([ScaleSchema, CustomScaleSchema]).describe(
  'Scale operation union: built-in scale configs plus custom type open config operations validated by a runtime ScaleDefinition at lowering',
);

/** 比例尺类型，支持内置名称和已注册的自定义名称 */
export type PlotScaleType = OpenString<BuiltinDataScale>;

/** 内置比例尺联合，包含连续、离散、时间、颜色及分箱映射类型 */
export type IRPlotScale = ZodInput<typeof ScaleSchema>;

/** 自定义比例尺配置，运行时由 `ScaleDefinition` 精确校验并解析 */
export type IRPlotCustomScale = ZodInfer<typeof CustomScaleSchema>;

/** 比例尺操作，包含内置比例尺配置或自定义比例尺配置 */
export type IRPlotScaleOperation = ZodInput<typeof PlotScaleOperationSchema>;
