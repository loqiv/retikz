import type { PropertyPath } from '@retikz/foundation';
import { formatPropertyPath } from '@retikz/foundation';

import { RetikzCoreError } from '../../error';
import type { RetikzCoreErrorCode } from '../../error';
import { formatInvalidPaletteTokenMessage, parsePaletteTokenRef } from './suggest';
import type {
  PlainCssColorValue,
  CanonicalThemeColorTokens,
  CanonicalThemePaletteTokens,
  ThemeBackgroundColorKey,
  ThemeEmphasisColorKey,
  ThemeForegroundColorKey,
  ThemeStatusColorKey,
} from './types';
import { BUILTIN_COLOR_TOKEN_REFS } from './types';

/** 收集内置颜色 Token 与自定义颜色 Token 的完整候选列表（用于错误诊断提示） */
export const collectColorTokenCandidates = (
  customColors: Readonly<Record<string, unknown>> | undefined,
): Array<string> => [
  ...BUILTIN_COLOR_TOKEN_REFS,
  ...Object.keys(customColors ?? {})
    .sort()
    .map(key => `$color.custom.${key}`),
];

/** 在已展开的主题颜色表中查找 `$color.*` 引用，未命中时返回 `undefined` */
export const lookupResolvedColorToken = (
  trimmedRef: string,
  colors: CanonicalThemeColorTokens,
): PlainCssColorValue | undefined => {
  if (trimmedRef.startsWith('$color.foreground.')) {
    const key = trimmedRef.slice('$color.foreground.'.length) as ThemeForegroundColorKey;
    if (Object.hasOwn(colors.foreground, key)) return colors.foreground[key];
  } else if (trimmedRef.startsWith('$color.background.')) {
    const key = trimmedRef.slice('$color.background.'.length) as ThemeBackgroundColorKey;
    if (Object.hasOwn(colors.background, key)) return colors.background[key];
  } else if (trimmedRef.startsWith('$color.emphasis.')) {
    const key = trimmedRef.slice('$color.emphasis.'.length) as ThemeEmphasisColorKey;
    if (Object.hasOwn(colors.emphasis, key)) return colors.emphasis[key];
  } else if (trimmedRef.startsWith('$color.status.')) {
    const key = trimmedRef.slice('$color.status.'.length) as ThemeStatusColorKey;
    if (Object.hasOwn(colors.status, key)) return colors.status[key];
  } else if (trimmedRef.startsWith('$color.custom.')) {
    const key = trimmedRef.slice('$color.custom.'.length);
    if (Object.hasOwn(colors.custom, key)) return colors.custom[key];
  }
  return undefined;
};

/** 解析 `$palette.<name>.<index>` 色板引用，按调用阶段指定的错误码抛出统一诊断 */
export const resolvePaletteTokenRef = (
  rawRef: string,
  trimmedRef: string,
  palettes: CanonicalThemePaletteTokens,
  fieldPath: PropertyPath,
  errorCode: RetikzCoreErrorCode,
): PlainCssColorValue => {
  const parsed = parsePaletteTokenRef(trimmedRef);
  if (parsed === null) {
    const paletteNames = Object.keys(palettes).sort();
    throw new RetikzCoreError(
      errorCode,
      `Invalid palette token '${rawRef}' at '${formatPropertyPath(fieldPath)}'. Expected '$palette.<name>.<index>' with a non-negative integer index. Available palettes: ${paletteNames.join(', ')}.`,
      { details: { fieldPath, token: rawRef, availablePalettes: paletteNames } },
    );
  }
  const { name, index, indexText } = parsed;
  if (!Object.hasOwn(palettes, name)) {
    const paletteNames = Object.keys(palettes).sort();
    throw new RetikzCoreError(
      errorCode,
      formatInvalidPaletteTokenMessage(rawRef, name, indexText, paletteNames, {
        location: formatPropertyPath(fieldPath),
      }),
      { details: { fieldPath, token: rawRef, availablePalettes: paletteNames } },
    );
  }
  const list = palettes[name];
  if (index >= list.length) {
    throw new RetikzCoreError(
      errorCode,
      `Palette index out of range for '${rawRef}' at '${formatPropertyPath(fieldPath)}': palette '${name}' has ${list.length} color(s) (valid indices: 0..${list.length - 1}).`,
      { details: { fieldPath, token: rawRef, palette: name, index, length: list.length } },
    );
  }
  return list[index];
};
