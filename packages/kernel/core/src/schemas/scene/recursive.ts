import type { ZodType } from 'zod';

import { RetikzCoreError, RetikzCoreErrorCode } from '../../error';
import type { IRChild } from './scene';

let recursiveChildSchema: ZodType<IRChild, IRChild> | null = null;

/** 注册 `scope.children` 使用的递归 child schema，供内部装配 Scene 与 Scope 的双向递归关系 */
export const registerRecursiveChildSchema = (schema: ZodType<IRChild, IRChild>): void => {
  recursiveChildSchema = schema;
};

/** 读取已注册的递归 child schema，供 `ScopeSchema` 的 lazy 分支解析 `children` 时调用；未注册时抛出 `RetikzCoreError` */
export const requireRecursiveChildSchema = (): ZodType<IRChild, IRChild> => {
  if (!recursiveChildSchema) {
    throw new RetikzCoreError(
      RetikzCoreErrorCode.Schema,
      'ScopeSchema: ChildSchema not registered yet; ensure scene schema is loaded',
    );
  }

  return recursiveChildSchema;
};
