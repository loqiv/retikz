import { createRound, DEFAULT_PRECISION } from '@retikz/core';
import { pickDefined } from '@retikz/foundation';
import type { BoundsRect } from '@retikz/math';

import type { SvgAttrs } from './types';

const SAFE_SVG_TOKEN_RE = /^[A-Za-z_][A-Za-z0-9_-]*$/;

/** 路径与变换序列化共用的缺省坐标舍入 */
export const defaultRound = createRound(DEFAULT_PRECISION);

const hashToken = (value: string): string => {
  let hash = 2166136261;

  for (let index = 0; index < value.length; index++) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }

  return (hash >>> 0).toString(36);
};

/** 丢弃值为 `undefined` 的属性键，保证 `SvgNode.attrs` 仅包含实际出现的属性供序列化与断言依赖 */
export const compact = (attrs: SvgAttrs): SvgAttrs => pickDefined(attrs, Object.keys(attrs) as Array<keyof SvgAttrs>);

/** 把布局边界格式化为 SVG `viewBox` 属性字符串 */
export const formatViewBox = (layout: BoundsRect): string => `${layout.x} ${layout.y} ${layout.width} ${layout.height}`;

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
