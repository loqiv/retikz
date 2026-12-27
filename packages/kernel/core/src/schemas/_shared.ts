import { NonBlankStringSchema } from '@retikz/foundation';

/** 创建排除指定内置关键字的非空名称 schema，并在 JSON Schema 中同步导出 `not.enum` 互斥约束 */
export const createExcludedNameSchema = (excluded: ReadonlyArray<string>, error: string) => {
  const excludedSet: ReadonlySet<string> = new Set(excluded);
  return NonBlankStringSchema.refine(value => !excludedSet.has(value), { error }).meta({
    not: { enum: [...excluded] },
  });
};
