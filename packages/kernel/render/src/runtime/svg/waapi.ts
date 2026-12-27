import type { AnimationControls } from '../../_animation';
import { toDomEventType } from '../../_hydration';
import { getOwnerWindow, isDomInstanceOf } from '../../_shared';
import { RetikzRenderError, RetikzRenderErrorCode } from '../../error';
import type { WaapiDescriptor } from '../../svg/animation';

/** WAAPI 接管前元素原有的内联变换样式快照 */
type WaapiStyleBase = {
  /** 接管前的 `transform-origin` 值 */
  transformOrigin: string;
  /** 接管前的 `transform-box` 值 */
  transformBox: string;
};

/** 单个控制器对 SVG 元素内联变换样式的归属记录 */
type WaapiStyleOwnership = {
  /** 区分同一次绑定创建的稳定归属标识 */
  owner: object;
  /** 本次绑定写入的 `transform-origin` 值 */
  transformOrigin: string;
  /** 本次绑定写入的 `transform-box` 值 */
  transformBox: string;
  /** 当前绑定是否已释放 */
  disposed: boolean;
};

/** 单个 SVG 元素上活跃 WAAPI 绑定按叠加顺序构成的样式归属栈 */
type WaapiStyleStack = {
  /** 栈底基础样式（接管前原始值或被新描述符显式接管后的值） */
  base: WaapiStyleBase;
  /** 尚未释放的活跃归属记录，按叠加顺序从旧到新排列 */
  owners: Array<WaapiStyleOwnership>;
};

type WaapiSuspension = Readonly<{
  pause: () => void;
  resume: () => void;
}>;

const WAAPI_STYLE_PROPERTY_FIELD: ReadonlyMap<string, keyof WaapiStyleBase> = new Map([
  ['transform-origin', 'transformOrigin'],
  ['transformOrigin', 'transformOrigin'],
  ['transform-box', 'transformBox'],
  ['transformBox', 'transformBox'],
]);

const waapiStyleStacks = new WeakMap<SVGElement, WaapiStyleStack>();

const waapiBindingSetupFailures = new WeakMap<
  RetikzRenderError,
  Readonly<{ cause: unknown; controls: AnimationControls }>
>();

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
  if (!transformOrigin || !isDomInstanceOf<SVGElement>(element, 'SVGElement')) return;

  let stack = waapiStyleStacks.get(element);
  if (stack === undefined) {
    stack = {
      base: {
        transformOrigin: element.style.transformOrigin,
        transformBox: element.style.transformBox,
      },
      owners: [],
    };
    waapiStyleStacks.set(element, stack);
  }

  const existingIndex = stack.owners.findIndex(entry => entry.owner === styleOwner);
  let ownership: WaapiStyleOwnership;
  if (existingIndex !== -1) {
    ownership = stack.owners[existingIndex];
    ownership.transformOrigin = transformOrigin;
    ownership.transformBox = 'view-box';
    if (existingIndex !== stack.owners.length - 1) {
      stack.owners.splice(existingIndex, 1);
      stack.owners.push(ownership);
    }
  } else {
    ownership = {
      owner: styleOwner,
      transformOrigin,
      transformBox: 'view-box',
      disposed: false,
    };
    stack.owners.push(ownership);
  }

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

  ownership.disposed = true;
  ownedStyles.delete(element);

  const stack = waapiStyleStacks.get(element);
  if (stack === undefined) return;

  const index = stack.owners.indexOf(ownership);
  if (index === -1) return;

  const wasTop = index === stack.owners.length - 1;
  stack.owners.splice(index, 1);

  if (wasTop) {
    const next = stack.owners.at(-1) ?? stack.base;
    element.style.transformOrigin = next.transformOrigin;
    element.style.transformBox = next.transformBox;
  }

  if (stack.owners.length === 0) waapiStyleStacks.delete(element);
};

/** 在元素自身及其子树内查找匹配的 `[data-retikz-id]` 宿主（使重复 publicId 的包装分组各自绑定自身图元） */
const findLocalRetikzIdElement = (scope: Element, id: string): Element | undefined => {
  if (scope.getAttribute('data-retikz-id') === id) return scope;
  for (const candidate of scope.querySelectorAll('[data-retikz-id]')) {
    if (candidate.getAttribute('data-retikz-id') === id) return candidate;
  }
  return undefined;
};

/** 收集指定 SVG 根内按文档顺序首次出现的 `[data-retikz-id]` 宿主索引，避免为多个动画描述符重复扫描整棵 DOM */
export const collectWaapiOwnersById = (root: Element): Map<string, Element> => {
  const owners = new Map<string, Element>();
  for (const candidate of root.querySelectorAll('[data-retikz-id]')) {
    const id = candidate.getAttribute('data-retikz-id');
    if (id !== null && !owners.has(id)) owners.set(id, candidate);
  }
  return owners;
};

/** 解析带动画描述符的元素实际挂载事件或可见性监听的触发宿主元素 */
export const resolveWaapiTriggerElement = (element: Element, ownersById?: ReadonlyMap<string, Element>): Element => {
  const ownerId = element.getAttribute('data-retikz-animation-owner');
  if (ownerId === null) return element;

  const localTarget = findLocalRetikzIdElement(element, ownerId);
  if (localTarget !== undefined) return localTarget;

  if (ownersById !== undefined) return ownersById.get(ownerId) ?? element;

  const svg = element.closest('svg');
  return svg === null ? element : (collectWaapiOwnersById(svg).get(ownerId) ?? element);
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
  bind(elements: ReadonlyArray<Element>, ownersById?: ReadonlyMap<string, Element>): void {
    const ownerView = getOwnerWindow(elements[0]);
    const ObserverCtor = ownerView?.IntersectionObserver;
    const supportsIntersectionObserver = typeof ObserverCtor === 'function';
    let cachedOwnersBySvg: Map<Element, Map<string, Element>> | undefined;
    const resolveTrigger = (element: Element): Element => {
      const ownerId = element.getAttribute('data-retikz-animation-owner');
      if (ownerId === null) return element;

      const localTarget = findLocalRetikzIdElement(element, ownerId);
      if (localTarget !== undefined) return localTarget;

      if (ownersById !== undefined) return ownersById.get(ownerId) ?? element;

      const svg = element.closest('svg');
      if (svg === null) return element;
      cachedOwnersBySvg ??= new Map();
      let svgOwners = cachedOwnersBySvg.get(svg);
      if (svgOwners === undefined) {
        svgOwners = collectWaapiOwnersById(svg);
        cachedOwnersBySvg.set(svg, svgOwners);
      }
      return svgOwners.get(ownerId) ?? element;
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

          applyTransformOriginOwnership(element, descriptor.transformOrigin, this.styleOwner, this.ownedStyles);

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
      } catch (cleanupCause) {
        throw createWaapiBindingSetupError(cause, cleanupCause, this.controls);
      }

      throw cause;
    }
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

/** 判断指定内联样式属性当前是否由 WAAPI 动画绑定接管 */
export const isWaapiAnimationStyleOwned = (element: SVGElement, key: string): boolean =>
  WAAPI_STYLE_PROPERTY_FIELD.has(key) && (waapiStyleStacks.get(element)?.owners.length ?? 0) > 0;

/** 当新描述符显式写入受 WAAPI 托管的样式属性时，生成同步更新基础样式快照的可逆变更，避免旧绑定释放时覆盖新画面 */
export const prepareWaapiOwnedStyleBaseClaim = (
  element: SVGElement,
  key: string,
  value: string,
): Readonly<{ apply: () => void; undo: () => void }> | undefined => {
  const field = WAAPI_STYLE_PROPERTY_FIELD.get(key);
  if (field === undefined) return undefined;

  const stack = waapiStyleStacks.get(element);
  if (stack === undefined || stack.owners.length === 0 || stack.base[field] === value) return undefined;

  const previous = stack.base[field];
  return {
    apply: () => {
      stack.base[field] = value;
    },
    undo: () => {
      stack.base[field] = previous;
    },
  };
};

/** 为一组带动画描述符的元素创建受门控保护的 WAAPI 内部绑定句柄（直接暴露控制器与事务暂停能力） */
export const bindWaapiDescriptorHandle = (
  elements: ReadonlyArray<Element>,
  isEnabled: () => boolean,
  ownersById?: ReadonlyMap<string, Element>,
): Readonly<{ controls: AnimationControls; prepareSuspend: () => WaapiSuspension }> => {
  const binding = new WaapiBinding(isEnabled);
  binding.bind(elements, ownersById);
  return {
    controls: binding.controls,
    prepareSuspend: () => binding.createSuspension(),
  };
};

/** 从 WAAPI 初始化双重失败中提取原始错误与待重试释放的控制器 */
export const recoverWaapiBindingSetupFailure = (
  cause: unknown,
): Readonly<{ cause: unknown; controls: AnimationControls }> | undefined =>
  !(cause instanceof RetikzRenderError) ? undefined : waapiBindingSetupFailures.get(cause);
