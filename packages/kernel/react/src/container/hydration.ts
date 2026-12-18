import type { ElementHandlers, HydrationHandler, HydrationHandlers } from '@retikz/render/hydration';
import type { ReactNode } from 'react';
import { Children, Fragment, isValidElement } from 'react';

import { KernelDisplayName, getDisplayName, readInputEmbedAdapter, EVENT_PROP_TO_NAME } from '../shared';
import type { HydrationEventPropName } from '../shared';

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

/** 将元素的 `id` 与事件回调合并进水合注册表；缺有效 `id` 时在开发环境告警并跳过，重复 `id` 合并不同事件且同事件后声明覆盖先声明 */
const mergeElementHydrationHandlers = (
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

/** 递归遍历 React DSL 子树收集水合事件挂点；仅对 `<Scope>` 与非可嵌入函数式组件展开递归，缺 `id` 或重复 `id` 规则同 `mergeElementHydrationHandlers` */
const visitHydrationChildren = (registry: Map<string, ElementHandlers>, children: ReactNode): void => {
  Children.forEach(children, child => {
    if (!isValidElement(child)) return;

    const props = child.props as Record<string, unknown>;
    if (child.type === Fragment) {
      visitHydrationChildren(registry, props.children as ReactNode);
      return;
    }

    mergeElementHydrationHandlers(registry, props);
    const name = getDisplayName(child);

    switch (name) {
      case KernelDisplayName.Scope:
        // Scope 容器递归收集子图元的事件
        visitHydrationChildren(registry, props.children as ReactNode);
        return;
      case KernelDisplayName.Node:
      case KernelDisplayName.Draw:
      case KernelDisplayName.Path:
      case KernelDisplayName.Coordinate:
        // 叶子图元的子项为 Step / Text / Label，无事件挂点，不继续递归
        return;
    }

    if (typeof child.type === 'function') {
      // 可嵌入复合组件自身的 id 与事件回调已由上方 mergeElementHydrationHandlers 捕获，内部由复合下沉管线管理，不再展开递归
      // 若组件已标记为可嵌入但缺少 InputEmbedAdapter，解析时会直接抛出异常
      const adapter = readInputEmbedAdapter(child.type);
      if (adapter) return;

      // 其余函数式简写或自定义包装组件：同步展开后递归收集带 id 的内核图元
      const expanded = (child.type as (props: unknown) => ReactNode)(props);
      visitHydrationChildren(registry, expanded);
    }
  });
};

/** 将元素的 `id` 与事件回调合并进水合注册表；缺有效 `id` 时在开发环境告警并跳过，重复 `id` 合并不同事件且同事件后声明覆盖先声明 */
export const collectElementHydrationHandlers = mergeElementHydrationHandlers;

/** 按元素 `id` 收集 React 子树水合事件回调注册表；无回调时复用 `EMPTY_HYDRATION_HANDLERS`，遇缺适配器的可嵌入组件时抛出 `RetikzReactError` */
export const collectHydrationHandlers = (children: ReactNode): HydrationHandlers => {
  const registry = new Map<string, ElementHandlers>();
  visitHydrationChildren(registry, children);
  return registry.size === 0 ? EMPTY_HYDRATION_HANDLERS : Object.fromEntries(registry);
};
