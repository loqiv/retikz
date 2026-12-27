import type { Scene } from '@retikz/core';

import type { IdClockStore } from '../../_animation';
import { collectVisibleAnimationIds, isAnimationIdVisible, isSurfaceVisible } from '../../_hydration';
import { getOwnerWindow } from '../../_shared';
import { RetikzRenderError, RetikzRenderErrorCode } from '../../error';
import { runBestEffortCleanup } from '../_shared';
import { SCENE_ROOT_CAMERA_TOKEN } from './animation-index';

type ListenerRegistration = { state: 'idle' | 'registering' | 'registered'; cleanupRequested: boolean };

/** Canvas 可见性监听绑定所需的运行时回调上下文 */
type VisibilityBindingContext = {
  host: HTMLCanvasElement;
  scene: Scene;
  clockStore: IdClockStore;
  consumedVisibleTokens: Set<string>;
  getClockTime: () => number;
  canSchedule: () => boolean;
  onActivateChanged: () => void;
  setVisibleTeardown: (teardown: (() => void) | undefined) => void;
  clearVisibleTeardownIf: (teardown: () => void) => void;
  markNotDisposed: () => void;
};

const canvasVisibilitySetupFailures = new WeakMap<RetikzRenderError, Readonly<{ cause: unknown }>>();

/** 创建 Canvas 可见性监听注册与初次清理双重失败错误 */
const createCanvasVisibilitySetupError = (cause: unknown, cleanupCause: unknown): RetikzRenderError => {
  const error = new RetikzRenderError({
    code: RetikzRenderErrorCode.CanvasVisibilitySetupFailed,
    message: 'Canvas visibility setup and cleanup failed',
    details: { cleanupCause },
    cause,
  });
  canvasVisibilitySetupFailures.set(error, Object.freeze({ cause }));

  return error;
};

/** 协调 Canvas 滚动/尺寸监听注册状态机与 `requestAnimationFrame` 节流激活循环 */
class CanvasVisibilityBinding {
  private readonly activated: Set<string>;
  private readonly scrollRegistration: ListenerRegistration = { state: 'idle', cleanupRequested: false };
  private readonly resizeRegistration: ListenerRegistration = { state: 'idle', cleanupRequested: false };
  private readonly boundSchedule: () => void;
  private readonly boundTeardown: () => void;
  private scheduled: number | undefined;
  private scheduleInProgress = false;

  constructor(
    private readonly context: VisibilityBindingContext,
    private readonly visibleIds: ReadonlySet<string>,
    private readonly view: Window & typeof globalThis,
  ) {
    this.activated = new Set(
      Array.from(visibleIds).filter(
        id => context.consumedVisibleTokens.has(id) || context.clockStore.isTriggerActive(id, 'visible'),
      ),
    );
    this.boundSchedule = () => this.schedule();
    this.boundTeardown = () => this.teardown();
  }

  /** 注册滚动与窗口缩放监听并触发首轮可见性检测；注册期间若发生同步重入清理则原子回收 */
  initialize(): void {
    this.context.setVisibleTeardown(this.boundTeardown);

    try {
      if (
        !this.registerListener(this.scrollRegistration, () =>
          this.view.addEventListener('scroll', this.boundSchedule, true),
        )
      ) {
        return;
      }
      if (
        !this.registerListener(this.resizeRegistration, () => this.view.addEventListener('resize', this.boundSchedule))
      ) {
        return;
      }
      this.schedule();
    } catch (cause) {
      try {
        this.teardown();
        this.context.clearVisibleTeardownIf(this.boundTeardown);
      } catch (cleanupCause) {
        throw createCanvasVisibilitySetupError(cause, cleanupCause);
      }

      throw cause;
    }
  }

  private activate(): void {
    this.scheduled = undefined;
    if (!this.context.canSchedule()) return;

    let changed = false;
    for (const id of this.visibleIds) {
      if (this.activated.has(id)) continue;
      const visible =
        id === SCENE_ROOT_CAMERA_TOKEN
          ? isSurfaceVisible(this.context.host)
          : isAnimationIdVisible(this.context.host, this.context.scene, id);
      if (!visible) continue;

      this.context.clockStore.activateTrigger(id, 'visible', this.context.getClockTime());
      this.activated.add(id);
      this.context.consumedVisibleTokens.add(id);
      changed = true;
    }

    if (changed) this.context.onActivateChanged();
    if (this.activated.size >= this.visibleIds.size) {
      this.teardown();
      this.context.clearVisibleTeardownIf(this.boundTeardown);
    }
  }

  // 清理 listener；注册尚未返回时先关闭发布资格，由注册方在返回后接管清理
  private removeListener(registration: ListenerRegistration, remove: () => void): void {
    if (registration.state === 'idle') return;
    if (registration.state === 'registering') {
      registration.cleanupRequested = true;
      return;
    }

    remove();
    registration.state = 'idle';
    registration.cleanupRequested = false;
  }

  private teardown(): void {
    runBestEffortCleanup([
      () =>
        this.removeListener(this.scrollRegistration, () =>
          this.view.removeEventListener('scroll', this.boundSchedule, true),
        ),
      () =>
        this.removeListener(this.resizeRegistration, () => this.view.removeEventListener('resize', this.boundSchedule)),
      () => {
        const frame = this.scheduled;
        if (frame === undefined) return;

        this.view.cancelAnimationFrame(frame);
        if (this.scheduled === frame) this.scheduled = undefined;
      },
    ]);
  }

  // 外部 listener 注册返回后重新读取 registration 与 visibility gate
  private canPublishListener(registration: ListenerRegistration): boolean {
    return !registration.cleanupRequested && this.context.canSchedule();
  }

  private registerListener(registration: ListenerRegistration, register: () => void): boolean {
    registration.state = 'registering';
    registration.cleanupRequested = false;

    try {
      register();
    } catch (cause) {
      registration.state = 'registered';
      throw cause;
    }

    registration.state = 'registered';
    if (this.canPublishListener(registration)) return true;

    this.context.setVisibleTeardown(this.boundTeardown);

    try {
      this.teardown();
      this.context.clearVisibleTeardownIf(this.boundTeardown);
    } catch (cause) {
      this.context.markNotDisposed();
      throw cause;
    }

    return false;
  }

  private schedule(): void {
    if (!this.context.canSchedule() || this.scheduled !== undefined || this.scheduleInProgress) return;

    this.scheduleInProgress = true;

    try {
      const registration = { consumed: false, frame: undefined as number | undefined };
      const frame = this.view.requestAnimationFrame(() => {
        registration.consumed = true;
        if (this.scheduled === registration.frame) this.scheduled = undefined;
        this.activate();
      });
      registration.frame = frame;
      if (registration.consumed) return;

      this.scheduled = frame;
      if (this.context.canSchedule()) return;

      try {
        this.view.cancelAnimationFrame(frame);
        if (this.scheduled === frame) this.scheduled = undefined;
      } catch (cause) {
        this.context.setVisibleTeardown(this.boundTeardown);
        this.context.markNotDisposed();
        throw cause;
      }
    } finally {
      this.scheduleInProgress = false;
    }
  }
}

/** 若异常为可见性监听初始化双重失败则解包其中的原始错误 */
export const unwrapCanvasVisibilitySetupCause = (cause: unknown): unknown =>
  cause instanceof RetikzRenderError ? (canvasVisibilitySetupFailures.get(cause)?.cause ?? cause) : cause;

/** 绑定可见性监听与 `requestAnimationFrame` 节流激活循环，支持注册期间同步重入清理的原子回收 */
export const bindCanvasVisibilityListeners = (context: VisibilityBindingContext): void => {
  const visibleIds = collectVisibleAnimationIds(context.scene);
  if (context.scene.animations.some(track => track.property === 'viewBox' && track.trigger === 'visible')) {
    visibleIds.add(SCENE_ROOT_CAMERA_TOKEN);
  }
  const view = getOwnerWindow(context.host);
  if (!context.canSchedule() || visibleIds.size === 0 || view === undefined) return;

  new CanvasVisibilityBinding(context, visibleIds, view).initialize();
};
