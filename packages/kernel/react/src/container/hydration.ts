import type { ElementHandlers, HydrationHandler, HydrationHandlers, RetikzEvent } from '@retikz/render';

import type { HydrationEventPropName } from '../shared';
import { EVENT_PROP_TO_NAME } from '../shared';

const EVENT_PROP_NAMES = Object.keys(EVENT_PROP_TO_NAME) as Array<HydrationEventPropName>;

/** 无事件挂点时共享稳定空映射，避免每次渲染破坏增量渲染配置引用相等性 */
export const EMPTY_HYDRATION_HANDLERS: HydrationHandlers = Object.freeze({});

/** 祖先函数式包装组件已收集的 `(id, handlers)` 记录，用于识别 `{...props}` 原样透传而避免误报重复 id */
export type CollectedElementHandlers = Readonly<{
  id: string;
  handlers: ElementHandlers;
}>;

/** 从元素属性中提取 `on<Event>` 事件回调；无回调时返回 `undefined` 避免空对象分配 */
const readElementHandlers = (props: Record<string, unknown>): ElementHandlers | undefined => {
  let handlers: ElementHandlers | undefined;

  for (const propName of EVENT_PROP_NAMES) {
    const handler = props[propName];
    if (typeof handler === 'function') {
      handlers ??= {};
      handlers[EVENT_PROP_TO_NAME[propName]] = handler as HydrationHandler;
    }
  }

  return handlers;
};

/** 剔除与祖先包装组件完全同引用透传的事件项，避免 Sugar `{...props}` 展开被误判为重复 id */
const excludeForwardedHandlers = (
  id: string,
  handlers: ElementHandlers,
  forwarded: ReadonlyArray<CollectedElementHandlers> | undefined,
): ElementHandlers | undefined => {
  if (forwarded === undefined || forwarded.length === 0) return handlers;
  let filtered: ElementHandlers | undefined;
  let skippedAny = false;
  for (const [eventName, handler] of Object.entries(handlers) as Array<[RetikzEvent, HydrationHandler]>) {
    const isForwarded = forwarded.some(ancestor => ancestor.id === id && ancestor.handlers[eventName] === handler);
    if (isForwarded) {
      skippedAny = true;
      continue;
    }
    filtered ??= {};
    filtered[eventName] = handler;
  }
  return skippedAny ? filtered : handlers;
};

/** 将元素的 `id` 与事件回调合并进水合注册表；缺有效 `id` 时在开发环境告警并跳过，重复 `id` 合并不同事件且同事件后声明覆盖先声明 */
export const collectElementHydrationHandlers = (
  registry: Map<string, ElementHandlers>,
  props: Record<string, unknown>,
  forwarded?: ReadonlyArray<CollectedElementHandlers>,
): CollectedElementHandlers | undefined => {
  const rawHandlers = readElementHandlers(props);
  if (rawHandlers === undefined) return undefined;
  const id = props.id;
  if (typeof id !== 'string' || id.length === 0) {
    if (__DEV__) {
      console.warn(
        '[retikz] 水合：元素带事件 handler 但缺少 `id`，无法定位挂点——该元素的 handler 被跳过。给它加一个 `id` 即可绑定。',
      );
    }

    return undefined;
  }

  const handlers = excludeForwardedHandlers(id, rawHandlers, forwarded);
  if (handlers === undefined) return undefined;

  const existing = registry.get(id);
  if (existing === undefined) {
    registry.set(id, handlers);
    return { id, handlers };
  }

  if (__DEV__) {
    console.warn(`[retikz] 水合：重复 id "${id}"——合并各元素的事件 handler，同一事件以后出现者覆盖先出现者。`);
  }

  Object.assign(existing, handlers);
  return { id, handlers };
};
