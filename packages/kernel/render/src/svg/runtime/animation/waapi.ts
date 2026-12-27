import type { AnimationControls } from '../../../_animation';
import { toDomEventType } from '../../../_hydration';
import { runBestEffortCleanup } from '../../../_runtime';
import { getOwnerWindow } from '../../../_shared';
import type { WaapiDescriptor } from '../../emit';
import type { SvgIdIndex } from '../state';

/** WAAPI 绑定在事务切换期间的暂停与恢复句柄 */
type WaapiSuspension = Readonly<{
  /** 暂停当前绑定下所有尚未释放的动画 */
  pause: () => void;
  /** 事务回滚时恢复创建本句柄前处于运行状态的动画 */
  resume: () => void;
}>;

/** 管理单组 WAAPI 动画绑定的资源集合、门控状态与释放生命周期 */
class WaapiBinding {
  readonly controls: AnimationControls;

  private readonly animations: Array<Animation> = [];
  private readonly observers: Array<IntersectionObserver> = [];
  private readonly listenerCleanups: Array<() => void> = [];
  private disposed = false;

  get time(): number {
    return Number(this.animations.at(0)?.currentTime ?? 0);
  }

  get isRunning(): boolean {
    return !this.disposed && this.animations.some(animation => animation.playState === 'running');
  }

  constructor(private readonly isEnabled: () => boolean) {
    const binding = this;
    this.controls = Object.freeze({
      play: () => this.play(),
      pause: () => this.pause(),
      seek: timeMs => this.seek(timeMs),
      dispose: () => this.dispose(),
      get time() {
        return binding.time;
      },
      get isRunning() {
        return binding.isRunning;
      },
    });
  }

  /** 解析并绑定一组元素上的 WAAPI 交互动画描述符 */
  bind(elements: ReadonlyArray<Element>, idIndex: SvgIdIndex): void {
    const ownerView = getOwnerWindow(elements[0]);
    const ObserverCtor = ownerView?.IntersectionObserver;
    const supportsIntersectionObserver = typeof ObserverCtor === 'function';

    try {
      elements.forEach(element => {
        if (this.disposed) return;

        const raw = element.getAttribute('data-retikz-anim');
        if (!raw) return;

        let descriptors: Array<WaapiDescriptor>;
        try {
          descriptors = JSON.parse(raw) as Array<WaapiDescriptor>;
        } catch {
          return;
        }

        const triggerElement = resolveWaapiTriggerElement(element, idIndex);

        for (const descriptor of descriptors) {
          if (this.hasDisposed()) break;

          const { trigger } = descriptor;
          const willBind =
            trigger === 'manual' ||
            (trigger === 'visible' && supportsIntersectionObserver) ||
            typeof trigger === 'object';
          if (!willBind) continue;

          const timing: KeyframeAnimationOptions = {
            duration: descriptor.timing.duration,
            delay: descriptor.timing.delay,
            easing: descriptor.timing.easing,
            iterations: descriptor.timing.iterations === 'infinite' ? Infinity : descriptor.timing.iterations,
            direction: descriptor.timing.direction as PlaybackDirection | undefined,
            fill: descriptor.timing.fill as FillMode,
          };
          const animate = (): Animation | undefined =>
            (element as unknown as { animate?: (keyframes: unknown, options: unknown) => Animation }).animate?.(
              descriptor.keyframes,
              timing,
            );

          if (trigger === 'manual') {
            const animation = animate();
            if (animation && this.retainAnimation(animation)) animation.pause();
          } else if (trigger === 'visible' && supportsIntersectionObserver) {
            this.bindVisibleTrigger(triggerElement, animate, ObserverCtor);
          } else if (typeof trigger === 'object') {
            this.bindEventTrigger(triggerElement, toDomEventType(trigger.onEvent), animate);
          }
        }
      });
    } catch (cause) {
      try {
        this.dispose();
      } catch {
        // 忽略初始化回滚清理异常，保持原始 setup 异常为主错误
      }

      throw cause;
    }
  }

  /** 尽力释放全部已创建动画、观察器与事件监听（幂等） */
  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;

    const cleanups: Array<() => void> = [
      ...this.animations.map(animation => () => animation.cancel()),
      ...this.observers.map(observer => () => observer.disconnect()),
      ...this.listenerCleanups,
    ];
    this.animations.length = 0;
    this.observers.length = 0;
    this.listenerCleanups.length = 0;

    runBestEffortCleanup(cleanups);
  }

  /** 在事务切换期间预捕获当前运行中动画，并返回暂停与恢复句柄 */
  createSuspension(): WaapiSuspension {
    const running = this.animations.filter(animation => animation.playState === 'running');
    return {
      pause: () => {
        for (const animation of this.animations) {
          if (this.disposed) break;
          animation.pause();
        }
      },
      resume: () => {
        if (this.disposed) return;
        for (const animation of running) animation.play();
      },
    };
  }

  private play(): void {
    for (const animation of this.animations) {
      if (this.disposed) return;
      animation.play();
    }
  }

  private pause(): void {
    for (const animation of this.animations) {
      if (this.disposed) return;
      animation.pause();
    }
  }

  private seek(timeMs: number): void {
    for (const animation of this.animations) {
      if (this.disposed) return;
      animation.currentTime = timeMs;
    }
  }

  /** 外部注册或回调返回后重新读取释放状态 */
  private hasDisposed(): boolean {
    return this.disposed;
  }

  /** 外部 gate 回调返回后重新读取绑定有效性 */
  private isBindingActive(): boolean {
    if (this.disposed) return false;
    const { isEnabled } = this;
    return isEnabled() && !this.disposed;
  }

  /** 接管外部刚创建的 animation，并在 gate 失活或已释放时立即取消 */
  private retainAnimation(animation: Animation): boolean {
    if (this.isBindingActive()) {
      this.animations.push(animation);
      return true;
    }

    animation.cancel();
    return false;
  }

  /** 绑定视口可见性触发器，进入视口后仅启动一次动画并自动断开观察器 */
  private bindVisibleTrigger(
    triggerElement: Element,
    animate: () => Animation | undefined,
    ObserverCtor: typeof IntersectionObserver,
  ): void {
    const state = { consumed: false };

    const observer = new ObserverCtor(entries => {
      if (state.consumed || !this.isBindingActive()) return;

      for (const entry of entries) {
        if (!entry.isIntersecting) continue;

        state.consumed = true;
        const animation = animate();
        if (animation && !this.retainAnimation(animation)) return;
        if (!this.isBindingActive()) return;

        observer.disconnect();
        const index = this.observers.indexOf(observer);
        if (index !== -1) this.observers.splice(index, 1);
        return;
      }
    });
    this.observers.push(observer);
    observer.observe(triggerElement);

    if (state.consumed || this.hasDisposed()) {
      observer.disconnect();
      const index = this.observers.indexOf(observer);
      if (index !== -1) this.observers.splice(index, 1);
    }
  }

  /** 绑定 DOM 事件触发器，复用单个 `Animation` 实例在每次触发时重播 */
  private bindEventTrigger(triggerElement: Element, eventName: string, animate: () => Animation | undefined): void {
    // 复用单个 Animation：每次事件 cancel + play 从头重播，避免每次触发新建并无界堆积
    let animation: Animation | undefined;

    const handler = (): void => {
      if (!this.isBindingActive()) return;
      if (animation) {
        animation.cancel();
        if (!this.isBindingActive()) return;

        animation.play();
        return;
      }

      const created = animate();
      if (created && this.retainAnimation(created)) animation = created;
    };

    const cleanup = () => triggerElement.removeEventListener(eventName, handler);
    this.listenerCleanups.push(cleanup);
    triggerElement.addEventListener(eventName, handler);

    if (this.hasDisposed()) cleanup();
  }
}

/** 解析带动画描述符的元素实际挂载事件或可见性监听的触发宿主元素 */
export const resolveWaapiTriggerElement = (element: Element, idIndex: SvgIdIndex): Element => {
  const ownerId = element.getAttribute('data-retikz-animation-owner');
  if (ownerId === null) return element;

  return idIndex.resolveOwner(element, ownerId) ?? element;
};

/** 为一组带动画描述符的元素创建受门控保护的 WAAPI 内部绑定句柄（直接暴露控制器与事务暂停能力） */
export const bindWaapiDescriptorHandle = (
  elements: ReadonlyArray<Element>,
  isEnabled: () => boolean,
  idIndex: SvgIdIndex,
): Readonly<{ controls: AnimationControls; prepareSuspend: () => WaapiSuspension }> => {
  const binding = new WaapiBinding(isEnabled);
  binding.bind(elements, idIndex);
  return {
    controls: binding.controls,
    prepareSuspend: () => binding.createSuspension(),
  };
};
