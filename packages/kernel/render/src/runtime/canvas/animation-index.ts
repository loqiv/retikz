import type { Scene, ScenePrimitive } from '@retikz/core';
import { encodePropertyPath } from '@retikz/foundation';
import type { PropertyPath } from '@retikz/foundation';
import { isSceneIdentityEqual } from '@retikz/reconciler';

import { IdClockStore, sceneAnimationDurationMs, tracksDurationMs } from '../../_animation';
import { prepareRuntimeSceneContent } from '../../_shared';
import type { PrimitiveAnimationResolution } from '../../canvas';
import { RetikzRenderError, RetikzRenderErrorCode } from '../../error';
import { occurrenceAnimationTracks, SceneAnimationOccurrenceChangeKind } from '../runtime-options';
import type { SceneAnimationDescriptorDiff } from '../runtime-options';
import type { SceneRuntimeSnapshot } from '../scene-frame';
import { primitiveAtPath } from '../scene-frame';
import { createSceneIdentityMap, createSemanticOwnerPublicIdMap } from '../shared';
import type { SceneIdentityMap } from '../shared';
import type { CanvasAnimationState } from './animation';

/** Canvas 动画场景的身份与公开 ID 索引 */
export type CanvasAnimationOccurrenceIndex = Readonly<{
  /** 图元 ID 已替换为渲染器私有令牌的场景对象 */
  scene: Scene;
  /** 场景身份到私有令牌的映射 */
  tokenByIdentity: SceneIdentityMap<string>;
  /** 公开图元 ID 到全部对应私有令牌的映射，供交互动画按 ID 控制 */
  tokensByPublicId: ReadonlyMap<string, ReadonlyArray<string>>;
}>;

const canvasAnimationSetupFailures = new WeakMap<
  RetikzRenderError,
  Readonly<{ cause: unknown; state: CanvasAnimationState }>
>();

const canvasAnimationCommitRecoveryFailures = new WeakMap<
  RetikzRenderError,
  Readonly<{ cause: unknown; retryRollback: () => void }>
>();

/** 读取单个图元自身动画轨道的有限结束时刻，按是否已激活区分全部轨道与仅自动播放轨道 */
export const primitiveAnimationDurationMs = (
  primitive: ScenePrimitive,
  snapshot: SceneRuntimeSnapshot,
  includeNonAutoplay: boolean,
): number | null => tracksDurationMs(occurrenceAnimationTracks(primitive, snapshot), !includeNonAutoplay);

/** 判断动画轨道列表中是否包含 `load` 或缺省自动播放轨道 */
export const runtimeAnimationsHaveAutoplay = (
  animations: ScenePrimitive['animations'] | SceneRuntimeSnapshot['scene']['animations'],
): boolean => animations?.some(track => track.trigger === undefined || track.trigger === 'load') === true;

export const resolveWithClockStore = (
  clockStore: IdClockStore,
  id: string | undefined,
  time: number,
): PrimitiveAnimationResolution =>
  id !== undefined && clockStore.isStopped(id)
    ? { mode: 'skip' }
    : {
        mode: 'at',
        time: clockStore.timeFor(id, time),
        includeNonAutoplay: clockStore.isActive(id),
      };

/** 创建 Canvas 动画初始化与清理双重失败错误，并附加可重试状态 */
export const createCanvasAnimationSetupError = (
  cause: unknown,
  cleanupCause: unknown,
  state: CanvasAnimationState,
): RetikzRenderError => {
  const error = new RetikzRenderError({
    code: RetikzRenderErrorCode.CanvasAnimationSetupFailed,
    message: 'Canvas animation setup and cleanup failed',
    details: { cleanupCause },
    cause,
  });
  canvasAnimationSetupFailures.set(error, Object.freeze({ cause, state }));

  return error;
};

/** 创建 Canvas 动画时钟替换与回滚双重失败错误，并附加回滚重试回调 */
export const createCanvasAnimationCommitRecoveryError = (
  cause: unknown,
  rollbackCause: unknown,
  retryRollback: () => void,
): RetikzRenderError => {
  const error = new RetikzRenderError({
    code: RetikzRenderErrorCode.CanvasAnimationCommitRecoveryFailed,
    message: 'Canvas animation clock replacement and recovery failed',
    details: { rollbackCause },
    cause,
  });
  canvasAnimationCommitRecoveryFailures.set(error, Object.freeze({ cause, retryRollback }));

  return error;
};

/** 从 Canvas 动画初始化双重失败中提取原始错误与待重试释放状态 */
export const recoverCanvasAnimationSetupFailure = (
  cause: unknown,
): Readonly<{ cause: unknown; state: CanvasAnimationState }> | undefined =>
  !(cause instanceof RetikzRenderError) ? undefined : canvasAnimationSetupFailures.get(cause);

/** 从 Canvas 动画时钟提交双重失败中提取原始错误与回滚重试回调 */
export const recoverCanvasAnimationCommitFailure = (
  cause: unknown,
): Readonly<{ cause: unknown; retryRollback: () => void }> | undefined =>
  !(cause instanceof RetikzRenderError) ? undefined : canvasAnimationCommitRecoveryFailures.get(cause);

/** 为 Canvas 动画运行时建立稳定的图元私有令牌索引与内部场景副本 */
export const createCanvasAnimationOccurrenceIndex = (
  snapshot: SceneRuntimeSnapshot,
  previous: CanvasAnimationOccurrenceIndex | undefined,
  allocateToken: () => string,
): CanvasAnimationOccurrenceIndex => {
  const tokenByIdentity = createSceneIdentityMap<string>([]);
  const tokenByPath = new Map<string, string>();
  const tokensByPublicId = new Map<string, Array<string>>();
  const publicIdByOwner = createSemanticOwnerPublicIdMap(snapshot.topology);

  for (const node of snapshot.topology) {
    const token = previous?.tokenByIdentity.get(node.identity) ?? allocateToken();
    if (!tokenByIdentity.set(node.identity, token))
      throw new RetikzRenderError(RetikzRenderErrorCode.Runtime, 'Canvas animation topology has duplicate identity');

    tokenByPath.set(encodePropertyPath(node.primitivePath), token);
    const publicId = node.publicId ?? publicIdByOwner.get(node.semanticOwner);
    if (publicId !== undefined) {
      const tokens = tokensByPublicId.get(publicId) ?? [];
      tokens.push(token);
      tokensByPublicId.set(publicId, tokens);
    }
  }

  const stamp = (primitive: ScenePrimitive, path: PropertyPath): ScenePrimitive => {
    const token = tokenByPath.get(encodePropertyPath(path));
    if (token === undefined)
      throw new RetikzRenderError(RetikzRenderErrorCode.Runtime, 'Canvas animation topology is incomplete');

    return {
      ...primitive,
      id: token,
      ...(primitive.type === 'group'
        ? { children: primitive.children.map((child, index) => stamp(child, [...path, 'children', index])) }
        : {}),
    };
  };

  return Object.freeze({
    scene: prepareRuntimeSceneContent({
      ...snapshot.scene,
      primitives: snapshot.scene.primitives.map((primitive, index) => stamp(primitive, ['primitives', index])),
    }),
    tokenByIdentity,
    tokensByPublicId: new Map(
      Array.from(tokensByPublicId, ([publicId, tokens]) => [publicId, Object.freeze(tokens)] as const),
    ),
  });
};

/** 计算当前场景自动播放轨道与已激活图元时间线的全局包络终点 */
export const computeAnimationEnvelopeEnd = (
  scene: Scene,
  rootTimelineStart: number,
  timelineEndByToken: ReadonlyMap<string, number | null>,
): number | null => {
  const sceneDuration = sceneAnimationDurationMs(scene, true);
  const rootDuration = tracksDurationMs(scene.animations, true);
  const occurrenceEnds = [...timelineEndByToken.values()];
  if (sceneDuration === null || rootDuration === null || occurrenceEnds.includes(null)) return null;

  const finiteOccurrenceEnds = occurrenceEnds.filter((value): value is number => value !== null);
  return Math.max(sceneDuration, rootTimelineStart + rootDuration, ...finiteOccurrenceEnds);
};

/** 构造候选提交所需的图元索引、虚拟时钟快照与时间线终点表 */
export const prepareCandidateOccurrenceState = (input: {
  nextSnapshot: SceneRuntimeSnapshot;
  diff: SceneAnimationDescriptorDiff;
  committedIndex: CanvasAnimationOccurrenceIndex;
  committedClockStore: IdClockStore;
  committedTimelineEnds: ReadonlyMap<string, number | null>;
  committedRootStart: number;
  candidateTime: number;
  allocateToken: () => string;
}): Readonly<{
  occurrenceIndex: CanvasAnimationOccurrenceIndex;
  clockStore: IdClockStore;
  timelineEndByToken: Map<string, number | null>;
  rootTimelineStart: number;
  restartedAutoplay: boolean;
}> => {
  const occurrenceIndex = createCanvasAnimationOccurrenceIndex(
    input.nextSnapshot,
    input.committedIndex,
    input.allocateToken,
  );
  const clockStore = new IdClockStore();
  clockStore.restore(input.committedClockStore.capture());
  const timelineEndByToken = new Map(input.committedTimelineEnds);
  const rootTimelineStart = input.diff.rootChanged ? input.candidateTime : input.committedRootStart;
  let restartedAutoplay = input.diff.rootChanged && runtimeAnimationsHaveAutoplay(input.nextSnapshot.scene.animations);

  for (const change of input.diff.occurrences) {
    const currentToken = input.committedIndex.tokenByIdentity.get(change.identity);
    const nextToken = occurrenceIndex.tokenByIdentity.get(change.identity);
    if (change.kind === SceneAnimationOccurrenceChangeKind.Removed) {
      if (currentToken !== undefined) {
        clockStore.remove(currentToken);
        timelineEndByToken.delete(currentToken);
      }
      continue;
    }

    if (
      (change.kind === SceneAnimationOccurrenceChangeKind.Added ||
        change.kind === SceneAnimationOccurrenceChangeKind.Changed) &&
      nextToken !== undefined
    ) {
      clockStore.restartTimeline(nextToken, input.candidateTime);
      const node = input.nextSnapshot.topology.find(item => isSceneIdentityEqual(item.identity, change.identity));
      const primitive = node === undefined ? undefined : primitiveAtPath(input.nextSnapshot, node.primitivePath);
      if (primitive === undefined) {
        throw new RetikzRenderError(
          RetikzRenderErrorCode.Runtime,
          'Canvas animation occurrence topology is incomplete',
        );
      }

      const duration = primitiveAnimationDurationMs(primitive, input.nextSnapshot, clockStore.isActive(nextToken));
      timelineEndByToken.set(nextToken, duration === null ? null : input.candidateTime + duration);
      restartedAutoplay ||= runtimeAnimationsHaveAutoplay(occurrenceAnimationTracks(primitive, input.nextSnapshot));
    }
  }

  return Object.freeze({
    occurrenceIndex,
    clockStore,
    timelineEndByToken,
    rootTimelineStart,
    restartedAutoplay,
  });
};

/** 按当前全局时钟与虚拟时钟状态刷新各图元的有效结束时刻 */
export const refreshOccurrenceTimelineEnds = (input: {
  snapshot: SceneRuntimeSnapshot;
  occurrenceIndex: CanvasAnimationOccurrenceIndex;
  clockStore: IdClockStore;
  timelineEndByToken: Map<string, number | null>;
  currentTime: number;
  onlyActive: boolean;
}): void => {
  const { snapshot, occurrenceIndex, clockStore, timelineEndByToken, currentTime, onlyActive } = input;
  for (const node of snapshot.topology) {
    const token = occurrenceIndex.tokenByIdentity.get(node.identity);
    if (token === undefined) continue;
    const active = clockStore.isActive(token);
    if (onlyActive && !active) continue;
    const primitive = primitiveAtPath(snapshot, node.primitivePath);
    if (primitive === undefined) continue;

    if (!onlyActive && (clockStore.isStopped(token) || clockStore.isPaused(token))) {
      timelineEndByToken.set(token, 0);
      continue;
    }

    const duration = primitiveAnimationDurationMs(primitive, snapshot, active);
    if (active) {
      const effectiveTime = clockStore.timeFor(token, currentTime);
      timelineEndByToken.set(token, duration === null ? null : currentTime + Math.max(0, duration - effectiveTime));
    } else {
      timelineEndByToken.set(token, duration);
    }
  }
};
