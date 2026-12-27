import { HydrationController, recoverHydrationSetupFailure } from '../_hydration';
import type {
  HydrationContext,
  HydrationContextBuilder,
  HydrationHandler,
  HydrationHandlers,
  HydrationUpdateInput,
  Locate,
} from '../_hydration';
import type { DisposableCleanupQueue } from './cleanup';
import type { RenderHandlerContribution } from './config';
import type { RenderMode } from './renderer';

const EMPTY_HYDRATION_LOCATE: Locate = () => null;
const EMPTY_HANDLERS: HydrationHandlers = Object.freeze(Object.create(null) as HydrationHandlers);
const EMPTY_HYDRATION_UPDATE: HydrationUpdateInput = Object.freeze({
  handlers: EMPTY_HANDLERS,
  locate: EMPTY_HYDRATION_LOCATE,
  buildContext: undefined,
});

/** 帧级纯水合绑定描述（不含 DOM 监听生命周期） */
export type RuntimeHydrationBinding = Readonly<{
  handlers: HydrationHandlers;
  locate: Locate;
  buildContext: HydrationContextBuilder;
}>;

type InputRuntimeHydrationTransaction = Readonly<{
  host: EventTarget;
  renderer: RenderMode;
  existing: HydrationController | undefined;
  previousBinding: RuntimeHydrationBinding | undefined;
  cleanupQueue: DisposableCleanupQueue<HydrationController>;
}>;

/** 隔离事件回调抛出的异常，并交由宿主全局错误出口异步上报 */
const reportHandlerError = (error: unknown): void => {
  if (typeof globalThis.reportError === 'function') globalThis.reportError(error);
  else
    queueMicrotask(() => {
      throw error;
    });
};

/** 封装单次提交事务内水合控制器的创建/原地更新、候选失败接管与原子回滚生命周期 */
export class RuntimeHydrationTransaction {
  private controller: HydrationController | undefined;
  private applied = false;

  constructor(private readonly input: InputRuntimeHydrationTransaction) {}

  /** 首次存在回调时创建控制器，已有控制器时原地更新；仅在新建控制器初始化双重失败时登记到候选清理队列 */
  apply(binding: RuntimeHydrationBinding | undefined): HydrationController | undefined {
    const { existing, host, renderer, cleanupQueue } = this.input;
    this.applied = true;
    try {
      if (existing !== undefined) {
        existing.update(binding ?? EMPTY_HYDRATION_UPDATE);
        this.controller = existing;
        return existing;
      }

      if (binding === undefined) {
        this.controller = undefined;
        return undefined;
      }

      this.controller = new HydrationController(host, binding.handlers, binding.locate, binding.buildContext, renderer);
      return this.controller;
    } catch (cause) {
      const setupFailure = recoverHydrationSetupFailure(cause);
      if (setupFailure !== undefined) {
        if (existing === undefined) {
          this.controller = setupFailure.controller;
          cleanupQueue.retain(setupFailure.controller);
        }
        throw setupFailure.cause;
      }
      throw cause;
    }
  }

  /** 回滚或丢弃本次新建的候选控制器；复用既有控制器时为空操作 */
  disposeCandidate(): void {
    if (this.input.existing !== undefined || this.controller === undefined) return;
    const candidate = this.controller;
    this.input.cleanupQueue.dispose(candidate);
    this.controller = undefined;
  }

  /** 事务回滚时将既有控制器恢复到提交前绑定，并解包潜在初始化双重失败包装 */
  restorePrevious(): void {
    const { existing, previousBinding } = this.input;
    if (!this.applied || existing === undefined) return;
    try {
      existing.update(previousBinding ?? EMPTY_HYDRATION_UPDATE);
    } catch (cause) {
      const setupFailure = recoverHydrationSetupFailure(cause);
      if (setupFailure !== undefined) throw setupFailure.cause;
      throw cause;
    }
  }
}

/**
 * 按注册序号合并事件处理器贡献列表
 * @description 同一图元的同一事件按 `registration` 升序依次执行；单个回调抛错会被隔离并异步上报，不阻断后续回调
 * @param contributions 事件处理器贡献列表
 * @returns 按图元 ID 与事件名聚合后的事件处理器映射表
 */
export const mergeRenderHandlers = (contributions?: ReadonlyArray<RenderHandlerContribution>): HydrationHandlers => {
  if (contributions === undefined || contributions.length === 0) return EMPTY_HANDLERS;

  const registrations = new Map<string, Map<string, Array<HydrationHandler>>>();
  let sorted = true;
  for (let index = 1; index < contributions.length; index += 1) {
    if (contributions[index].registration < contributions[index - 1].registration) {
      sorted = false;
      break;
    }
  }
  const ordered = sorted
    ? contributions
    : [...contributions].sort((left, right) => left.registration - right.registration);

  for (const contribution of ordered) {
    for (const [id, handlers] of Object.entries(contribution.handlers)) {
      let events = registrations.get(id);

      for (const [event, handler] of Object.entries(handlers) as Array<[string, HydrationHandler | undefined]>) {
        if (handler === undefined) continue;
        if (events === undefined) {
          events = new Map<string, Array<HydrationHandler>>();
          registrations.set(id, events);
        }
        const callbacks = events.get(event) ?? [];
        callbacks.push(handler);
        events.set(event, callbacks);
      }
    }
  }

  if (registrations.size === 0) return EMPTY_HANDLERS;

  const merged = Object.create(null) as Record<string, Record<string, HydrationHandler>>;

  for (const [id, events] of registrations) {
    const handlers = Object.create(null) as Record<string, HydrationHandler>;

    for (const [event, callbacks] of events) {
      handlers[event] = (domEvent: Event, context: HydrationContext) => {
        for (const callback of callbacks) {
          try {
            callback(domEvent, context);
          } catch (cause) {
            reportHandlerError(cause);
          }
        }
      };
    }

    merged[id] = handlers;
  }

  return merged;
};
