import type { IRAnimationTrack, Scene } from '@retikz/core';

import { visitSceneAnimations } from '../_shared';
import { isAutoplayTrigger } from './channels';

const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)';

/** 遍历 scene 全部动画轨道（元素级 + 根镜头） */
const forEachSceneTrack = (scene: Scene, visit: (track: IRAnimationTrack) => void): void => {
  for (const track of scene.animations) visit(track);

  visitSceneAnimations(scene, primitive => {
    if (primitive.animations) {
      for (const track of primitive.animations) visit(track);
    }
  });
};

/** 计算单条动画轨道的结束时刻（毫秒）；无限循环返回 `Infinity` */
const trackEndMs = (track: IRAnimationTrack): number => {
  const iterations = track.iterations === 'infinite' ? Infinity : (track.iterations ?? 1);
  return (track.delay ?? 0) + track.duration * iterations;
};

/** 读取系统 `prefers-reduced-motion: reduce` 偏好；无 `matchMedia` 环境（如 SSR）返回 `false` */
export const prefersReducedMotion = (): boolean =>
  typeof globalThis.matchMedia === 'function' ? globalThis.matchMedia(REDUCED_MOTION_QUERY).matches : false;

/** 订阅系统动效偏好变化，返回解除订阅的函数 */
export const subscribeReducedMotion = (notify: () => void): (() => void) => {
  if (typeof globalThis.matchMedia !== 'function') return () => undefined;

  const media = globalThis.matchMedia(REDUCED_MOTION_QUERY);
  media.addEventListener('change', notify);
  return () => media.removeEventListener('change', notify);
};

/**
 * 把作者动画开关与系统减少动态效果偏好解析为最终播放状态
 * @description 未显式配置时跟随系统偏好；显式 `true` / `false` 始终覆盖系统偏好
 */
export const shouldEnableAnimation = (explicit: boolean | undefined, reducedMotion: boolean): boolean =>
  explicit ?? !reducedMotion;

/** 判断场景及箭头、Pattern 内容是否包含动画 */
export const hasSceneAnimations = (scene: Scene): boolean => {
  if (scene.animations.length > 0) return true;
  let found = false;
  visitSceneAnimations(scene, primitive => {
    if (primitive.animations && primitive.animations.length > 0) found = true;
  });
  return found;
};

/** 检查完整内容闭包中的自动播放轨道 */
export const hasSceneAutoplayTrigger = (scene: Scene): boolean => {
  if (scene.animations.some(isAutoplayTrigger)) return true;
  let found = false;
  visitSceneAnimations(scene, primitive => {
    if (!found && primitive.animations?.some(isAutoplayTrigger)) found = true;
  });
  return found;
};

/** 计算轨道集合的最大结束时刻（毫秒）；无匹配返回 `0`，任一无限循环返回 `null` */
export const tracksDurationMs = (tracks: ReadonlyArray<IRAnimationTrack>, autoplayOnly = false): number | null => {
  let max: number | null = 0;

  for (const track of tracks) {
    if (autoplayOnly && !isAutoplayTrigger(track)) continue;
    const end = trackEndMs(track);
    if (!Number.isFinite(end)) return null;
    if (end > max) max = end;
  }

  return max;
};

/** 计算场景动画的总时长（毫秒）；`autoplayOnly` 为 `true` 时仅统计自动播放轨道 */
export const sceneAnimationDurationMs = (scene: Scene, autoplayOnly = false): number | null => {
  let max: number | null = 0;

  forEachSceneTrack(scene, track => {
    if (max === null || (autoplayOnly && !isAutoplayTrigger(track))) return;
    const end = trackEndMs(track);
    if (!Number.isFinite(end)) {
      max = null;
      return;
    }
    if (end > max) max = end;
  });

  return max;
};
