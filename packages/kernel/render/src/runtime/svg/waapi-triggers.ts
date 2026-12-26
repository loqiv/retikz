/** WAAPI 触发器绑定所需的资源登记与生命周期查询上下文 */
export type WaapiTriggerBindingContext = {
  pendingObservers: Set<IntersectionObserver>;
  pendingListenerCleanups: Set<() => void>;
  hasCleanupStarted: () => boolean;
  isBindingActive: () => boolean;
  retainAnimation: (animation: Animation) => boolean;
  markCleanupIncomplete: () => void;
  disposeResources: () => void;
};

/** 绑定视口可见性触发器，进入视口后仅启动一次动画并自动断开观察器 */
export const bindVisibleTrigger = (
  triggerElement: Element,
  animate: () => Animation | undefined,
  ctx: WaapiTriggerBindingContext,
  ObserverCtor: typeof IntersectionObserver = IntersectionObserver,
): void => {
  let consumed = false;
  let registrationInProgress = true;

  // observer 注册返回后重新读取同步消费与 cleanup 状态
  const shouldReleaseObserver = (): boolean => consumed || ctx.hasCleanupStarted();
  const observer = new ObserverCtor(entries => {
    if (consumed || !ctx.isBindingActive()) return;

    for (const entry of entries) {
      if (!entry.isIntersecting) continue;

      consumed = true;
      const animation = animate();
      if (animation && !ctx.retainAnimation(animation)) return;
      if (!ctx.isBindingActive()) return;

      observer.disconnect();
      if (!registrationInProgress) ctx.pendingObservers.delete(observer);
      return;
    }
  });
  ctx.pendingObservers.add(observer);

  try {
    observer.observe(triggerElement);
  } finally {
    registrationInProgress = false;
  }

  if (shouldReleaseObserver()) {
    ctx.pendingObservers.add(observer);
    if (ctx.hasCleanupStarted()) ctx.markCleanupIncomplete();
    observer.disconnect();
    ctx.pendingObservers.delete(observer);
  }
};

/** 绑定 DOM 事件触发器，复用单个 `Animation` 实例在每次触发时重播 */
export const bindEventTrigger = (
  triggerElement: Element,
  eventName: string,
  animate: () => Animation | undefined,
  ctx: WaapiTriggerBindingContext,
): void => {
  // 复用单个 Animation：每次事件 cancel + play 从头重播，避免每次触发新建并无界堆积
  let animation: Animation | undefined;

  const handler = (): void => {
    if (!ctx.isBindingActive()) return;
    if (animation) {
      animation.cancel();
      if (!ctx.isBindingActive()) return;

      animation.play();
      return;
    }

    const created = animate();
    if (created && ctx.retainAnimation(created)) animation = created;
  };

  const cleanup = () => triggerElement.removeEventListener(eventName, handler);
  ctx.pendingListenerCleanups.add(cleanup);

  try {
    triggerElement.addEventListener(eventName, handler);
  } catch (cause) {
    ctx.pendingListenerCleanups.add(cleanup);
    if (ctx.hasCleanupStarted()) ctx.markCleanupIncomplete();
    throw cause;
  }

  if (ctx.hasCleanupStarted()) {
    ctx.markCleanupIncomplete();
    ctx.pendingListenerCleanups.add(cleanup);
    ctx.disposeResources();
  }
};
