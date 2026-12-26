import { HydrationController } from '../../_hydration';
import type {
  HydrationContext,
  HydrationContextBuilder,
  HydrationHandler,
  HydrationHandlers,
  HydrationUpdateInput,
  Locate,
} from '../../_hydration';
import type { RenderMode } from '../renderer';
import type { RenderHandlerContribution } from './config';

/** 帧级纯水合绑定描述（不含 DOM 监听生命周期） */
export type RuntimeHydrationBinding = Readonly<{
  handlers: HydrationHandlers;
  locate: Locate;
  buildContext: HydrationContextBuilder;
}>;

const EMPTY_HYDRATION_LOCATE: Locate = () => null;

/** 清空全部水合监听并释放旧场景、定位器与上下文闭包的空更新描述 */
export const EMPTY_HYDRATION_UPDATE: HydrationUpdateInput = Object.freeze({
  handlers: Object.freeze({}),
  locate: EMPTY_HYDRATION_LOCATE,
  buildContext: undefined,
});

/** 首次存在回调时创建控制器，已有控制器时原地增量更新（空绑定清空监听并释放旧闭包） */
export const applyRuntimeHydration = (
  existing: HydrationController | undefined,
  host: EventTarget,
  binding: RuntimeHydrationBinding | undefined,
  renderer: RenderMode,
): HydrationController | undefined => {
  if (existing !== undefined) {
    existing.update(binding ?? EMPTY_HYDRATION_UPDATE);
    return existing;
  }

  if (binding === undefined) return undefined;
  return new HydrationController(host, binding.handlers, binding.locate, binding.buildContext, renderer);
};

/** 隔离事件回调抛出的异常，并交由宿主全局错误出口异步上报 */
const reportHandlerError = (error: unknown): void => {
  const reportError = (globalThis as { reportError?: (cause: unknown) => void }).reportError;
  if (reportError !== undefined) reportError(error);
  else
    queueMicrotask(() => {
      throw error;
    });
};

/**
 * 按注册序号合并事件处理器贡献列表
 * @description 同一图元的同一事件按 `registration` 升序依次执行；单个回调抛错会被隔离并异步上报，不阻断后续回调
 * @param contributions 事件处理器贡献列表
 * @returns 按图元 ID 与事件名聚合后的事件处理器映射表
 */
export const mergeRenderHandlers = (contributions?: ReadonlyArray<RenderHandlerContribution>): HydrationHandlers => {
  const registrations = new Map<string, Map<string, Array<HydrationHandler>>>();
  const ordered = [...(contributions ?? [])].sort((left, right) => left.registration - right.registration);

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
