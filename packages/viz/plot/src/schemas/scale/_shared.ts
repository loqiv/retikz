import { BuiltinDataScale, ScaleOperationSchema } from '@retikz/data';
import { createOpenStringSchema, NonBlankStringSchema } from '@retikz/foundation';
import type { OpenString } from '@retikz/foundation';
import { number, tuple } from 'zod';

/** 内置比例尺类型集合，用于自定义比例尺排除内置保留标识 */
export const BUILTIN_SCALE_TYPES = new Set<string>(Object.values(BuiltinDataScale));

/** 二元数值范围原语，供连续比例尺定义域与输出范围复用 */
export const NumericPairSchema = tuple([number(), number()]);

/** 位置比例尺名称字段片段 */
export const positionScaleNameField = NonBlankStringSchema.describe(
  'Scale name; referenced by coordinate.x / coordinate.y',
);

/** 比例尺反向输出字段片段，直接复用 Data ScaleOperation 契约 */
export const scaleReverseField = ScaleOperationSchema.shape.reverse;

/** 校验内置或已注册的自定义比例尺类型名称 */
export const PlotScaleTypeSchema = createOpenStringSchema(BuiltinDataScale).describe(
  'Built-in scale type or a custom registered scale type',
);

/** 比例尺类型，支持内置名称和已注册的自定义名称 */
export type PlotScaleType = OpenString<BuiltinDataScale>;
