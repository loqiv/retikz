import type { PropertyPath } from '@retikz/foundation';
import { mergeDefinedProperties } from '@retikz/foundation';

import type { CanonicalDropShadow } from '../../contract';
import type { IRShadowValue, StrokeDashPattern } from '../../schemas';
import { DEFAULT_SHADOW_COLOR } from '../../shared';
import type { PlainCssColorValue, ResolvedThemeTokens } from '../../shared';
import { DEFAULT_CANONICAL_THEME } from '../theme';
import { resolveColorToken, resolveShadowToken } from '../theme-tokens';

/** 虚线预设 */
const DASHED_PATTERN: StrokeDashPattern = [4, 2];

/** 点线预设 */
const DOTTED_PATTERN: StrokeDashPattern = [1, 2];

const DEFAULT_SHADOW_PATH: PropertyPath = Object.freeze(['shadow']);

/**
 * 合并主题投影档位与显式配置，并解析其中的 `$shadow.*` 与 `$color.*` Token 引用
 * @description `'none'` 或解析指向 `'none'`（`null`）时返回 `undefined`
 * @param shadow 图形投影配置（`'none'`、`$shadow.*` 或结构化投影对象）
 * @param tokens 当前主题的解析态 Token 集；省略时使用默认浅色主题
 * @param fieldPath 投影字段在 IR 中的路径，用于错误定位
 * @returns 已物化的规范化投影配置；关闭或省略时返回 `undefined`
 * @throws 投影档位或颜色 Token 非法时抛出 `RetikzCoreError`
 */
export const resolveDropShadow = (
  shadow: IRShadowValue | undefined,
  tokens: ResolvedThemeTokens = DEFAULT_CANONICAL_THEME.tokens,
  fieldPath: PropertyPath = DEFAULT_SHADOW_PATH,
): CanonicalDropShadow | undefined => {
  if (shadow === undefined || shadow === 'none') return undefined;

  if (typeof shadow === 'string') {
    const resolved = resolveShadowToken(shadow, tokens.shadow, fieldPath);
    return resolved === null ? undefined : { ...resolved };
  }

  const base =
    'preset' in shadow
      ? (resolveShadowToken(shadow.preset, tokens.shadow, [...fieldPath, 'preset']) ?? undefined)
      : undefined;
  const explicit: Partial<CanonicalDropShadow> =
    'preset' in shadow
      ? (({ preset: _preset, ...rest }) => {
          void _preset;
          return rest;
        })(shadow)
      : shadow;
  const merged = mergeDefinedProperties<Partial<CanonicalDropShadow>>([base, explicit]);

  if (merged.offsetX === undefined || merged.offsetY === undefined) return undefined;

  const resolvedColor: PlainCssColorValue =
    merged.color === undefined
      ? DEFAULT_SHADOW_COLOR
      : merged.color.charCodeAt(0) !== 36 && merged.color.charCodeAt(0) > 32
        ? (merged.color as PlainCssColorValue)
        : resolveColorToken(merged.color, tokens, [...fieldPath, 'color']);

  return {
    ...merged,
    offsetX: merged.offsetX,
    offsetY: merged.offsetY,
    color: resolvedColor,
  };
};

/** 将描边虚线简写按显式数组、虚线、点线的优先级解析 */
export const resolveDashPattern = (
  dashPattern: StrokeDashPattern | undefined,
  dashed: boolean | undefined,
  dotted: boolean | undefined,
): StrokeDashPattern | undefined => {
  if (dashPattern !== undefined) return dashPattern;
  if (dashed) return [...DASHED_PATTERN];
  if (dotted) return [...DOTTED_PATTERN];

  return undefined;
};
