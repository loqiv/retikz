import type { JsonValue } from '@retikz/foundation';
import type { ZodType } from 'zod';
import { literal, strictObject } from 'zod';

/** 组合变换的 `kind` 判别字段与必填参数 Schema，供内置及自定义变换共用同一严格对象外壳 */
export const createTransformSchema = <
  const TKind extends string,
  TParamsSchema extends ZodType<Record<string, JsonValue>, Record<string, JsonValue>>,
>(
  kind: TKind,
  paramsSchema: TParamsSchema,
) =>
  strictObject({
    kind: literal(kind).describe('Transform operation discriminator'),
    params: paramsSchema,
  });
