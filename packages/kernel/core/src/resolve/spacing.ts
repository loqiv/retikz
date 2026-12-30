import type { PropertyPath } from '@retikz/foundation';
import type { BoundsInsets } from '@retikz/math';

import { RetikzCoreError, RetikzCoreErrorCode } from '../error';
import type { IRBoxSpacing, IRSpacingScalar } from '../schemas';
import type { CanonicalSpacingScale } from '../shared';
import { DEFAULT_CANONICAL_THEME } from './theme';
import { resolveSpacingToken } from './theme-tokens';

const DEFAULT_SPACING_PATH: PropertyPath = Object.freeze(['spacing']);

/**
 * 将数值、`$spacing.*` Token 引用或分方向间距配置展开为上下左右四边数值
 * @description 单个数值或 `$spacing.*` 会同时应用到四边；对象中每边依次取单边字段、轴向字段 `x`/`y`、`default` 与 `fallback` 中首个已提供的值
 * @param value 间距标量、`$spacing.*` 引用或分方向间距对象
 * @param fallback 未声明方向使用的非负有限兜底数值
 * @param spacing 当前主题的解析态间距档位表；省略时使用默认浅色主题
 * @param fieldPath 字段在 IR 中的路径，用于错误定位
 * @returns 展开后的四边数值内边距
 * @throws `fallback` 非法或间距 Token 无法解析时抛出 `RetikzCoreError`
 */
export const resolveBoxSpacing = (
  value: IRSpacingScalar | IRBoxSpacing | undefined,
  fallback: number,
  spacing: CanonicalSpacingScale = DEFAULT_CANONICAL_THEME.tokens.spacing,
  fieldPath: PropertyPath = DEFAULT_SPACING_PATH,
): BoundsInsets => {
  if (!Number.isFinite(fallback) || fallback < 0) {
    throw new RetikzCoreError(
      RetikzCoreErrorCode.Contract,
      'resolveBoxSpacing: fallback must be a finite non-negative number',
    );
  }

  if (typeof value === 'number') return { top: value, right: value, bottom: value, left: value };
  if (typeof value === 'string') {
    const resolved = resolveSpacingToken(value, spacing, fieldPath);
    return { top: resolved, right: resolved, bottom: resolved, left: resolved };
  }
  if (value === undefined) return { top: fallback, right: fallback, bottom: fallback, left: fallback };

  const resolveSide = (raw: IRSpacingScalar | undefined, side: string, defaultVal: number): number =>
    raw === undefined
      ? defaultVal
      : typeof raw === 'number'
        ? raw
        : resolveSpacingToken(raw, spacing, [...fieldPath, side]);

  const base = resolveSide(value.default, 'default', fallback);
  const x = resolveSide(value.x, 'x', base);
  const y = resolveSide(value.y, 'y', base);

  return {
    top: resolveSide(value.top, 'top', y),
    right: resolveSide(value.right, 'right', x),
    bottom: resolveSide(value.bottom, 'bottom', y),
    left: resolveSide(value.left, 'left', x),
  };
};
