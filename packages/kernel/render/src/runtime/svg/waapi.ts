import type { AnimationControls } from '../../_animation';
import { toDomEventType } from '../../_hydration';
import { RetikzRenderError, RetikzRenderErrorCode } from '../../error';
import type { WaapiDescriptor } from '../../svg/animation';
import type { WaapiTriggerBindingContext } from './waapi-triggers';
import { bindEventTrigger, bindVisibleTrigger } from './waapi-triggers';

/** WAAPI 接管前元素原有的内联变换样式快照 */
type WaapiStyleBase = Readonly<{
  /** 归属链基础节点的判别标记 */
  kind: 'base';
  /** 接管前的 `transform-origin` 值 */
  transformOrigin: string;
  /** 接管前的 `transform-box` 值 */
  transformBox: string;
}>;

/** 单个控制器对 SVG 元素内联变换样式的归属记录 */
type WaapiStyleOwnership = {
  /** 归属链控制节点的判别标记 */
  kind: 'owner';
  /** 区分同一次绑定创建的稳定归属标识 */
  owner: object;
  /** 本次绑定写入的 `transform-origin` 值 */
  transformOrigin: string;
  /** 本次绑定写入的 `transform-box` 值 */
  transformBox: string;
  /** 被本次绑定覆盖的前序归属记录或基础样式快照 */
  previous: WaapiStyleOwnership | WaapiStyleBase;
  /** 当前绑定是否已释放 */
  disposed: boolean;
};

type WaapiSuspension = Readonly<{
  pause: () => void;
  resume: () => void;
}>;

const WAAPI_OWNED_STYLE_KEYS: ReadonlySet<string> = new Set([
  'transform-origin',
  'transformOrigin',
  'transform-box',
  'transformBox',
]);

const waapiStyleOwnerships = new WeakMap<SVGElement, WaapiStyleOwnership>();

const waapiBindingSetupFailures = new WeakMap<
  RetikzRenderError,
  Readonly<{ cause: unknown; controls: AnimationControls }>
>();

const waapiSuspendHandlers = new WeakMap<AnimationControls, () => WaapiSuspension>();

/** 创建 WAAPI 绑定初始化与初次清理双重失败错误，并附加可重试控制器 */
const createWaapiBindingSetupError = (
  cause: unknown,
  cleanupCause: unknown,
  controls: AnimationControls,
): RetikzRenderError => {
  const error = new RetikzRenderError({
    code: RetikzRenderErrorCode.AnimationWaapiBindingSetupFailed,
    message: 'WAAPI binding setup and cleanup failed',
    details: { cleanupCause, controls },
    cause,
  });
  waapiBindingSetupFailures.set(error, Object.freeze({ cause, controls }));

  return error;
};

const applyTransformOriginOwnership = (
  element: Element,
  transformOrigin: string | undefined,
  styleOwner: object,
  ownedStyles: Map<SVGElement, WaapiStyleOwnership>,
): void => {
  if (!transformOrigin || !(element instanceof SVGElement)) return;

  const existingOwnership = waapiStyleOwnerships.get(element);
  const ownership =
    existingOwnership?.owner === styleOwner
      ? existingOwnership
      : {
          kind: 'owner' as const,
          owner: styleOwner,
          transformOrigin,
          transformBox: 'view-box',
          previous:
            existingOwnership ??
            ({
              kind: 'base',
              transformOrigin: element.style.transformOrigin,
              transformBox: element.style.transformBox,
            } as const),
          disposed: false,
        };

  ownership.transformOrigin = transformOrigin;
  ownership.transformBox = 'view-box';
  waapiStyleOwnerships.set(element, ownership);
  ownedStyles.set(element, ownership);
  element.style.transformOrigin = transformOrigin;
  element.style.transformBox = 'view-box';
};

const releaseOwnedStyle = (
  element: SVGElement,
  ownership: WaapiStyleOwnership,
  ownedStyles: Map<SVGElement, WaapiStyleOwnership>,
): void => {
  if (ownership.disposed) {
    ownedStyles.delete(element);
    return;
  }

  if (waapiStyleOwnerships.get(element) !== ownership) {
    ownership.disposed = true;
    ownedStyles.delete(element);
    return;
  }

  let previous = ownership.previous;
  while (previous.kind === 'owner' && previous.disposed) previous = previous.previous;

  element.style.transformOrigin = previous.transformOrigin;
  element.style.transformBox = previous.transformBox;
  if (previous.kind === 'owner') waapiStyleOwnerships.set(element, previous);
  else waapiStyleOwnerships.delete(element);

  ownership.disposed = true;
  ownedStyles.delete(element);
};

const buildKeyframeOptions = (descriptor: WaapiDescriptor): KeyframeAnimationOptions => ({
  duration: descriptor.timing.duration,
  delay: descriptor.timing.delay,
  easing: descriptor.timing.easing,
  iterations: descriptor.timing.iterations === 'infinite' ? Infinity : descriptor.timing.iterations,
  direction: descriptor.timing.direction as PlaybackDirection | undefined,
  fill: descriptor.timing.fill as FillMode,
});

/** 解析带动画描述符的元素实际挂载事件或可见性监听的触发宿主元素 */
export const resolveWaapiTriggerElement = (element: Element): Element => {
  const ownerId = element.getAttribute('data-retikz-animation-owner');
  if (ownerId === null) return element;

  return (
    Array.from(element.closest('svg')?.querySelectorAll('[data-retikz-id]') ?? []).find(
      candidate => candidate.getAttribute('data-retikz-id') === ownerId,
    ) ?? element
  );
};

/** 管理单组 WAAPI 动画绑定的资源集合、门控状态与可重试释放生命周期 */
class WaapiBinding {
  readonly controls: AnimationControls;

  private readonly animations: Array<Animation> = [];
  private readonly pendingAnimations = new Set<Animation>();
  private readonly pendingObservers = new Set<IntersectionObserver>();
  private readonly pendingListenerCleanups = new Set<() => void>();
  private readonly styleOwner = {};
  private readonly ownedStyles = new Map<SVGElement, WaapiStyleOwnership>();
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
  bind(elements: ReadonlyArray<Element>): void {
    const hasIO = typeof IntersectionObserver !== 'undefined';
    const triggerContext = this.createTriggerContext();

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

        const triggerElement = resolveWaapiTriggerElement(element);

        for (const descriptor of descriptors) {
          if (this.hasCleanupStarted()) break;

          applyTransformOriginOwnership(element, descriptor.transformOrigin, this.styleOwner, this.ownedStyles);

          const timing = buildKeyframeOptions(descriptor);
          const animate = (): Animation | undefined =>
            (element as unknown as { animate?: (keyframes: unknown, options: unknown) => Animation }).animate?.(
              descriptor.keyframes,
              timing,
            );
          const { trigger } = descriptor;

          if (trigger === 'manual') {
            const animation = animate();
            if (animation && this.retainAnimation(animation)) animation.pause();
          } else if (trigger === 'visible' && hasIO) {
            bindVisibleTrigger(triggerElement, animate, triggerContext);
          } else if (typeof trigger === 'object') {
            bindEventTrigger(triggerElement, toDomEventType(trigger.onEvent), animate, triggerContext);
          }
        }
      });
    } catch (cause) {
      try {
        this.dispose();
      } catch (cleanupCause) {
        throw createWaapiBindingSetupError(cause, cleanupCause, this.controls);
      }

      throw cause;
    }

    waapiSuspendHandlers.set(this.controls, () => this.createSuspension());
  }

  /** 释放已创建动画、观察器、事件监听及样式归属，失败时保留未释放项供重试 */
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

      for (const [element, ownership] of [...this.ownedStyles]) {
        attempt(() => releaseOwnedStyle(element, ownership, this.ownedStyles));
      }

      if (failures.length > 0) throw failures[0];

      this.cleanupComplete = true;
    } finally {
      this.cleanupInProgress = false;
    }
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

  private createTriggerContext(): WaapiTriggerBindingContext {
    return {
      pendingObservers: this.pendingObservers,
      pendingListenerCleanups: this.pendingListenerCleanups,
      hasCleanupStarted: () => this.cleanupStarted,
      isBindingActive: () => this.isBindingActive(),
      retainAnimation: animation => this.retainAnimation(animation),
      markCleanupIncomplete: () => {
        this.cleanupComplete = false;
      },
      disposeResources: () => this.dispose(),
    };
  }

  private createSuspension(): WaapiSuspension {
    const running = this.animations.filter(animation => animation.playState === 'running');
    return Object.freeze({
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
    });
  }
}

/** 判断指定内联样式属性当前是否由 WAAPI 动画绑定接管 */
export const isWaapiAnimationStyleOwned = (element: SVGElement, key: string): boolean =>
  WAAPI_OWNED_STYLE_KEYS.has(key) && waapiStyleOwnerships.has(element);

/** 为一组带动画描述符的元素创建受门控保护的 WAAPI 绑定；门控控制事件与可见性触发，供渲染器在提交与回滚间原子切换所有权 */
export const bindWaapiDescriptorElements = (
  elements: ReadonlyArray<Element>,
  isEnabled: () => boolean,
): AnimationControls => {
  const binding = new WaapiBinding(isEnabled);
  binding.bind(elements);
  return binding.controls;
};

/** 预捕获 WAAPI 绑定中正在运行的动画，返回可分步执行的暂停与恢复句柄 */
export const prepareWaapiSuspension = (controls: AnimationControls): WaapiSuspension => {
  const prepare = waapiSuspendHandlers.get(controls);
  if (prepare !== undefined) return prepare();
  const wasRunning = controls.isRunning;
  return Object.freeze({
    pause: () => controls.pause(),
    resume: () => {
      if (wasRunning) controls.play();
    },
  });
};

/** 从 WAAPI 初始化双重失败中提取原始错误与待重试释放的控制器 */
export const recoverWaapiBindingSetupFailure = (
  cause: unknown,
): Readonly<{ cause: unknown; controls: AnimationControls }> | undefined =>
  !(cause instanceof RetikzRenderError) ? undefined : waapiBindingSetupFailures.get(cause);
