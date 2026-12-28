import type { PropertyPath } from '@retikz/foundation';
import { formatPropertyPath } from '@retikz/foundation';
import { ZodError, strictObject } from 'zod';
import type { core as zodCore } from 'zod';

import type { CanonicalTheme, ThemeDefinition, ThemeOverrides } from '../contract';
import { RetikzCoreError, RetikzCoreErrorCode } from '../error';
import {
  getDefaultCoreThemeTokens,
  mergeThemeTokens,
  resolveCoreThemeTokens,
  resolveThemeRegistry,
} from '../providers';
import type { IRStyleDefaults, IRTheme, IRThemeTokens } from '../schemas';
import { StyleDefaultsSchema, ThemeTokensSchema } from '../schemas';
import { ThemeMode } from '../shared';
import { getDefaultCoreThemeDefaults, mergeRawStyleDefaults, resolveCoreThemeDefaults } from './style/defaults';

const ThemeOverridesRuntimeSchema = strictObject({
  tokens: ThemeTokensSchema.optional(),
  dark: ThemeTokensSchema.optional(),
  defaults: StyleDefaultsSchema.optional(),
});

const DEFAULT_THEME_PATH: PropertyPath = Object.freeze(['theme']);

/** 未指定主题配置时使用的默认浅色主题（含完整 Token 集与内置默认样式） */
export const DEFAULT_CANONICAL_THEME: CanonicalTheme = Object.freeze({
  mode: ThemeMode.Light,
  tokens: getDefaultCoreThemeTokens(ThemeMode.Light),
  defaults: getDefaultCoreThemeDefaults(),
});

/** 仅指定 `mode: 'dark'` 时复用的默认暗色主题单例 */
const DEFAULT_DARK_CANONICAL_THEME: CanonicalTheme = Object.freeze({
  mode: ThemeMode.Dark,
  tokens: getDefaultCoreThemeTokens(ThemeMode.Dark),
  defaults: getDefaultCoreThemeDefaults(),
});

type UnwrappedZodIssue = Readonly<{
  issue: zodCore.$ZodIssue;
  path: ReadonlyArray<PropertyKey>;
}>;

const isDiscriminatorField = (key: PropertyKey): boolean => key === 'type' || key === 'kind';

const isRootTypeMismatch = (issue: zodCore.$ZodIssue): boolean => {
  if (issue.path.length === 0 && issue.code === 'invalid_type') return true;
  if (
    issue.path.length === 1 &&
    isDiscriminatorField(issue.path[0]) &&
    (issue.code === 'invalid_value' || issue.code === 'invalid_type' || issue.code === 'custom')
  ) {
    return true;
  }
  if (issue.code === 'invalid_union') {
    return (
      issue.errors.length > 0 && issue.errors.every(branch => branch.length > 0 && branch.every(isRootTypeMismatch))
    );
  }
  return false;
};

/** 递归解包嵌套 `invalid_union` 错误并累积完整路径，保留内置自愈 Token 拼写建议与精确子路径 */
const unwrapZodIssue = (issue: zodCore.$ZodIssue, prefix: ReadonlyArray<PropertyKey> = []): UnwrappedZodIssue => {
  const currentPath = issue.path.length > 0 ? [...prefix, ...issue.path] : prefix;
  if (issue.code !== 'invalid_union') {
    return { issue, path: currentPath };
  }

  const candidates: Array<UnwrappedZodIssue> = [];
  for (const branch of issue.errors) {
    if (branch.length === 0 || branch.every(isRootTypeMismatch)) continue;
    candidates.push(unwrapZodIssue(branch[0], currentPath));
  }

  if (candidates.length === 0) return { issue, path: currentPath };
  if (candidates.length === 1) return candidates[0];

  let best = candidates[0];
  for (let index = 1; index < candidates.length; index += 1) {
    const next = candidates[index];
    if (next.path.length > best.path.length) {
      best = next;
      continue;
    }
    if (next.path.length === best.path.length) {
      const nextConcrete = next.issue.code !== 'invalid_union';
      const bestConcrete = best.issue.code !== 'invalid_union';
      if (
        (nextConcrete && !bestConcrete) ||
        (nextConcrete && bestConcrete && next.issue.message.includes('Did you mean'))
      ) {
        best = next;
      }
    }
  }
  return best;
};

const validateExternalOverrides = (name: string, raw: ThemeOverrides, fieldPath: PropertyPath): ThemeOverrides => {
  try {
    return ThemeOverridesRuntimeSchema.parse(raw);
  } catch (cause) {
    if (cause instanceof ZodError) {
      const { issue: detail, path: rawPath } = unwrapZodIssue(cause.issues[0]);
      const issuePath: PropertyPath = [
        ...fieldPath,
        ...rawPath.filter((segment): segment is string | number => typeof segment !== 'symbol'),
      ];
      throw new RetikzCoreError(
        RetikzCoreErrorCode.Contract,
        `Theme definition '${name}' returned invalid theme overrides at '${formatPropertyPath(issuePath)}': ${detail.message}`,
        { details: { fieldPath: issuePath, name }, cause },
      );
    }
    throw cause;
  }
};

/**
 * 按由外向内顺序合并多份稀疏 `IRTheme` 覆写（`tokens` / `dark` 按域合并，`defaults` 按通道递归合并）
 * @param layers 按优先级从低到高排列的稀疏主题配置
 * @returns 合并后的稀疏 `IRTheme`；仅存在单个非 `undefined` 层时直接复用其引用，全为空时返回 `undefined`
 */
export const mergeThemes = (...layers: ReadonlyArray<IRTheme | undefined>): IRTheme | undefined => {
  let first: IRTheme | undefined;
  let definedCount = 0;
  for (const layer of layers) {
    if (layer === undefined) continue;
    first ??= layer;
    definedCount += 1;
  }
  if (definedCount === 0) return undefined;
  if (definedCount === 1) return first;

  let name: IRTheme['name'];
  let mode: IRTheme['mode'];
  let tokens: IRThemeTokens | undefined;
  let dark: IRThemeTokens | undefined;
  let defaults: IRStyleDefaults | undefined;

  for (const layer of layers) {
    if (layer === undefined) continue;
    if (layer.name !== undefined) name = layer.name;
    if (layer.mode !== undefined) mode = layer.mode;
    if (layer.tokens !== undefined) tokens = mergeThemeTokens(tokens, layer.tokens);
    if (layer.dark !== undefined) dark = mergeThemeTokens(dark, layer.dark);
    if (layer.defaults !== undefined) defaults = mergeRawStyleDefaults(defaults, layer.defaults);
  }

  if (
    name === undefined &&
    mode === undefined &&
    tokens === undefined &&
    dark === undefined &&
    defaults === undefined
  ) {
    return undefined;
  }

  return {
    ...(name === undefined ? {} : { name }),
    ...(mode === undefined ? {} : { mode }),
    ...(tokens === undefined ? {} : { tokens }),
    ...(dark === undefined ? {} : { dark }),
    ...(defaults === undefined ? {} : { defaults }),
  };
};

/**
 * 解析场景根级主题配置，得到全局唯一的规范化主题（含完整 Token 集与已合并默认样式）
 * @description 按 CSS `:root` / `.dark` 同构顺序层叠内置、外部与内联 `tokens` / `dark`，并按 `builtin < external < inline` 合并 `defaults`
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
  const isDark = mode === ThemeMode.Dark;
  const hasActiveInlineTokens = sparse.tokens !== undefined || (isDark && sparse.dark !== undefined);
  const hasInlineDefaults = sparse.defaults !== undefined;

  if (name === undefined && !hasActiveInlineTokens && !hasInlineDefaults) {
    return isDark ? DEFAULT_DARK_CANONICAL_THEME : DEFAULT_CANONICAL_THEME;
  }

  const registry = definitions ?? resolveThemeRegistry();
  let external: ThemeOverrides | undefined;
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

    let rawExternal: ThemeOverrides;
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

  const inline: ThemeOverrides | undefined =
    hasActiveInlineTokens || hasInlineDefaults
      ? {
          ...(sparse.tokens === undefined ? {} : { tokens: sparse.tokens }),
          ...(isDark && sparse.dark !== undefined ? { dark: sparse.dark } : {}),
          ...(sparse.defaults === undefined ? {} : { defaults: sparse.defaults }),
        }
      : undefined;

  const hasActiveExternalTokens = external?.tokens !== undefined || (isDark && external?.dark !== undefined);
  const tokens =
    !hasActiveExternalTokens && !hasActiveInlineTokens
      ? getDefaultCoreThemeTokens(mode)
      : resolveCoreThemeTokens(mode, external, inline, path);
  const defaults = resolveCoreThemeDefaults(external?.defaults, inline?.defaults);

  return Object.freeze({
    ...(name === undefined ? {} : { name }),
    mode,
    tokens,
    defaults,
  });
};
