import { JsonObjectSchema, NonBlankStringSchema } from '@retikz/foundation';
import { enum as zodEnum, strictObject } from 'zod';
import type { infer as ZodInfer } from 'zod';

import { GraphStatus } from '../shared';

/** 校验 Entity 与 Relation 共享的语义状态 */
export const GraphStatusSchema = zodEnum(GraphStatus).describe('Closed Graph semantic status.');

/** 校验 Graph 成员谓词引用，包含已注册谓词名及可选 JSON 参数 */
export const GraphPredicateReferenceSchema = strictObject({
  name: NonBlankStringSchema.describe('Registered member predicate definition name.'),
  params: JsonObjectSchema.optional().describe('JSON parameters validated by the selected predicate definition.'),
}).describe('Reference to one registered Graph member predicate and its JSON parameters.');

export type IRGraphPredicateReference = ZodInfer<typeof GraphPredicateReferenceSchema>;
