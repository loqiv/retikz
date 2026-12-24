import { ScaleOperationSchema } from '@retikz/data';
import { boolean, number, tuple } from 'zod';

/** 二元数值范围原语，供连续比例尺定义域与输出范围复用 */
export const NumericPairSchema = tuple([number(), number()]);

/** 比例尺反向输出字段片段，直接复用 Data ScaleOperation 契约 */
export const scaleReverseField = ScaleOperationSchema.shape.reverse;

/** 连续比例尺共享的 `nice` 与 `clamp` 字段片段 */
export const niceClampShape = {
  nice: boolean().optional().describe('Round the domain outward to nice human-readable boundaries; default false'),
  clamp: boolean().optional().describe('Clamp out-of-domain inputs to the range ends; default false'),
} as const;
