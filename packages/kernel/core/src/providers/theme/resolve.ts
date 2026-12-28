import type { NonEmptyReadonlyArray, PropertyPath } from '@retikz/foundation';
import { formatPropertyPath } from '@retikz/foundation';

import type { ThemeTokenOverrides } from '../../contract';
import { RetikzCoreError, RetikzCoreErrorCode } from '../../error';
import type { IRCustomDropShadow, IRThemeTokens } from '../../schemas';
import type {
  PlainCssColorValue,
  ResolvedRadiusScale,
  ResolvedSpacingScale,
  ResolvedStrokeScale,
  ResolvedThemeColorTokens,
  ResolvedThemeFontTokens,
  ResolvedThemePaletteTokens,
  ResolvedThemeShadow,
  ResolvedThemeShadowTokens,
  ResolvedThemeTokens,
  ThemeBackgroundColorKey,
  ThemeEmphasisColorKey,
  ThemeForegroundColorKey,
  ThemeShadowTier,
  ThemeStatusColorKey,
} from '../../shared';
import {
  BACKGROUND_COLOR_KEYS,
  BUILTIN_COLOR_TOKEN_REFS,
  DEFAULT_SHADOW_COLOR,
  EMPHASIS_COLOR_KEYS,
  FOREGROUND_COLOR_KEYS,
  SHADOW_TOKEN_KEYS,
  STATUS_COLOR_KEYS,
  ThemeMode,
  formatInvalidPaletteTokenMessage,
  formatInvalidTokenMessage,
  parsePaletteTokenRef,
} from '../../shared';
import { BUILTIN_DARK_TOKENS, BUILTIN_LIGHT_TOKENS, FULL_CORNER_RADIUS } from './builtin';

const mergeDefinedRecord = <TRecord extends Record<string, unknown>>(
  base: TRecord | undefined,
  override: TRecord | undefined,
): TRecord | undefined => {
  if (override === undefined) return base;
  if (base === undefined) {
    const out: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(override)) {
      if (value !== undefined) out[key] = value;
    }
    return Object.keys(out).length > 0 ? (out as TRecord) : undefined;
  }
  const out: Record<string, unknown> = { ...base };
  for (const [key, value] of Object.entries(override)) {
    if (value !== undefined) out[key] = value;
  }
  return out as TRecord;
};

/**
 * 按域和子组浅合并两份稀疏 `IRThemeTokens`
 * @description `color` 的 4 个内置子组与 `custom` 逐键覆盖，`palette` 颜色数组整体替换，标量 Seed 与 `shadow` 档位整体替换
 * @param base 基础稀疏 Token 配置
 * @param override 覆盖层稀疏 Token 配置（同名非 `undefined` 字段覆盖基础值）
 * @returns 合并后的稀疏 Token 配置；两者均省略时返回 `undefined`
 */
export const mergeThemeTokens = (
  base: IRThemeTokens | undefined,
  override: IRThemeTokens | undefined,
): IRThemeTokens | undefined => {
  if (override === undefined) return base;
  if (base === undefined) return override;

  let color: IRThemeTokens['color'];
  if (base.color !== undefined || override.color !== undefined) {
    const foreground = mergeDefinedRecord(base.color?.foreground, override.color?.foreground);
    const background = mergeDefinedRecord(base.color?.background, override.color?.background);
    const emphasis = mergeDefinedRecord(base.color?.emphasis, override.color?.emphasis);
    const status = mergeDefinedRecord(base.color?.status, override.color?.status);
    const custom = mergeDefinedRecord(base.color?.custom, override.color?.custom);
    const mergedColor = {
      ...(foreground === undefined ? {} : { foreground }),
      ...(background === undefined ? {} : { background }),
      ...(emphasis === undefined ? {} : { emphasis }),
      ...(status === undefined ? {} : { status }),
      ...(custom === undefined ? {} : { custom }),
    };
    if (Object.keys(mergedColor).length > 0) color = mergedColor;
  }

  const palette = mergeDefinedRecord(
    base.palette as Record<string, unknown> | undefined,
    override.palette as Record<string, unknown> | undefined,
  ) as IRThemeTokens['palette'];

  const font = mergeDefinedRecord(
    base.font as Record<string, unknown> | undefined,
    override.font as Record<string, unknown> | undefined,
  ) as IRThemeTokens['font'];

  const shadow = mergeDefinedRecord(
    base.shadow as Record<string, unknown> | undefined,
    override.shadow as Record<string, unknown> | undefined,
  ) as IRThemeTokens['shadow'];

  return {
    ...(color === undefined ? {} : { color }),
    ...(palette !== undefined ? { palette } : {}),
    ...(font !== undefined ? { font } : {}),
    ...(override.spacing !== undefined
      ? { spacing: override.spacing }
      : base.spacing !== undefined
        ? { spacing: base.spacing }
        : {}),
    ...(override.radius !== undefined
      ? { radius: override.radius }
      : base.radius !== undefined
        ? { radius: base.radius }
        : {}),
    ...(override.stroke !== undefined
      ? { stroke: override.stroke }
      : base.stroke !== undefined
        ? { stroke: base.stroke }
        : {}),
    ...(shadow !== undefined ? { shadow } : {}),
  };
};

const deriveSpacingScale = (base: number): ResolvedSpacingScale =>
  Object.freeze({
    base,
    xs: base * 0.5,
    sm: base,
    md: base * 2,
    lg: base * 3,
    xl: base * 4,
  });

const deriveRadiusScale = (base: number): ResolvedRadiusScale =>
  Object.freeze({
    base,
    none: 0,
    sm: base * 0.5,
    md: base,
    lg: base * 1.5,
    full: FULL_CORNER_RADIUS,
  });

const deriveStrokeScale = (base: number): ResolvedStrokeScale =>
  Object.freeze({
    base,
    thin: base * 0.5,
    normal: base,
    thick: base * 1.5,
  });

type TokenLayerSegment = 'tokens' | 'dark';

const freezePalettes = (
  palette: NonNullable<IRThemeTokens['palette']>,
  themePath: PropertyPath,
  paletteOrigins: ReadonlyMap<string, TokenLayerSegment>,
): ResolvedThemePaletteTokens => {
  const out: Record<string, NonEmptyReadonlyArray<PlainCssColorValue>> = {};
  for (const [key, colors] of Object.entries(palette)) {
    if (colors.length === 0) {
      const layer = paletteOrigins.get(key) ?? 'tokens';
      throw new RetikzCoreError(RetikzCoreErrorCode.Provider, `Theme palette '${key}' must not be empty.`, {
        details: { fieldPath: [...themePath, layer, 'palette', key] },
      });
    }
    out[key] = Object.freeze([...colors]) as NonEmptyReadonlyArray<PlainCssColorValue>;
  }
  return Object.freeze(out) as ResolvedThemePaletteTokens;
};

const resolvePaletteRef = (ref: string, palettes: ResolvedThemePaletteTokens, fieldPath: PropertyPath): string => {
  const parsed = parsePaletteTokenRef(ref);
  if (parsed === null) {
    const paletteNames = Object.keys(palettes).sort();
    throw new RetikzCoreError(
      RetikzCoreErrorCode.Resolve,
      `Invalid palette token '${ref}' at '${formatPropertyPath(fieldPath)}'. Expected '$palette.<name>.<index>' with a non-negative integer index. Available palettes: ${paletteNames.join(', ')}.`,
      { details: { fieldPath, token: ref, availablePalettes: paletteNames } },
    );
  }
  const { name, index, indexText } = parsed;
  if (!Object.hasOwn(palettes, name)) {
    const paletteNames = Object.keys(palettes).sort();
    throw new RetikzCoreError(
      RetikzCoreErrorCode.Resolve,
      formatInvalidPaletteTokenMessage(ref, name, indexText, paletteNames, { location: formatPropertyPath(fieldPath) }),
      { details: { fieldPath, token: ref, availablePalettes: paletteNames } },
    );
  }
  const list = palettes[name];
  if (index >= list.length) {
    throw new RetikzCoreError(
      RetikzCoreErrorCode.Resolve,
      `Palette index out of range for '${ref}' at '${formatPropertyPath(fieldPath)}': palette '${name}' has ${list.length} color(s) (valid indices: 0..${list.length - 1}).`,
      { details: { fieldPath, token: ref, palette: name, index, length: list.length } },
    );
  }
  return list[index];
};

/** 合并全部 light/dark/来源层后，一次性展开 color 域内的别名引用与循环依赖检测 */
const expandMergedColors = (
  mergedColor: NonNullable<IRThemeTokens['color']>,
  palettes: ResolvedThemePaletteTokens,
  themePath: PropertyPath,
  colorOrigins: ReadonlyMap<string, TokenLayerSegment>,
): ResolvedThemeColorTokens => {
  const rawMap = new Map<string, string>();
  const pathMap = new Map<string, PropertyPath>();

  for (const key of FOREGROUND_COLOR_KEYS) {
    const tokenKey = `$color.foreground.${key}`;
    rawMap.set(tokenKey, mergedColor.foreground![key]!);
    pathMap.set(tokenKey, [...themePath, colorOrigins.get(tokenKey) ?? 'tokens', 'color', 'foreground', key]);
  }
  for (const key of BACKGROUND_COLOR_KEYS) {
    const tokenKey = `$color.background.${key}`;
    rawMap.set(tokenKey, mergedColor.background![key]!);
    pathMap.set(tokenKey, [...themePath, colorOrigins.get(tokenKey) ?? 'tokens', 'color', 'background', key]);
  }
  for (const key of EMPHASIS_COLOR_KEYS) {
    const tokenKey = `$color.emphasis.${key}`;
    rawMap.set(tokenKey, mergedColor.emphasis![key]!);
    pathMap.set(tokenKey, [...themePath, colorOrigins.get(tokenKey) ?? 'tokens', 'color', 'emphasis', key]);
  }
  for (const key of STATUS_COLOR_KEYS) {
    const tokenKey = `$color.status.${key}`;
    rawMap.set(tokenKey, mergedColor.status![key]!);
    pathMap.set(tokenKey, [...themePath, colorOrigins.get(tokenKey) ?? 'tokens', 'color', 'status', key]);
  }
  for (const [key, value] of Object.entries(mergedColor.custom ?? {})) {
    const tokenKey = `$color.custom.${key}`;
    rawMap.set(tokenKey, value);
    pathMap.set(tokenKey, [...themePath, colorOrigins.get(tokenKey) ?? 'tokens', 'color', 'custom', key]);
  }

  const resolved = new Map<string, string>();
  const visiting: Array<string> = [];

  const expand = (tokenKey: string, originPath: PropertyPath): string => {
    const cached = resolved.get(tokenKey);
    if (cached !== undefined) return cached;

    const cycleIndex = visiting.indexOf(tokenKey);
    if (cycleIndex !== -1) {
      const cycle = [...visiting.slice(cycleIndex), tokenKey].join(' -> ');
      throw new RetikzCoreError(
        RetikzCoreErrorCode.Resolve,
        `Cyclic theme color token alias detected at '${formatPropertyPath(originPath)}': ${cycle}.`,
        { details: { fieldPath: originPath, cycle: [...visiting.slice(cycleIndex), tokenKey] } },
      );
    }

    const raw = rawMap.get(tokenKey);
    if (raw === undefined) {
      const allColorCandidates = [
        ...BUILTIN_COLOR_TOKEN_REFS,
        ...Object.keys(mergedColor.custom ?? {})
          .sort()
          .map(key => `$color.custom.${key}`),
      ];
      throw new RetikzCoreError(
        RetikzCoreErrorCode.Resolve,
        formatInvalidTokenMessage('color', tokenKey, allColorCandidates, { location: formatPropertyPath(originPath) }),
        { details: { fieldPath: originPath, token: tokenKey, available: allColorCandidates } },
      );
    }

    const trimmed = raw.trim();
    if (!trimmed.startsWith('$')) {
      resolved.set(tokenKey, raw);
      return raw;
    }

    if (trimmed.startsWith('$palette.')) {
      const value = resolvePaletteRef(trimmed, palettes, pathMap.get(tokenKey) ?? originPath);
      resolved.set(tokenKey, value);
      return value;
    }

    visiting.push(tokenKey);
    try {
      const targetPath = pathMap.get(tokenKey) ?? originPath;
      const value = expand(trimmed, targetPath);
      resolved.set(tokenKey, value);
      return value;
    } finally {
      visiting.pop();
    }
  };

  for (const [tokenKey, fieldPath] of pathMap.entries()) {
    expand(tokenKey, fieldPath);
  }

  const foreground = {} as Record<ThemeForegroundColorKey, PlainCssColorValue>;
  for (const key of FOREGROUND_COLOR_KEYS)
    foreground[key] = resolved.get(`$color.foreground.${key}`)! as PlainCssColorValue;
  const background = {} as Record<ThemeBackgroundColorKey, PlainCssColorValue>;
  for (const key of BACKGROUND_COLOR_KEYS)
    background[key] = resolved.get(`$color.background.${key}`)! as PlainCssColorValue;
  const emphasis = {} as Record<ThemeEmphasisColorKey, PlainCssColorValue>;
  for (const key of EMPHASIS_COLOR_KEYS) emphasis[key] = resolved.get(`$color.emphasis.${key}`)! as PlainCssColorValue;
  const status = {} as Record<ThemeStatusColorKey, PlainCssColorValue>;
  for (const key of STATUS_COLOR_KEYS) status[key] = resolved.get(`$color.status.${key}`)! as PlainCssColorValue;
  const custom: Record<string, PlainCssColorValue> = {};
  for (const key of Object.keys(mergedColor.custom ?? {})) {
    custom[key] = resolved.get(`$color.custom.${key}`)! as PlainCssColorValue;
  }

  return Object.freeze({
    foreground: Object.freeze(foreground),
    background: Object.freeze(background),
    emphasis: Object.freeze(emphasis),
    status: Object.freeze(status),
    custom: Object.freeze(custom),
  });
};

const lookupExpandedColor = (
  ref: string,
  colors: ResolvedThemeColorTokens,
  palettes: ResolvedThemePaletteTokens,
  fieldPath: PropertyPath,
): string => {
  const trimmed = ref.trim();
  if (!trimmed.startsWith('$')) return ref;
  if (trimmed.startsWith('$palette.')) return resolvePaletteRef(trimmed, palettes, fieldPath);

  if (trimmed.startsWith('$color.foreground.')) {
    const key = trimmed.slice('$color.foreground.'.length) as ThemeForegroundColorKey;
    if (Object.hasOwn(colors.foreground, key)) return colors.foreground[key];
  } else if (trimmed.startsWith('$color.background.')) {
    const key = trimmed.slice('$color.background.'.length) as ThemeBackgroundColorKey;
    if (Object.hasOwn(colors.background, key)) return colors.background[key];
  } else if (trimmed.startsWith('$color.emphasis.')) {
    const key = trimmed.slice('$color.emphasis.'.length) as ThemeEmphasisColorKey;
    if (Object.hasOwn(colors.emphasis, key)) return colors.emphasis[key];
  } else if (trimmed.startsWith('$color.status.')) {
    const key = trimmed.slice('$color.status.'.length) as ThemeStatusColorKey;
    if (Object.hasOwn(colors.status, key)) return colors.status[key];
  } else if (trimmed.startsWith('$color.custom.')) {
    const key = trimmed.slice('$color.custom.'.length);
    if (Object.hasOwn(colors.custom, key)) return colors.custom[key];
  }

  const candidates = [
    ...BUILTIN_COLOR_TOKEN_REFS,
    ...Object.keys(colors.custom)
      .sort()
      .map(key => `$color.custom.${key}`),
  ];
  throw new RetikzCoreError(
    RetikzCoreErrorCode.Resolve,
    formatInvalidTokenMessage('color', ref, candidates, { location: formatPropertyPath(fieldPath) }),
    { details: { fieldPath, token: ref, available: candidates } },
  );
};

const resolveShadowTiers = (
  mergedShadow: NonNullable<IRThemeTokens['shadow']>,
  colors: ResolvedThemeColorTokens,
  palettes: ResolvedThemePaletteTokens,
  themePath: PropertyPath,
  shadowOrigins: ReadonlyMap<ThemeShadowTier, TokenLayerSegment>,
): ResolvedThemeShadowTokens => {
  const out = {} as Record<ThemeShadowTier, ResolvedThemeShadow | null>;
  for (const tier of SHADOW_TOKEN_KEYS) {
    const entry = mergedShadow[tier];
    if (entry === undefined || entry === 'none') {
      out[tier] = null;
      continue;
    }
    const spec: IRCustomDropShadow = entry;
    const layer = shadowOrigins.get(tier) ?? 'tokens';
    const resolvedColor: PlainCssColorValue =
      spec.color === undefined
        ? DEFAULT_SHADOW_COLOR
        : (lookupExpandedColor(spec.color, colors, palettes, [
            ...themePath,
            layer,
            'shadow',
            tier,
            'color',
          ]) as PlainCssColorValue);
    out[tier] = Object.freeze({
      offsetX: spec.offsetX,
      offsetY: spec.offsetY,
      ...(spec.blur === undefined ? {} : { blur: spec.blur }),
      color: resolvedColor,
      ...(spec.opacity === undefined ? {} : { opacity: spec.opacity }),
    });
  }
  return Object.freeze(out);
};

const recordLayerOrigins = (
  patch: IRThemeTokens | undefined,
  layer: TokenLayerSegment,
  colorOrigins: Map<string, TokenLayerSegment>,
  paletteOrigins: Map<string, TokenLayerSegment>,
  shadowOrigins: Map<ThemeShadowTier, TokenLayerSegment>,
): void => {
  if (patch === undefined) return;
  if (patch.color !== undefined) {
    const groups: ReadonlyArray<readonly [string, Record<string, unknown> | undefined]> = [
      ['$color.foreground.', patch.color.foreground],
      ['$color.background.', patch.color.background],
      ['$color.emphasis.', patch.color.emphasis],
      ['$color.status.', patch.color.status],
      ['$color.custom.', patch.color.custom],
    ];
    for (const [prefix, group] of groups) {
      if (group === undefined) continue;
      for (const [key, value] of Object.entries(group)) {
        if (value !== undefined) colorOrigins.set(`${prefix}${key}`, layer);
      }
    }
  }
  if (patch.palette !== undefined) {
    for (const [key, value] of Object.entries(patch.palette as Record<string, unknown>)) {
      if (value !== undefined) paletteOrigins.set(key, layer);
    }
  }
  if (patch.shadow !== undefined) {
    for (const tier of SHADOW_TOKEN_KEYS) {
      if (patch.shadow[tier] !== undefined) shadowOrigins.set(tier, layer);
    }
  }
};

/**
 * 按 CSS `:root` / `.dark` 同构顺序合并内置、外部与内联 Token，展开别名与标量档位
 * @description
 * - `light`: `builtin.tokens < external.tokens < inline.tokens`
 * - `dark`: `builtin.tokens < builtin.dark < external.tokens < external.dark < inline.tokens < inline.dark`
 */
export const resolveCoreThemeTokens = (
  mode: ThemeMode,
  external?: ThemeTokenOverrides,
  inline?: ThemeTokenOverrides,
  themePath: PropertyPath = ['theme'],
): ResolvedThemeTokens => {
  const colorOrigins = new Map<string, TokenLayerSegment>();
  const paletteOrigins = new Map<string, TokenLayerSegment>();
  const shadowOrigins = new Map<ThemeShadowTier, TokenLayerSegment>();

  let merged: IRThemeTokens = BUILTIN_LIGHT_TOKENS;
  if (mode === ThemeMode.Dark) merged = mergeThemeTokens(merged, BUILTIN_DARK_TOKENS)!;
  if (external?.tokens !== undefined) {
    merged = mergeThemeTokens(merged, external.tokens)!;
    recordLayerOrigins(external.tokens, 'tokens', colorOrigins, paletteOrigins, shadowOrigins);
  }
  if (mode === ThemeMode.Dark && external?.dark !== undefined) {
    merged = mergeThemeTokens(merged, external.dark)!;
    recordLayerOrigins(external.dark, 'dark', colorOrigins, paletteOrigins, shadowOrigins);
  }
  if (inline?.tokens !== undefined) {
    merged = mergeThemeTokens(merged, inline.tokens)!;
    recordLayerOrigins(inline.tokens, 'tokens', colorOrigins, paletteOrigins, shadowOrigins);
  }
  if (mode === ThemeMode.Dark && inline?.dark !== undefined) {
    merged = mergeThemeTokens(merged, inline.dark)!;
    recordLayerOrigins(inline.dark, 'dark', colorOrigins, paletteOrigins, shadowOrigins);
  }

  const palettes = freezePalettes(merged.palette!, themePath, paletteOrigins);
  const colors = expandMergedColors(merged.color!, palettes, themePath, colorOrigins);
  const font: ResolvedThemeFontTokens = Object.freeze({
    sans: merged.font!.sans!,
    serif: merged.font!.serif!,
    mono: merged.font!.mono!,
    size: merged.font!.size!,
    lineHeight: merged.font!.lineHeight!,
  });
  const shadow = resolveShadowTiers(merged.shadow!, colors, palettes, themePath, shadowOrigins);

  return Object.freeze({
    color: colors,
    palette: palettes,
    font,
    spacing: deriveSpacingScale(merged.spacing!),
    radius: deriveRadiusScale(merged.radius!),
    stroke: deriveStrokeScale(merged.stroke!),
    shadow,
  });
};

const CORE_TOKEN_PRESETS: Readonly<Record<ThemeMode, ResolvedThemeTokens>> = Object.freeze({
  [ThemeMode.Light]: resolveCoreThemeTokens(ThemeMode.Light),
  [ThemeMode.Dark]: resolveCoreThemeTokens(ThemeMode.Dark),
});

/**
 * 返回指定明暗模式下的 Core 默认解析态 Token 集
 * @param mode 明暗模式（`'light'` 或 `'dark'`）
 * @returns 冻结的完整默认 Token 集
 */
export const getDefaultCoreThemeTokens = (mode: ThemeMode): ResolvedThemeTokens => CORE_TOKEN_PRESETS[mode];
