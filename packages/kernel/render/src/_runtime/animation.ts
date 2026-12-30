import type { CanonicalAnimationTrack, Scene, ScenePrimitive, SceneResources } from '@retikz/core';
import { visitSceneContent } from '@retikz/core';
import { isJsonStructurallyEqual } from '@retikz/foundation';
import type { SceneCommit, SceneIdentity } from '@retikz/reconciler';

import type { PreparedSceneFrame } from './frame';
import { doesPrimitiveUsePaintContent } from './frame';

/** 单个动画图元在相邻修订间的轨道变化记录 */
type AnimationChange = Readonly<{
  /** 图元的稳定场景身份 */
  identity: SceneIdentity;
  /** 原有动画轨道是否已全部移除 */
  removed: boolean;
}>;

/** 场景根节点与各图元动画轨道的结构化差异 */
export type AnimationDiff = Readonly<{
  /** 场景根节点动画是否变化 */
  rootChanged: boolean;
  /** 发生变化的动画图元记录列表 */
  changes: ReadonlyArray<AnimationChange>;
}>;

/** 局部消息中只有已修改或退役的图元需要核对轨道；整表资源替换可能改变任意使用处 */
export const diffCommitAnimations = (
  current: Scene | undefined,
  next: Scene,
  patch: Extract<SceneCommit, { kind: 'patch' }> | undefined,
  frame: Pick<PreparedSceneFrame, 'visitChanges'>,
): AnimationDiff => {
  if (!current || !patch) return { rootChanged: true, changes: [] };
  if (!patch.patches.length && !patch.root) return { rootChanged: false, changes: [] };
  const changedPaints =
    patch.root?.resources !== undefined &&
    (current.resources.paints.some(p => 'tile' in p) || next.resources.paints.some(p => 'tile' in p));
  const changes: Array<AnimationChange> = [];
  const tracks = (primitive: ScenePrimitive | undefined, resources: SceneResources) => {
    if (!primitive || !doesPrimitiveUsePaintContent(primitive)) return primitive?.animations;
    const result: Array<CanonicalAnimationTrack> = [];
    visitSceneContent({ primitives: [primitive], resources }, item => {
      if (item.animations) for (const track of item.animations) result.push(track);
    });
    return result;
  };
  frame.visitChanges((identity, before, after) => {
    const old = tracks(before, current.resources);
    const candidate = tracks(after, next.resources);
    if ((!old?.length && !candidate?.length) || isJsonStructurallyEqual(old, candidate)) return;
    changes.push({
      identity,
      removed: !candidate?.length,
    });
  }, changedPaints);
  return { rootChanged: !isJsonStructurallyEqual(current.animations, next.animations), changes };
};
