import type { PropertyPath } from '@retikz/foundation';
import { formatPropertyPath } from '@retikz/foundation';
import { ZodError, strictObject } from 'zod';

import type { ThemeDefinition, ThemeTokenOverrides } from '../contract';
import { RetikzCoreError, RetikzCoreErrorCode } from '../error';
import { getDefaultCoreThemeTokens, resolveCoreThemeTokens, resolveThemeRegistry } from '../providers';
import type { IRTheme } from '../schemas';
import { ThemeTokensSchema } from '../schemas';
import type { CanonicalTheme } from '../shared';
import { ThemeMode } from '../shared';

const ThemeTokenOverridesRuntimeSchema = strictObject({
  tokens: ThemeTokensSchema.optional(),
  dark: ThemeTokensSchema.optional(),
});

const DEFAULT_THEME_PATH: PropertyPath = Object.freeze(['theme']);

/** 未指定主题配置时使用的默认浅色主题与完整 Token 集 */
export const DEFAULT_CANONICAL_THEME: CanonicalTheme = Object.freeze({
  mode: ThemeMode.Light,
  tokens: getDefaultCoreThemeTokens(ThemeMode.Light),
});

/** 仅指定 `mode: 'dark'` 时复用的默认暗色主题单例 */
const DEFAULT_DARK_CANONICAL_THEME: CanonicalTheme = Object.freeze({
  mode: ThemeMode.Dark,
  tokens: getDefaultCoreThemeTokens(ThemeMode.Dark),
});

const validateExternalOverrides = (
  name: string,
  raw: ThemeTokenOverrides,
  fieldPath: PropertyPath,
): ThemeTokenOverrides => {
  try {
    return ThemeTokenOverridesRuntimeSchema.parse(raw);
  } catch (cause) {
    if (cause instanceof ZodError) {
      const issue = cause.issues[0];
      const issuePath: PropertyPath = [
        ...fieldPath,
        ...issue.path.filter((segment): segment is string | number => typeof segment !== 'symbol'),
      ];
      throw new RetikzCoreError(
        RetikzCoreErrorCode.Contract,
        `Theme definition '${name}' returned invalid token overrides at '${formatPropertyPath(issuePath)}': ${issue.message}`,
        { details: { fieldPath: issuePath, name }, cause },
      );
    }
    throw cause;
  }
};

/**
 * 解析场景根级主题配置，得到全局唯一的规范化主题与完整 Token 集
 * @description 按 CSS `:root` / `.dark` 同构顺序层叠内置基线、外部命名主题与内联 `tokens` / `dark`
 * @param sparse 场景根级稀疏主题配置；省略时返回默认浅色主题
 * @param path 主题配置路径（用于结构化诊断定位，默认 `['theme']`）
 * @param definitions 可用的外部主题定义注册表；省略时使用默认空注册表
 * @returns 合并、展开别名与档位并冻结后的全局 `CanonicalTheme`
 * @throws 主题名称未注册、定义返回值非法或颜色别名存在环/悬空引用时抛出 `RetikzCoreError`
 */
export const resolveTheme = (
  sparse: IRTheme | undefined,
  path: PropertyPath = DEFAULT_THEME_PATH,
  definitions?: ReadonlyMap<string, ThemeDefinition>,
): CanonicalTheme => {
  if (sparse === undefined) return DEFAULT_CANONICAL_THEME;

  const name = sparse.name;
  const mode = sparse.mode ?? ThemeMode.Light;
  const hasInline = sparse.tokens !== undefined || sparse.dark !== undefined;

  if (name === undefined && !hasInline) {
    return mode === ThemeMode.Light ? DEFAULT_CANONICAL_THEME : DEFAULT_DARK_CANONICAL_THEME;
  }

  const registry = definitions ?? resolveThemeRegistry();
  let external: ThemeTokenOverrides | undefined;
  if (name !== undefined) {
    const definition = registry.get(name);
    if (definition === undefined) {
      const available = [...registry.keys()].sort();
      throw new RetikzCoreError(
        RetikzCoreErrorCode.Resolve,
        `Theme name '${name}' is not registered at '${formatPropertyPath(path)}'.${available.length > 0 ? ` Registered themes: ${available.join(', ')}.` : ''}`,
        { details: { fieldPath: path, name, available } },
      );
    }

    let rawExternal: ThemeTokenOverrides;
    try {
      rawExternal = definition.resolve({ mode });
    } catch (cause) {
      if (cause instanceof RetikzCoreError) throw cause;
      throw new RetikzCoreError(
        RetikzCoreErrorCode.Resolve,
        `Theme name '${name}' resolution failed at '${formatPropertyPath(path)}'.`,
        { details: { fieldPath: path, name }, cause },
      );
    }

    external = validateExternalOverrides(name, rawExternal, path);
  }

  const inline: ThemeTokenOverrides | undefined = hasInline
    ? {
        ...(sparse.tokens === undefined ? {} : { tokens: sparse.tokens }),
        ...(sparse.dark === undefined ? {} : { dark: sparse.dark }),
      }
    : undefined;

  const tokens = resolveCoreThemeTokens(mode, external, inline, path);
  return Object.freeze({
    ...(name === undefined ? {} : { name }),
    mode,
    tokens,
  });
};
