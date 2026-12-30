import type { PropertyPath } from '@retikz/foundation';
import { formatPropertyPath } from '@retikz/foundation';

import { RetikzCoreError, RetikzCoreErrorCode } from '../error';
import type {
  PlainCssColorValue,
  CanonicalRadiusScale,
  CanonicalSpacingScale,
  CanonicalStrokeScale,
  CanonicalThemeFontTokens,
  CanonicalThemeShadow,
  CanonicalThemeShadowTokens,
  CanonicalThemeTokens,
  ThemeShadowTier,
} from '../shared';
import {
  FONT_FAMILY_TOKEN_REFS,
  RADIUS_TOKEN_REFS,
  SHADOW_TOKEN_REFS,
  SPACING_TOKEN_REFS,
  STROKE_TOKEN_REFS,
  collectColorTokenCandidates,
  formatInvalidTokenMessage,
  lookupResolvedColorToken,
  resolvePaletteTokenRef,
} from '../shared';

const DOLLAR_CHAR_CODE = 36;
const SPACE_CHAR_CODE = 32;

const isPlainNonTokenLiteral = (value: string): boolean => {
  const first = value.charCodeAt(0);
  return first !== DOLLAR_CHAR_CODE && first > SPACE_CHAR_CODE;
};

/** 通用数值档位 Token 查找（排除 `base` 字段），用于 spacing / radius / stroke */
const resolveScaleTierToken = <TTier extends string>(
  domain: 'spacing' | 'radius' | 'stroke',
  value: number | string,
  scale: Readonly<Record<TTier, number>>,
  candidates: ReadonlyArray<string>,
  fieldPath: PropertyPath,
): number => {
  if (typeof value === 'number') return value;
  const trimmed = value.trim();
  const prefix = `$${domain}.`;
  if (trimmed.startsWith(prefix)) {
    const key = trimmed.slice(prefix.length);
    if (key !== 'base' && Object.hasOwn(scale, key)) return scale[key as TTier];
  }
  throw new RetikzCoreError(
    RetikzCoreErrorCode.Resolve,
    formatInvalidTokenMessage(domain, value, candidates, { location: formatPropertyPath(fieldPath) }),
    { details: { fieldPath, token: value, available: candidates } },
  );
};

/**
 * 将颜色字面量或 `$color.*` / `$palette.<name>.<index>` 解析为最终静态颜色字符串
 * @param value 静态 CSS 颜色字符串或颜色 Token 引用
 * @param tokens 当前场景解析完备的主题 Token 集
 * @param fieldPath 字段在 IR 中的路径，用于错误定位
 * @returns 解析后的静态 CSS 颜色字面量
 * @throws 引用不存在的颜色/色板或色板下标越界时抛出 `RetikzCoreError(Color)`
 */
export const resolveColorToken = (
  value: string,
  tokens: CanonicalThemeTokens,
  fieldPath: PropertyPath,
): PlainCssColorValue => {
  if (isPlainNonTokenLiteral(value)) return value as PlainCssColorValue;
  const trimmed = value.trim();
  if (!trimmed.startsWith('$')) return value as PlainCssColorValue;

  if (trimmed.startsWith('$palette.')) {
    return resolvePaletteTokenRef(value, trimmed, tokens.palette, fieldPath, RetikzCoreErrorCode.Color);
  }

  const found = lookupResolvedColorToken(trimmed, tokens.color);
  if (found !== undefined) return found;

  const candidates = collectColorTokenCandidates(tokens.color.custom);
  throw new RetikzCoreError(
    RetikzCoreErrorCode.Color,
    formatInvalidTokenMessage('color', value, candidates, {
      location: formatPropertyPath(fieldPath),
      extraHint: `Available palettes: ${Object.keys(tokens.palette).sort().join(', ')}.`,
    }),
    { details: { fieldPath, token: value, available: candidates } },
  );
};

/**
 * 将间距数值或 `$spacing.<tier>` 解析为有限非负数
 * @param value 间距数值或 `$spacing.*` Token 引用
 * @param spacing 当前主题的解析态间距档位表
 * @param fieldPath 字段在 IR 中的路径，用于错误定位
 * @returns 解析后的用户坐标间距数值
 * @throws 间距 Token 非法时抛出 `RetikzCoreError(Resolve)`
 */
export const resolveSpacingToken = (
  value: number | string,
  spacing: CanonicalSpacingScale,
  fieldPath: PropertyPath,
): number => resolveScaleTierToken('spacing', value, spacing, SPACING_TOKEN_REFS, fieldPath);

/**
 * 将圆角数值或 `$radius.<tier>` 解析为有限非负数
 * @param value 圆角数值或 `$radius.*` Token 引用
 * @param radius 当前主题的解析态圆角档位表
 * @param fieldPath 字段在 IR 中的路径，用于错误定位
 * @returns 解析后的用户坐标圆角数值
 * @throws 圆角 Token 非法时抛出 `RetikzCoreError(Resolve)`
 */
export const resolveRadiusToken = (
  value: number | string,
  radius: CanonicalRadiusScale,
  fieldPath: PropertyPath,
): number => resolveScaleTierToken('radius', value, radius, RADIUS_TOKEN_REFS, fieldPath);

/**
 * 将描边线宽数值或 `$stroke.<tier>` 解析为有限非负数
 * @param value 线宽数值或 `$stroke.*` Token 引用
 * @param stroke 当前主题的解析态描边档位表
 * @param fieldPath 字段在 IR 中的路径，用于错误定位
 * @returns 解析后的用户坐标描边线宽
 * @throws 描边 Token 非法时抛出 `RetikzCoreError(Resolve)`
 */
export const resolveStrokeToken = (
  value: number | string,
  stroke: CanonicalStrokeScale,
  fieldPath: PropertyPath,
): number => resolveScaleTierToken('stroke', value, stroke, STROKE_TOKEN_REFS, fieldPath);

/**
 * 将字体族字符串或 `$font.<sans|serif|mono>` 解析为具体字体族字符串
 * @param value 普通字体族字符串或 `$font.*` Token 引用
 * @param font 当前主题的解析态字体 Token 集合
 * @param fieldPath 字段在 IR 中的路径，用于错误定位
 * @returns 解析后的具体 CSS 字体族字符串
 * @throws 字体族 Token 非法时抛出 `RetikzCoreError(Resolve)`
 */
export const resolveFontFamilyToken = (
  value: string,
  font: CanonicalThemeFontTokens,
  fieldPath: PropertyPath,
): string => {
  if (isPlainNonTokenLiteral(value)) return value;
  const trimmed = value.trim();
  if (!trimmed.startsWith('$')) return value;
  if (trimmed.startsWith('$font.')) {
    const key = trimmed.slice('$font.'.length);
    if (key === 'sans' || key === 'serif' || key === 'mono') return font[key];
  }
  throw new RetikzCoreError(
    RetikzCoreErrorCode.Resolve,
    formatInvalidTokenMessage('font', value, FONT_FAMILY_TOKEN_REFS, { location: formatPropertyPath(fieldPath) }),
    { details: { fieldPath, token: value, available: FONT_FAMILY_TOKEN_REFS } },
  );
};

/**
 * 将 `$shadow.<tier>` 解析为已物化的投影规格或 `null`（显式关闭）
 * @param value `$shadow.*` 投影档位引用
 * @param shadow 当前主题的解析态投影档位表
 * @param fieldPath 字段在 IR 中的路径，用于错误定位
 * @returns 对应的已物化投影配置，若该档位被配置为 `'none'` 则返回 `null`
 * @throws 投影档位 Token 非法时抛出 `RetikzCoreError(Resolve)`
 */
export const resolveShadowToken = (
  value: string,
  shadow: CanonicalThemeShadowTokens,
  fieldPath: PropertyPath,
): CanonicalThemeShadow | null => {
  const trimmed = value.trim();
  if (trimmed.startsWith('$shadow.')) {
    const key = trimmed.slice('$shadow.'.length) as ThemeShadowTier;
    if (Object.hasOwn(shadow, key)) return shadow[key];
  }
  throw new RetikzCoreError(
    RetikzCoreErrorCode.Resolve,
    formatInvalidTokenMessage('shadow', value, SHADOW_TOKEN_REFS, { location: formatPropertyPath(fieldPath) }),
    { details: { fieldPath, token: value, available: SHADOW_TOKEN_REFS } },
  );
};
