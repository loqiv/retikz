import type { PropertyPath } from '@retikz/foundation';
import { formatPropertyPath } from '@retikz/foundation';
import { ZodError, strictObject } from 'zod';

import type { CanonicalTheme, ThemeDefinition, ThemeOverrides } from '../contract';
import { RetikzCoreError, RetikzCoreErrorCode } from '../error';
import {
  getDefaultCoreThemeTokens,
  mergeThemeTokens,
  resolveCoreThemeTokens,
  resolveThemeRegistry,
} from '../providers';
import type { IRStyleDefaults, IRTheme, IRThemeClasses, IRThemeTokens } from '../schemas';
import { StyleDefaultsSchema, ThemeClassesSchema, ThemeTokensSchema } from '../schemas';
import { ThemeMode } from '../shared';
import type { CompositeRegistry } from './composite';
import { registerFatalProbeError, unwrapZodIssue } from './diagnostics';
import { assertClassValue, inspectInlineDefaultsKeys, resolveCompositeDefaultsMap } from './style/class';
import {
  getDefaultCoreThemeDefaults,
  mergeRawStyleDefaults,
  readOwnClassDefaults,
  resolveCoreThemeClasses,
  resolveCoreThemeDefaults,
} from './style/defaults';

const ThemeOverridesRuntimeSchema = strictObject({
  tokens: ThemeTokensSchema.optional(),
  dark: ThemeTokensSchema.optional(),
  defaults: StyleDefaultsSchema.optional(),
  classes: ThemeClassesSchema.optional(),
});

const EMPTY_THEME_CLASSES = resolveCoreThemeClasses();

const DEFAULT_THEME_PATH: PropertyPath = Object.freeze(['theme']);

/** 仅指定 `mode: 'dark'` 时复用的默认暗色主题单例 */
const DEFAULT_DARK_CANONICAL_THEME: CanonicalTheme = Object.freeze({
  mode: ThemeMode.Dark,
  tokens: getDefaultCoreThemeTokens(ThemeMode.Dark),
  defaults: getDefaultCoreThemeDefaults(),
  classes: EMPTY_THEME_CLASSES,
});

/** 未指定主题配置时使用的默认浅色主题（含完整 Token 集与内置默认样式） */
export const DEFAULT_CANONICAL_THEME: CanonicalTheme = Object.freeze({
  mode: ThemeMode.Light,
  tokens: getDefaultCoreThemeTokens(ThemeMode.Light),
  defaults: getDefaultCoreThemeDefaults(),
  classes: EMPTY_THEME_CLASSES,
});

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
      const error = new RetikzCoreError(
        RetikzCoreErrorCode.Contract,
        `Theme definition '${name}' returned invalid theme overrides at '${formatPropertyPath(issuePath)}': ${detail.message}`,
        { details: { fieldPath: issuePath, name }, cause },
      );
      registerFatalProbeError(error);
      throw error;
    }
    throw cause;
  }
};

/** 原始合并或编译前拦截非法自有键，避免在聚合时静默丢弃；返回是否存在复合默认通道键 */
const inspectInlineThemeKeys = (theme: IRTheme, path: PropertyPath): boolean => {
  let hasCompositeKeys = false;
  if (theme.defaults !== undefined && inspectInlineDefaultsKeys(theme.defaults, [...path, 'defaults'], false)) {
    hasCompositeKeys = true;
  }
  if (theme.classes === undefined) return hasCompositeKeys;
  for (const key in theme.classes) {
    if (!Object.hasOwn(theme.classes, key)) continue;
    const fieldPath = [...path, 'classes', key];
    assertClassValue(key, fieldPath);
    if (inspectInlineDefaultsKeys(theme.classes[key], fieldPath, false)) hasCompositeKeys = true;
  }
  return hasCompositeKeys;
};

/** 先按来源独立校验全部复合通道，包括未被任何元素引用的类 */
const resolveThemeStyleSource = (
  source: ThemeOverrides,
  path: PropertyPath,
  composites: CompositeRegistry | undefined,
  name?: string,
): ThemeOverrides => {
  if (composites === undefined) return source;
  const origin = name === undefined ? ({ kind: 'inline' } as const) : ({ kind: 'external', name } as const);
  const defaults =
    source.defaults === undefined
      ? undefined
      : resolveCompositeDefaultsMap(source.defaults, { ...origin, composites, path: [...path, 'defaults'] });
  let classes = source.classes;
  if (classes !== undefined) {
    for (const key of Object.keys(classes)) {
      const entry = classes[key];
      const validated = resolveCompositeDefaultsMap(entry, { ...origin, composites, path: [...path, 'classes', key] });
      if (validated === entry) continue;
      if (classes === source.classes) classes = { ...classes };
      classes[key] = validated;
    }
  }
  return defaults === source.defaults && classes === source.classes ? source : { ...source, defaults, classes };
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
    inspectInlineThemeKeys(layer, DEFAULT_THEME_PATH);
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
  let classes: IRThemeClasses | undefined;

  for (const layer of layers) {
    if (layer === undefined) continue;
    if (layer.name !== undefined) name = layer.name;
    if (layer.mode !== undefined) mode = layer.mode;
    if (layer.tokens !== undefined) tokens = mergeThemeTokens(tokens, layer.tokens);
    if (layer.dark !== undefined) dark = mergeThemeTokens(dark, layer.dark);
    if (layer.defaults !== undefined) defaults = mergeRawStyleDefaults(defaults, layer.defaults);
    if (layer.classes !== undefined) {
      classes ??= {};
      for (const key of Object.keys(layer.classes)) {
        const entry = layer.classes[key];
        const previous = readOwnClassDefaults(classes, key);
        classes[key] = mergeRawStyleDefaults(previous, entry) ?? entry;
      }
    }
  }

  if (
    name === undefined &&
    mode === undefined &&
    tokens === undefined &&
    dark === undefined &&
    defaults === undefined &&
    classes === undefined
  ) {
    return undefined;
  }

  return {
    ...(name === undefined ? {} : { name }),
    ...(mode === undefined ? {} : { mode }),
    ...(tokens === undefined ? {} : { tokens }),
    ...(dark === undefined ? {} : { dark }),
    ...(defaults === undefined ? {} : { defaults }),
    ...(classes === undefined ? {} : { classes }),
  };
};

/**
 * 解析场景根级主题配置，得到全局唯一的规范化主题（含完整 Token 集与已合并默认样式）
 * @description 按 CSS `:root` / `.dark` 同构顺序层叠内置、外部与内联 `tokens` / `dark`，并按 `builtin < external < inline` 合并 `defaults`
 * @param sparse 场景根级稀疏主题配置；省略时返回默认浅色主题
 * @param path 主题配置路径（用于结构化诊断定位，默认 `['theme']`）
 * @param definitions 可用的外部主题定义注册表；省略时使用默认空注册表
 * @param composites 当前场景复合组件注册表，省略时跳过领域校验
 * @returns 合并、展开别名与档位并冻结后的全局 `CanonicalTheme`
 * @throws 主题名称未注册、定义返回值非法或颜色别名存在环/悬空引用时抛出 `RetikzCoreError`
 */
export const resolveTheme = (
  sparse: IRTheme | undefined,
  path: PropertyPath = DEFAULT_THEME_PATH,
  definitions?: ReadonlyMap<string, ThemeDefinition>,
  composites?: CompositeRegistry,
): CanonicalTheme => {
  if (sparse === undefined) return DEFAULT_CANONICAL_THEME;

  const name = sparse.name;
  const mode = sparse.mode ?? ThemeMode.Light;
  const isDark = mode === ThemeMode.Dark;
  const hasActiveInlineTokens = sparse.tokens !== undefined || (isDark && sparse.dark !== undefined);
  const hasInlineDefaults = sparse.defaults !== undefined || sparse.classes !== undefined;
  const hasInlineCompositeKeys = hasInlineDefaults && inspectInlineThemeKeys(sparse, path);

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

    external = resolveThemeStyleSource(validateExternalOverrides(name, rawExternal, path), path, composites, name);
  }

  const inline = hasInlineCompositeKeys ? resolveThemeStyleSource(sparse, path, composites) : sparse;

  const hasActiveExternalTokens = external?.tokens !== undefined || (isDark && external?.dark !== undefined);
  const tokens =
    !hasActiveExternalTokens && !hasActiveInlineTokens
      ? getDefaultCoreThemeTokens(mode)
      : resolveCoreThemeTokens(mode, external, inline, path, name);
  const defaults = resolveCoreThemeDefaults(external?.defaults, inline.defaults);
  const classes =
    external?.classes === undefined && inline.classes === undefined
      ? EMPTY_THEME_CLASSES
      : resolveCoreThemeClasses(external?.classes, inline.classes);

  return Object.freeze({
    ...(name === undefined ? {} : { name }),
    mode,
    tokens,
    defaults,
    classes,
  });
};
