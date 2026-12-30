import { hasClassPathChannelColor } from '@retikz/core';
import type { CanonicalScopeInheritance, MergedStyleDefaults } from '@retikz/core';
import { isJsonStructurallyEqual } from '@retikz/foundation';

const isDefaultsChannelEqual = (
  previous: MergedStyleDefaults | undefined,
  current: MergedStyleDefaults | undefined,
): boolean =>
  previous === current ||
  (hasClassPathChannelColor(previous?.path) === hasClassPathChannelColor(current?.path) &&
    isJsonStructurallyEqual(previous, current));

/** 比较两份作用域继承环境（主题、类表、作用域累积值与最终默认值）是否等价，避免 reset 与类色通道差异被合并结果掩盖 */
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
  if (!isDefaultsChannelEqual(previous.scopeDefaults, current.scopeDefaults)) return false;
  return isDefaultsChannelEqual(previous.defaults, current.defaults);
};
