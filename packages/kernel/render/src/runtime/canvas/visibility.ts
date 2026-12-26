import type { Scene } from '@retikz/core';

import type { IdClockStore } from '../../_animation';
import { collectVisibleAnimationIds, isAnimationIdVisible } from '../../_hydration';
import { RetikzRenderError, RetikzRenderErrorCode } from '../../error';
import { runBestEffortCleanup } from '../shared';

type ListenerRegistration = { state: 'idle' | 'registering' | 'registered'; cleanupRequested: boolean };

/** Canvas visibility 监听绑定所需的运行时回调上下文 */
type VisibilityBindingContext = {
  host: HTMLCanvasElement;
  scene: Scene;
  clockStore: IdClockStore;
  getClockTime: () => number;
  canSchedule: () => boolean;
  onActivateChanged: () => void;
  setVisibleTeardown: (teardown: (() => void) | undefined) => void;
  clearVisibleTeardownIf: (teardown: () => void) => void;
  markNotDisposed: () => void;
};

const canvasVisibilitySetupFailures = new WeakMap<RetikzRenderError, Readonly<{ cause: unknown }>>();

/** 创建 Canvas visibility 注册与初次清理双重失败 */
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

/** 若异常为 visibility setup 双重失败则解包其 primary cause */
export const unwrapCanvasVisibilitySetupCause = (cause: unknown): unknown =>
  cause instanceof RetikzRenderError ? (canvasVisibilitySetupFailures.get(cause)?.cause ?? cause) : cause;

/** 绑定可见性监听与 rAF 节流激活循环，支持注册期间同步重入 cleanup 的原子回收 */
export const bindCanvasVisibilityListeners = (context: VisibilityBindingContext): void => {
  const visibleIds = collectVisibleAnimationIds(context.scene);
  if (!context.canSchedule() || visibleIds.size === 0 || typeof window === 'undefined') return;

  const activated = new Set(Array.from(visibleIds).filter(id => context.clockStore.isActive(id)));
  const scrollRegistration: ListenerRegistration = { state: 'idle', cleanupRequested: false };
  const resizeRegistration: ListenerRegistration = { state: 'idle', cleanupRequested: false };
  let scheduled: number | undefined;
  let scheduleInProgress = false;

  const activate = (): void => {
    scheduled = undefined;
    if (!context.canSchedule()) return;

    let changed = false;
    for (const id of visibleIds) {
      if (activated.has(id) || !isAnimationIdVisible(context.host, context.scene, id)) continue;

      context.clockStore.restart(id, context.getClockTime());
      activated.add(id);
      changed = true;
    }

    if (changed) context.onActivateChanged();
  };

  // 清理 listener；注册尚未返回时先关闭发布资格，由注册方在返回后接管清理
  const removeListener = (registration: ListenerRegistration, remove: () => void): void => {
    if (registration.state === 'idle') return;
    if (registration.state === 'registering') {
      registration.cleanupRequested = true;
      return;
    }

    remove();
    registration.state = 'idle';
    registration.cleanupRequested = false;
  };

  const teardown = (): void => {
    runBestEffortCleanup([
      () => removeListener(scrollRegistration, () => window.removeEventListener('scroll', schedule, true)),
      () => removeListener(resizeRegistration, () => window.removeEventListener('resize', schedule)),
      () => {
        const frame = scheduled;
        if (frame === undefined) return;

        window.cancelAnimationFrame(frame);
        if (scheduled === frame) scheduled = undefined;
      },
    ]);
  };

  // 外部 listener 注册返回后重新读取 registration 与 visibility gate
  const canPublishListener = (registration: ListenerRegistration): boolean =>
    !registration.cleanupRequested && context.canSchedule();

  const registerListener = (registration: ListenerRegistration, register: () => void): boolean => {
    registration.state = 'registering';
    registration.cleanupRequested = false;

    try {
      register();
    } catch (cause) {
      registration.state = 'registered';
      throw cause;
    }

    registration.state = 'registered';
    if (canPublishListener(registration)) return true;

    context.setVisibleTeardown(teardown);

    try {
      teardown();
      context.clearVisibleTeardownIf(teardown);
    } catch (cause) {
      context.markNotDisposed();
      throw cause;
    }

    return false;
  };

  const schedule = (): void => {
    if (!context.canSchedule() || scheduled !== undefined || scheduleInProgress) return;

    scheduleInProgress = true;

    try {
      const registration = { consumed: false, frame: undefined as number | undefined };
      const frame = window.requestAnimationFrame(() => {
        registration.consumed = true;
        if (scheduled === registration.frame) scheduled = undefined;
        activate();
      });
      registration.frame = frame;
      if (registration.consumed) return;

      scheduled = frame;
      if (context.canSchedule()) return;

      try {
        window.cancelAnimationFrame(frame);
        if (scheduled === frame) scheduled = undefined;
      } catch (cause) {
        context.setVisibleTeardown(teardown);
        context.markNotDisposed();
        throw cause;
      }
    } finally {
      scheduleInProgress = false;
    }
  };

  context.setVisibleTeardown(teardown);

  try {
    if (!registerListener(scrollRegistration, () => window.addEventListener('scroll', schedule, true))) return;
    if (!registerListener(resizeRegistration, () => window.addEventListener('resize', schedule))) return;
    schedule();
  } catch (cause) {
    try {
      teardown();
      context.clearVisibleTeardownIf(teardown);
    } catch (cleanupCause) {
      throw createCanvasVisibilitySetupError(cause, cleanupCause);
    }

    throw cause;
  }
};
