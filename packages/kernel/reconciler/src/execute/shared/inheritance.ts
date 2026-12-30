import type { CanonicalScopeInheritance } from '@retikz/core';
import { isJsonStructurallyEqual } from '@retikz/foundation';

/**
 * 比较两份作用域继承环境是否等价
 * @description 按成本由低到高依次检查 `theme`（通常引用命中或 `mode` / `name` 快速短路）、`scopeDefaults`（轻量增量）与最终 `defaults`
 */
export const isInheritanceEqual = (
  previous: CanonicalScopeInheritance | undefined,
  current: CanonicalScopeInheritance | undefined,
): boolean => {
  if (previous === current) return true;
  if (previous === undefined || current === undefined) return false;
  const sameTheme =
    previous.theme === current.theme ||
    (previous.theme.name === current.theme.name &&
      previous.theme.mode === current.theme.mode &&
      isJsonStructurallyEqual(previous.theme.tokens, current.theme.tokens) &&
      isJsonStructurallyEqual(previous.theme.defaults, current.theme.defaults));
  if (!sameTheme) return false;
  const sameScopeDefaults =
    previous.scopeDefaults === current.scopeDefaults ||
    isJsonStructurallyEqual(previous.scopeDefaults, current.scopeDefaults);
  if (!sameScopeDefaults) return false;
  return previous.defaults === current.defaults || isJsonStructurallyEqual(previous.defaults, current.defaults);
};
