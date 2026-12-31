import { RetikzFoundationError, compositeOpaqueColor, formatPropertyPath } from '@retikz/foundation';
import type { PropertyPath } from '@retikz/foundation';

import type { CanonicalTheme } from '../../contract';
import { RetikzCoreError, RetikzCoreErrorCode } from '../../error';
import { getDefaultCoreThemeTokens } from '../../providers';
import type { IRContextualColor, IRPaintValue } from '../../schemas';
import { ThemeMode } from '../../shared';
import type { PlainCssColorValue } from '../../shared';
import { resolveColorToken } from '../theme-tokens';

/** 解析颜色 Token 与数值颜色所需的主色、主题上下文和错误定位信息 */
export type ContextualColorResolveContext = {
  /** 完成样式继承与覆盖后的主色（可含 `$color.*` / `$palette.*` 引用，优先解析） */
  masterColor?: string;
  /** 当前全局规范化主题（提供 Token 表与 `background.base` 混色底色） */
  theme?: CanonicalTheme;
  /** 当前颜色字段的 IR 路径，用于错误定位 */
  fieldPath: PropertyPath;
};

/**
 * 将颜色字符串、`$color.*` / `$palette.*` Token 引用或主色数值权重解析为最终颜色字符串
 * @description
 * - 字符串值按 `theme.tokens` 解析 Token 引用，普通静态颜色原样返回
 * - 数值权重 `[0, 1]` 以已解析的主色与 `theme.tokens.color.background.base` 预合成为不透明 `#rrggbb`
 * @param value 静态 CSS 颜色字符串、颜色 Token 引用或归一化权重
 * @param context 解析所需的主色、主题与字段路径上下文
 * @returns 解析后的静态 CSS 颜色字面量
 * @throws 缺主色、引用非法颜色 Token，或主色/`background.base` 非静态不透明 sRGB 颜色时抛出 `RetikzCoreError(Color)`
 */
export const resolveContextualColor = (
  value: IRContextualColor,
  context: ContextualColorResolveContext,
): PlainCssColorValue => {
  const { fieldPath, masterColor } = context;
  const mode = context.theme?.mode ?? ThemeMode.Light;
  const tokens = context.theme?.tokens ?? getDefaultCoreThemeTokens(ThemeMode.Light);

  if (typeof value === 'string') {
    return resolveColorToken(value, tokens, fieldPath);
  }

  if (masterColor === undefined) {
    throw new RetikzCoreError(
      RetikzCoreErrorCode.Color,
      `Cannot resolve contextual color at '${formatPropertyPath(fieldPath)}': master color is missing.`,
      {
        details: { fieldPath, value, mode },
      },
    );
  }

  const resolvedMaster = resolveColorToken(masterColor, tokens, fieldPath);
  const backdrop = tokens.color.background.base;

  try {
    return compositeOpaqueColor(resolvedMaster, backdrop, value);
  } catch (cause) {
    if (
      cause instanceof RetikzFoundationError &&
      cause.details !== undefined &&
      (cause.details as { input?: unknown }).input === 'backdrop'
    ) {
      throw new RetikzCoreError(
        RetikzCoreErrorCode.Color,
        `Cannot resolve contextual color at '${formatPropertyPath(fieldPath)}': theme.tokens.color.background.base ('${backdrop}') must be an opaque static sRGB color (#hex, rgb, hsl, or named color).`,
        {
          details: { fieldPath, value, backdrop, mode },
          cause,
        },
      );
    }
    throw new RetikzCoreError(
      RetikzCoreErrorCode.Color,
      `Cannot resolve contextual color at '${formatPropertyPath(fieldPath)}' from master '${resolvedMaster}'.`,
      {
        details: { fieldPath, value, masterColor: resolvedMaster, mode },
        cause,
      },
    );
  }
};

/** 将字符串颜色 Token 或数值颜色权重解析为静态颜色，复杂绘制资源（渐变/图案/图片）原样留交 `resolvePaint` */
export const resolveContextualPaintValue = (
  value: IRPaintValue | undefined,
  context: ContextualColorResolveContext,
): PlainCssColorValue | Exclude<IRPaintValue, string | number> | undefined =>
  typeof value === 'number' || typeof value === 'string' ? resolveContextualColor(value, context) : value;
