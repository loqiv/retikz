import type { PropertyPath } from '@retikz/foundation';

import type { IRAnimationTrack, IRElementAnimationTrack, IRPathBase } from '../../schemas';
import type { AnimationResolveContext } from '../animation';

/** 筛选路径上仅元素级允许的动画轨道（不在此阶段解析 `$token`，留待 `resolvePath` 使用完整主题物化） */
export const resolvePathAnimations = (
  path: IRPathBase,
  irPath: PropertyPath,
  onWarn: AnimationResolveContext['onWarn'],
): IRPathBase => {
  const tracks = path.animations;
  if (tracks === undefined) return path;

  const kept: Array<IRElementAnimationTrack> = [];
  for (let index = 0; index < tracks.length; index++) {
    const track = tracks[index];
    if ((track as IRAnimationTrack).property === 'viewBox') {
      onWarn({
        code: 'ANIMATION_INVALID_PROPERTY',
        message: `Animation property "viewBox" is camera-only (scene root), not valid on an element. Track dropped.`,
        path: [...irPath, 'animations', index],
      });
      continue;
    }
    kept.push(track);
  }

  // 过滤器只删除轨道，不改写成员；全部有效时保留作者数组和 Path，避免排队破坏输入身份
  if (kept.length === tracks.length && tracks.length > 0) return path;
  return { ...path, animations: kept.length > 0 ? kept : undefined };
};
