import type { IRAnimationTrack } from '@retikz/core';

import type { ExpandedTrack } from './shared';

/** WAAPI 单帧数据，包含偏移量、驼峰属性取值与可选段内缓动 */
type WaapiKeyframe = {
  /** 关键帧在单次动画周期内的归一化位置 */
  offset: number;
  /** 从当前帧到下一帧使用的 CSS 缓动表达式 */
  easing?: string;
} & Record<string, string | number>;

/** WAAPI 播放时序选项，供运行时传给 `element.animate` */
type WaapiTiming = {
  /** 单次动画周期时长，单位为毫秒 */
  duration: number;
  /** 播放前等待时间，单位为毫秒 */
  delay?: number;
  /** 轨道级 CSS 缓动表达式 */
  easing: string;
  /** 播放次数；`'infinite'` 在宿主执行前转换为 `Infinity` */
  iterations: number | 'infinite';
  /** 每个动画周期的正向、反向或交替播放方式 */
  direction?: string;
  /** 动画活动区间之外的样式保留方式 */
  fill: string;
};

/** 传递给运行时的单条交互动画描述符 */
export type WaapiDescriptor = {
  /** 原始动画属性名，用于诊断与调试 */
  property: string;
  /** 传给 `element.animate` 的关键帧数组 */
  keyframes: Array<WaapiKeyframe>;
  /** 传给 `element.animate` 的时序配置 */
  timing: WaapiTiming;
  /** 动画触发方式，支持视口可见、手动触发或事件触发 */
  trigger:
    | 'visible'
    | 'manual'
    | {
        /** 由宿主监听、用于启动本轨道的事件名称 */
        onEvent: string;
      };
  /** 变换通道的支点坐标字符串，运行时用于设置 `transformOrigin` 与 `transformBox` */
  transformOrigin?: string;
};

/** 将连字符形式的 CSS 属性名转换为 WAAPI 使用的驼峰拼写 */
const toCamel = (cssProperty: string): string => cssProperty.replace(/-([a-z])/g, (_, c: string) => c.toUpperCase());

/** 将非自动播放触发器归一化为描述符触发配置 */
const toDescriptorTrigger = (trigger: IRAnimationTrack['trigger']): WaapiDescriptor['trigger'] => {
  if (trigger === 'visible' || trigger === 'manual') return trigger;
  if (trigger && typeof trigger === 'object') return { onEvent: trigger.onEvent };
  return 'manual';
};

/** 将展开后的交互动画轨道构建为 WAAPI 描述符 */
export const buildWaapiDescriptor = (expanded: ExpandedTrack, track: IRAnimationTrack): WaapiDescriptor => {
  const key = toCamel(expanded.cssProperty);
  const keyframes: Array<WaapiKeyframe> = expanded.frames.map(frame => ({
    offset: frame.offset,
    [key]: frame.value,
    ...(frame.easing ? { easing: frame.easing } : {}),
  }));

  return {
    property: track.property,
    keyframes,
    timing: {
      duration: track.duration,
      ...(track.delay !== undefined ? { delay: track.delay } : {}),
      easing: 'linear',
      iterations: track.iterations ?? 1,
      ...(track.direction !== undefined ? { direction: track.direction } : {}),
      fill: track.fill ?? 'forwards',
    },
    trigger: toDescriptorTrigger(track.trigger),
    ...(expanded.transformOrigin ? { transformOrigin: expanded.transformOrigin } : {}),
  };
};
