import { AnimationClock, IdClockStore, hasSceneAnimations } from '../../../_animation';
import type { AnimationControls } from '../../../_animation';
import { noopAnimationControls, toDomEventType } from '../../../_hydration';
import type { HydrationAnimationControls } from '../../../_hydration';
import { runBestEffortCleanup } from '../../../_runtime';
import type {
  AnimationDiff,
  InputRenderRuntimeConfig,
  RenderAnimationConfig,
  SceneRuntimeSnapshot,
} from '../../../_runtime';
import { prepareRuntimeSceneContent } from '../../../_shared';
import { renderCanvasElement } from '../../emit';
import type { InternalHitTestOptions } from '../../emit';
import { CanvasSceneIndex } from '../state';
import type { CanvasAnimationFrame, CanvasImageResolver } from '../surface';
import {
  createCanvasAnimationCommitRecoveryError,
  createCanvasAnimationSetupError,
  unwrapCanvasVisibilitySetupCause,
} from './recovery';
import type { CanvasAnimationCandidate, CanvasAnimationState } from './timeline';
import {
  buildInitialTimelineEnds,
  calculateAnimationEnvelopeEnd,
  prepareCandidateOccurrenceState,
  refreshOccurrenceTimelineEnds,
  resolveCameraTriggerWithClockStore,
  resolveWithClockStore,
  SCENE_ROOT_CAMERA_TOKEN,
} from './timeline';
import { CanvasVisibilityBinding } from './visibility';

type CommittedAnimationSnapshot = {
  sceneIndex: CanvasSceneIndex;
  clockStore: IdClockStore;
  timelineEndByToken: Map<string, number | null>;
  consumedVisibleTokens: Set<string>;
  rootTimelineStart: number;
  onWarn: InputRenderRuntimeConfig['onWarn'];
};

type InputCanvasAnimationController = {
  host: HTMLCanvasElement;
  snapshot: SceneRuntimeSnapshot;
  getImage: CanvasImageResolver;
  onWarn?: InputRenderRuntimeConfig['onWarn'];
};

type InputCreateCanvasAnimation = {
  host: HTMLCanvasElement;
  snapshot: SceneRuntimeSnapshot;
  animation: RenderAnimationConfig | undefined;
  getImage: CanvasImageResolver;
  onWarn?: InputRenderRuntimeConfig['onWarn'];
};

/** 编排 Canvas 共享物理时钟、按 ID 虚拟时钟存储、可见性监听与事务生命周期 */
class CanvasAnimationController implements CanvasAnimationState {
  readonly controls: AnimationControls;

  private readonly host: HTMLCanvasElement;
  private readonly getImage: CanvasImageResolver;
  private readonly committed: CommittedAnimationSnapshot;

  private tokenSequence = 0;
  private clock: AnimationClock;
  private clockEnd: number | null;
  private visibility: CanvasVisibilityBinding | undefined;
  private readonly cameraEventTeardowns = new Set<() => void>();
  private coarsePlayback: 'auto' | 'playing' | 'paused' = 'auto';
  private manualEnabled = false;
  private enabled = true;
  private cleanupStarted = false;
  private cleanupInProgress = false;
  private disposed = false;
  private clockDisposed = false;
  private clockReplacementInProgress = false;

  get sceneIndex(): CanvasSceneIndex {
    return this.committed.sceneIndex;
  }

  constructor(input: InputCanvasAnimationController) {
    this.host = input.host;
    this.getImage = input.getImage;

    const initialSceneIndex = CanvasSceneIndex.build({
      snapshot: input.snapshot,
      allocateToken: () => this.allocateToken(),
      trackAnimations: true,
    });
    this.committed = {
      sceneIndex: initialSceneIndex,
      clockStore: new IdClockStore(),
      timelineEndByToken: buildInitialTimelineEnds(initialSceneIndex),
      consumedVisibleTokens: new Set<string>(),
      rootTimelineStart: 0,
      onWarn: input.onWarn,
    };

    this.clockEnd = this.calculateEnvelopeEnd(0);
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
    if (this.committed.sceneIndex.hasAutoplayTrigger) this.clock.play();
  }

  createHydrationControlsForPublicId(publicId: string): HydrationAnimationControls {
    if (!this.isActive()) return noopAnimationControls;
    const defaultToken = this.committed.sceneIndex.tokensByPublicId.get(publicId)?.at(0);
    if (defaultToken === undefined) return noopAnimationControls;

    const apply = (
      id: string | undefined,
      fn: (clockStore: IdClockStore, target: string) => void,
      resume: boolean,
    ): void => {
      if (!this.isActive()) return;
      const { clockStore, sceneIndex } = this.committed;
      const targets = sceneIndex.tokensByPublicId.get(id ?? publicId);
      if (targets === undefined || targets.length === 0) return;

      for (const target of targets) fn(clockStore, target);
      const rendered = resume ? this.startActiveTimelines() : this.syncActiveTimelines();
      if (!rendered) this.renderFrame();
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
    const { clockStore, sceneIndex } = this.committed;
    const targets = sceneIndex.tokensByPublicId.get(publicId);
    if (targets === undefined || targets.length === 0) return;

    for (const target of targets) clockStore.activateTrigger(target, triggerKey, this.clock.time);
    if (!this.startActiveTimelines()) this.renderFrame();
  }

  resolveHitTestOptions(): Omit<InternalHitTestOptions, 'context2d' | 'strokeTolerance'> {
    const time = this.clock.time;
    const { clockStore, rootTimelineStart } = this.committed;
    const includeManual = this.manualEnabled;
    return {
      time,
      rootAnimationTime: Math.max(0, time - rootTimelineStart),
      includeManualCamera: includeManual,
      resolveCameraTriggerTime: triggerKey =>
        resolveCameraTriggerWithClockStore({ clockStore, rootTimelineStart, triggerKey, time, includeManual }),
      // 命中测试直接复用令牌化场景，selfId 即为图元私有 token，无需路径二次查表
      resolvePrimitiveAnimation: token => resolveWithClockStore(clockStore, token, time, includeManual),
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
      committedIndex: this.committed.sceneIndex,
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
      scene: candidate.sceneIndex.scene,
      resolveRootAnimationTime: time => Math.max(0, time - candidate.rootTimelineStart),
      includeManualCamera: includeManual,
      resolveCameraTriggerTime: (triggerKey, time) =>
        resolveCameraTriggerWithClockStore({
          clockStore: candidate.clockStore,
          rootTimelineStart: candidate.rootTimelineStart,
          triggerKey,
          time,
          includeManual,
        }),
      resolvePrimitiveAnimation: (id, time) => resolveWithClockStore(candidate.clockStore, id, time, includeManual),
    };

    return {
      ...candidateFrame,
      commit: () => {
        const previousSnapshot: CommittedAnimationSnapshot = { ...this.committed };
        const previousTime = this.clock.time;
        const previousRunning = this.clock.isRunning;
        const previousAutoplay = this.committed.sceneIndex.hasAutoplayTrigger;

        Object.assign(this.committed, {
          sceneIndex: candidate.sceneIndex,
          clockStore: candidate.clockStore,
          timelineEndByToken: candidate.timelineEndByToken,
          consumedVisibleTokens: candidate.consumedVisibleTokens,
          rootTimelineStart: candidate.rootTimelineStart,
          onWarn,
        });

        const nextAutoplay = this.committed.sceneIndex.hasAutoplayTrigger;
        const requiredEnd = this.calculateEnvelopeEnd(previousTime);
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
          this.replaceClock(previousTime, shouldPlay, requiredEnd);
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
    runBestEffortCleanup([() => this.disposeVisibility(), () => this.clearCameraEvents(), () => this.clock.pause()]);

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
        () => this.disposeVisibility(),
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

    renderCanvasElement(this.host, this.committed.sceneIndex.scene, {
      time,
      rootAnimationTime: Math.max(0, time - this.committed.rootTimelineStart),
      includeManualCamera: this.manualEnabled,
      resolveCameraTriggerTime: triggerKey =>
        resolveCameraTriggerWithClockStore({
          clockStore: this.committed.clockStore,
          rootTimelineStart: this.committed.rootTimelineStart,
          triggerKey,
          time,
          includeManual: this.manualEnabled,
        }),
      resolvePrimitiveAnimation: id => resolveWithClockStore(this.committed.clockStore, id, time, this.manualEnabled),
      getImage: this.getImage,
      ...(this.committed.onWarn === undefined ? {} : { onWarn: this.committed.onWarn }),
    });
  }

  private calculateEnvelopeEnd(currentTime: number): number | null {
    return calculateAnimationEnvelopeEnd({
      scene: this.committed.sceneIndex.scene,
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
    for (const track of this.committed.sceneIndex.scene.animations) {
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
          if (!this.startActiveTimelines()) this.renderFrame();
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
      sceneIndex: this.committed.sceneIndex,
      clockStore: this.committed.clockStore,
      timelineEndByToken: this.committed.timelineEndByToken,
      currentTime: targetTime,
      includeManual: this.manualEnabled,
    });
    const requiredEnd = this.calculateEnvelopeEnd(targetTime);
    const requiresReplacement =
      requiredEnd === null ? this.clockEnd !== null : this.clockEnd === null || requiredEnd > this.clockEnd;
    if (requiresReplacement) {
      this.replaceClock(targetTime, shouldPlay, requiredEnd);
      return true;
    }
    if (shouldPlay) this.clock.play();
    return false;
  }

  private disposeVisibility(): void {
    const current = this.visibility;
    if (current === undefined) return;
    current.dispose();
    if (this.visibility === current) this.visibility = undefined;
  }

  private bindVisibility(): void {
    this.disposeVisibility();

    const binding = CanvasVisibilityBinding.create({
      host: this.host,
      sceneIndex: this.committed.sceneIndex,
      clockStore: this.committed.clockStore,
      consumedVisibleTokens: this.committed.consumedVisibleTokens,
      getClockTime: () => this.clock.time,
      isActive: () => this.isActive(),
      onActivated: () => {
        if (!this.startActiveTimelines()) this.renderFrame();
      },
      onComplete: completed => {
        if (this.visibility === completed) this.visibility = undefined;
      },
      onCleanupInterrupted: interrupted => {
        this.visibility = interrupted;
        this.disposed = false;
      },
    });
    if (binding === undefined) return;

    this.visibility = binding;
    binding.initialize();
  }

  private replaceClock(time: number, shouldPlay: boolean, precomputedEnd?: number | null): boolean {
    if (this.cleanupStarted || this.clockReplacementInProgress) return false;

    this.clockReplacementInProgress = true;

    try {
      this.disposeVisibility();
      if (!this.canContinueClockReplacement()) return false;

      this.clock.dispose();
      if (!this.canContinueClockReplacement()) return false;

      this.clockEnd = precomputedEnd !== undefined ? precomputedEnd : this.calculateEnvelopeEnd(time);
      this.clock = new AnimationClock({
        durationMs: this.clockEnd,
        onFrame: frameTime => this.renderFrameAt(frameTime),
      });
      this.clock.seek(time);
      if (!this.canContinueClockReplacement()) return true;

      this.bindVisibility();
      if (shouldPlay && this.canContinueClockReplacement()) this.clock.play();
      return true;
    } finally {
      this.clockReplacementInProgress = false;
    }
  }

  /** per-id play/restart/seek 后按有效时刻刷新 finite envelope 并确保新 clock 推进；返回是否已同步渲染 */
  private startActiveTimelines(): boolean {
    if (!this.isActive()) return false;

    if (this.coarsePlayback === 'paused') this.coarsePlayback = 'auto';
    const currentTime = this.clock.time;
    refreshOccurrenceTimelineEnds({
      sceneIndex: this.committed.sceneIndex,
      clockStore: this.committed.clockStore,
      timelineEndByToken: this.committed.timelineEndByToken,
      currentTime,
      includeManual: this.manualEnabled,
    });

    const requiredEnd = this.calculateEnvelopeEnd(currentTime);
    const requiresReplacement =
      requiredEnd === null ? this.clockEnd !== null : this.clockEnd === null || requiredEnd > this.clockEnd;
    if (requiresReplacement) return this.replaceClock(currentTime, true, requiredEnd);
    this.clock.play();
    return false;
  }

  /** pause / stop 后按当前可运行轨道重算 envelope；无活动轨道时立即暂停时钟避免空转；返回是否已同步渲染 */
  private syncActiveTimelines(): boolean {
    if (!this.isActive()) return false;

    const currentTime = this.clock.time;
    refreshOccurrenceTimelineEnds({
      sceneIndex: this.committed.sceneIndex,
      clockStore: this.committed.clockStore,
      timelineEndByToken: this.committed.timelineEndByToken,
      currentTime,
      includeManual: this.manualEnabled,
    });

    const requiredEnd = this.calculateEnvelopeEnd(currentTime);
    const hasUnfinishedEnvelope = requiredEnd === null || currentTime < requiredEnd;
    const shouldRun =
      this.coarsePlayback !== 'paused' &&
      hasUnfinishedEnvelope &&
      (this.coarsePlayback === 'playing' ||
        this.committed.clockStore.hasActive() ||
        this.committed.sceneIndex.hasAutoplayTrigger);

    if (!shouldRun) {
      if (requiredEnd !== this.clockEnd) return this.replaceClock(currentTime, false, requiredEnd);
      this.clock.pause();
      return false;
    }
    if (requiredEnd !== this.clockEnd) {
      return this.replaceClock(currentTime, this.clock.isRunning, requiredEnd);
    }
    return false;
  }
}

/** 创建由共享主时钟与按图元虚拟时钟存储驱动的 Canvas 动画控制器 */
export const createCanvasAnimation = (input: InputCreateCanvasAnimation): CanvasAnimationState | undefined => {
  const { host, snapshot, animation, getImage, onWarn } = input;
  if (
    animation?.enabled === false ||
    animation?.snapshotAt !== undefined ||
    !hasSceneAnimations(prepareRuntimeSceneContent(snapshot.scene))
  ) {
    return undefined;
  }

  const controller = new CanvasAnimationController({ host, snapshot, getImage, onWarn });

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
