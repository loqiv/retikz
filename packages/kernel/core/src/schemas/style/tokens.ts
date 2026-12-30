import { enum as zodEnum, string, union } from 'zod';
import type { ZodType } from 'zod';

import type {
  BuiltinColorTokenRef,
  ColorTokenRef,
  CustomColorTokenRef,
  FontFamilyTokenRef,
  PaletteColorTokenRef,
  PlainCssColorValue,
  PlainFontFamilyValue,
  RadiusTokenRef,
  ShadowTokenRef,
  SpacingTokenRef,
  StrokeTokenRef,
} from '../../shared';
import {
  BUILTIN_COLOR_TOKEN_REFS,
  FONT_FAMILY_TOKEN_REFS,
  RADIUS_TOKEN_REFS,
  SHADOW_TOKEN_REFS,
  SPACING_TOKEN_REFS,
  STROKE_TOKEN_REFS,
  formatInvalidTokenMessage,
} from '../../shared';

/** 自定义 Token 键名（禁止空白、点号与 `$`） */
export const CUSTOM_TOKEN_KEY_PATTERN = /^[^\s.$]+$/;

/** 非 `$` 开头的非空普通字面量正则（同时拒绝纯空白与带前导空白的 `$token` 绕过） */
const PLAIN_NON_TOKEN_STRING_PATTERN = /^\s*[^$\s]/;

const CUSTOM_COLOR_TOKEN_PATTERN = /^\$color\.custom\.[^\s.$]+$/;

const PALETTE_COLOR_TOKEN_PATTERN = /^\$palette\.[^\s.$]+\.(?:0|[1-9]\d*)$/;

const makeEnumTokenErrorFormatter = (domain: string, candidates: ReadonlyArray<string>) => {
  const fallbackMessage = `Expected a ${domain} token (${candidates.join(', ')}).`;
  return (issue: { readonly input?: unknown }): string =>
    typeof issue.input === 'string' && issue.input.trimStart().startsWith('$')
      ? formatInvalidTokenMessage(domain, issue.input, candidates)
      : fallbackMessage;
};

/** 自定义 Token 键校验（用于 `color.custom` 与自定义 `palette` 键名） */
export const CustomTokenKeySchema = string()
  .regex(CUSTOM_TOKEN_KEY_PATTERN, {
    error: 'Custom token key must be non-empty and cannot contain whitespace, ".", or "$".',
  })
  .refine(key => key !== '__proto__', { error: 'The key "__proto__" is reserved.' })
  .meta({
    not: { const: '__proto__' },
    description: 'Custom token key (no whitespace, ".", or "$"; "__proto__" is reserved).',
  });

/** 内置 13 个语义颜色 Token 引用 */
export const BuiltinColorTokenRefSchema: ZodType<BuiltinColorTokenRef, BuiltinColorTokenRef> = zodEnum(
  BUILTIN_COLOR_TOKEN_REFS,
  { error: makeEnumTokenErrorFormatter('color', BUILTIN_COLOR_TOKEN_REFS) },
).describe('Built-in color token.');

/** 自定义颜色 Token 引用（`$color.custom.<name>`） */
export const CustomColorTokenRefSchema = string()
  .regex(CUSTOM_COLOR_TOKEN_PATTERN, {
    error: "Custom color token must match '$color.custom.<name>' (name cannot contain whitespace, '.', or '$').",
  })
  .describe("Custom color token ('$color.custom.<name>').") as ZodType<CustomColorTokenRef, CustomColorTokenRef>;

/** 色板索引颜色 Token 引用（`$palette.<name>.<index>`） */
export const PaletteColorTokenRefSchema = string()
  .regex(PALETTE_COLOR_TOKEN_PATTERN, {
    error: "Palette color token must match '$palette.<name>.<index>' where <index> is a non-negative integer.",
  })
  .describe("Palette token ('$palette.<name>.<index>').") as ZodType<PaletteColorTokenRef, PaletteColorTokenRef>;

/** 颜色域完整 Token 引用 */
export const ColorTokenRefSchema: ZodType<ColorTokenRef, ColorTokenRef> = union([
  BuiltinColorTokenRefSchema,
  CustomColorTokenRefSchema,
  PaletteColorTokenRefSchema,
]).describe('Color token ($color.* or $palette.<name>.<index>).');

/** 静态 CSS 颜色字符串（显式禁止 `$` 开头，防止拼错的 Token 被静默吞掉） */
export const PlainCssColorSchema = string()
  .regex(PLAIN_NON_TOKEN_STRING_PATTERN, {
    error: issue => {
      if (typeof issue.input !== 'string') {
        return 'Expected a non-blank CSS color string (static sRGB, hex, rgb, hsl, oklch, named color, or var(--...)).';
      }
      const trimmed = issue.input.trimStart();
      if (!trimmed.startsWith('$')) {
        return 'Expected a non-blank CSS color string (static sRGB, hex, rgb, hsl, oklch, named color, or var(--...)).';
      }
      if (trimmed.startsWith('$color.custom.')) {
        return `Invalid custom color token '${issue.input}'. Custom color token must match '$color.custom.<name>' (name cannot contain whitespace, '.', or '$').`;
      }
      if (trimmed.startsWith('$palette.')) {
        return `Invalid palette token '${issue.input}'. Palette color token must match '$palette.<name>.<index>' where <index> is a non-negative integer.`;
      }
      return formatInvalidTokenMessage('color', issue.input, BUILTIN_COLOR_TOKEN_REFS, {
        extraHint: "Custom colors use '$color.custom.<name>' and palettes use '$palette.<name>.<index>'.",
      });
    },
  })
  .describe('Plain CSS color (not starting with "$").') as ZodType<PlainCssColorValue, PlainCssColorValue>;

/** 静态主题定义位使用的 CSS 颜色字符串（禁止 `$token` 引用，直接提示不能使用 Token 而非给出拼写自荐） */
export const StaticCssColorSchema = string()
  .regex(PLAIN_NON_TOKEN_STRING_PATTERN, {
    error: issue =>
      typeof issue.input === 'string' && issue.input.trimStart().startsWith('$')
        ? `Token reference '${issue.input}' is not allowed here; expected a plain static CSS color value.`
        : 'Expected a non-blank CSS color string (static sRGB, hex, rgb, hsl, oklch, named color, or var(--...)).',
  })
  .describe('Plain static CSS color (token references starting with "$" are not allowed).') as ZodType<
  PlainCssColorValue,
  PlainCssColorValue
>;

/** 普通字体族字符串（显式禁止 `$` 开头，防止拼错的 `$font.*` 被静默吞掉） */
export const PlainFontFamilySchema = string()
  .regex(PLAIN_NON_TOKEN_STRING_PATTERN, {
    error: issue =>
      typeof issue.input === 'string' && issue.input.trimStart().startsWith('$')
        ? formatInvalidTokenMessage('font', issue.input, FONT_FAMILY_TOKEN_REFS)
        : 'Expected a non-blank CSS font family string.',
  })
  .describe('Plain CSS font family (not starting with "$").') as ZodType<PlainFontFamilyValue, PlainFontFamilyValue>;

/** 静态主题定义位使用的字体族字符串（禁止 `$token` 引用，直接提示不能使用 Token 而非给出拼写自荐） */
export const StaticFontFamilySchema = string()
  .regex(PLAIN_NON_TOKEN_STRING_PATTERN, {
    error: issue =>
      typeof issue.input === 'string' && issue.input.trimStart().startsWith('$')
        ? `Token reference '${issue.input}' is not allowed here; expected a plain CSS font family string.`
        : 'Expected a non-blank CSS font family string.',
  })
  .describe('Plain CSS font family (token references starting with "$" are not allowed).') as ZodType<
  PlainFontFamilyValue,
  PlainFontFamilyValue
>;

/** 间距封装档位 Token 引用 */
export const SpacingTokenRefSchema: ZodType<SpacingTokenRef, SpacingTokenRef> = zodEnum(SPACING_TOKEN_REFS, {
  error: makeEnumTokenErrorFormatter('spacing', SPACING_TOKEN_REFS),
}).describe('Spacing token ($spacing.xs..xl).');

/** 圆角封装档位 Token 引用 */
export const RadiusTokenRefSchema: ZodType<RadiusTokenRef, RadiusTokenRef> = zodEnum(RADIUS_TOKEN_REFS, {
  error: makeEnumTokenErrorFormatter('radius', RADIUS_TOKEN_REFS),
}).describe('Radius token ($radius.none..full).');

/** 描边线宽封装档位 Token 引用 */
export const StrokeTokenRefSchema: ZodType<StrokeTokenRef, StrokeTokenRef> = zodEnum(STROKE_TOKEN_REFS, {
  error: makeEnumTokenErrorFormatter('stroke', STROKE_TOKEN_REFS),
}).describe('Stroke width token ($stroke.thin|normal|thick).');

/** 字体族 Token 引用 */
export const FontFamilyTokenRefSchema: ZodType<FontFamilyTokenRef, FontFamilyTokenRef> = zodEnum(
  FONT_FAMILY_TOKEN_REFS,
  { error: makeEnumTokenErrorFormatter('font', FONT_FAMILY_TOKEN_REFS) },
).describe('Font family token ($font.sans|serif|mono).');

/** 投影档位 Token 引用 */
export const ShadowTokenRefSchema: ZodType<ShadowTokenRef, ShadowTokenRef> = zodEnum(SHADOW_TOKEN_REFS, {
  error: makeEnumTokenErrorFormatter('shadow', SHADOW_TOKEN_REFS),
}).describe('Shadow token ($shadow.sm..2xl).');
