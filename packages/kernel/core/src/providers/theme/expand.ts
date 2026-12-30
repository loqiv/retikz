import type { NonEmptyReadonlyArray, PropertyPath } from '@retikz/foundation';
import { formatPropertyPath } from '@retikz/foundation';

import { RetikzCoreError, RetikzCoreErrorCode } from '../../error';
import type { IRDropShadow, IRThemeTokens } from '../../schemas';
import type {
  CanonicalRadiusScale,
  CanonicalSpacingScale,
  CanonicalStrokeScale,
  CanonicalThemeColorTokens,
  CanonicalThemePaletteTokens,
  CanonicalThemeShadow,
  CanonicalThemeShadowTokens,
  PlainCssColorValue,
  ThemeBackgroundColorKey,
  ThemeEmphasisColorKey,
  ThemeForegroundColorKey,
  ThemeShadowTier,
  ThemeStatusColorKey,
} from '../../shared';
import {
  BACKGROUND_COLOR_KEYS,
  DEFAULT_SHADOW_COLOR,
  EMPHASIS_COLOR_KEYS,
  FOREGROUND_COLOR_KEYS,
  SHADOW_TOKEN_KEYS,
  STATUS_COLOR_KEYS,
  collectColorTokenCandidates,
  formatInvalidTokenMessage,
  lookupResolvedColorToken,
  resolvePaletteTokenRef,
} from '../../shared';
import { FULL_CORNER_RADIUS } from './builtin';

export type TokenLayerSegment = 'tokens' | 'dark';

export type TokenOrigin = Readonly<{
  layer: TokenLayerSegment;
  externalName?: string;
}>;

export type ScalarTokenKey = 'spacing' | 'radius' | 'stroke';

export const DEFAULT_TOKEN_ORIGIN: TokenOrigin = Object.freeze({ layer: 'tokens' });

const originDetails = (fieldPath: PropertyPath, origin?: TokenOrigin): Record<string, unknown> => ({
  fieldPath,
  ...(origin?.externalName === undefined ? {} : { name: origin.externalName }),
});

const assertFiniteDerivedScale = (
  domain: ScalarTokenKey,
  base: number,
  maxDerived: number,
  themePath: PropertyPath,
  origin: TokenOrigin | undefined,
): void => {
  if (Number.isFinite(base) && Number.isFinite(maxDerived)) return;
  const fieldPath: PropertyPath = [...themePath, origin?.layer ?? 'tokens', domain];
  throw new RetikzCoreError(
    RetikzCoreErrorCode.Resolve,
    `Theme ${domain} seed '${base}' at '${formatPropertyPath(fieldPath)}' overflows derived scale values to a non-finite number.`,
    { details: originDetails(fieldPath, origin) },
  );
};

export const deriveSpacingScale = (
  base: number,
  themePath: PropertyPath,
  origin: TokenOrigin | undefined,
): CanonicalSpacingScale => {
  const xl = base * 4;
  assertFiniteDerivedScale('spacing', base, xl, themePath, origin);
  return Object.freeze({
    base,
    xs: base * 0.5,
    sm: base,
    md: base * 2,
    lg: base * 3,
    xl,
  });
};

export const deriveRadiusScale = (
  base: number,
  themePath: PropertyPath,
  origin: TokenOrigin | undefined,
): CanonicalRadiusScale => {
  const lg = base * 1.5;
  assertFiniteDerivedScale('radius', base, lg, themePath, origin);
  return Object.freeze({
    base,
    none: 0,
    sm: base * 0.5,
    md: base,
    lg,
    full: FULL_CORNER_RADIUS,
  });
};

export const deriveStrokeScale = (
  base: number,
  themePath: PropertyPath,
  origin: TokenOrigin | undefined,
): CanonicalStrokeScale => {
  const thick = base * 1.5;
  assertFiniteDerivedScale('stroke', base, thick, themePath, origin);
  return Object.freeze({
    base,
    thin: base * 0.5,
    normal: base,
    thick,
  });
};

export const freezePalettes = (
  palette: NonNullable<IRThemeTokens['palette']>,
  themePath: PropertyPath,
  paletteOrigins: ReadonlyMap<string, TokenOrigin>,
): CanonicalThemePaletteTokens => {
  const out: Record<string, NonEmptyReadonlyArray<PlainCssColorValue>> = {};
  for (const [key, colors] of Object.entries(palette)) {
    const minLength = key === 'sequential' || key === 'diverging' ? 2 : 1;
    if (colors.length < minLength) {
      const origin = paletteOrigins.get(key) ?? DEFAULT_TOKEN_ORIGIN;
      const fieldPath: PropertyPath = [...themePath, origin.layer, 'palette', key];
      throw new RetikzCoreError(
        RetikzCoreErrorCode.Resolve,
        minLength === 2
          ? `Theme palette '${key}' must contain at least 2 colors.`
          : `Theme palette '${key}' must not be empty.`,
        { details: originDetails(fieldPath, origin) },
      );
    }
    out[key] = Object.freeze([...colors]) as NonEmptyReadonlyArray<PlainCssColorValue>;
  }
  return Object.freeze(out) as CanonicalThemePaletteTokens;
};

const resolvePaletteRef = (
  rawRef: string,
  trimmedRef: string,
  palettes: CanonicalThemePaletteTokens,
  fieldPath: PropertyPath,
  origin?: TokenOrigin,
): string => {
  try {
    return resolvePaletteTokenRef(rawRef, trimmedRef, palettes, fieldPath, RetikzCoreErrorCode.Resolve);
  } catch (cause) {
    if (origin?.externalName !== undefined && cause instanceof RetikzCoreError) {
      throw new RetikzCoreError(cause.code, cause.message, {
        details: { ...(cause.details as Record<string, unknown> | undefined), name: origin.externalName },
        cause,
      });
    }
    throw cause;
  }
};

/** 合并全部 light/dark/来源层后，一次性展开 color 域内的别名引用与循环依赖检测 */
export const expandMergedColors = (
  mergedColor: NonNullable<IRThemeTokens['color']>,
  palettes: CanonicalThemePaletteTokens,
  themePath: PropertyPath,
  colorOrigins: ReadonlyMap<string, TokenOrigin>,
): CanonicalThemeColorTokens => {
  const rawMap = new Map<string, string>();
  const pathMap = new Map<string, PropertyPath>();

  for (const key of FOREGROUND_COLOR_KEYS) {
    const tokenKey = `$color.foreground.${key}`;
    const origin = colorOrigins.get(tokenKey) ?? DEFAULT_TOKEN_ORIGIN;
    rawMap.set(tokenKey, mergedColor.foreground![key]!);
    pathMap.set(tokenKey, [...themePath, origin.layer, 'color', 'foreground', key]);
  }
  for (const key of BACKGROUND_COLOR_KEYS) {
    const tokenKey = `$color.background.${key}`;
    const origin = colorOrigins.get(tokenKey) ?? DEFAULT_TOKEN_ORIGIN;
    rawMap.set(tokenKey, mergedColor.background![key]!);
    pathMap.set(tokenKey, [...themePath, origin.layer, 'color', 'background', key]);
  }
  for (const key of EMPHASIS_COLOR_KEYS) {
    const tokenKey = `$color.emphasis.${key}`;
    const origin = colorOrigins.get(tokenKey) ?? DEFAULT_TOKEN_ORIGIN;
    rawMap.set(tokenKey, mergedColor.emphasis![key]!);
    pathMap.set(tokenKey, [...themePath, origin.layer, 'color', 'emphasis', key]);
  }
  for (const key of STATUS_COLOR_KEYS) {
    const tokenKey = `$color.status.${key}`;
    const origin = colorOrigins.get(tokenKey) ?? DEFAULT_TOKEN_ORIGIN;
    rawMap.set(tokenKey, mergedColor.status![key]!);
    pathMap.set(tokenKey, [...themePath, origin.layer, 'color', 'status', key]);
  }
  for (const [key, value] of Object.entries(mergedColor.custom ?? {})) {
    const tokenKey = `$color.custom.${key}`;
    const origin = colorOrigins.get(tokenKey) ?? DEFAULT_TOKEN_ORIGIN;
    rawMap.set(tokenKey, value);
    pathMap.set(tokenKey, [...themePath, origin.layer, 'color', 'custom', key]);
  }

  const resolved = new Map<string, string>();
  const visiting: Array<string> = [];

  const expand = (tokenKey: string, originPath: PropertyPath, originMeta: TokenOrigin | undefined): string => {
    const cached = resolved.get(tokenKey);
    if (cached !== undefined) return cached;

    const cycleIndex = visiting.indexOf(tokenKey);
    if (cycleIndex !== -1) {
      const cycle = [...visiting.slice(cycleIndex), tokenKey].join(' -> ');
      throw new RetikzCoreError(
        RetikzCoreErrorCode.Resolve,
        `Cyclic theme color token alias detected at '${formatPropertyPath(originPath)}': ${cycle}.`,
        { details: { ...originDetails(originPath, originMeta), cycle: [...visiting.slice(cycleIndex), tokenKey] } },
      );
    }

    const raw = rawMap.get(tokenKey);
    if (raw === undefined) {
      const allColorCandidates = collectColorTokenCandidates(mergedColor.custom);
      throw new RetikzCoreError(
        RetikzCoreErrorCode.Resolve,
        formatInvalidTokenMessage('color', tokenKey, allColorCandidates, { location: formatPropertyPath(originPath) }),
        { details: { ...originDetails(originPath, originMeta), token: tokenKey, available: allColorCandidates } },
      );
    }

    const trimmed = raw.trim();
    if (!trimmed.startsWith('$')) {
      resolved.set(tokenKey, raw);
      return raw;
    }

    const currentOrigin = colorOrigins.get(tokenKey) ?? originMeta;
    const currentPath = pathMap.get(tokenKey) ?? originPath;
    if (trimmed.startsWith('$palette.')) {
      const value = resolvePaletteRef(raw, trimmed, palettes, currentPath, currentOrigin);
      resolved.set(tokenKey, value);
      return value;
    }

    visiting.push(tokenKey);
    try {
      const value = expand(trimmed, currentPath, currentOrigin);
      resolved.set(tokenKey, value);
      return value;
    } finally {
      visiting.pop();
    }
  };

  for (const [tokenKey, fieldPath] of pathMap.entries()) {
    expand(tokenKey, fieldPath, colorOrigins.get(tokenKey));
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
  colors: CanonicalThemeColorTokens,
  palettes: CanonicalThemePaletteTokens,
  fieldPath: PropertyPath,
  origin?: TokenOrigin,
): string => {
  const trimmed = ref.trim();
  if (!trimmed.startsWith('$')) return ref;
  if (trimmed.startsWith('$palette.')) return resolvePaletteRef(ref, trimmed, palettes, fieldPath, origin);

  const found = lookupResolvedColorToken(trimmed, colors);
  if (found !== undefined) return found;

  const candidates = collectColorTokenCandidates(colors.custom);
  throw new RetikzCoreError(
    RetikzCoreErrorCode.Resolve,
    formatInvalidTokenMessage('color', ref, candidates, { location: formatPropertyPath(fieldPath) }),
    { details: { ...originDetails(fieldPath, origin), token: ref, available: candidates } },
  );
};

export const resolveShadowTiers = (
  mergedShadow: NonNullable<IRThemeTokens['shadow']>,
  colors: CanonicalThemeColorTokens,
  palettes: CanonicalThemePaletteTokens,
  themePath: PropertyPath,
  shadowOrigins: ReadonlyMap<ThemeShadowTier, TokenOrigin>,
): CanonicalThemeShadowTokens => {
  const out = {} as Record<ThemeShadowTier, CanonicalThemeShadow | null>;
  for (const tier of SHADOW_TOKEN_KEYS) {
    const entry = mergedShadow[tier];
    if (entry === undefined || entry === 'none') {
      out[tier] = null;
      continue;
    }
    const spec: IRDropShadow = entry;
    const origin = shadowOrigins.get(tier) ?? DEFAULT_TOKEN_ORIGIN;
    const resolvedColor: PlainCssColorValue =
      spec.color === undefined
        ? DEFAULT_SHADOW_COLOR
        : (lookupExpandedColor(
            spec.color,
            colors,
            palettes,
            [...themePath, origin.layer, 'shadow', tier, 'color'],
            origin,
          ) as PlainCssColorValue);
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
