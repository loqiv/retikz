import type { Scene, ScenePrimitive } from '@retikz/core';
import { readPropertyPath } from '@retikz/foundation';

import { AnimationClock, IdClockStore, hasSceneAnimations, hasSceneAutoplayTrigger } from '../../_animation';
import type { AnimationControls } from '../../_animation';
import { noopAnimationControls } from '../../_hydration';
import type { HydrationAnimationControls } from '../../_hydration';
import { prepareRuntimeSceneContent } from '../../_shared';
import type { HitTestOptions } from '../../canvas';
import { renderToCanvas } from '../../canvas-dom';
import { runBestEffortCleanup } from '../_shared';
import type { AnimationDiff, InputRenderRuntimeConfig, SceneRuntimeSnapshot } from '../_shared';
import type { CanvasRendererOptions } from '../renderer';
import type {
  CanvasAnimationCandidate,
  CanvasAnimationFrame,
  CanvasAnimationOccurrenceIndex,
  CanvasAnimationState,
} from './animation-index';
import {
  computeAnimationEnvelopeEnd,
  createCanvasAnimationCommitRecoveryError,
  createCanvasAnimationOccurrenceIndex,
  createCanvasAnimationSetupError,
  hasPrimitiveAnimationTracks,
  prepareCandidateOccurrenceState,
  primitiveAnimationDurationMs,
  refreshOccurrenceTimelineEnds,
  resolveWithClockStore,
} from './animation-index';
import type { CanvasImageResolver } from './images';
import { bindCanvasVisibilityListeners, unwrapCanvasVisibilitySetupCause } from './visibility';

type CommittedAnimationSnapshot = {
  occurrenceIndex: CanvasAnimationOccurrenceIndex;
  animationSnapshot: SceneRuntimeSnapshot;
  scene: Scene;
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
      scene: initialOccurrenceIndex.scene,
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

    this.clockEnd = this.animationEnvelopeEnd();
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
          refreshOccurrenceTimelineEnds({
            snapshot: this.committed.animationSnapshot,
            occurrenceIndex: this.committed.occurrenceIndex,
            clockStore: this.committed.clockStore,
            timelineEndByToken: this.committed.timelineEndByToken,
            currentTime: timeMs,
            includeManual: true,
          });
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
    if (hasSceneAutoplayTrigger(this.committed.scene)) this.clock.play();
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
    const candidateFrame: CanvasAnimationFrame = Object.freeze({
      scene: candidate.occurrenceIndex.scene,
      resolveRootAnimationTime: time => Math.max(0, time - candidate.rootTimelineStart),
      includeManualCamera: includeManual,
      resolvePrimitiveAnimation: (id, time) => resolveWithClockStore(candidate.clockStore, id, time, includeManual),
    });

    return Object.freeze({
      ...candidateFrame,
      commit: () => {
        const previousSnapshot: CommittedAnimationSnapshot = { ...this.committed };
        const previousTime = this.clock.time;
        const previousRunning = this.clock.isRunning;
        const previousAutoplay = hasSceneAutoplayTrigger(this.committed.scene);

        Object.assign(this.committed, {
          occurrenceIndex: candidate.occurrenceIndex,
          animationSnapshot: nextSnapshot,
          scene: candidate.occurrenceIndex.scene,
          clockStore: candidate.clockStore,
          timelineEndByToken: candidate.timelineEndByToken,
          consumedVisibleTokens: candidate.consumedVisibleTokens,
          rootTimelineStart: candidate.rootTimelineStart,
          onWarn,
        });

        const nextAutoplay = hasSceneAutoplayTrigger(this.committed.scene);
        const requiredEnd = this.animationEnvelopeEnd();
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
        } catch (cause) {
          restoreCommitted();
          const retryRollback = (): void => this.replaceClock(previousTime, previousRunning);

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
        };
      },
    });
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
      () => this.clock.pause(),
    ]);

    return running;
  }

  resume(running: boolean): void {
    if (this.enabled || this.cleanupStarted) return;
    this.enabled = true;
    runBestEffortCleanup([
      () => this.bindVisibility(),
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

    renderToCanvas(this.host, this.committed.scene, {
      devicePixelRatio: this.options.devicePixelRatio,
      time,
      rootAnimationTime: Math.max(0, time - this.committed.rootTimelineStart),
      includeManualCamera: this.manualEnabled,
      resolvePrimitiveAnimation: id => resolveWithClockStore(this.committed.clockStore, id, time, this.manualEnabled),
      getImage: this.getImage,
      ...(this.committed.onWarn === undefined ? {} : { onWarn: this.committed.onWarn }),
    });
  }

  private animationEnvelopeEnd(): number | null {
    return computeAnimationEnvelopeEnd(
      this.committed.scene,
      this.committed.rootTimelineStart,
      this.committed.timelineEndByToken,
      this.manualEnabled,
    );
  }

  private syncManualEnvelope(shouldPlay: boolean): void {
    const currentTime = this.clock.time;
    refreshOccurrenceTimelineEnds({
      snapshot: this.committed.animationSnapshot,
      occurrenceIndex: this.committed.occurrenceIndex,
      clockStore: this.committed.clockStore,
      timelineEndByToken: this.committed.timelineEndByToken,
      currentTime,
      includeManual: this.manualEnabled,
    });
    const requiredEnd = this.animationEnvelopeEnd();
    const requiresReplacement =
      requiredEnd === null ? this.clockEnd !== null : this.clockEnd === null || requiredEnd > this.clockEnd;
    if (requiresReplacement) this.replaceClock(currentTime, shouldPlay);
    else if (shouldPlay) this.clock.play();
  }

  private bindVisibility(): void {
    this.visibleTeardown?.();
    this.visibleTeardown = undefined;

    bindCanvasVisibilityListeners({
      host: this.host,
      scene: this.committed.scene,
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

      this.clockEnd = this.animationEnvelopeEnd();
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

    const requiredEnd = this.animationEnvelopeEnd();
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

    const requiredEnd = this.animationEnvelopeEnd();
    const hasUnfinishedEnvelope = requiredEnd === null || currentTime < requiredEnd;
    const shouldRun =
      this.coarsePlayback !== 'paused' &&
      hasUnfinishedEnvelope &&
      (this.coarsePlayback === 'playing' ||
        this.committed.clockStore.hasActive() ||
        hasSceneAutoplayTrigger(this.committed.scene));

    if (!shouldRun) {
      if (requiredEnd !== this.clockEnd) this.replaceClock(currentTime, false);
      else this.clock.pause();
    } else if (requiredEnd !== this.clockEnd) {
      this.replaceClock(currentTime, this.clock.isRunning);
    }
  }
}

/** 创建由共享主时钟与按图元虚拟时钟存储驱动的 Canvas 动画控制器 */
export const createCanvasAnimation = (
  host: HTMLCanvasElement,
  snapshot: SceneRuntimeSnapshot,
  animation: InputRenderRuntimeConfig['animation'],
  options: CanvasRendererOptions,
  getImage: CanvasImageResolver,
  onWarn?: InputRenderRuntimeConfig['onWarn'],
): CanvasAnimationState | undefined => {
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
