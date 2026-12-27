import type { InputOverlayLayoutItem, OverlayLayoutOptions } from '@retikz/layout-vanilla';
import { overlayLayoutInputEmbedAdapter } from '@retikz/layout-vanilla';
import type { ReactEmbeddableComponent, ReactInputEmbedContext, ReactItemKeyProps } from '@retikz/react';
import { mapReactItemKey } from '@retikz/react';
import type { ReactNode } from 'react';

import { LayoutDisplayName, collectSingleChildLayoutItems } from '../_shared';
import { OverlayLayoutItem } from './OverlayLayoutItem';

/** `OverlayLayout` 的组件属性，继承 `OverlayLayoutOptions` 的容器尺寸、默认对齐与辅助参考线配置 */
export type OverlayLayoutProps = Omit<OverlayLayoutOptions, 'children' | 'key'> &
  ReactItemKeyProps &
  Readonly<{
    /** 可选的自定义来源元数据，由 React 收集器透传并在场景归一化时原样保留，不进入持久化 IR */
    authoring?: unknown;
    /**
     * 叠放布局的直属子元素，每项必须为 `OverlayLayoutItem`（支持数组与 `Fragment`，自动忽略空值和布尔值）
     * @default []
     */
    children?: ReactNode;
  }>;

/** 剥离 `authoring` 并将 `OverlayLayout` 的 React 属性与子元素收集为 `OverlayLayoutOptions` */
const createOverlayLayoutInput = (props: Readonly<Record<string, unknown>>, context: ReactInputEmbedContext) => {
  const { authoring: _authoring, children, ...input } = mapReactItemKey(props as OverlayLayoutProps);
  void _authoring;
  const collected = collectSingleChildLayoutItems(children, OverlayLayoutItem, context.id, (itemProps, child) => {
    const mapped = mapReactItemKey(itemProps);
    if (mapped.placement?.kind === 'positioned') {
      const { children: _children, ir: _ir, ...rest } = mapped;
      void _children;
      void _ir;
      return { ...rest, child } satisfies InputOverlayLayoutItem;
    }

    const { children: _children, ir: _ir, ...rest } = mapped;
    void _children;
    void _ir;
    return { ...rest, child } satisfies InputOverlayLayoutItem;
  });

  return { ...input, children: collected } satisfies OverlayLayoutOptions;
};

/**
 * 声明叠放布局容器的 React 组件，在同一内容区域内按对齐或局部坐标叠加排布多个子项
 * @description 可直接放入 `@retikz/react` 的 `<Layout>` 或其他布局子项中；直属子元素须使用 `OverlayLayoutItem` 包裹
 */
export const OverlayLayout: ReactEmbeddableComponent<OverlayLayoutProps> = Object.assign(() => null, {
  displayName: LayoutDisplayName.OverlayLayout,
  isTier2Embeddable: true as const,
  inputEmbedAdapter: overlayLayoutInputEmbedAdapter,
  createInputEmbedProps: createOverlayLayoutInput,
});
