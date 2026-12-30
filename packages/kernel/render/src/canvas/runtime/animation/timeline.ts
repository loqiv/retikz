import type { CanonicalAnimationTrack } from '@retikz/core';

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
import { buildCanvasSceneIndex } from '../state';
import type { CanvasSceneIndex } from '../state';
import type { CanvasAnimationFrame } from '../surface';

/** Canvas 场景根镜头非自动播放触发器使用的内部保留令牌 */
export const SCENE_ROOT_CAMERA_TOKEN = '__retikz_scene_camera__';

/** Canvas 动画控制器在已提交帧与候选帧之间流转的时间线状态集合 */
export type CanvasTimelineState = {
  sceneIndex: CanvasSceneIndex;
  clockStore: IdClockStore;
  timelineEndByToken: Map<string, number | null>;
  consumedVisibleTokens: Set<string>;
  rootTimelineStart: number;
};

/** 供命中测试与单帧绘制共享的 Canvas 虚拟时钟选项片段 */
export type CanvasTimelineClockOptions = Omit<InternalHitTestOptions, 'context2d' | 'strokeTolerance'>;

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
  readonly resolveHitTestOptions: () => CanvasTimelineClockOptions;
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

type InputCandidateOccurrenceState = {
  nextSnapshot: SceneRuntimeSnapshot;
  diff: AnimationDiff;
  committed: CanvasTimelineState;
  candidateTime: number;
  includeManual: boolean;
  allocateToken: () => string;
};

type PreparedCandidateOccurrenceState = {
  state: CanvasTimelineState;
  restartedAutoplay: boolean;
};

type InputTracksMaxEnd = {
  tracks: ReadonlyArray<CanonicalAnimationTrack>;
  token: string;
  clockStore: IdClockStore;
  currentTime: number;
  fallbackTime: number;
  includeManual: boolean;
  onlyViewBox?: boolean;
};

/** 按触发器激活状态计算一组轨道在当前全局时刻下的最大结束时刻；任一无限循环返回 `null` */
const calculateTracksMaxEnd = (input: InputTracksMaxEnd): number | null => {
  const { tracks, token, clockStore, currentTime, fallbackTime, includeManual, onlyViewBox = false } = input;
  let max = 0;
  for (const track of tracks) {
    if (onlyViewBox && track.property !== 'viewBox') continue;
    const triggerKey = formatAnimationTriggerKey(track.trigger);
    let effectiveTime: number;
    if (triggerKey === undefined) {
      effectiveTime = fallbackTime;
    } else if (clockStore.isTriggerActive(token, triggerKey)) {
      effectiveTime = clockStore.timeForTrigger(token, triggerKey, currentTime);
    } else if (includeManual && triggerKey === 'manual') {
      effectiveTime = fallbackTime;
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

/** 计算单个带轨道图元在当前虚拟时钟状态下的全局时间线终点（按触发器粒度聚合） */
const calculateEntryTimelineEnd = (
  tracks: ReadonlyArray<CanonicalAnimationTrack>,
  token: string,
  clockStore: IdClockStore,
  currentTime: number,
  includeManual: boolean,
): number | null => {
  if (tracks.length === 0 || clockStore.isStopped(token) || clockStore.isPaused(token)) return 0;
  return calculateTracksMaxEnd({
    tracks,
    token,
    clockStore,
    currentTime,
    fallbackTime: clockStore.timeFor(token, currentTime),
    includeManual,
  });
};

/** 按图元虚拟时钟存储解析指定令牌在当前帧的动画求值模式与时刻（逐图元绘制热路径，保留 4 参避免每图元分配入参对象） */
const resolveWithClockStore = (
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

/** 根据指定时间线状态与时刻构建单帧绘制 / 命中测试共用的虚拟时钟选项 */
export const buildTimelineClockOptions = (
  state: Pick<CanvasTimelineState, 'clockStore' | 'rootTimelineStart'>,
  time: number,
  includeManual: boolean,
): CanvasTimelineClockOptions => {
  const { clockStore, rootTimelineStart } = state;
  const rootAnimationTime = Math.max(0, time - rootTimelineStart);
  return {
    time,
    rootAnimationTime,
    includeManualCamera: includeManual,
    resolveCameraTriggerTime: triggerKey => {
      if (clockStore.isTriggerActive(SCENE_ROOT_CAMERA_TOKEN, triggerKey)) {
        return clockStore.timeForTrigger(SCENE_ROOT_CAMERA_TOKEN, triggerKey, time);
      }
      return includeManual && triggerKey === 'manual' ? rootAnimationTime : undefined;
    },
    // 命中测试与绘制直接复用令牌化场景，selfId 即为图元私有 token，无需路径二次查表
    resolvePrimitiveAnimation: token => resolveWithClockStore(clockStore, token, time, includeManual),
  };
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
export const calculateAnimationEnvelopeEnd = (
  state: Pick<CanvasTimelineState, 'sceneIndex' | 'clockStore' | 'timelineEndByToken' | 'rootTimelineStart'>,
  currentTime: number,
  includeManualCamera = false,
): number | null => {
  const { sceneIndex, clockStore, timelineEndByToken, rootTimelineStart } = state;
  let max = calculateTracksMaxEnd({
    tracks: sceneIndex.scene.animations,
    token: SCENE_ROOT_CAMERA_TOKEN,
    clockStore,
    currentTime,
    fallbackTime: Math.max(0, currentTime - rootTimelineStart),
    includeManual: includeManualCamera,
    onlyViewBox: true,
  });
  if (max === null) return null;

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
  const { nextSnapshot, diff, committed, candidateTime, includeManual, allocateToken } = input;
  const sceneIndex = buildCanvasSceneIndex({
    snapshot: nextSnapshot,
    previous: committed.sceneIndex,
    allocateToken,
    trackAnimations: true,
  });
  const { liveTokens } = sceneIndex;
  const shouldKeepToken = (token: string): boolean =>
    liveTokens.has(token) || (!diff.rootChanged && token === SCENE_ROOT_CAMERA_TOKEN);
  const clockStore = new IdClockStore();
  clockStore.restore(committed.clockStore.capture().filter(([token]) => shouldKeepToken(token)));

  const timelineEndByToken = new Map<string, number | null>();
  for (const [token, end] of committed.timelineEndByToken) {
    if (liveTokens.has(token)) timelineEndByToken.set(token, end);
  }

  const consumedVisibleTokens = new Set<string>();
  for (const token of committed.consumedVisibleTokens) {
    if (shouldKeepToken(token)) consumedVisibleTokens.add(token);
  }

  const rootTimelineStart = diff.rootChanged ? candidateTime : committed.rootTimelineStart;
  let restartedAutoplay = diff.rootChanged && nextSnapshot.scene.animations.some(isAutoplayTrigger);

  for (const change of diff.changes) {
    const currentToken = committed.sceneIndex.tokenByIdentity.get(change.identity);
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
    clockStore.restartTimeline(nextToken, candidateTime);
    const animatedEntry = sceneIndex.animatedEntryByIdentity.get(change.identity);
    if (animatedEntry !== undefined) {
      timelineEndByToken.set(
        nextToken,
        calculateEntryTimelineEnd(animatedEntry.tracks, nextToken, clockStore, candidateTime, includeManual),
      );
      if (!restartedAutoplay && animatedEntry.tracks.some(isAutoplayTrigger)) {
        restartedAutoplay = true;
      }
    } else {
      timelineEndByToken.delete(nextToken);
    }
  }

  return {
    state: {
      sceneIndex,
      clockStore,
      timelineEndByToken,
      consumedVisibleTokens,
      rootTimelineStart,
    },
    restartedAutoplay,
  };
};

/** 按当前全局时钟与虚拟时钟状态仅刷新带轨道图元的有效结束时刻（O(K)，零全拓扑遍历与 `readPropertyPath`） */
export const refreshOccurrenceTimelineEnds = (
  state: Pick<CanvasTimelineState, 'sceneIndex' | 'clockStore' | 'timelineEndByToken'>,
  currentTime: number,
  includeManual: boolean,
): void => {
  const { sceneIndex, clockStore, timelineEndByToken } = state;
  timelineEndByToken.clear();
  for (const entry of sceneIndex.animatedEntries) {
    timelineEndByToken.set(
      entry.token,
      calculateEntryTimelineEnd(entry.tracks, entry.token, clockStore, currentTime, includeManual),
    );
  }
};
