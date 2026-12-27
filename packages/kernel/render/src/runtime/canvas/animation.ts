import type { ScenePrimitive } from '@retikz/core';
import { readPropertyPath } from '@retikz/foundation';

import { AnimationClock, IdClockStore, hasSceneAnimations, hasSceneAutoplayTrigger } from '../../_animation';
import type { AnimationControls } from '../../_animation';
import { noopAnimationControls, toDomEventType } from '../../_hydration';
import type { HydrationAnimationControls } from '../../_hydration';
import { prepareRuntimeSceneContent } from '../../_shared';
import type { HitTestOptions } from '../../canvas';
import { renderToCanvas } from '../../canvas-dom';
import { runBestEffortCleanup } from '../_shared';
import type { AnimationDiff, InputRenderRuntimeConfig, RenderAnimationConfig, SceneRuntimeSnapshot } from '../_shared';
import type { CanvasRendererOptions } from '../renderer';
import type {
  CanvasAnimationCandidate,
  CanvasAnimationFrame,
  CanvasAnimationOccurrenceIndex,
  CanvasAnimationState,
} from './animation-index';
import {
  calculateAnimationEnvelopeEnd,
  createCanvasAnimationCommitRecoveryError,
  createCanvasAnimationOccurrenceIndex,
  createCanvasAnimationSetupError,
  hasPrimitiveAnimationTracks,
  prepareCandidateOccurrenceState,
  primitiveAnimationDurationMs,
  refreshOccurrenceTimelineEnds,
  resolveCameraTriggerWithClockStore,
  resolveWithClockStore,
  SCENE_ROOT_CAMERA_TOKEN,
} from './animation-index';
import type { CanvasImageResolver } from './images';
import { bindCanvasVisibilityListeners, unwrapCanvasVisibilitySetupCause } from './visibility';

type CommittedAnimationSnapshot = {
  occurrenceIndex: CanvasAnimationOccurrenceIndex;
  animationSnapshot: SceneRuntimeSnapshot;
  clockStore: IdClockStore;
  timelineEndByToken: Map<string, number | null>;
  consumedVisibleTokens: Set<string>;
  rootTimelineStart: number;
  onWarn: InputRenderRuntimeConfig['onWarn'];
};

type CanvasAnimationControllerOptions = Readonly<{
  host: HTMLCanvasElement;
  snapshot: SceneRuntimeSnapshot;
  options: CanvasRendererOptions;
  getImage: CanvasImageResolver;
  onWarn?: InputRenderRuntimeConfig['onWarn'];
}>;

/** 编排 Canvas 共享物理时钟、按 ID 虚拟时钟存储、可见性监听与事务生命周期 */
class CanvasAnimationController implements CanvasAnimationState {
  readonly controls: AnimationControls;

  private readonly host: HTMLCanvasElement;
  private readonly options: CanvasRendererOptions;
  private readonly getImage: CanvasImageResolver;
  private readonly committed: CommittedAnimationSnapshot;

  private tokenSequence = 0;
  private clock: AnimationClock;
  private clockEnd: number | null;
  private visibleTeardown: (() => void) | undefined;
  private readonly cameraEventTeardowns = new Set<() => void>();
  private coarsePlayback: 'auto' | 'playing' | 'paused' = 'auto';
  private manualEnabled = false;
  private enabled = true;
  private cleanupStarted = false;
  private cleanupInProgress = false;
  private disposed = false;
  private clockDisposed = false;
  private clockReplacementInProgress = false;

  constructor(input: CanvasAnimationControllerOptions) {
    this.host = input.host;
    this.options = input.options;
    this.getImage = input.getImage;

    const initialOccurrenceIndex = createCanvasAnimationOccurrenceIndex(input.snapshot, undefined, () =>
      this.allocateToken(),
    );
    this.committed = {
      occurrenceIndex: initialOccurrenceIndex,
      animationSnapshot: input.snapshot,
      clockStore: new IdClockStore(),
      timelineEndByToken: new Map<string, number | null>(),
      consumedVisibleTokens: new Set<string>(),
      rootTimelineStart: 0,
      onWarn: input.onWarn,
    };

    for (const node of input.snapshot.topology) {
      const token = this.committed.occurrenceIndex.tokenByIdentity.get(node.identity);
      const primitive = readPropertyPath(input.snapshot.scene, node.primitivePath) as ScenePrimitive | undefined;
      if (
        token !== undefined &&
        primitive !== undefined &&
        hasPrimitiveAnimationTracks(primitive, input.snapshot.scene)
      )
        this.committed.timelineEndByToken.set(
          token,
          primitiveAnimationDurationMs(primitive, input.snapshot.scene, false),
        );
    }

    this.clockEnd = this.animationEnvelopeEnd(0);
    this.clock = new AnimationClock({ durationMs: this.clockEnd, onFrame: time => this.renderFrameAt(time) });

    // 对外暴露冻结箭头对象，确保调用方解构 controls 方法时不丢失 this
    const controller = this;
    this.controls = Object.freeze({
      play: () => {
        if (!this.isActive()) return;
        this.coarsePlayback = 'playing';
        if (!this.manualEnabled) {
          this.manualEnabled = true;
          this.syncManualEnvelope(true);
        } else {
          this.clock.play();
        }
      },
      pause: () => {
        if (!this.isActive()) return;
        this.clock.pause();
        if (this.isActive()) this.coarsePlayback = 'paused';
      },
      seek: (timeMs: number) => {
        if (!this.isActive()) return;
        if (!this.manualEnabled) {
          this.manualEnabled = true;
          const replaced = this.syncManualEnvelope(this.clock.isRunning, timeMs);
          if (!replaced) this.clock.seek(timeMs);
          return;
        }
        this.clock.seek(timeMs);
      },
      dispose: () => this.dispose(),
      get time() {
        return controller.clock.time;
      },
      get isRunning() {
        return controller.isActive() && controller.clock.isRunning;
      },
    });
  }

  initialize(): void {
    this.bindVisibility();
    this.bindCameraEvents();
    if (hasSceneAutoplayTrigger(this.committed.occurrenceIndex.scene)) this.clock.play();
  }

  createHydrationControlsForPublicId(publicId: string): HydrationAnimationControls {
    if (!this.isActive()) return noopAnimationControls;
    const defaultToken = this.committed.occurrenceIndex.tokensByPublicId.get(publicId)?.[0];
    if (defaultToken === undefined) return noopAnimationControls;

    const apply = (
      id: string | undefined,
      fn: (clockStore: IdClockStore, target: string) => void,
      resume: boolean,
    ): void => {
      if (!this.isActive()) return;
      const { clockStore, occurrenceIndex } = this.committed;
      const targets = occurrenceIndex.tokensByPublicId.get(id ?? publicId);
      if (targets === undefined || targets.length === 0) return;

      for (const target of targets) fn(clockStore, target);
      if (resume) this.startActiveTimelines();
      else this.syncActiveTimelines();
      this.renderFrame();
    };

    return {
      play: id => apply(id, (clockStore, target) => clockStore.play(target, this.clock.time), true),
      pause: id => apply(id, (clockStore, target) => clockStore.pause(target, this.clock.time), false),
      restart: id => apply(id, (clockStore, target) => clockStore.restart(target, this.clock.time), true),
      stop: id => apply(id, (clockStore, target) => clockStore.stop(target), false),
      seek: (timeMs, id) => apply(id, (clockStore, target) => clockStore.seek(target, timeMs, this.clock.time), true),
    };
  }

  triggerPublicId(publicId: string, triggerKey: string): void {
    if (!this.isActive()) return;
    const { clockStore, occurrenceIndex } = this.committed;
    const targets = occurrenceIndex.tokensByPublicId.get(publicId);
    if (targets === undefined || targets.length === 0) return;

    for (const target of targets) clockStore.activateTrigger(target, triggerKey, this.clock.time);
    this.startActiveTimelines();
    this.renderFrame();
  }

  resolveHitTestOptions(): Omit<HitTestOptions, 'context2d' | 'strokeTolerance'> {
    const time = this.clock.time;
    const { clockStore, occurrenceIndex, rootTimelineStart } = this.committed;
    const includeManual = this.manualEnabled;
    return {
      time,
      rootAnimationTime: Math.max(0, time - rootTimelineStart),
      includeManualCamera: includeManual,
      resolveCameraTriggerTime: triggerKey =>
        resolveCameraTriggerWithClockStore(clockStore, rootTimelineStart, triggerKey, time, includeManual),
      resolvePrimitiveAnimation: pathToken =>
        resolveWithClockStore(
          clockStore,
          pathToken === undefined ? undefined : occurrenceIndex.tokenByPath.get(pathToken),
          time,
          includeManual,
        ),
    };
  }

  stage(
    nextSnapshot: SceneRuntimeSnapshot,
    diff: AnimationDiff,
    onWarn?: InputRenderRuntimeConfig['onWarn'],
  ): CanvasAnimationCandidate {
    const candidate = prepareCandidateOccurrenceState({
      nextSnapshot,
      diff,
      committedIndex: this.committed.occurrenceIndex,
      committedClockStore: this.committed.clockStore,
      committedTimelineEnds: this.committed.timelineEndByToken,
      committedConsumedVisibleTokens: this.committed.consumedVisibleTokens,
      committedRootStart: this.committed.rootTimelineStart,
      candidateTime: this.clock.time,
      includeManual: this.manualEnabled,
      allocateToken: () => this.allocateToken(),
    });

    const includeManual = this.manualEnabled;
    const candidateFrame: CanvasAnimationFrame = {
      scene: candidate.occurrenceIndex.scene,
      resolveRootAnimationTime: time => Math.max(0, time - candidate.rootTimelineStart),
      includeManualCamera: includeManual,
      resolveCameraTriggerTime: (triggerKey, time) =>
        resolveCameraTriggerWithClockStore(
          candidate.clockStore,
          candidate.rootTimelineStart,
          triggerKey,
          time,
          includeManual,
        ),
      resolvePrimitiveAnimation: (id, time) => resolveWithClockStore(candidate.clockStore, id, time, includeManual),
    };

    return {
      ...candidateFrame,
      commit: () => {
        const previousSnapshot: CommittedAnimationSnapshot = { ...this.committed };
        const previousTime = this.clock.time;
        const previousRunning = this.clock.isRunning;
        const previousAutoplay = hasSceneAutoplayTrigger(this.committed.occurrenceIndex.scene);

        Object.assign(this.committed, {
          occurrenceIndex: candidate.occurrenceIndex,
          animationSnapshot: nextSnapshot,
          clockStore: candidate.clockStore,
          timelineEndByToken: candidate.timelineEndByToken,
          consumedVisibleTokens: candidate.consumedVisibleTokens,
          rootTimelineStart: candidate.rootTimelineStart,
          onWarn,
        });

        const nextAutoplay = hasSceneAutoplayTrigger(this.committed.occurrenceIndex.scene);
        const requiredEnd = this.animationEnvelopeEnd(previousTime);
        const hasUnfinishedEnvelope = requiredEnd === null || previousTime < requiredEnd;
        const shouldPlay =
          this.coarsePlayback === 'paused'
            ? false
            : this.coarsePlayback === 'playing'
              ? true
              : candidate.restartedAutoplay ||
                (this.committed.clockStore.hasActive() && hasUnfinishedEnvelope) ||
                (nextAutoplay && (previousAutoplay ? previousRunning : true) && hasUnfinishedEnvelope);

        const restoreCommitted = (): void => {
          Object.assign(this.committed, previousSnapshot);
        };

        try {
          this.replaceClock(previousTime, shouldPlay);
          this.bindCameraEvents();
        } catch (cause) {
          restoreCommitted();
          const retryRollback = (): void => {
            this.replaceClock(previousTime, previousRunning);
            this.bindCameraEvents();
          };

          try {
            retryRollback();
          } catch (rollbackCause) {
            throw createCanvasAnimationCommitRecoveryError(cause, rollbackCause, retryRollback);
          }

          throw cause;
        }

        return () => {
          restoreCommitted();
          this.replaceClock(previousTime, previousRunning);
          this.bindCameraEvents();
        };
      },
    };
  }

  renderFrame(): void {
    this.renderFrameAt(this.clock.time);
  }

  suspend(): boolean {
    if (!this.isActive()) return false;

    const running = this.clock.isRunning;
    this.enabled = false;
    runBestEffortCleanup([
      () => {
        const teardown = this.visibleTeardown;
        if (teardown === undefined) return;

        teardown();
        if (this.visibleTeardown === teardown) this.visibleTeardown = undefined;
      },
      () => this.clearCameraEvents(),
      () => this.clock.pause(),
    ]);

    return running;
  }

  resume(running: boolean): void {
    if (this.enabled || this.cleanupStarted) return;
    this.enabled = true;
    runBestEffortCleanup([
      () => this.bindVisibility(),
      () => this.bindCameraEvents(),
      () => (running && this.isActive() ? this.clock.play() : undefined),
    ]);
  }

  dispose(): void {
    if (this.disposed || this.cleanupInProgress) return;

    this.cleanupStarted = true;
    this.cleanupInProgress = true;
    this.enabled = false;

    try {
      runBestEffortCleanup([
        () => {
          const teardown = this.visibleTeardown;
          if (teardown === undefined) return;

          teardown();
          if (this.visibleTeardown === teardown) this.visibleTeardown = undefined;
        },
        () => this.clearCameraEvents(),
        () => {
          if (this.clockDisposed) return;
          this.clock.dispose();
          this.clockDisposed = true;
        },
      ]);
      this.disposed = true;
    } finally {
      this.cleanupInProgress = false;
    }
  }

  private allocateToken(): string {
    return `retikz-canvas-animation-${this.tokenSequence++}`;
  }

  private isActive(): boolean {
    return this.enabled && !this.cleanupStarted;
  }

  private canContinueClockReplacement(): boolean {
    return !this.cleanupStarted && this.clockReplacementInProgress;
  }

  private renderFrameAt(time: number): void {
    if (!this.isActive()) return;

    renderToCanvas(this.host, this.committed.occurrenceIndex.scene, {
      devicePixelRatio: this.options.devicePixelRatio,
      time,
      rootAnimationTime: Math.max(0, time - this.committed.rootTimelineStart),
      includeManualCamera: this.manualEnabled,
      resolveCameraTriggerTime: triggerKey =>
        resolveCameraTriggerWithClockStore(
          this.committed.clockStore,
          this.committed.rootTimelineStart,
          triggerKey,
          time,
          this.manualEnabled,
        ),
      resolvePrimitiveAnimation: id => resolveWithClockStore(this.committed.clockStore, id, time, this.manualEnabled),
      getImage: this.getImage,
      ...(this.committed.onWarn === undefined ? {} : { onWarn: this.committed.onWarn }),
    });
  }

  private animationEnvelopeEnd(currentTime: number): number | null {
    return calculateAnimationEnvelopeEnd({
      scene: this.committed.occurrenceIndex.scene,
      rootTimelineStart: this.committed.rootTimelineStart,
      timelineEndByToken: this.committed.timelineEndByToken,
      clockStore: this.committed.clockStore,
      currentTime,
      includeManualCamera: this.manualEnabled,
    });
  }

  private clearCameraEvents(): void {
    runBestEffortCleanup(
      Array.from(this.cameraEventTeardowns, teardown => () => {
        teardown();
        this.cameraEventTeardowns.delete(teardown);
      }),
    );
  }

  /** 在宿主 `<canvas>` 上绑定场景根 `viewBox` 的 `{ onEvent }` 触发器（内置 `RetikzEvent` 按规范映射，原生 DOM 事件名原样透传） */
  private bindCameraEvents(): void {
    this.clearCameraEvents();
    if (!this.isActive()) return;

    const events = new Set<string>();
    for (const track of this.committed.occurrenceIndex.scene.animations) {
      if (track.property === 'viewBox' && typeof track.trigger === 'object') events.add(track.trigger.onEvent);
    }
    if (events.size === 0) return;

    try {
      for (const eventName of events) {
        if (!this.isActive()) break;
        const domType = toDomEventType(eventName);
        const listener = (): void => {
          if (!this.isActive()) return;
          this.committed.clockStore.activateTrigger(SCENE_ROOT_CAMERA_TOKEN, `event:${eventName}`, this.clock.time);
          this.startActiveTimelines();
          this.renderFrame();
        };
        const teardown = () => this.host.removeEventListener(domType, listener);
        this.cameraEventTeardowns.add(teardown);
        this.host.addEventListener(domType, listener);
      }
    } catch (cause) {
      try {
        this.clearCameraEvents();
      } catch {
        // 残留 listener 留待 dispose 重试；原始绑定失败保持主异常
      }
      throw cause;
    }
  }

  private syncManualEnvelope(shouldPlay: boolean, targetTime = this.clock.time): boolean {
    refreshOccurrenceTimelineEnds({
      snapshot: this.committed.animationSnapshot,
      occurrenceIndex: this.committed.occurrenceIndex,
      clockStore: this.committed.clockStore,
      timelineEndByToken: this.committed.timelineEndByToken,
      currentTime: targetTime,
      includeManual: this.manualEnabled,
    });
    const requiredEnd = this.animationEnvelopeEnd(targetTime);
    const requiresReplacement =
      requiredEnd === null ? this.clockEnd !== null : this.clockEnd === null || requiredEnd > this.clockEnd;
    if (requiresReplacement) {
      this.replaceClock(targetTime, shouldPlay);
      return true;
    }
    if (shouldPlay) this.clock.play();
    return false;
  }

  private bindVisibility(): void {
    this.visibleTeardown?.();
    this.visibleTeardown = undefined;

    bindCanvasVisibilityListeners({
      host: this.host,
      scene: this.committed.occurrenceIndex.scene,
      clockStore: this.committed.clockStore,
      consumedVisibleTokens: this.committed.consumedVisibleTokens,
      getClockTime: () => this.clock.time,
      canSchedule: () => this.isActive(),
      onActivateChanged: () => {
        this.startActiveTimelines();
        this.renderFrame();
      },
      setVisibleTeardown: teardown => {
        this.visibleTeardown = teardown;
      },
      clearVisibleTeardownIf: teardown => {
        if (this.visibleTeardown === teardown) this.visibleTeardown = undefined;
      },
      markNotDisposed: () => {
        this.disposed = false;
      },
    });
  }

  private replaceClock(time: number, shouldPlay: boolean): void {
    if (this.cleanupStarted || this.clockReplacementInProgress) return;

    this.clockReplacementInProgress = true;

    try {
      this.visibleTeardown?.();
      this.visibleTeardown = undefined;
      if (!this.canContinueClockReplacement()) return;

      this.clock.dispose();
      if (!this.canContinueClockReplacement()) return;

      this.clockEnd = this.animationEnvelopeEnd(time);
      this.clock = new AnimationClock({
        durationMs: this.clockEnd,
        onFrame: frameTime => this.renderFrameAt(frameTime),
      });
      this.clock.seek(time);
      if (!this.canContinueClockReplacement()) return;

      this.bindVisibility();
      if (shouldPlay && this.canContinueClockReplacement()) this.clock.play();
    } finally {
      this.clockReplacementInProgress = false;
    }
  }

  // per-id play/restart/seek 后按有效时刻刷新 finite envelope，并确保新 clock 推进
  private startActiveTimelines(): void {
    if (!this.isActive()) return;

    if (this.coarsePlayback === 'paused') this.coarsePlayback = 'auto';
    const currentTime = this.clock.time;
    refreshOccurrenceTimelineEnds({
      snapshot: this.committed.animationSnapshot,
      occurrenceIndex: this.committed.occurrenceIndex,
      clockStore: this.committed.clockStore,
      timelineEndByToken: this.committed.timelineEndByToken,
      currentTime,
      includeManual: this.manualEnabled,
    });

    const requiredEnd = this.animationEnvelopeEnd(currentTime);
    const requiresReplacement =
      requiredEnd === null ? this.clockEnd !== null : this.clockEnd === null || requiredEnd > this.clockEnd;
    if (requiresReplacement) this.replaceClock(currentTime, true);
    else this.clock.play();
  }

  // pause / stop 后按当前可运行轨道重算 envelope；无活动轨道时立即暂停时钟避免空转
  private syncActiveTimelines(): void {
    if (!this.isActive()) return;

    const currentTime = this.clock.time;
    refreshOccurrenceTimelineEnds({
      snapshot: this.committed.animationSnapshot,
      occurrenceIndex: this.committed.occurrenceIndex,
      clockStore: this.committed.clockStore,
      timelineEndByToken: this.committed.timelineEndByToken,
      currentTime,
      includeManual: this.manualEnabled,
    });

    const requiredEnd = this.animationEnvelopeEnd(currentTime);
    const hasUnfinishedEnvelope = requiredEnd === null || currentTime < requiredEnd;
    const shouldRun =
      this.coarsePlayback !== 'paused' &&
      hasUnfinishedEnvelope &&
      (this.coarsePlayback === 'playing' ||
        this.committed.clockStore.hasActive() ||
        hasSceneAutoplayTrigger(this.committed.occurrenceIndex.scene));

    if (!shouldRun) {
      if (requiredEnd !== this.clockEnd) this.replaceClock(currentTime, false);
      else this.clock.pause();
    } else if (requiredEnd !== this.clockEnd) {
      this.replaceClock(currentTime, this.clock.isRunning);
    }
  }
}

/** 创建 Canvas 动画控制器所需的输入配置 */
type CreateCanvasAnimationInput = Readonly<{
  host: HTMLCanvasElement;
  snapshot: SceneRuntimeSnapshot;
  animation: RenderAnimationConfig | undefined;
  options: CanvasRendererOptions;
  getImage: CanvasImageResolver;
  onWarn?: InputRenderRuntimeConfig['onWarn'];
}>;

/** 创建由共享主时钟与按图元虚拟时钟存储驱动的 Canvas 动画控制器 */
export const createCanvasAnimation = (input: CreateCanvasAnimationInput): CanvasAnimationState | undefined => {
  const { host, snapshot, animation, options, getImage, onWarn } = input;
  if (
    animation?.enabled === false ||
    animation?.snapshotAt !== undefined ||
    !hasSceneAnimations(prepareRuntimeSceneContent(snapshot.scene))
  ) {
    return undefined;
  }

  const controller = new CanvasAnimationController({ host, snapshot, options, getImage, onWarn });

  try {
    controller.initialize();
  } catch (cause) {
    const setupCause = unwrapCanvasVisibilitySetupCause(cause);

    try {
      controller.dispose();
    } catch (cleanupCause) {
      throw createCanvasAnimationSetupError(setupCause, cleanupCause, controller);
    }

    throw setupCause;
  }

  return controller;
};
