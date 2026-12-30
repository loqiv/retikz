import { parseStaticCssColor } from '@retikz/foundation';

import type { RenderWarning, RenderWarningFeature } from '../../../_shared';
import type { DrawOptions } from '../_shared';

const MAX_CSS_VAR_DEPTH = 16;

const EMPTY_VAR_SET: ReadonlySet<string> = new Set();

/** 解析颜色串所需的宿主当前色、变量解析器与告警回调 */
export type ColorResolveOptions = Pick<DrawOptions, 'currentColor' | 'resolveCssVar' | 'onWarn'>;

/** 查找颜色串中下一个独立 `var(` 出现位置（忽略 ASCII 大小写），未找到返回 `-1` */
const findCssVarStart = (value: string, fromIndex = 0): number => {
  if (!value.includes('(')) return -1;
  const lower = value.toLowerCase();
  let index = lower.indexOf('var(', fromIndex);
  while (index !== -1) {
    if (index === 0 || !/[a-z0-9_-]/i.test(lower[index - 1])) return index;
    index = lower.indexOf('var(', index + 4);
  }
  return -1;
};

/** 解析从 `start` 开始的平衡括号 `var(--name[, fallback])` 片段 */
const parseCssVarCall = (
  value: string,
  start: number,
): { end: number; name: string; fallback?: string } | undefined => {
  let depth = 0;
  let commaIndex = -1;
  let end = -1;
  for (let i = start + 3; i < value.length; i += 1) {
    const ch = value[i];
    if (ch === '(') {
      depth += 1;
    } else if (ch === ')') {
      depth -= 1;
      if (depth === 0) {
        end = i;
        break;
      }
    } else if (ch === ',' && depth === 1 && commaIndex === -1) {
      commaIndex = i;
    }
  }
  if (end === -1) return undefined;
  const name = (commaIndex === -1 ? value.slice(start + 4, end) : value.slice(start + 4, commaIndex)).trim();
  if (!name.startsWith('--') || name.length <= 2) return undefined;
  const fallback = commaIndex === -1 ? undefined : value.slice(commaIndex + 1, end).trim();
  return { end, name, fallback };
};

/** 递归展开颜色表达式中的全部 `var(--name[, fallback])`；存在循环、超深或无可用回退时返回 `undefined` */
const expandCssVars = (
  value: string,
  resolveCssVar: DrawOptions['resolveCssVar'],
  seen: ReadonlySet<string>,
  depth: number,
): string | undefined => {
  if (depth > MAX_CSS_VAR_DEPTH) return undefined;
  let cursor = 0;
  let output = '';
  while (cursor < value.length) {
    const start = findCssVarStart(value, cursor);
    if (start === -1) {
      output += value.slice(cursor);
      break;
    }
    output += value.slice(cursor, start);
    const parsed = parseCssVarCall(value, start);
    if (parsed === undefined) return undefined;

    let replacement: string | undefined;
    if (!seen.has(parsed.name)) {
      const resolved = resolveCssVar?.(parsed.name)?.trim();
      if (resolved !== undefined && resolved.length > 0) {
        const nextSeen = new Set(seen);
        nextSeen.add(parsed.name);
        replacement = expandCssVars(resolved, resolveCssVar, nextSeen, depth + 1);
      }
    }
    if (replacement === undefined && parsed.fallback !== undefined && parsed.fallback.length > 0) {
      replacement = expandCssVars(parsed.fallback, resolveCssVar, seen, depth + 1);
    }
    if (replacement === undefined) return undefined;

    output += replacement;
    cursor = parsed.end + 1;
  }

  const trimmed = output.trim();
  return trimmed.length > 0 ? trimmed : undefined;
};

/** 上报 Canvas 渲染器不支持或降级的能力告警；未提供 `onWarn` 时仅在开发环境回退 `console.warn` */
export const warnUnsupported = (
  onWarn: DrawOptions['onWarn'],
  feature: RenderWarningFeature,
  message: string,
): void => {
  const warning: RenderWarning = { backend: 'canvas', feature, message };
  if (onWarn) {
    onWarn(warning);
    return;
  }

  if (__DEV__) console.warn(`[retikz/canvas] ${message}`);
};

/** 解析颜色串：统一展开 `var(--name[, fallback])` 并解析大小写无关的 `currentColor`；无法解析的变量触发 `'paint'` 告警并返回 `undefined` */
export const resolveColor = (color: string | undefined, options: ColorResolveOptions): string | undefined => {
  if (color === undefined) return undefined;
  let resolved = color;
  if (findCssVarStart(color) !== -1) {
    const expanded = expandCssVars(color, options.resolveCssVar, EMPTY_VAR_SET, 0);
    if (expanded === undefined) {
      warnUnsupported(
        options.onWarn,
        'paint',
        `Canvas renderer could not resolve CSS variable color "${color}"; paint is skipped.`,
      );
      return undefined;
    }
    resolved = expanded;
  }
  return resolved.toLowerCase() === 'currentcolor' && options.currentColor !== undefined
    ? options.currentColor
    : resolved;
};

/** 将独立 opacity 乘入静态颜色的 alpha；无法静态解析时在 `opacity <= 0` 回退 `'transparent'`，其余保留原色串 */
export const applyColorAlpha = (color: string, opacity: number | undefined): string => {
  if (opacity === undefined || opacity >= 1) return color;

  const parsed = parseStaticCssColor(color);
  if (!parsed) return opacity <= 0 ? 'transparent' : color;

  const { r, g, b, a } = parsed;
  return `rgba(${Math.round(r * 255)}, ${Math.round(g * 255)}, ${Math.round(b * 255)}, ${a * Math.max(0, opacity)})`;
};

/** 将渐变色标颜色解析为 Canvas `addColorStop` 可接受的色值（`'none'` 或缺失转为 `'transparent'`） */
export const resolveGradientStopColor = (
  color: string,
  opacity: number | undefined,
  options: ColorResolveOptions,
): string => {
  const resolved = resolveColor(color, options);
  if (resolved === undefined || resolved.trim().toLowerCase() === 'none') return 'transparent';
  return applyColorAlpha(resolved, opacity);
};
