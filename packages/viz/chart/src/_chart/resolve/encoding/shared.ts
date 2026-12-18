import type { JsonObject } from '@retikz/foundation';

import { RetikzChartError, RetikzChartErrorCode } from '../../../error';

/** 创建携带精确编码路径的 `CHART_RESOLVE_INPUT_INVALID` 错误实例 */
export const invalidEncoding = (
  message: string,
  path: ReadonlyArray<string | number>,
  cause?: unknown,
): RetikzChartError =>
  new RetikzChartError({
    code: RetikzChartErrorCode.ResolveInputInvalid,
    message,
    details: { path },
    ...(cause === undefined ? {} : { cause }),
  });

/** 返回指定配方编码槽位在 Chart Source 中的路径 `['recipe', 'encodings', slot]` */
export const mappingPathOf = (slot: string): ReadonlyArray<string | number> => ['recipe', 'encodings', slot];

/** 将未知 JSON 值收窄为非数组普通对象，否则返回 `undefined` */
export const objectValueOf = (value: unknown): JsonObject | undefined =>
  value === null || Array.isArray(value) || typeof value !== 'object' ? undefined : (value as JsonObject);

/** 递归提取直接字段简写、对象或数组中的全部源字段名 */
export const directFieldsOf = (value: unknown): ReadonlyArray<string> => {
  if (typeof value === 'string') return [value];
  if (Array.isArray(value)) return value.flatMap(item => directFieldsOf(item));

  const object = objectValueOf(value);

  return object !== undefined && typeof object.field === 'string' ? [object.field] : [];
};

/** 判定精确字段映射的执行类别（`'direct'` / `'aggregate'` / `undefined`） */
export const mappingKindOf = (value: unknown): 'direct' | 'aggregate' | undefined => {
  if (typeof value === 'string') return 'direct';

  const object = objectValueOf(value);
  if (object === undefined) return undefined;
  if (Object.hasOwn(object, 'aggregate')) return 'aggregate';
  if (Object.hasOwn(object, 'field')) return 'direct';

  return undefined;
};

/** 读取字段映射对象上的对象形式 `scale` 绑定子对象，不存在时返回 `undefined` */
export const mappingScaleOf = (value: unknown): JsonObject | undefined => {
  const mapping = objectValueOf(value);
  return mapping === undefined ? undefined : objectValueOf(mapping.scale);
};
