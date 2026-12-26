import type { GridLayoutOptions, InputGridLayoutItem } from '@retikz/layout-vanilla';
import { gridLayoutInputEmbedAdapter } from '@retikz/layout-vanilla';
import type { ReactEmbeddableComponent, ReactInputEmbedContext, ReactItemKeyProps } from '@retikz/react';
import { mapReactItemKey } from '@retikz/react';
import type { ReactNode } from 'react';

import { LayoutDisplayName, collectSingleChildLayoutItems } from '../_shared';
import { GridLayoutItem } from './GridLayoutItem';

/** `GridLayout` 的组件属性，继承 `GridLayoutOptions` 的容器尺寸、行列轨道、自动放置、重叠策略、间距、对齐与辅助参考线配置 */
export type GridLayoutProps = Omit<GridLayoutOptions, 'children' | 'key'> &
  ReactItemKeyProps &
  Readonly<{
    /** 可选的自定义来源元数据，由 React 收集器透传并在场景归一化时原样保留，不进入持久化 IR */
    authoring?: unknown;
    /**
     * 网格布局的直属子元素，每项必须为 `GridLayoutItem`（支持数组与 `Fragment`，自动忽略空值和布尔值）
     * @default []
     */
    children?: ReactNode;
  }>;

/** 剥离 `authoring` 并将 `GridLayout` 的 React 属性与子元素收集为 `GridLayoutOptions` */
const createGridLayoutInput = (props: Readonly<Record<string, unknown>>, context: ReactInputEmbedContext) => {
  const { authoring: _authoring, children, ...input } = mapReactItemKey(props as GridLayoutProps);
  void _authoring;
  const collected = collectSingleChildLayoutItems(children, GridLayoutItem, context.id, (itemProps, child) => {
    const { children: _children, ir: _ir, ...rest } = mapReactItemKey(itemProps);
    void _children;
    void _ir;
    return { ...rest, child } satisfies InputGridLayoutItem;
  });

  return { ...input, children: collected } satisfies GridLayoutOptions;
};

/**
 * 声明二维网格布局容器的 React 组件，按行列轨道排布子项并支持跨行跨列与自动放置
 * @description 可直接放入 `@retikz/react` 的 `<Layout>` 或其他布局子项中；直属子元素须使用 `GridLayoutItem` 包裹
 */
export const GridLayout: ReactEmbeddableComponent<GridLayoutProps> = Object.assign(() => null, {
  displayName: LayoutDisplayName.GridLayout,
  isTier2Embeddable: true as const,
  inputEmbedAdapter: gridLayoutInputEmbedAdapter,
  createInputEmbedProps: createGridLayoutInput,
});
