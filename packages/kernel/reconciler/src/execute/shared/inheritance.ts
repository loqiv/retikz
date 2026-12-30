import type { CanonicalScopeInheritance } from '@retikz/core';
import { isJsonStructurallyEqual } from '@retikz/foundation';

/** 比较两份作用域继承环境（主题、类表、作用域累积值与最终默认值）是否等价，避免 reset 差异被合并结果掩盖 */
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
      isJsonStructurallyEqual(previous.theme.defaults, current.theme.defaults) &&
      isJsonStructurallyEqual(previous.theme.classes, current.theme.classes));
  if (!sameTheme) return false;
  const sameScopeDefaults =
    previous.scopeDefaults === current.scopeDefaults ||
    isJsonStructurallyEqual(previous.scopeDefaults, current.scopeDefaults);
  if (!sameScopeDefaults) return false;
  return previous.defaults === current.defaults || isJsonStructurallyEqual(previous.defaults, current.defaults);
};
