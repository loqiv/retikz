import type { IRAnimationTrack, ScenePrimitive } from '@retikz/core';
import { visitSceneContent } from '@retikz/core';
import type { ValueOf } from '@retikz/foundation';
import type { SceneCommit, SceneIdentity } from '@retikz/reconciler';

import { prepareSceneContent } from '../_shared';
import type { PreparedSceneFrame, SceneRuntimeSnapshot } from './scene-frame';
import { doesPrimitiveUsePaintContent } from './scene-frame';
import { isRuntimeStructurallyEqual } from './shared';

/** 读取该图元及其资源使用处的动画，不包含独立子图元 */
export const occurrenceAnimationTracks = (
  primitive: ScenePrimitive | undefined,
  snapshot: SceneRuntimeSnapshot,
): Array<IRAnimationTrack> =>
  primitive === undefined ? [] : (prepareSceneContent(snapshot.scene).primitiveTracksMap.get(primitive) ?? []);

/** 动画图元描述符的变化类型 */
export const SceneAnimationOccurrenceChangeKind = {
  /** 新增动画轨道 */
  Added: 'added',
  /** 既有动画轨道发生变化 */
  Changed: 'changed',
  /** 动画轨道未变化 */
  Unchanged: 'unchanged',
  /** 原有动画轨道已移除 */
  Removed: 'removed',
} as const;

/** 动画图元描述符的变化类型取值 */
export type SceneAnimationOccurrenceChangeKind = ValueOf<typeof SceneAnimationOccurrenceChangeKind>;

/** 单个动画图元在相邻修订间的轨道变化记录 */
type SceneAnimationOccurrenceChange = Readonly<{
  /** 图元的稳定场景身份 */
  identity: SceneIdentity;
  /** 相对上一版本的轨道变化类型 */
  kind: SceneAnimationOccurrenceChangeKind;
}>;

/** 场景根节点与各图元动画轨道的结构化差异 */
export type SceneAnimationDescriptorDiff = Readonly<{
  /** 场景根节点动画是否变化 */
  rootChanged: boolean;
  /** 发生变化的动画图元记录列表 */
  occurrences: ReadonlyArray<SceneAnimationOccurrenceChange>;
}>;

/** 局部消息中只有已修改或退役的图元需要核对轨道；整表资源替换可能改变任意使用处 */
export const diffCommitAnimations = (
  current: SceneRuntimeSnapshot | undefined,
  next: SceneRuntimeSnapshot,
  patch: Extract<SceneCommit, { kind: 'patch' }> | undefined,
  frame: Pick<PreparedSceneFrame, 'visitChanges'>,
): SceneAnimationDescriptorDiff => {
  if (!current || !patch) return { rootChanged: true, occurrences: [] };
  if (!patch.patches.length && !patch.root) return { rootChanged: false, occurrences: [] };
  const changedPaints =
    patch.root?.resources !== undefined &&
    (current.scene.resources.paints.some(p => 'tile' in p) || next.scene.resources.paints.some(p => 'tile' in p));
  const occurrences: Array<SceneAnimationOccurrenceChange> = [];
  const tracks = (primitive: ScenePrimitive | undefined, snapshot: SceneRuntimeSnapshot) => {
    if (!primitive || !doesPrimitiveUsePaintContent(primitive)) return primitive?.animations;
    const result: Array<IRAnimationTrack> = [];
    visitSceneContent({ primitives: [primitive], resources: snapshot.scene.resources }, item => {
      if (item.animations) for (const track of item.animations) result.push(track);
    });
    return result;
  };
  frame.visitChanges((identity, before, after) => {
    const old = tracks(before, current);
    const candidate = tracks(after, next);
    if ((!old?.length && !candidate?.length) || isRuntimeStructurallyEqual(old, candidate)) return;
    occurrences.push({
      identity,
      kind: !old?.length
        ? SceneAnimationOccurrenceChangeKind.Added
        : !candidate?.length
          ? SceneAnimationOccurrenceChangeKind.Removed
          : SceneAnimationOccurrenceChangeKind.Changed,
    });
  }, changedPaints);
  return { rootChanged: !isRuntimeStructurallyEqual(current.scene.animations, next.scene.animations), occurrences };
};
