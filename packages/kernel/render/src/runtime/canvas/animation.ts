import type { Scene } from '@retikz/core';

import {
  AnimationClock,
  IdClockStore,
  hasSceneAnimations,
  hasSceneAutoplayTrigger,
  sceneAnimationDurationMs,
} from '../../_animation';
import type { AnimationControls } from '../../_animation';
import { noopAnimationControls } from '../../_hydration';
import type { HydrationAnimationControls } from '../../_hydration';
import { prepareRuntimeSceneContent } from '../../_shared';
import type { PrimitiveAnimationResolution } from '../../canvas';
import { renderToCanvas } from '../../canvas/dom';
import type { InputRenderRuntimeConfig } from '../config';
import type { CanvasRendererImmutableOptions } from '../renderer';
import type { SceneAnimationDescriptorDiff } from '../runtime-options';
import type { SceneRuntimeSnapshot } from '../scene-frame';
import { primitiveAtPath } from '../scene-frame';
import { runBestEffortCleanup } from '../shared';
import type { CanvasAnimationOccurrenceIndex } from './animation-index';
import {
  computeAnimationEnvelopeEnd,
  createCanvasAnimationCommitRecoveryError,
  createCanvasAnimationOccurrenceIndex,
  createCanvasAnimationSetupError,
  prepareCandidateOccurrenceState,
  primitiveAnimationDurationMs,
  recoverCanvasAnimationCommitFailure,
  recoverCanvasAnimationSetupFailure,
  refreshOccurrenceTimelineEnds,
  resolveWithClockStore,
} from './animation-index';
import type { CanvasImageResolver } from './images';
import { bindCanvasVisibilityListeners, unwrapCanvasVisibilitySetupCause } from './visibility';

export { recoverCanvasAnimationCommitFailure, recoverCanvasAnimationSetupFailure };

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
type CanvasAnimationCandidate = CanvasAnimationFrame &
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
  stage: (snapshot: SceneRuntimeSnapshot, diff: SceneAnimationDescriptorDiff) => CanvasAnimationCandidate;
  /** 按当前时钟状态重绘已提交场景 */
  renderFrame: () => void;
  /** 在候选提交期间暂挂旧控制器，并返回其原先是否处于运行态 */
  suspend: () => boolean;
  /** 回滚时恢复旧控制器的监听与运行状态 */
  resume: (running: boolean) => void;
  /** 释放动画时钟与可见性监听 */
  dispose: () => void;
}>;

type CommittedAnimationSnapshot = {
  occurrenceIndex: CanvasAnimationOccurrenceIndex;
  animationSnapshot: SceneRuntimeSnapshot;
  scene: Scene;
  clockStore: IdClockStore;
  timelineEndByToken: Map<string, number | null>;
  rootTimelineStart: number;
};

type CanvasAnimationControllerOptions = Readonly<{
  host: HTMLCanvasElement;
  snapshot: SceneRuntimeSnapshot;
  options: CanvasRendererImmutableOptions;
  getImage: CanvasImageResolver;
}>;

/** 编排 Canvas 共享物理时钟、按 ID 虚拟时钟存储、可见性监听与事务生命周期 */
class CanvasAnimationController implements CanvasAnimationState {
  readonly controls: AnimationControls;

  private readonly host: HTMLCanvasElement;
  private readonly options: CanvasRendererImmutableOptions;
  private readonly getImage: CanvasImageResolver;
  private readonly committed: CommittedAnimationSnapshot;

  private tokenSequence = 0;
  private clock: AnimationClock;
  private clockEnd: number | null;
  private visibleTeardown: (() => void) | undefined;
  private coarsePlayRequested = false;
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
      rootTimelineStart: 0,
    };

    for (const node of input.snapshot.topology) {
      const token = this.committed.occurrenceIndex.tokenByIdentity.get(node.identity);
      const primitive = primitiveAtPath(input.snapshot, node.primitivePath);
      if (token !== undefined && primitive !== undefined)
        this.committed.timelineEndByToken.set(token, primitiveAnimationDurationMs(primitive, input.snapshot, false));
    }

    this.clockEnd = sceneAnimationDurationMs(this.committed.scene, true);
    this.clock = new AnimationClock({ durationMs: this.clockEnd, onFrame: time => this.renderFrameAt(time) });

    // 对外暴露冻结箭头对象，确保调用方解构 controls 方法时不丢失 this
    const controller = this;
    this.controls = Object.freeze({
      play: () => {
        if (!this.isActive()) return;
        this.clock.play();
        if (this.isActive()) this.coarsePlayRequested = true;
      },
      pause: () => {
        if (!this.isActive()) return;
        this.clock.pause();
        if (this.isActive()) this.coarsePlayRequested = false;
      },
      seek: (timeMs: number) => {
        if (this.isActive()) this.clock.seek(timeMs);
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

    const { clockStore } = this.committed;
    const resolveTargets = (id: string | undefined): ReadonlyArray<string> =>
      this.committed.occurrenceIndex.tokensByPublicId.get(id ?? publicId) ?? (id === undefined ? [publicId] : []);

    const apply = (id: string | undefined, fn: (target: string) => void, resume: boolean): void => {
      for (const target of resolveTargets(id)) fn(target);
      if (resume) this.startActiveTimelines();
      else this.syncActiveTimelines();
      this.renderFrame();
    };

    return {
      play: id => apply(id, target => clockStore.play(target, this.clock.time), true),
      pause: id => apply(id, target => clockStore.pause(target, this.clock.time), false),
      restart: id => apply(id, target => clockStore.restart(target, this.clock.time), true),
      stop: id => apply(id, target => clockStore.stop(target), false),
      seek: (timeMs, id) => apply(id, target => clockStore.seek(target, timeMs, this.clock.time), true),
    };
  }

  stage(nextSnapshot: SceneRuntimeSnapshot, diff: SceneAnimationDescriptorDiff): CanvasAnimationCandidate {
    const candidate = prepareCandidateOccurrenceState({
      nextSnapshot,
      diff,
      committedIndex: this.committed.occurrenceIndex,
      committedClockStore: this.committed.clockStore,
      committedTimelineEnds: this.committed.timelineEndByToken,
      committedRootStart: this.committed.rootTimelineStart,
      candidateTime: this.clock.time,
      allocateToken: () => this.allocateToken(),
    });

    const candidateFrame: CanvasAnimationFrame = Object.freeze({
      scene: candidate.occurrenceIndex.scene,
      resolveRootAnimationTime: time => Math.max(0, time - candidate.rootTimelineStart),
      resolvePrimitiveAnimation: (id, time) => resolveWithClockStore(candidate.clockStore, id, time),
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
          rootTimelineStart: candidate.rootTimelineStart,
        });

        const nextAutoplay = hasSceneAutoplayTrigger(this.committed.scene);
        const shouldPlay =
          this.coarsePlayRequested ||
          this.committed.clockStore.hasActive() ||
          candidate.restartedAutoplay ||
          (nextAutoplay && (previousAutoplay ? previousRunning : true));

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
      resolvePrimitiveAnimation: id => resolveWithClockStore(this.committed.clockStore, id, time),
      getImage: this.getImage,
    });
  }

  private animationEnvelopeEnd(): number | null {
    return computeAnimationEnvelopeEnd(
      this.committed.scene,
      this.committed.rootTimelineStart,
      this.committed.timelineEndByToken,
    );
  }

  private bindVisibility(): void {
    this.visibleTeardown?.();
    this.visibleTeardown = undefined;

    bindCanvasVisibilityListeners({
      host: this.host,
      scene: this.committed.scene,
      clockStore: this.committed.clockStore,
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

    const currentTime = this.clock.time;
    refreshOccurrenceTimelineEnds({
      snapshot: this.committed.animationSnapshot,
      occurrenceIndex: this.committed.occurrenceIndex,
      clockStore: this.committed.clockStore,
      timelineEndByToken: this.committed.timelineEndByToken,
      currentTime,
      onlyActive: true,
    });

    const requiredEnd = this.animationEnvelopeEnd();
    const requiresReplacement =
      requiredEnd === null ? this.clockEnd !== null : this.clockEnd !== null && requiredEnd > this.clockEnd;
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
      onlyActive: false,
    });

    const requiredEnd = this.animationEnvelopeEnd();
    const shouldRun =
      this.coarsePlayRequested ||
      this.committed.clockStore.hasActive() ||
      (hasSceneAutoplayTrigger(this.committed.scene) && (requiredEnd === null || currentTime < requiredEnd));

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
  config: InputRenderRuntimeConfig,
  options: CanvasRendererImmutableOptions,
  getImage: CanvasImageResolver,
): CanvasAnimationState | undefined => {
  if (
    config.animation?.enabled === false ||
    config.animation?.snapshotAt !== undefined ||
    !hasSceneAnimations(prepareRuntimeSceneContent(snapshot.scene))
  ) {
    return undefined;
  }

  const controller = new CanvasAnimationController({ host, snapshot, options, getImage });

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
