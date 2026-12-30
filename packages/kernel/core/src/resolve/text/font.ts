import type { TextFont } from '../../contract';
import { RetikzCoreError, RetikzCoreErrorCode } from '../../error';
import type { WebFontSizePreset, IRFont } from '../../schemas';
import { webFontSizeRatio } from '../../schemas';
import { DEFAULT_CANONICAL_THEME } from '../theme';
import { resolveFontFamilyToken } from '../theme-tokens';
import type { FontResolveContext, FontSizeResolveContext } from './types';

/** 文本默认行高系数 */
export const DEFAULT_TEXT_LINE_HEIGHT_FACTOR = 1.2;

/** 将字号解析为绘图坐标数值（预设与 rem 相对根字号、em 相对继承字号、缺省继承当前字号）；继承字号或换算结果非正有限数、或字号不受支持时抛出 `RetikzCoreError` */
export const resolveFontSize = (size: IRFont['size'] | undefined, context: FontSizeResolveContext): number => {
  const { rootFontSize, inheritedFontSize } = context;
  if (!Number.isFinite(inheritedFontSize) || inheritedFontSize <= 0) {
    throw new RetikzCoreError(
      RetikzCoreErrorCode.Resolve,
      `resolveFontSize: inherited font size must be positive and finite; received ${inheritedFontSize}.`,
    );
  }

  if (size === undefined) return inheritedFontSize;

  let resolved: number;
  if (typeof size === 'number') {
    resolved = size;
  } else if (Object.hasOwn(webFontSizeRatio, size)) {
    resolved = rootFontSize * webFontSizeRatio[size as WebFontSizePreset];
  } else if (size.endsWith('rem')) {
    resolved = Number.parseFloat(size) * rootFontSize;
  } else if (size.endsWith('em')) {
    resolved = Number.parseFloat(size) * inheritedFontSize;
  } else {
    throw new RetikzCoreError(RetikzCoreErrorCode.Resolve, `resolveFontSize: unsupported font size '${size}'.`);
  }

  if (!Number.isFinite(resolved) || resolved <= 0) {
    throw new RetikzCoreError(
      RetikzCoreErrorCode.Resolve,
      `resolveFontSize: resolved font size must be positive and finite; received '${size}' -> ${resolved}.`,
    );
  }

  return resolved;
};

/** 将字重关键字换算为数值，保留未声明状态 */
export const resolveFontWeight = (weight: IRFont['weight']): number | undefined =>
  weight === 'normal' ? 400 : weight === 'bold' ? 700 : weight;

/** 用继承字体补齐缺省字段，解析 `$font.*` 字体族 Token，并将字号与字重换算为数值 */
export const resolveFont = (source: IRFont | undefined, context: FontResolveContext): TextFont => {
  const fontTokens = context.fontTokens ?? DEFAULT_CANONICAL_THEME.tokens.font;
  const rawFamily = source?.family;
  const family =
    rawFamily === undefined
      ? context.inheritedFont.family
      : resolveFontFamilyToken(rawFamily, fontTokens, [...(context.fieldPath ?? []), 'font', 'family']);

  return {
    size: resolveFontSize(source?.size, {
      rootFontSize: context.rootFontSize,
      inheritedFontSize: context.inheritedFont.size,
    }),
    family,
    weight: resolveFontWeight(source?.weight) ?? context.inheritedFont.weight,
    style: source?.style ?? context.inheritedFont.style,
  };
};

/** 返回显式行高，缺省时使用继承字号乘以有效行高倍率（默认 `1.2`） */
export const resolveTextLineHeight = (
  source: number | undefined,
  inheritedFontSize: number,
  lineHeightFactor = DEFAULT_TEXT_LINE_HEIGHT_FACTOR,
): number => source ?? inheritedFontSize * lineHeightFactor;
