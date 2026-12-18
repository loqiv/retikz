import type { ElementHandlers, HydrationHandler, HydrationHandlers } from '@retikz/render/hydration';

import type { HydrationEventPropName } from '../shared';
import { EVENT_PROP_TO_NAME } from '../shared';

const EVENT_PROP_NAMES = Object.keys(EVENT_PROP_TO_NAME) as Array<HydrationEventPropName>;

/** 无事件挂点时共享稳定空映射，避免每次渲染破坏增量渲染配置引用相等性 */
export const EMPTY_HYDRATION_HANDLERS: HydrationHandlers = Object.freeze({});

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

/**
 * 将元素的 `id` 与事件回调合并进水合注册表
 * @description 带回调但缺少有效非空字符串 `id` 时在开发环境告警并跳过；重复 `id` 会在开发环境告警，合并不同事件并将同一事件交由后声明者覆盖；未绑定任何回调的元素不进入注册表
 */
export const collectElementHydrationHandlers = (
  registry: Map<string, ElementHandlers>,
  props: Record<string, unknown>,
): void => {
  const handlers = readElementHandlers(props);
  if (handlers === undefined) return;
  const id = props.id;
  if (typeof id !== 'string' || id.length === 0) {
    if (__DEV__) {
      console.warn(
        '[retikz] 水合：元素带事件 handler 但缺少 `id`，无法定位挂点——该元素的 handler 被跳过。给它加一个 `id` 即可绑定。',
      );
    }

    return;
  }

  const existing = registry.get(id);
  if (existing === undefined) {
    registry.set(id, handlers);
    return;
  }

  if (__DEV__) {
    console.warn(`[retikz] 水合：重复 id "${id}"——合并各元素的事件 handler，同一事件以后出现者覆盖先出现者。`);
  }

  Object.assign(existing, handlers);
};
