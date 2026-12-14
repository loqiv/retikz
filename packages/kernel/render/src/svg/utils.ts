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

/**
 * 丢弃值为 `undefined` 的属性键
 * @description builder 用「全列出、缺省 undefined」的写法拼 attrs；本 helper 把 undefined 项删掉，让
 *   `SvgNode.attrs` 只含真正出现的属性——序列化逐字吐、测试断言「某属性不存在」都依赖这个干净性
 *   （对齐 React「undefined prop 不渲染」的行为）
 */
export const compact = (attrs: SvgAttrs): SvgAttrs => pickDefined(attrs, Object.keys(attrs) as Array<keyof SvgAttrs>);

/** 把布局边界格式化为 SVG `viewBox` 属性字符串 */
export const formatViewBox = (layout: BoundsRect): string => `${layout.x} ${layout.y} ${layout.width} ${layout.height}`;

/**
 * 把外部前缀归一化为可直接用于 SVG id、fragment 引用和 CSS class 的 token
 * @description 已经安全的前缀保持逐字不变；包含空格、冒号、点号、括号等字符时，用可读片段 + hash 生成稳定 token，避免收窄公开 API
 */
export const toSafeSvgToken = (value: string): string => {
  if (SAFE_SVG_TOKEN_RE.test(value)) return value;

  const readable = value
    .replace(/[^A-Za-z0-9_-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 32);

  return `p-${readable || 'id'}-${hashToken(value)}`;
};
