import { ScaleOperationSchema } from '@retikz/data';
import { NonBlankStringSchema } from '@retikz/foundation';
import { number, tuple } from 'zod';

/** 二元数值范围原语，供连续比例尺定义域与输出范围复用 */
export const NumericPairSchema = tuple([number(), number()]);

/** 位置比例尺名称字段片段 */
export const positionScaleNameField = NonBlankStringSchema.describe(
  'Scale name; referenced by coordinate.x / coordinate.y',
);

/** 比例尺反向输出字段片段，直接复用 Data ScaleOperation 契约 */
export const scaleReverseField = ScaleOperationSchema.shape.reverse;
