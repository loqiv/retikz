import { EVENT_PROP_TO_NAME, mapReactItemKey } from '@retikz/react';

/** 过滤图形组件属性中的 React 宿主交互事件字段（由 `@retikz/react` 在水合阶段绑定），仅保留可序列化的几何与样式配置 */
export const shapeEmbedProps = (props: Readonly<Record<string, unknown>>): unknown => {
  let hasEventProp = false;
  for (const key in props) {
    if (Object.hasOwn(props, key) && key in EVENT_PROP_TO_NAME) {
      hasEventProp = true;
      break;
    }
  }
  if (!hasEventProp) return mapReactItemKey(props);

  const filtered: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(props)) {
    if (!(key in EVENT_PROP_TO_NAME)) filtered[key] = value;
  }
  return mapReactItemKey(filtered);
};
