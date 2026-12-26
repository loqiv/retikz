import { JsonObjectSchema, NonBlankStringSchema } from '@retikz/foundation';
import { array, boolean, number, strictObject, string, union } from 'zod';
import type { input } from 'zod';

import { ScalarValueSchema } from '../model';

/** 比例尺输出值域 */
export const ScaleRangeSchema = union([array(number()).min(1), array(string()).min(1)]);

/** 数据比例尺操作配置 */
export const ScaleOperationSchema = strictObject({
  kind: NonBlankStringSchema.describe('Registered scale kind'),
  domain: array(ScalarValueSchema)
    .optional()
    .describe('Explicit input domain; omitted domains use the supplied samples'),
  range: ScaleRangeSchema.optional().describe('Explicit homogeneous scalar output range'),
  reverse: boolean()
    .optional()
    .describe('Reverse the output mapping direction while keeping input domain order unchanged; defaults to false'),
  params: JsonObjectSchema.optional().describe('JSON parameters interpreted by the registered mapping definition'),
});

/** 宿主无关的标量映射声明 IR */
export type IRDataScaleOperation = input<typeof ScaleOperationSchema>;
