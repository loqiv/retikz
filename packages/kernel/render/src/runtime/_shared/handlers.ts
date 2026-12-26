import type { HydrationContext, HydrationHandler, HydrationHandlers } from '../../_hydration';
import type { InputRenderRuntimeConfig } from './config';

/** 隔离事件回调抛出的异常，并交由宿主全局错误出口异步上报 */
const reportHandlerError = (error: unknown): void => {
  const reportError = (globalThis as { reportError?: (cause: unknown) => void }).reportError;
  if (reportError !== undefined) reportError(error);
  else
    queueMicrotask(() => {
      throw error;
    });
};

const orderedContributions = (config: InputRenderRuntimeConfig) => {
  const contributions = config.handlerContributions;
  if (!contributions || contributions.length < 2) return contributions ?? [];

  let ordered = true;
  for (let index = 1; index < contributions.length; index += 1) {
    if (contributions[index].registration < contributions[index - 1].registration) {
      ordered = false;
      break;
    }
  }
  return ordered ? contributions : [...contributions].sort((left, right) => left.registration - right.registration);
};

/**
 * 按注册序号合并运行时配置中的事件处理器贡献列表
 * @description 同一图元的同一事件按 `registration` 升序依次执行；单个回调抛错会被隔离并异步上报，不阻断后续回调
 * @param config 包含事件处理器贡献列表的运行时配置
 * @returns 按图元 ID 与事件名聚合后的事件处理器映射表
 */
export const mergeRenderHandlers = (config: InputRenderRuntimeConfig): HydrationHandlers => {
  const registrations = new Map<string, Map<string, Array<HydrationHandler>>>();

  for (const contribution of orderedContributions(config)) {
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
