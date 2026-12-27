import type { AnimationControls } from '../../_animation';
import { toDomEventType } from '../../_hydration';
import { getOwnerWindow } from '../../_shared';
import type { WaapiDescriptor } from '../../svg/animation';
import type { DisposableCleanupQueue } from '../_shared';
import { SvgIdIndex } from './id-index';

/** WAAPI 绑定在事务切换期间的暂停与恢复句柄 */
type WaapiSuspension = Readonly<{
  /** 暂停当前绑定下所有尚未释放的动画 */
  pause: () => void;
  /** 事务回滚时恢复创建本句柄前处于运行状态的动画 */
  resume: () => void;
}>;

/** 创建 WAAPI 内部绑定句柄的可选配置 */
type BindWaapiDescriptorOptions = Readonly<{
  /** SVG 根内按 `data-retikz-id` 预索引的公共元素索引 */
  idIndex?: SvgIdIndex;
  /** 绑定中途失败且初次清理抛错时，用于登记待重试控制器的延迟清理队列 */
  cleanupQueue?: DisposableCleanupQueue<AnimationControls>;
}>;

/** 解析带动画描述符的元素实际挂载事件或可见性监听的触发宿主元素 */
export const resolveWaapiTriggerElement = (element: Element, idIndex?: SvgIdIndex): Element => {
  const ownerId = element.getAttribute('data-retikz-animation-owner');
  if (ownerId === null) return element;

  if (idIndex !== undefined) return idIndex.resolveOwner(element, ownerId) ?? element;

  const svg = element.closest('svg');
  return svg === null ? element : (SvgIdIndex.collect(svg).resolveOwner(element, ownerId) ?? element);
};

/** 管理单组 WAAPI 动画绑定的资源集合、门控状态与可重试释放生命周期 */
class WaapiBinding {
  readonly controls: AnimationControls;

  private readonly animations: Array<Animation> = [];
  private readonly pendingAnimations = new Set<Animation>();
  private readonly pendingObservers = new Set<IntersectionObserver>();
  private readonly pendingListenerCleanups = new Set<() => void>();
  private cleanupStarted = false;
  private cleanupInProgress = false;
  private cleanupComplete = false;

  get time(): number {
    const first = this.animations[0] as Animation | undefined;
    return Number(first?.currentTime ?? 0);
  }

  get isRunning(): boolean {
    return !this.cleanupStarted && this.animations.some(animation => animation.playState === 'running');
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
  bind(elements: ReadonlyArray<Element>, options: BindWaapiDescriptorOptions = {}): void {
    const { idIndex, cleanupQueue } = options;
    const ownerView = getOwnerWindow(elements[0]);
    const ObserverCtor = ownerView?.IntersectionObserver;
    const supportsIntersectionObserver = typeof ObserverCtor === 'function';
    let cachedIndexBySvg: Map<Element, SvgIdIndex> | undefined;
    const resolveTrigger = (element: Element): Element => {
      if (idIndex !== undefined) return resolveWaapiTriggerElement(element, idIndex);
      const ownerId = element.getAttribute('data-retikz-animation-owner');
      if (ownerId === null) return element;

      const svg = element.closest('svg');
      if (svg === null) return element;
      cachedIndexBySvg ??= new Map();
      let index = cachedIndexBySvg.get(svg);
      if (index === undefined) {
        index = SvgIdIndex.collect(svg);
        cachedIndexBySvg.set(svg, index);
      }
      return index.resolveOwner(element, ownerId) ?? element;
    };

    try {
      elements.forEach(element => {
        if (this.cleanupStarted) return;

        const raw = element.getAttribute('data-retikz-anim');
        if (!raw) return;

        let descriptors: Array<WaapiDescriptor>;
        try {
          descriptors = JSON.parse(raw) as Array<WaapiDescriptor>;
        } catch {
          return;
        }

        const triggerElement = resolveTrigger(element);

        for (const descriptor of descriptors) {
          if (this.hasCleanupStarted()) break;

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
        if (cleanupQueue) cleanupQueue.dispose(this.controls);
        else this.dispose();
      } catch {
        // 清理失败的 controls 已由 cleanupQueue 登记待重试；保持原始 setup 异常为主错误
      }

      throw cause;
    }
  }

  /** 释放已创建动画、观察器与事件监听，失败时保留未释放项供重试 */
  dispose(): void {
    if (this.cleanupComplete || this.cleanupInProgress) return;

    this.cleanupStarted = true;
    this.cleanupInProgress = true;

    try {
      const failures: Array<unknown> = [];
      const attempt = (cleanup: () => void): void => {
        try {
          cleanup();
        } catch (cause) {
          failures.push(cause);
        }
      };

      for (const animation of [...this.pendingAnimations]) {
        attempt(() => {
          animation.cancel();
          this.pendingAnimations.delete(animation);
        });
      }

      for (const observer of [...this.pendingObservers]) {
        attempt(() => {
          observer.disconnect();
          this.pendingObservers.delete(observer);
        });
      }

      for (const cleanup of [...this.pendingListenerCleanups]) {
        attempt(() => {
          cleanup();
          this.pendingListenerCleanups.delete(cleanup);
        });
      }

      if (failures.length > 0) throw failures[0];

      this.cleanupComplete = true;
    } finally {
      this.cleanupInProgress = false;
    }
  }

  /** 在事务切换期间预捕获当前运行中动画，并返回暂停与恢复句柄 */
  createSuspension(): WaapiSuspension {
    const running = this.animations.filter(animation => animation.playState === 'running');
    return {
      pause: () => {
        for (const animation of this.animations) {
          if (this.cleanupStarted) break;
          animation.pause();
        }
      },
      resume: () => {
        if (this.cleanupStarted) return;
        for (const animation of running) animation.play();
      },
    };
  }

  private play(): void {
    for (const animation of this.animations) {
      if (this.cleanupStarted) return;
      animation.play();
    }
  }

  private pause(): void {
    for (const animation of this.animations) {
      if (this.cleanupStarted) return;
      animation.pause();
    }
  }

  private seek(timeMs: number): void {
    for (const animation of this.animations) {
      if (this.cleanupStarted) return;
      animation.currentTime = timeMs;
    }
  }

  // 外部注册或回调返回后重新读取 cleanup 状态
  private hasCleanupStarted(): boolean {
    return this.cleanupStarted;
  }

  // 外部 gate 回调返回后重新读取 cleanup gate
  private isBindingActive(): boolean {
    if (this.cleanupStarted) return false;
    const { isEnabled } = this;
    const enabled = isEnabled();
    return enabled && !this.cleanupStarted;
  }

  // 接管外部刚创建的 animation，并在 gate 已失活时立即转入可重试清理
  private retainAnimation(animation: Animation): boolean {
    this.pendingAnimations.add(animation);
    if (this.isBindingActive()) {
      this.animations.push(animation);
      return true;
    }

    if (this.cleanupStarted) {
      this.cleanupComplete = false;
      this.dispose();
      return false;
    }

    animation.cancel();
    this.pendingAnimations.delete(animation);

    return false;
  }

  /** 绑定视口可见性触发器，进入视口后仅启动一次动画并自动断开观察器 */
  private bindVisibleTrigger(
    triggerElement: Element,
    animate: () => Animation | undefined,
    ObserverCtor: typeof IntersectionObserver,
  ): void {
    let consumed = false;
    let registrationInProgress = true;

    // observer 注册返回后重新读取同步消费与 cleanup 状态
    const shouldReleaseObserver = (): boolean => consumed || this.cleanupStarted;
    const observer = new ObserverCtor(entries => {
      if (consumed || !this.isBindingActive()) return;

      for (const entry of entries) {
        if (!entry.isIntersecting) continue;

        consumed = true;
        const animation = animate();
        if (animation && !this.retainAnimation(animation)) return;
        if (!this.isBindingActive()) return;

        observer.disconnect();
        if (!registrationInProgress) this.pendingObservers.delete(observer);
        return;
      }
    });
    this.pendingObservers.add(observer);

    try {
      observer.observe(triggerElement);
    } finally {
      registrationInProgress = false;
    }

    if (shouldReleaseObserver()) {
      this.pendingObservers.add(observer);
      if (this.cleanupStarted) this.cleanupComplete = false;
      observer.disconnect();
      this.pendingObservers.delete(observer);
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
    this.pendingListenerCleanups.add(cleanup);

    try {
      triggerElement.addEventListener(eventName, handler);
    } catch (cause) {
      this.pendingListenerCleanups.add(cleanup);
      if (this.cleanupStarted) this.cleanupComplete = false;
      throw cause;
    }

    if (this.cleanupStarted) {
      this.cleanupComplete = false;
      this.pendingListenerCleanups.add(cleanup);
      this.dispose();
    }
  }
}

/** 为一组带动画描述符的元素创建受门控保护的 WAAPI 内部绑定句柄（直接暴露控制器与事务暂停能力） */
export const bindWaapiDescriptorHandle = (
  elements: ReadonlyArray<Element>,
  isEnabled: () => boolean,
  options?: BindWaapiDescriptorOptions,
): Readonly<{ controls: AnimationControls; prepareSuspend: () => WaapiSuspension }> => {
  const binding = new WaapiBinding(isEnabled);
  binding.bind(elements, options);
  return {
    controls: binding.controls,
    prepareSuspend: () => binding.createSuspension(),
  };
};
