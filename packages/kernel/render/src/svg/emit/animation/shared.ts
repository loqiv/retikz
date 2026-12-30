import type { AnimationTransformProperty, CanonicalAnimationTrack, ScenePrimitive } from '@retikz/core';
import { AnimationProperty } from '@retikz/core';
import { mergeDefinedProperties } from '@retikz/foundation';

import {
  calculateTransformOrigin,
  findAnimationSkipReason,
  isTransformTrack,
  sampleAnimationTrack,
} from '../../../_animation';
import type { SvgAttrs, SvgNode } from '../_shared';

/** 数值型动画属性到 SVG / CSS 连字符属性名的映射表 */
export const SVG_ANIMATION_NUMERIC_ATTR = {
  opacity: 'opacity',
  fillOpacity: 'fill-opacity',
  strokeOpacity: 'stroke-opacity',
  strokeWidth: 'stroke-width',
  dashOffset: 'stroke-dashoffset',
} as const;

/** 单帧归一化动画数据，包含偏移位置、属性取值与可选段内缓动 */
type ExpandedFrame = {
  /** 展开帧在单次轨道周期内的归一化位置 */
  offset: number;
  /** 当前 CSS 属性在此帧的序列化值 */
  value: string;
  /** 从此帧到下一帧的 CSS 缓动表达式 */
  easing?: string;
};

/** 轨道跳过诊断结果，供上层告警并回退到静态渲染 */
type ExpandSkip = {
  /** 当前轨道无法展开为 CSS 动画时的诊断原因 */
  skip: string;
};

/** 动画轨道的归一化展开结果，供 CSS 关键帧与 WAAPI 描述符共用 */
export type ExpandedTrack = {
  /** 目标 CSS 属性名 */
  cssProperty: string;
  /** 按偏移量升序排列的归一化帧列表 */
  frames: Array<ExpandedFrame>;
  /** 变换通道的支点坐标字符串，无法解析时省略 */
  transformOrigin?: string;
  /** 需要一次性写入元素的基础属性（如路径描边动画的 `pathLength` 与 `stroke-dasharray`） */
  setupAttrs?: Record<string, string | number>;
};

/** 将变换通道的单个数值格式化为绕支点生效的 SVG 变换函数表达式 */
export const formatTransformValue = (property: AnimationTransformProperty, value: number): string => {
  switch (property) {
    case AnimationProperty.TranslateX:
      return `translate(${value}px, 0)`;
    case AnimationProperty.TranslateY:
      return `translate(0, ${value}px)`;
    case AnimationProperty.Rotate:
      return `rotate(${value}deg)`;
    case AnimationProperty.Scale:
      return `scale(${value})`;
    case AnimationProperty.ScaleX:
      return `scale(${value}, 1)`;
    case AnimationProperty.ScaleY:
      return `scale(1, ${value})`;
  }
};

/** 默认 SVG 动画降级告警输出（仅开发环境写入 `console.warn`） */
export const warnSvgAnimationDefault = (message: string): void => {
  if (__DEV__) console.warn(`[retikz/svg] ${message}`);
};

/** 合并节点的已有属性与新增属性，忽略值为 `undefined` 的字段 */
export const addSvgNodeAttrs = (node: SvgNode, attrs: SvgAttrs): SvgNode => {
  const merged: SvgAttrs = mergeDefinedProperties([node.attrs, attrs]);
  return { ...node, attrs: merged };
};

/** 将重复次数格式化为 CSS `animation-iteration-count` 字符串，缺省为 `1` */
export const iterationsToCss = (iterations: number | 'infinite' | undefined): string =>
  iterations === undefined ? '1' : iterations === 'infinite' ? 'infinite' : String(iterations);

/** 将动画轨道展开为归一化帧序列；不适用于当前图元时返回跳过原因 */
export const expandTrack = (track: CanonicalAnimationTrack, prim: ScenePrimitive): ExpandedTrack | ExpandSkip => {
  const reason = findAnimationSkipReason(prim, track);
  if (reason !== undefined) return { skip: reason };

  if (isTransformTrack(track)) {
    const origin = calculateTransformOrigin(prim, track.origin);
    const frames: Array<ExpandedFrame> = track.keyframes.map(kf => {
      const easing = kf.easing ?? track.easing;
      return {
        offset: kf.at,
        value: formatTransformValue(track.property, kf.value),
        // 变换通道把有效缓动交给每个关键帧区间；采样通道已应用缓动，只在线性区间内播放
        easing: Array.isArray(easing) ? `cubic-bezier(${easing.join(', ')})` : (easing ?? 'linear'),
      };
    });
    // 补齐首尾端点，保持首个关键帧前持首值、末帧后持末值（与共享求值器一致）
    if (frames.length > 0 && frames[0].offset > 0) {
      frames.unshift({ offset: 0, value: frames[0].value, easing: 'linear' });
    }
    if (frames.length > 0 && frames[frames.length - 1].offset < 1) {
      frames.push({ offset: 1, value: frames[frames.length - 1].value });
    }
    return {
      cssProperty: 'transform',
      frames,
      ...(origin ? { transformOrigin: `${origin[0]}px ${origin[1]}px` } : {}),
    };
  }

  if (track.property === AnimationProperty.PathDraw) {
    // 归一化弧长 pathLength=1 下，进度 0 到 1 对应 stroke-dashoffset 从 1 递减到 0
    return {
      cssProperty: 'stroke-dashoffset',
      frames: sampleAnimationTrack(track).map(frame => ({
        offset: frame.offset,
        value: String(1 - Number(frame.value)),
        easing: 'linear',
      })),
      setupAttrs: { pathLength: 1, 'stroke-dasharray': 1 },
    };
  }

  if (track.property === AnimationProperty.ViewBox) {
    return { skip: 'viewBox is a scene-level camera track' };
  }

  const cssProperty =
    track.property === 'fill' || track.property === 'stroke'
      ? track.property
      : SVG_ANIMATION_NUMERIC_ATTR[track.property];

  return {
    cssProperty,
    frames: sampleAnimationTrack(track).map(frame => ({
      offset: frame.offset,
      value: String(frame.value),
      easing: 'linear',
    })),
  };
};
