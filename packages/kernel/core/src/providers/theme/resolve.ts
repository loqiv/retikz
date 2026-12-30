import type { PropertyPath } from '@retikz/foundation';

import type { ThemeOverrides } from '../../contract';
import type { IRThemeTokens } from '../../schemas';
import type { ResolvedThemeFontTokens, ResolvedThemeTokens, ThemeShadowTier } from '../../shared';
import { SHADOW_TOKEN_KEYS, ThemeMode } from '../../shared';
import { BUILTIN_DARK_TOKENS, BUILTIN_LIGHT_TOKENS } from './builtin';
import type { ScalarTokenKey, TokenOrigin } from './expand';
import {
  deriveRadiusScale,
  deriveSpacingScale,
  deriveStrokeScale,
  expandMergedColors,
  freezePalettes,
  resolveShadowTiers,
} from './expand';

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

const recordLayerOrigins = (
  patch: IRThemeTokens | undefined,
  origin: TokenOrigin,
  colorOrigins: Map<string, TokenOrigin>,
  paletteOrigins: Map<string, TokenOrigin>,
  shadowOrigins: Map<ThemeShadowTier, TokenOrigin>,
  scalarOrigins: Map<ScalarTokenKey, TokenOrigin>,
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
        if (value !== undefined) colorOrigins.set(`${prefix}${key}`, origin);
      }
    }
  }
  if (patch.palette !== undefined) {
    for (const [key, value] of Object.entries(patch.palette as Record<string, unknown>)) {
      if (value !== undefined) paletteOrigins.set(key, origin);
    }
  }
  if (patch.shadow !== undefined) {
    for (const tier of SHADOW_TOKEN_KEYS) {
      if (patch.shadow[tier] !== undefined) shadowOrigins.set(tier, origin);
    }
  }
  if (patch.spacing !== undefined) scalarOrigins.set('spacing', origin);
  if (patch.radius !== undefined) scalarOrigins.set('radius', origin);
  if (patch.stroke !== undefined) scalarOrigins.set('stroke', origin);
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

/**
 * 按 CSS `:root` / `.dark` 同构顺序合并内置、外部与内联 Token，展开别名与标量档位
 * @description
 * - `light`: `builtin.tokens < external.tokens < inline.tokens`
 * - `dark`: `builtin.tokens < builtin.dark < external.tokens < external.dark < inline.tokens < inline.dark`
 */
export const resolveCoreThemeTokens = (
  mode: ThemeMode,
  external?: ThemeOverrides,
  inline?: ThemeOverrides,
  themePath: PropertyPath = ['theme'],
  externalName?: string,
): ResolvedThemeTokens => {
  const colorOrigins = new Map<string, TokenOrigin>();
  const paletteOrigins = new Map<string, TokenOrigin>();
  const shadowOrigins = new Map<ThemeShadowTier, TokenOrigin>();
  const scalarOrigins = new Map<ScalarTokenKey, TokenOrigin>();

  let merged: IRThemeTokens = BUILTIN_LIGHT_TOKENS;
  if (mode === ThemeMode.Dark) merged = mergeThemeTokens(merged, BUILTIN_DARK_TOKENS)!;
  if (external?.tokens !== undefined) {
    merged = mergeThemeTokens(merged, external.tokens)!;
    recordLayerOrigins(
      external.tokens,
      { layer: 'tokens', externalName },
      colorOrigins,
      paletteOrigins,
      shadowOrigins,
      scalarOrigins,
    );
  }
  if (mode === ThemeMode.Dark && external?.dark !== undefined) {
    merged = mergeThemeTokens(merged, external.dark)!;
    recordLayerOrigins(
      external.dark,
      { layer: 'dark', externalName },
      colorOrigins,
      paletteOrigins,
      shadowOrigins,
      scalarOrigins,
    );
  }
  if (inline?.tokens !== undefined) {
    merged = mergeThemeTokens(merged, inline.tokens)!;
    recordLayerOrigins(inline.tokens, { layer: 'tokens' }, colorOrigins, paletteOrigins, shadowOrigins, scalarOrigins);
  }
  if (mode === ThemeMode.Dark && inline?.dark !== undefined) {
    merged = mergeThemeTokens(merged, inline.dark)!;
    recordLayerOrigins(inline.dark, { layer: 'dark' }, colorOrigins, paletteOrigins, shadowOrigins, scalarOrigins);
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
    spacing: deriveSpacingScale(merged.spacing!, themePath, scalarOrigins.get('spacing')),
    radius: deriveRadiusScale(merged.radius!, themePath, scalarOrigins.get('radius')),
    stroke: deriveStrokeScale(merged.stroke!, themePath, scalarOrigins.get('stroke')),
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
