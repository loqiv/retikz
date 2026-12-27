import type { FlexLayoutOptions, InputFlexLayoutItem } from '@retikz/layout-vanilla';
import { flexLayoutInputEmbedAdapter } from '@retikz/layout-vanilla';
import type { ReactEmbeddableComponent, ReactInputEmbedContext, ReactItemKeyProps } from '@retikz/react';
import { mapReactItemKey } from '@retikz/react';
import type { ReactNode } from 'react';

import { LayoutDisplayName, collectSingleChildLayoutItems } from '../_shared';
import { FlexLayoutItem } from './FlexLayoutItem';

/** `FlexLayout` 的组件属性，继承 `FlexLayoutOptions` 的容器尺寸、主轴方向、换行、间距、对齐与辅助参考线配置 */
export type FlexLayoutProps = Omit<FlexLayoutOptions, 'children' | 'key'> &
  ReactItemKeyProps &
  Readonly<{
    /** 可选的自定义来源元数据，由 React 收集器透传并在场景归一化时原样保留，不进入持久化 IR */
    authoring?: unknown;
    /**
     * 弹性布局的直属子元素，每项必须为 `FlexLayoutItem`（支持数组与 `Fragment`，自动忽略空值和布尔值）
     * @default []
     */
    children?: ReactNode;
  }>;

/** 剥离 `authoring` 并将 `FlexLayout` 的 React 属性与子元素收集为 `FlexLayoutOptions` */
const createFlexLayoutInput = (props: Readonly<Record<string, unknown>>, context: ReactInputEmbedContext) => {
  const { authoring: _authoring, children, ...input } = mapReactItemKey(props as FlexLayoutProps);
  void _authoring;
  const collected = collectSingleChildLayoutItems(children, FlexLayoutItem, context.id, (itemProps, child) => {
    const { children: _children, ir: _ir, ...rest } = mapReactItemKey(itemProps);
    void _children;
    void _ir;
    return { ...rest, child } satisfies InputFlexLayoutItem;
  });

  return { ...input, children: collected } satisfies FlexLayoutOptions;
};

/**
 * 声明一维弹性布局容器的 React 组件，按主轴方向排列子项并支持换行、伸缩与对齐
 * @description 可直接放入 `@retikz/react` 的 `<Layout>` 或其他布局子项中；直属子元素须使用 `FlexLayoutItem` 包裹
 */
export const FlexLayout: ReactEmbeddableComponent<FlexLayoutProps> = Object.assign(() => null, {
  displayName: LayoutDisplayName.FlexLayout,
  isTier2Embeddable: true as const,
  inputEmbedAdapter: flexLayoutInputEmbedAdapter,
  createInputEmbedProps: createFlexLayoutInput,
});
