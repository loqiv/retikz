import type { AnimationTransformProperty, IRAnimationTrack, ScenePrimitive } from '@retikz/core';
import { AnimationProperty } from '@retikz/core';

import {
  animationSkipReason,
  calculateTransformOrigin,
  isTransformTrack,
  sampleAnimationTrack,
} from '../../_animation';

/** 单帧归一化形态：offset∈[0,1] + 该通道 CSS 值（+ 可选段内 easing） */
type ExpandedFrame = {
  /** 展开帧在单次轨道周期内的归一化位置 */
  offset: number;
  /** 当前 CSS 属性在此帧的序列化值 */
  value: string;
  /** 从此帧到下一帧的 CSS 缓动表达式 */
  easing?: string;
};

/** 跳过原因（caller 据此 warn 并降级到 base） */
type ExpandSkip = {
  /** 当前轨道无法展开为 CSS 动画时的诊断原因 */
  skip: string;
};

/** track 展开结果：CSS 属性名 + 帧列表 + 可选 transform 支点 / 一次性 setup 属性 */
export type ExpandedTrack = {
  /** 落点 CSS 属性（opacity / fill / stroke / stroke-width / transform / stroke-dashoffset） */
  cssProperty: string;
  /** 归一化帧（升序 offset） */
  frames: Array<ExpandedFrame>;
  /** transform 通道的支点（`transform-origin` 值，user 坐标 px），无法解析时省略 */
  transformOrigin?: string;
  /** 一次性需写到元素上的静态属性（pathDraw 的 pathLength / stroke-dasharray） */
  setupAttrs?: Record<string, string | number>;
};

/** CSS 直属通道 → SVG/CSS 属性名（opacity / fill / stroke / stroke-width） */
const cssPropertyName = (property: IRAnimationTrack['property']): string => {
  switch (property) {
    case 'strokeWidth':
      return 'stroke-width';
    case 'fillOpacity':
      return 'fill-opacity';
    case 'strokeOpacity':
      return 'stroke-opacity';
    case 'dashOffset':
      return 'stroke-dashoffset';
    default:
      return property;
  }
};

/** 将缓动预设或贝塞尔控制点转换为 CSS timing-function */
const easingToCss = (easing: IRAnimationTrack['easing']): string =>
  Array.isArray(easing) ? `cubic-bezier(${easing.join(', ')})` : (easing ?? 'linear');

/** transform 通道单值 → SVG transform 函数串（绕 transform-origin 支点，故不在此带支点坐标） */
export const transformValue = (property: AnimationTransformProperty, value: number): string => {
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

/** iterations → CSS animation-iteration-count 串（'infinite' 原样，数值转串，缺省 1） */
export const iterationsToCss = (iterations: number | 'infinite' | undefined): string =>
  iterations === undefined ? '1' : iterations === 'infinite' ? 'infinite' : String(iterations);

/** 将动画轨道展开为 CSS `@keyframes` 与 WAAPI 共用的归一化帧（含 css 直属、transform 支点与 pathDraw setup 属性）；不适用当前元素时返回 `{ skip }` 供上层告警跳过 */
export const expandTrack = (track: IRAnimationTrack, prim: ScenePrimitive): ExpandedTrack | ExpandSkip => {
  const reason = animationSkipReason(prim, track);
  if (reason !== undefined) return { skip: reason };

  if (isTransformTrack(track)) {
    const origin = calculateTransformOrigin(prim, track.origin);
    const frames: Array<ExpandedFrame> = track.keyframes.map(kf => ({
      offset: kf.at,
      value: transformValue(track.property, kf.value),
      // 变换通道把有效缓动交给每个关键帧区间；采样通道已应用缓动，只在线性区间内播放
      easing: easingToCss(kf.easing ?? track.easing),
    }));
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
    // stroke-dashoffset 1→0 揭示（value 0..1 → offset 1-value），pathLength=1 归一化弧长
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

  return {
    cssProperty: cssPropertyName(track.property),
    frames: sampleAnimationTrack(track).map(frame => ({
      offset: frame.offset,
      value: String(frame.value),
      easing: 'linear',
    })),
  };
};
