import type { IdClockStore } from '../../../_animation';
import { runBestEffortCleanup } from '../../../_runtime';
import { calculateMeetFit, getOwnerWindow } from '../../../_shared';
import type { CanvasSceneIndex } from '../state';
import { SCENE_ROOT_CAMERA_TOKEN } from './timeline';

type InputCanvasVisibilityBinding = {
  host: HTMLCanvasElement;
  sceneIndex: CanvasSceneIndex;
  clockStore: IdClockStore;
  consumedVisibleTokens: Set<string>;
  getClockTime: () => number;
  isActive: () => boolean;
  onActivated: () => void;
  onComplete: (binding: CanvasVisibilityBinding) => void;
};

/** 协调 Canvas 滚动/尺寸监听与 `requestAnimationFrame` 节流激活循环（每帧单次 `getBoundingClientRect` 投影，零全树扫描） */
export class CanvasVisibilityBinding {
  private readonly activated: Set<string>;
  private readonly totalVisibleCount: number;
  private readonly boundSchedule: () => void;
  private scrollAttached = false;
  private resizeAttached = false;
  private scheduled: number | undefined;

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

  /** 注册滚动与窗口缩放监听并触发首轮可见性检测；初始化失败时尽力回滚已挂资源并保留主错误 */
  initialize(): void {
    try {
      this.view.addEventListener('scroll', this.boundSchedule, true);
      this.scrollAttached = true;
      if (!this.context.isActive()) {
        this.dispose();
        this.context.onComplete(this);
        return;
      }

      this.view.addEventListener('resize', this.boundSchedule);
      this.resizeAttached = true;
      if (!this.context.isActive()) {
        this.dispose();
        this.context.onComplete(this);
        return;
      }

      this.schedule();
    } catch (cause) {
      try {
        this.dispose();
        this.context.onComplete(this);
      } catch {
        // 忽略回滚清理异常，保持原始初始化失败为主错误
      }

      throw cause;
    }
  }

  /** 尽力释放滚动/尺寸监听与待执行帧回调 */
  dispose(): void {
    const scrollAttached = this.scrollAttached;
    const resizeAttached = this.resizeAttached;
    const frame = this.scheduled;
    this.scrollAttached = false;
    this.resizeAttached = false;
    this.scheduled = undefined;

    runBestEffortCleanup([
      () => {
        if (scrollAttached) this.view.removeEventListener('scroll', this.boundSchedule, true);
      },
      () => {
        if (resizeAttached) this.view.removeEventListener('resize', this.boundSchedule);
      },
      () => {
        if (frame !== undefined) this.view.cancelAnimationFrame(frame);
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

  private schedule(): void {
    if (!this.context.isActive() || this.scheduled !== undefined) return;

    const registration: { consumed: boolean } = { consumed: false };
    const frame = this.view.requestAnimationFrame(() => {
      registration.consumed = true;
      this.scheduled = undefined;
      this.activate();
    });
    if (registration.consumed) return;

    if (!this.context.isActive()) {
      this.view.cancelAnimationFrame(frame);
      return;
    }
    this.scheduled = frame;
  }
}
