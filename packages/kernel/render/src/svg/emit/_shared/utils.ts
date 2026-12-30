import { createRound, DEFAULT_PRECISION } from '@retikz/core';
import { pickDefined } from '@retikz/foundation';

import type { SvgAttrs, SvgNode, SvgStyle } from './types';

const SAFE_SVG_TOKEN_RE = /^[A-Za-z_][A-Za-z0-9_-]*$/;
const CSS_VAR_PATTERN = /(?:^|[^A-Za-z0-9_-])var\(/i;

const hashToken = (value: string): string => {
  let hash = 2166136261;

  for (let index = 0; index < value.length; index++) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }

  return (hash >>> 0).toString(36);
};

/** 判断字符串值是否包含动态 CSS 变量引用 `var(...)`（按 CSS 语法忽略 ASCII 大小写） */
// ⚡先检 '(' 短路常规色值/字体串，避免高频执行正则匹配
export const hasCssVar = (value: string | number | undefined): boolean =>
  typeof value === 'string' && value.includes('(') && CSS_VAR_PATTERN.test(value);

/** 仅在存在内联样式时为 SVG 节点附加 `style` 字段 */
export const withStyle = (node: SvgNode, style: SvgStyle | undefined): SvgNode => (style ? { ...node, style } : node);

const rawRoundSvgCoordinate = createRound(DEFAULT_PRECISION);

/** 路径与变换序列化共用的默认 SVG 坐标舍入函数 */
// ⚡整数坐标直接短路返回，跳过浮点乘除舍入
export const roundSvgCoordinate = (value: number): number =>
  Number.isInteger(value) ? (value === 0 ? 0 : value) : rawRoundSvgCoordinate(value);

/** 丢弃值为 `undefined` 的属性键，保证 `SvgNode.attrs` 仅包含实际出现的属性供序列化与断言依赖 */
export const compactSvgAttrs = (attrs: SvgAttrs): SvgAttrs =>
  pickDefined(attrs, Object.keys(attrs) as Array<keyof SvgAttrs>);

/** 将外部前缀归一化为可用于 SVG id、fragment 引用与 CSS class 的安全 token；已合法前缀原样保留，含非法字符时以可读片段加哈希生成稳定结果 */
export const toSafeSvgToken = (value: string): string => {
  if (SAFE_SVG_TOKEN_RE.test(value)) return value;

  const readable = value
    .replace(/[^A-Za-z0-9_-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 32);

  return `p-${readable || 'id'}-${hashToken(value)}`;
};
