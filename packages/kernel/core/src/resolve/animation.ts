import type { PropertyPath } from '@retikz/foundation';

import type {
  CanonicalAnimationTrack,
  CanonicalElementAnimationTrack,
  CanonicalSceneAnimationTrack,
} from '../contract';
import type { IRAnimationTrack } from '../schemas';
import type { CanonicalThemeTokens } from '../shared';
import { DEFAULT_CANONICAL_THEME } from './theme';
import { resolveColorToken, resolveStrokeToken } from './theme-tokens';

/** 动画轨道的目标层级与诊断上下文 */
export type AnimationResolveContext<TTarget extends 'element' | 'root' = 'element' | 'root'> = {
  /** 校验目标层级 */
  target: TTarget;
  /** 接收不适用于当前目标的轨道诊断 */
  onWarn: (warning: {
    /** 动画目标约束的诊断码 */
    code: 'ANIMATION_INVALID_PROPERTY';
    /** 被丢弃轨道的原因 */
    message: string;
    /** 轨道在 Source IR 中的位置 */
    path: PropertyPath;
  }) => void;
  /** 当前 IR locator */
  irPath: PropertyPath;
  /** 当前主题解析后的 Token 表（用于解析 `fill` / `stroke` / `strokeWidth` 关键帧 Token） */
  tokens?: CanonicalThemeTokens;
};

type ResolvedAnimationTrack<TTarget extends 'element' | 'root'> = TTarget extends 'root'
  ? CanonicalSceneAnimationTrack
  : TTarget extends 'element'
    ? CanonicalElementAnimationTrack
    : CanonicalAnimationTrack;

const resolveTrackKeyframeTokens = (
  track: IRAnimationTrack,
  tokens: CanonicalThemeTokens,
  trackPath: PropertyPath,
): CanonicalAnimationTrack => {
  if (track.property === 'fill' || track.property === 'stroke') {
    let nextKeyframes: Array<(typeof track.keyframes)[number]> | undefined;
    for (let frameIndex = 0; frameIndex < track.keyframes.length; frameIndex += 1) {
      const frame = track.keyframes[frameIndex];
      if (!frame.value.trimStart().startsWith('$')) {
        if (nextKeyframes !== undefined) nextKeyframes[frameIndex] = frame;
        continue;
      }
      if (nextKeyframes === undefined) nextKeyframes = track.keyframes.slice(0, frameIndex);
      nextKeyframes.push({
        ...frame,
        value: resolveColorToken(frame.value, tokens, [...trackPath, 'keyframes', frameIndex, 'value']),
      });
    }
    return nextKeyframes === undefined ? track : { ...track, keyframes: nextKeyframes };
  }

  if (track.property === 'strokeWidth') {
    let nextKeyframes:
      | Array<{ at: number; value: number; easing?: (typeof track.keyframes)[number]['easing'] }>
      | undefined;
    for (let frameIndex = 0; frameIndex < track.keyframes.length; frameIndex += 1) {
      const frame = track.keyframes[frameIndex];
      if (typeof frame.value !== 'string') {
        if (nextKeyframes !== undefined) nextKeyframes.push({ ...frame, value: frame.value });
        continue;
      }
      if (nextKeyframes === undefined) {
        nextKeyframes = track.keyframes.slice(0, frameIndex).map(prev => ({
          ...prev,
          value: prev.value as number,
        }));
      }
      nextKeyframes.push({
        ...frame,
        value: resolveStrokeToken(frame.value, tokens.stroke, [...trackPath, 'keyframes', frameIndex, 'value']),
      });
    }
    return nextKeyframes === undefined ? (track as CanonicalAnimationTrack) : { ...track, keyframes: nextKeyframes };
  }

  return track;
};

/**
 * 按场景根级或元素级上下文筛选可用的动画轨道，并解析关键帧中的颜色与线宽 Token
 * @description 场景根级仅允许 `viewBox` 镜头动画，元素级禁止 `viewBox`；不符合约束的轨道会触发警告并被丢弃
 */
export const resolveAnimations = <TTarget extends 'element' | 'root'>(
  tracks: ReadonlyArray<IRAnimationTrack> | undefined,
  context: AnimationResolveContext<TTarget>,
): Array<ResolvedAnimationTrack<TTarget>> | undefined => {
  const { target, onWarn, irPath } = context;
  if (tracks === undefined) return undefined;

  const tokens = context.tokens ?? DEFAULT_CANONICAL_THEME.tokens;
  const kept: Array<CanonicalAnimationTrack> = [];
  for (let index = 0; index < tracks.length; index++) {
    const track = tracks[index];
    const isViewBox = track.property === 'viewBox';
    const valid = target === 'root' ? isViewBox : !isViewBox;
    const trackPath: PropertyPath = [...irPath, 'animations', index];
    if (!valid) {
      onWarn({
        code: 'ANIMATION_INVALID_PROPERTY',
        message:
          target === 'root'
            ? `Scene-root animation must use the "viewBox" property (camera); got "${track.property}". Track dropped.`
            : `Animation property "viewBox" is camera-only (scene root), not valid on an element. Track dropped.`,
        path: trackPath,
      });
      continue;
    }

    kept.push(resolveTrackKeyframeTokens(track, tokens, trackPath));
  }

  return kept.length > 0 ? (kept as Array<ResolvedAnimationTrack<TTarget>>) : undefined;
};
