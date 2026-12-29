import type { CanonicalAnimationTrack, Scene } from '@retikz/core';

import {
  calculateTracksDurationMs,
  formatAnimationTriggerKey,
  IdClockStore,
  isAutoplayTrigger,
} from '../../../_animation';
import type { AnimationControls } from '../../../_animation';
import type { HydrationAnimationControls } from '../../../_hydration';
import type { AnimationDiff, InputRenderRuntimeConfig, SceneRuntimeSnapshot } from '../../../_runtime';
import type { InternalHitTestOptions, PrimitiveAnimationResolution } from '../../emit';
import { CanvasSceneIndex } from '../state';
import type { CanvasAnimationFrame } from '../surface';

/** Canvas 场景根镜头非自动播放触发器使用的内部保留令牌 */
export const SCENE_ROOT_CAMERA_TOKEN = '__retikz_scene_camera__';

/** Canvas 动画候选帧在位图准备与提交之间共享的状态 */
export type CanvasAnimationCandidate = CanvasAnimationFrame & {
  /** 发布候选时钟存储与场景索引，并返回事务回滚函数 */
  commit: () => () => void;
};

/** 已提交 Canvas 动画的时钟、单趟场景索引、逐图元控制器与重绘生命周期 */
export type CanvasAnimationState = {
  /** 全场景共享的主动画控制器 */
  readonly controls: AnimationControls;
  /** 当前已提交动画帧的单趟场景索引（供水合直接复用令牌场景、命中目标与事件轨道，零二次克隆） */
  readonly sceneIndex: CanvasSceneIndex;
  /** 按公开图元 ID 创建水合动画控制器，供进入与离开事件复用目标语义 */
  readonly createHydrationControlsForPublicId: (publicId: string) => HydrationAnimationControls;
  /** 按触发器键仅激活目标公开 ID 对应的单类非自动播放轨道（如 `'event:click'`） */
  readonly triggerPublicId: (publicId: string, triggerKey: string) => void;
  /** 构造当前动画帧对应的 Canvas 命中测试时间与解析器选项 */
  readonly resolveHitTestOptions: () => Omit<InternalHitTestOptions, 'context2d' | 'strokeTolerance'>;
  /** 构造不触碰已提交状态的候选场景索引与时钟存储 */
  readonly stage: (
    snapshot: SceneRuntimeSnapshot,
    diff: AnimationDiff,
    onWarn?: InputRenderRuntimeConfig['onWarn'],
  ) => CanvasAnimationCandidate;
  /** 按当前时钟状态重绘已提交场景 */
  readonly renderFrame: () => void;
  /** 在候选提交期间暂挂旧控制器，并返回其原先是否处于运行态 */
  readonly suspend: () => boolean;
  /** 回滚时恢复旧控制器的监听与运行状态 */
  readonly resume: (running: boolean) => void;
  /** 释放动画时钟与可见性监听 */
  readonly dispose: () => void;
};

type InputEntryTimelineEnd = {
  tracks: ReadonlyArray<CanonicalAnimationTrack>;
  token: string;
  clockStore: IdClockStore;
  currentTime: number;
  includeManual?: boolean;
};

type InputResolveCameraTrigger = {
  clockStore: IdClockStore;
  rootTimelineStart: number;
  triggerKey: string;
  time: number;
  includeManual?: boolean;
};

type InputAnimationEnvelopeEnd = {
  scene: Scene;
  rootTimelineStart: number;
  timelineEndByToken: ReadonlyMap<string, number | null>;
  clockStore: IdClockStore;
  currentTime: number;
  includeManualCamera?: boolean;
};

type InputCandidateOccurrenceState = {
  nextSnapshot: SceneRuntimeSnapshot;
  diff: AnimationDiff;
  committedIndex: CanvasSceneIndex;
  committedClockStore: IdClockStore;
  committedTimelineEnds: ReadonlyMap<string, number | null>;
  committedConsumedVisibleTokens: ReadonlySet<string>;
  committedRootStart: number;
  candidateTime: number;
  includeManual: boolean;
  allocateToken: () => string;
};

type PreparedCandidateOccurrenceState = {
  sceneIndex: CanvasSceneIndex;
  clockStore: IdClockStore;
  timelineEndByToken: Map<string, number | null>;
  consumedVisibleTokens: Set<string>;
  rootTimelineStart: number;
  restartedAutoplay: boolean;
};

type InputRefreshTimelineEnds = {
  sceneIndex: CanvasSceneIndex;
  clockStore: IdClockStore;
  timelineEndByToken: Map<string, number | null>;
  currentTime: number;
  includeManual: boolean;
};

/** 计算单个带轨道图元在当前虚拟时钟状态下的全局时间线终点（按触发器粒度聚合） */
const calculateEntryTimelineEnd = (input: InputEntryTimelineEnd): number | null => {
  const { tracks, token, clockStore, currentTime, includeManual = false } = input;
  if (clockStore.isStopped(token) || clockStore.isPaused(token)) return 0;
  if (tracks.length === 0) return 0;

  let max = 0;
  for (const track of tracks) {
    const triggerKey = formatAnimationTriggerKey(track.trigger);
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

    const duration = calculateTracksDurationMs([track], false);
    if (duration === null) return null;
    if (duration <= 0) continue;

    const end = Math.max(0, currentTime + (duration - effectiveTime));
    if (end > max) max = end;
  }

  return max;
};

/** 按图元虚拟时钟存储解析指定令牌在当前帧的动画求值模式与时刻（逐图元绘制热路径，保留 4 参避免每图元分配入参对象） */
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
export const resolveCameraTriggerWithClockStore = (input: InputResolveCameraTrigger): number | undefined => {
  const { clockStore, rootTimelineStart, triggerKey, time, includeManual = false } = input;
  if (clockStore.isTriggerActive(SCENE_ROOT_CAMERA_TOKEN, triggerKey)) {
    return clockStore.timeForTrigger(SCENE_ROOT_CAMERA_TOKEN, triggerKey, time);
  }
  if (includeManual && triggerKey === 'manual') return Math.max(0, time - rootTimelineStart);
  return undefined;
};

/** 根据首帧单趟收集到的 `animatedEntries` 构建初始自动播放时间线终点表（O(K)，零全树遍历） */
export const buildInitialTimelineEnds = (sceneIndex: CanvasSceneIndex): Map<string, number | null> => {
  const timelineEndByToken = new Map<string, number | null>();
  for (const entry of sceneIndex.animatedEntries) {
    timelineEndByToken.set(entry.token, calculateTracksDurationMs(entry.tracks, true));
  }
  return timelineEndByToken;
};

/** 计算当前场景根镜头轨道与活跃图元时间线的全局包络终点 */
export const calculateAnimationEnvelopeEnd = (input: InputAnimationEnvelopeEnd): number | null => {
  const { scene, rootTimelineStart, timelineEndByToken, clockStore, currentTime, includeManualCamera = false } = input;
  let max = 0;

  for (const track of scene.animations) {
    if (track.property !== 'viewBox') continue;
    const triggerKey = formatAnimationTriggerKey(track.trigger);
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

    const duration = calculateTracksDurationMs([track], false);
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

/** 构造候选提交所需的单趟场景索引、虚拟时钟快照、时间线终点表与可见性消费集合（O(变更数)，零 `readPropertyPath`） */
export const prepareCandidateOccurrenceState = (
  input: InputCandidateOccurrenceState,
): PreparedCandidateOccurrenceState => {
  const sceneIndex = CanvasSceneIndex.build({
    snapshot: input.nextSnapshot,
    previous: input.committedIndex,
    allocateToken: input.allocateToken,
    trackAnimations: true,
  });
  const { liveTokens } = sceneIndex;
  const shouldKeepToken = (token: string): boolean =>
    liveTokens.has(token) || (!input.diff.rootChanged && token === SCENE_ROOT_CAMERA_TOKEN);
  const clockStore = new IdClockStore();
  clockStore.restore(input.committedClockStore.capture().filter(([token]) => shouldKeepToken(token)));

  const timelineEndByToken = new Map<string, number | null>();
  for (const [token, end] of input.committedTimelineEnds) {
    if (liveTokens.has(token)) timelineEndByToken.set(token, end);
  }

  const consumedVisibleTokens = new Set<string>();
  for (const token of input.committedConsumedVisibleTokens) {
    if (shouldKeepToken(token)) consumedVisibleTokens.add(token);
  }

  const rootTimelineStart = input.diff.rootChanged ? input.candidateTime : input.committedRootStart;
  let restartedAutoplay = input.diff.rootChanged && input.nextSnapshot.scene.animations.some(isAutoplayTrigger);

  for (const change of input.diff.changes) {
    const currentToken = input.committedIndex.tokenByIdentity.get(change.identity);
    const nextToken = sceneIndex.tokenByIdentity.get(change.identity);
    if (change.removed) {
      if (currentToken !== undefined) {
        clockStore.remove(currentToken);
        timelineEndByToken.delete(currentToken);
        consumedVisibleTokens.delete(currentToken);
      }
      continue;
    }

    if (nextToken === undefined) continue;

    consumedVisibleTokens.delete(nextToken);
    clockStore.restartTimeline(nextToken, input.candidateTime);
    const animatedEntry = sceneIndex.animatedEntryByIdentity.get(change.identity);
    if (animatedEntry !== undefined) {
      timelineEndByToken.set(
        nextToken,
        calculateEntryTimelineEnd({
          tracks: animatedEntry.tracks,
          token: nextToken,
          clockStore,
          currentTime: input.candidateTime,
          includeManual: input.includeManual,
        }),
      );
      if (!restartedAutoplay && animatedEntry.tracks.some(isAutoplayTrigger)) {
        restartedAutoplay = true;
      }
    } else {
      timelineEndByToken.delete(nextToken);
    }
  }

  return {
    sceneIndex,
    clockStore,
    timelineEndByToken,
    consumedVisibleTokens,
    rootTimelineStart,
    restartedAutoplay,
  };
};

/** 按当前全局时钟与虚拟时钟状态仅刷新带轨道图元的有效结束时刻（O(K)，零全拓扑遍历与 `readPropertyPath`） */
export const refreshOccurrenceTimelineEnds = (input: InputRefreshTimelineEnds): void => {
  const { sceneIndex, clockStore, timelineEndByToken, currentTime, includeManual } = input;
  timelineEndByToken.clear();
  for (const entry of sceneIndex.animatedEntries) {
    timelineEndByToken.set(
      entry.token,
      calculateEntryTimelineEnd({
        tracks: entry.tracks,
        token: entry.token,
        clockStore,
        currentTime,
        includeManual,
      }),
    );
  }
};
