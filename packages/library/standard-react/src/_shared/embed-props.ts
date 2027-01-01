import { EVENT_PROP_TO_NAME } from '@retikz/react';

/** 过滤图形组件属性中的 React 宿主交互事件字段（由 `@retikz/react` 在水合阶段绑定），仅保留可序列化的几何与样式配置 */
export const stripHydrationEventProps = (props: Readonly<Record<string, unknown>>): unknown => {
  let hasEventProp = false;
  for (const key in props) {
    if (Object.hasOwn(props, key) && Object.hasOwn(EVENT_PROP_TO_NAME, key)) {
      hasEventProp = true;
      break;
    }
  }
  if (!hasEventProp) return props;

  const filtered: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(props)) {
    if (!Object.hasOwn(EVENT_PROP_TO_NAME, key)) filtered[key] = value;
  }
  return filtered;
};
