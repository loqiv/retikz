import type { JsonValue } from '@retikz/foundation';
import type { ZodType } from 'zod';
import { literal, strictObject } from 'zod';

/**
 * 组合变换的 `kind` 判别字段与参数 Schema，供内置及自定义变换共用同一严格对象外壳
 * @template TKind 变换操作的固定注册名称
 * @template TParamsSchema 参数对象的输入与解析契约
 * @param kind 变换操作的固定名称
 * @param paramsSchema 参数对象的 Schema，保留其默认值与校验约束
 * @returns 包含 `kind` 和必填 `params` 的严格对象 Schema
 */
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
