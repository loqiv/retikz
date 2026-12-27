import type { Scene, ScenePrimitive } from '@retikz/core';
import { encodePropertyPath, readPropertyPath } from '@retikz/foundation';
import type { PropertyPath } from '@retikz/foundation';
import type { SceneOccurrence } from '@retikz/reconciler';

import { animationTriggerKey, IdClockStore, isAutoplayTrigger, tracksDurationMs } from '../../_animation';
import type { AnimationControls } from '../../_animation';
import type { HydrationAnimationControls } from '../../_hydration';
import { prepareRuntimeSceneContent, prepareSceneContent } from '../../_shared';
import type { HitTestOptions, PrimitiveAnimationResolution } from '../../canvas';
import { RetikzRenderError, RetikzRenderErrorCode } from '../../error';
import { createSemanticOwnerPublicIdMap, SceneIdentityMap } from '../_shared';
import type { AnimationDiff, InputRenderRuntimeConfig, SceneRuntimeSnapshot } from '../_shared';

/** Canvas 场景根镜头非自动播放触发器使用的内部保留令牌 */
export const SCENE_ROOT_CAMERA_TOKEN = '__retikz_scene_camera__';

/** Canvas 动画帧使用的私有标识化场景与逐图元时间解析器 */
export type CanvasAnimationFrame = Readonly<{
  /** 图元 ID 已替换为渲染器私有令牌的场景对象 */
  scene: Scene;
  /** 将全局时钟时刻换算为场景根时间线时刻 */
  resolveRootAnimationTime: (time: number) => number;
  /** 是否允许根镜头动画采样 `manual` 触发轨道 */
  includeManualCamera: boolean;
  /** 按场景根镜头触发器键解析有效采样时刻 */
  resolveCameraTriggerTime: (triggerKey: string, time: number) => number | undefined;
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
  /** 按触发器键仅激活目标公开 ID 对应的单类非自动播放轨道（如 `'event:click'`） */
  triggerPublicId: (publicId: string, triggerKey: string) => void;
  /** 构造当前动画帧对应的 Canvas 命中测试时间与解析器选项 */
  resolveHitTestOptions: () => Omit<HitTestOptions, 'context2d' | 'strokeTolerance'>;
  /** 构造不触碰已提交状态的候选场景与时钟存储 */
  stage: (
    snapshot: SceneRuntimeSnapshot,
    diff: AnimationDiff,
    onWarn?: InputRenderRuntimeConfig['onWarn'],
  ) => CanvasAnimationCandidate;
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
  /** 编码属性路径到私有令牌的映射，供命中场景桥接逐图元虚拟时钟 */
  tokenByPath: ReadonlyMap<string, string>;
  /** 当前帧全部存活的私有令牌集合 */
  liveTokens: ReadonlySet<string>;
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

/** 判断图元自身及其引用资源是否包含任意动画轨道 */
export const hasPrimitiveAnimationTracks = (primitive: ScenePrimitive, scene: Scene): boolean =>
  (prepareSceneContent(scene).primitiveTracksMap.get(primitive)?.length ?? 0) > 0;

/** 读取单个图元自身动画轨道的有限结束时刻，按是否已激活区分全部轨道与仅自动播放轨道 */
export const primitiveAnimationDurationMs = (
  primitive: ScenePrimitive,
  scene: Scene,
  includeNonAutoplay: boolean,
): number | null =>
  tracksDurationMs(prepareSceneContent(scene).primitiveTracksMap.get(primitive) ?? [], !includeNonAutoplay);

/** 按图元虚拟时钟存储解析指定令牌在当前帧的动画求值模式与时刻 */
export const resolveWithClockStore = (
  clockStore: IdClockStore,
  id: string | undefined,
  time: number,
  includeManual = false,
): PrimitiveAnimationResolution =>
  id !== undefined && clockStore.isStopped(id)
    ? { mode: 'skip' }
    : {
        mode: 'at',
        time: clockStore.timeFor(id, time),
        includeNonAutoplay: clockStore.isActive(id) || includeManual,
        resolveTriggerTime: triggerKey => {
          if (clockStore.isTriggerActive(id, triggerKey)) return clockStore.timeForTrigger(id, triggerKey, time);
          if (includeManual && triggerKey === 'manual') return clockStore.timeFor(id, time);
          return undefined;
        },
      };

/** 按场景根镜头触发器键从虚拟时钟存储解析有效采样时刻 */
export const resolveCameraTriggerWithClockStore = (
  clockStore: IdClockStore,
  rootTimelineStart: number,
  triggerKey: string,
  time: number,
  includeManual = false,
): number | undefined => {
  if (clockStore.isTriggerActive(SCENE_ROOT_CAMERA_TOKEN, triggerKey)) {
    return clockStore.timeForTrigger(SCENE_ROOT_CAMERA_TOKEN, triggerKey, time);
  }
  if (includeManual && triggerKey === 'manual') return Math.max(0, time - rootTimelineStart);
  return undefined;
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
  const liveTokens = new Set<string>();
  const tokenByPath = new Map<string, string>();
  const topologyByPath = new Map<string, (typeof snapshot.topology)[number]>();
  const tokensByPublicId = new Map<string, Array<string>>();
  const publicIdByOwner = createSemanticOwnerPublicIdMap(snapshot.topology);

  for (const node of snapshot.topology) {
    const token = previous?.tokenByIdentity.get(node.identity) ?? allocateToken();
    if (!tokenByIdentity.set(node.identity, token))
      throw new RetikzRenderError(RetikzRenderErrorCode.Runtime, 'Canvas animation topology has duplicate identity');

    const encodedPath = encodePropertyPath(node.primitivePath);
    liveTokens.add(token);
    tokenByPath.set(encodedPath, token);
    topologyByPath.set(encodedPath, node);
  }

  const stamp = (
    primitive: ScenePrimitive,
    path: PropertyPath,
    inheritedPublicId: string | undefined,
  ): ScenePrimitive => {
    const encodedPath = encodePropertyPath(path);
    const token = tokenByPath.get(encodedPath);
    const topology = topologyByPath.get(encodedPath);
    if (token === undefined || topology === undefined)
      throw new RetikzRenderError(RetikzRenderErrorCode.Runtime, 'Canvas animation topology is incomplete');

    const effectivePublicId = topology.publicId ?? publicIdByOwner.get(topology.semanticOwner) ?? inheritedPublicId;
    if (effectivePublicId !== undefined) {
      const tokens = tokensByPublicId.get(effectivePublicId) ?? [];
      tokens.push(token);
      tokensByPublicId.set(effectivePublicId, tokens);
    }

    return {
      ...primitive,
      id: token,
      ...(primitive.type === 'group'
        ? {
            children: primitive.children.map((child, index) =>
              stamp(child, [...path, 'children', index], effectivePublicId),
            ),
          }
        : {}),
    };
  };

  return {
    scene: prepareRuntimeSceneContent({
      ...snapshot.scene,
      primitives: snapshot.scene.primitives.map((primitive, index) =>
        stamp(primitive, ['primitives', index], undefined),
      ),
    }),
    tokenByIdentity,
    tokenByPath,
    liveTokens,
    tokensByPublicId,
  };
};

/** 计算当前场景根镜头轨道与活跃图元时间线的全局包络终点 */
export const calculateAnimationEnvelopeEnd = (input: {
  scene: Scene;
  rootTimelineStart: number;
  timelineEndByToken: ReadonlyMap<string, number | null>;
  clockStore: IdClockStore;
  currentTime: number;
  includeManualCamera?: boolean;
}): number | null => {
  const { scene, rootTimelineStart, timelineEndByToken, clockStore, currentTime, includeManualCamera = false } = input;
  let max = 0;

  for (const track of scene.animations) {
    if (track.property !== 'viewBox') continue;
    const triggerKey = animationTriggerKey(track.trigger);
    let effectiveTime: number;
    if (triggerKey === undefined) {
      effectiveTime = Math.max(0, currentTime - rootTimelineStart);
    } else if (clockStore.isTriggerActive(SCENE_ROOT_CAMERA_TOKEN, triggerKey)) {
      effectiveTime = clockStore.timeForTrigger(SCENE_ROOT_CAMERA_TOKEN, triggerKey, currentTime);
    } else if (includeManualCamera && triggerKey === 'manual') {
      effectiveTime = Math.max(0, currentTime - rootTimelineStart);
    } else {
      continue;
    }

    const duration = tracksDurationMs([track], false);
    if (duration === null) return null;
    if (duration <= 0) continue;

    const end = Math.max(0, currentTime + (duration - effectiveTime));
    if (end > max) max = end;
  }

  for (const end of timelineEndByToken.values()) {
    if (end === null) return null;
    if (end > max) max = end;
  }

  return max;
};

type CalculateTokenTimelineEndInput = Readonly<{
  primitive: ScenePrimitive;
  scene: Scene;
  token: string;
  clockStore: IdClockStore;
  currentTime: number;
  includeManual?: boolean;
}>;

/** 计算单个带轨道图元在当前虚拟时钟状态下的全局时间线终点（按触发器粒度聚合） */
const calculateTokenTimelineEnd = (input: CalculateTokenTimelineEndInput): number | null => {
  const { primitive, scene, token, clockStore, currentTime, includeManual = false } = input;
  if (clockStore.isStopped(token) || clockStore.isPaused(token)) return 0;

  const tracks = prepareSceneContent(scene).primitiveTracksMap.get(primitive);
  if (tracks === undefined || tracks.length === 0) return 0;

  let max = 0;
  for (const track of tracks) {
    const triggerKey = animationTriggerKey(track.trigger);
    let effectiveTime: number;
    if (triggerKey === undefined) {
      effectiveTime = clockStore.timeFor(token, currentTime);
    } else if (clockStore.isTriggerActive(token, triggerKey)) {
      effectiveTime = clockStore.timeForTrigger(token, triggerKey, currentTime);
    } else if (includeManual && triggerKey === 'manual') {
      effectiveTime = clockStore.timeFor(token, currentTime);
    } else {
      continue;
    }

    const duration = tracksDurationMs([track], false);
    if (duration === null) return null;
    if (duration <= 0) continue;

    const end = Math.max(0, currentTime + (duration - effectiveTime));
    if (end > max) max = end;
  }

  return max;
};

/** 构造候选提交所需的图元索引、虚拟时钟快照、时间线终点表与可见性消费集合 */
export const prepareCandidateOccurrenceState = (input: {
  nextSnapshot: SceneRuntimeSnapshot;
  diff: AnimationDiff;
  committedIndex: CanvasAnimationOccurrenceIndex;
  committedClockStore: IdClockStore;
  committedTimelineEnds: ReadonlyMap<string, number | null>;
  committedConsumedVisibleTokens: ReadonlySet<string>;
  committedRootStart: number;
  candidateTime: number;
  includeManual: boolean;
  allocateToken: () => string;
}): Readonly<{
  occurrenceIndex: CanvasAnimationOccurrenceIndex;
  clockStore: IdClockStore;
  timelineEndByToken: Map<string, number | null>;
  consumedVisibleTokens: Set<string>;
  rootTimelineStart: number;
  restartedAutoplay: boolean;
}> => {
  const occurrenceIndex = createCanvasAnimationOccurrenceIndex(
    input.nextSnapshot,
    input.committedIndex,
    input.allocateToken,
  );
  const { liveTokens } = occurrenceIndex;
  const keepToken = (token: string): boolean =>
    liveTokens.has(token) || (!input.diff.rootChanged && token === SCENE_ROOT_CAMERA_TOKEN);
  const clockStore = new IdClockStore();
  clockStore.restore(input.committedClockStore.capture().filter(([token]) => keepToken(token)));

  const timelineEndByToken = new Map<string, number | null>();
  for (const [token, end] of input.committedTimelineEnds) {
    if (liveTokens.has(token)) timelineEndByToken.set(token, end);
  }

  const consumedVisibleTokens = new Set<string>();
  for (const token of input.committedConsumedVisibleTokens) {
    if (keepToken(token)) consumedVisibleTokens.add(token);
  }

  const rootTimelineStart = input.diff.rootChanged ? input.candidateTime : input.committedRootStart;
  let restartedAutoplay = input.diff.rootChanged && input.nextSnapshot.scene.animations.some(isAutoplayTrigger);
  const nextNodeByIdentity =
    input.diff.changes.length === 0
      ? undefined
      : new SceneIdentityMap<SceneOccurrence>(input.nextSnapshot.topology.map(node => [node.identity, node]));

  for (const change of input.diff.changes) {
    const currentToken = input.committedIndex.tokenByIdentity.get(change.identity);
    const nextToken = occurrenceIndex.tokenByIdentity.get(change.identity);
    if (change.removed) {
      if (currentToken !== undefined) {
        clockStore.remove(currentToken);
        timelineEndByToken.delete(currentToken);
        consumedVisibleTokens.delete(currentToken);
      }
      continue;
    }

    if (nextToken !== undefined) {
      consumedVisibleTokens.delete(nextToken);
      clockStore.restartTimeline(nextToken, input.candidateTime);
      const node = nextNodeByIdentity?.get(change.identity);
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

      if (hasPrimitiveAnimationTracks(primitive, input.nextSnapshot.scene)) {
        timelineEndByToken.set(
          nextToken,
          calculateTokenTimelineEnd({
            primitive,
            scene: input.nextSnapshot.scene,
            token: nextToken,
            clockStore,
            currentTime: input.candidateTime,
            includeManual: input.includeManual,
          }),
        );
      } else {
        timelineEndByToken.delete(nextToken);
      }
      restartedAutoplay ||=
        prepareSceneContent(input.nextSnapshot.scene).primitiveTracksMap.get(primitive)?.some(isAutoplayTrigger) ===
        true;
    }
  }

  return {
    occurrenceIndex,
    clockStore,
    timelineEndByToken,
    consumedVisibleTokens,
    rootTimelineStart,
    restartedAutoplay,
  };
};

/** 按当前全局时钟与虚拟时钟状态刷新全部带轨道图元的有效结束时刻 */
export const refreshOccurrenceTimelineEnds = (input: {
  snapshot: SceneRuntimeSnapshot;
  occurrenceIndex: CanvasAnimationOccurrenceIndex;
  clockStore: IdClockStore;
  timelineEndByToken: Map<string, number | null>;
  currentTime: number;
  includeManual: boolean;
}): void => {
  const { snapshot, occurrenceIndex, clockStore, timelineEndByToken, currentTime, includeManual } = input;
  timelineEndByToken.clear();
  for (const node of snapshot.topology) {
    const token = occurrenceIndex.tokenByIdentity.get(node.identity);
    if (token === undefined) continue;
    const primitive = readPropertyPath(snapshot.scene, node.primitivePath) as ScenePrimitive | undefined;
    if (primitive === undefined || !hasPrimitiveAnimationTracks(primitive, snapshot.scene)) continue;

    timelineEndByToken.set(
      token,
      calculateTokenTimelineEnd({
        primitive,
        scene: snapshot.scene,
        token,
        clockStore,
        currentTime,
        includeManual,
      }),
    );
  }
};
