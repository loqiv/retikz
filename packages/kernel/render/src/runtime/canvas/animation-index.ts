import type { Scene, ScenePrimitive } from '@retikz/core';
import { encodePropertyPath, readPropertyPath } from '@retikz/foundation';
import type { PropertyPath } from '@retikz/foundation';
import { isSceneIdentityEqual } from '@retikz/reconciler';

import { IdClockStore, sceneAnimationDurationMs, tracksDurationMs } from '../../_animation';
import type { AnimationControls } from '../../_animation';
import type { HydrationAnimationControls } from '../../_hydration';
import { prepareRuntimeSceneContent, prepareSceneContent } from '../../_shared';
import type { PrimitiveAnimationResolution } from '../../canvas';
import { RetikzRenderError, RetikzRenderErrorCode } from '../../error';
import { createSemanticOwnerPublicIdMap, SceneIdentityMap } from '../_shared';
import type { AnimationDiff, SceneRuntimeSnapshot } from '../_shared';

/** Canvas 动画帧使用的私有标识化场景与逐图元时间解析器 */
export type CanvasAnimationFrame = Readonly<{
  /** 图元 ID 已替换为渲染器私有令牌的场景对象 */
  scene: Scene;
  /** 将全局时钟时刻换算为场景根时间线时刻 */
  resolveRootAnimationTime: (time: number) => number;
  /** 按图元私有令牌解析当前帧的动画求值方式 */
  resolvePrimitiveAnimation: (id: string | undefined, time: number) => PrimitiveAnimationResolution;
}>;

/** Canvas 动画候选帧在位图准备与提交之间共享的状态 */
export type CanvasAnimationCandidate = CanvasAnimationFrame &
  Readonly<{
    /** 发布候选时钟存储与场景，并返回事务回滚函数 */
    commit: () => () => void;
  }>;

/** 已提交 Canvas 动画的时钟、逐图元控制器与重绘生命周期 */
export type CanvasAnimationState = Readonly<{
  /** 全场景共享的主动画控制器 */
  controls: AnimationControls;
  /** 按公开图元 ID 创建水合动画控制器，供进入与离开事件复用目标语义 */
  createHydrationControlsForPublicId: (publicId: string) => HydrationAnimationControls;
  /** 构造不触碰已提交状态的候选场景与时钟存储 */
  stage: (snapshot: SceneRuntimeSnapshot, diff: AnimationDiff) => CanvasAnimationCandidate;
  /** 按当前时钟状态重绘已提交场景 */
  renderFrame: () => void;
  /** 在候选提交期间暂挂旧控制器，并返回其原先是否处于运行态 */
  suspend: () => boolean;
  /** 回滚时恢复旧控制器的监听与运行状态 */
  resume: (running: boolean) => void;
  /** 释放动画时钟与可见性监听 */
  dispose: () => void;
}>;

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
  scene: Scene,
  includeNonAutoplay: boolean,
): number | null =>
  tracksDurationMs(prepareSceneContent(scene).primitiveTracksMap.get(primitive) ?? [], !includeNonAutoplay);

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
  const tokenByIdentity = new SceneIdentityMap<string>();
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
  diff: AnimationDiff;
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

  for (const change of input.diff.changes) {
    const currentToken = input.committedIndex.tokenByIdentity.get(change.identity);
    const nextToken = occurrenceIndex.tokenByIdentity.get(change.identity);
    if (change.removed) {
      if (currentToken !== undefined) {
        clockStore.remove(currentToken);
        timelineEndByToken.delete(currentToken);
      }
      continue;
    }

    if (nextToken !== undefined) {
      clockStore.restartTimeline(nextToken, input.candidateTime);
      const node = input.nextSnapshot.topology.find(item => isSceneIdentityEqual(item.identity, change.identity));
      const primitive =
        node === undefined
          ? undefined
          : (readPropertyPath(input.nextSnapshot.scene, node.primitivePath) as ScenePrimitive | undefined);
      if (primitive === undefined) {
        throw new RetikzRenderError(
          RetikzRenderErrorCode.Runtime,
          'Canvas animation occurrence topology is incomplete',
        );
      }

      const duration = primitiveAnimationDurationMs(
        primitive,
        input.nextSnapshot.scene,
        clockStore.isActive(nextToken),
      );
      timelineEndByToken.set(nextToken, duration === null ? null : input.candidateTime + duration);
      restartedAutoplay ||= runtimeAnimationsHaveAutoplay(
        prepareSceneContent(input.nextSnapshot.scene).primitiveTracksMap.get(primitive),
      );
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
    const primitive = readPropertyPath(snapshot.scene, node.primitivePath) as ScenePrimitive | undefined;
    if (primitive === undefined) continue;

    if (!onlyActive && (clockStore.isStopped(token) || clockStore.isPaused(token))) {
      timelineEndByToken.set(token, 0);
      continue;
    }

    const duration = primitiveAnimationDurationMs(primitive, snapshot.scene, active);
    if (active) {
      const effectiveTime = clockStore.timeFor(token, currentTime);
      timelineEndByToken.set(token, duration === null ? null : currentTime + Math.max(0, duration - effectiveTime));
    } else {
      timelineEndByToken.set(token, duration);
    }
  }
};
