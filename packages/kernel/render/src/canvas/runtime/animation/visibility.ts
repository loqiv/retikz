import type { IdClockStore } from '../../../_animation';
import { runBestEffortCleanup } from '../../../_runtime';
import { calculateMeetFit, getOwnerWindow } from '../../../_shared';
import type { CanvasSceneIndex } from '../state';
import { createCanvasVisibilitySetupError } from './recovery';
import { SCENE_ROOT_CAMERA_TOKEN } from './timeline';

type ListenerRegistration = { state: 'idle' | 'registering' | 'registered'; cleanupRequested: boolean };

type InputCanvasVisibilityBinding = {
  host: HTMLCanvasElement;
  sceneIndex: CanvasSceneIndex;
  clockStore: IdClockStore;
  consumedVisibleTokens: Set<string>;
  getClockTime: () => number;
  isActive: () => boolean;
  onActivated: () => void;
  onComplete: (binding: CanvasVisibilityBinding) => void;
  onCleanupInterrupted: (binding: CanvasVisibilityBinding) => void;
};

/** 协调 Canvas 滚动/尺寸监听注册状态机与 `requestAnimationFrame` 节流激活循环（每帧单次 `getBoundingClientRect` 投影，零全树扫描） */
export class CanvasVisibilityBinding {
  private readonly activated: Set<string>;
  private readonly totalVisibleCount: number;
  private readonly scrollRegistration: ListenerRegistration = { state: 'idle', cleanupRequested: false };
  private readonly resizeRegistration: ListenerRegistration = { state: 'idle', cleanupRequested: false };
  private readonly boundSchedule: () => void;
  private scheduled: number | undefined;
  private scheduleInProgress = false;

  /** 当场景存在 `visible` 动画触发器且宿主处于有效窗口时创建可见性绑定实例，否则返回 `undefined` */
  static create(input: InputCanvasVisibilityBinding): CanvasVisibilityBinding | undefined {
    const { sceneIndex, host } = input;
    const hasTargets = sceneIndex.visibleEntries.length > 0 || sceneIndex.hasVisibleCamera;
    const view = getOwnerWindow(host);
    if (!input.isActive() || !hasTargets || view === undefined) return undefined;

    return new CanvasVisibilityBinding(input, view);
  }

  private constructor(
    private readonly context: InputCanvasVisibilityBinding,
    private readonly view: Window & typeof globalThis,
  ) {
    const { sceneIndex, consumedVisibleTokens, clockStore } = context;
    this.activated = new Set<string>();
    for (const entry of sceneIndex.visibleEntries) {
      if (consumedVisibleTokens.has(entry.token) || clockStore.isTriggerActive(entry.token, 'visible')) {
        this.activated.add(entry.token);
      }
    }
    if (
      sceneIndex.hasVisibleCamera &&
      (consumedVisibleTokens.has(SCENE_ROOT_CAMERA_TOKEN) ||
        clockStore.isTriggerActive(SCENE_ROOT_CAMERA_TOKEN, 'visible'))
    ) {
      this.activated.add(SCENE_ROOT_CAMERA_TOKEN);
    }
    this.totalVisibleCount = sceneIndex.visibleEntries.length + (sceneIndex.hasVisibleCamera ? 1 : 0);
    this.boundSchedule = () => this.schedule();
  }

  /** 注册滚动与窗口缩放监听并触发首轮可见性检测；注册期间若发生同步重入清理则原子回收 */
  initialize(): void {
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
        this.dispose();
        this.context.onComplete(this);
      } catch (cleanupCause) {
        throw createCanvasVisibilitySetupError(cause, cleanupCause);
      }

      throw cause;
    }
  }

  /** 释放滚动/尺寸监听与待执行帧回调；若监听尚在注册中则标记延迟清理 */
  dispose(): void {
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

  private activate(): void {
    this.scheduled = undefined;
    if (!this.context.isActive()) return;

    const { host, sceneIndex, clockStore, consumedVisibleTokens } = this.context;
    const rect = host.getBoundingClientRect();
    const docEl = host.ownerDocument.documentElement;
    const viewportWidth = this.view.innerWidth || docEl.clientWidth;
    const viewportHeight = this.view.innerHeight || docEl.clientHeight;
    const isSurfaceVisibleInViewport =
      rect.width > 0 &&
      rect.height > 0 &&
      rect.right >= 0 &&
      rect.bottom >= 0 &&
      rect.left <= viewportWidth &&
      rect.top <= viewportHeight;

    // 整个画布表面不在视口内或尺寸为零时 O(1) 早退，避免触发离屏条目的几何计算
    if (!isSurfaceVisibleInViewport) return;

    let changed = false;
    if (sceneIndex.visibleEntries.length > 0) {
      const layout = sceneIndex.scene.layout;
      const { scale, offsetX, offsetY } = calculateMeetFit(layout, rect.width, rect.height);
      if (Number.isFinite(scale) && scale > 0) {
        for (const entry of sceneIndex.visibleEntries) {
          if (this.activated.has(entry.token)) continue;
          const bounds = entry.getBounds();
          if (bounds === undefined) continue;

          const left = rect.left + offsetX + (bounds.x - layout.x) * scale;
          const top = rect.top + offsetY + (bounds.y - layout.y) * scale;
          const right = left + bounds.width * scale;
          const bottom = top + bounds.height * scale;
          if (right < 0 || bottom < 0 || left > viewportWidth || top > viewportHeight) continue;

          clockStore.activateTrigger(entry.token, 'visible', this.context.getClockTime());
          this.activated.add(entry.token);
          consumedVisibleTokens.add(entry.token);
          changed = true;
        }
      }
    }

    if (sceneIndex.hasVisibleCamera && !this.activated.has(SCENE_ROOT_CAMERA_TOKEN)) {
      clockStore.activateTrigger(SCENE_ROOT_CAMERA_TOKEN, 'visible', this.context.getClockTime());
      this.activated.add(SCENE_ROOT_CAMERA_TOKEN);
      consumedVisibleTokens.add(SCENE_ROOT_CAMERA_TOKEN);
      changed = true;
    }

    if (changed) this.context.onActivated();
    if (this.activated.size >= this.totalVisibleCount) {
      this.dispose();
      this.context.onComplete(this);
    }
  }

  /** 清理 listener；注册尚未返回时先关闭发布资格，由注册方在返回后接管清理 */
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

  /** 外部 listener 注册返回后重新读取 registration 与 visibility gate */
  private canPublishListener(registration: ListenerRegistration): boolean {
    return !registration.cleanupRequested && this.context.isActive();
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

    try {
      this.dispose();
      this.context.onComplete(this);
    } catch (cause) {
      this.context.onCleanupInterrupted(this);
      throw cause;
    }

    return false;
  }

  private schedule(): void {
    if (!this.context.isActive() || this.scheduled !== undefined || this.scheduleInProgress) return;

    this.scheduleInProgress = true;

    try {
      const registration: { consumed: boolean; frame: number | undefined } = { consumed: false, frame: undefined };
      const frame = this.view.requestAnimationFrame(() => {
        registration.consumed = true;
        if (this.scheduled === registration.frame) this.scheduled = undefined;
        this.activate();
      });
      registration.frame = frame;
      if (registration.consumed) return;

      this.scheduled = frame;
      if (this.context.isActive()) return;

      try {
        this.view.cancelAnimationFrame(frame);
        if (this.scheduled === frame) this.scheduled = undefined;
      } catch (cause) {
        this.context.onCleanupInterrupted(this);
        throw cause;
      }
    } finally {
      this.scheduleInProgress = false;
    }
  }
}
