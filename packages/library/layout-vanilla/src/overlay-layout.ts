import type { IROverlayLayoutItem, InputLayoutGuides, InputOverlayLayoutConfig } from '@retikz/layout';
import {
  LAYOUT_NAMESPACE,
  LayoutItemKind,
  LayoutType,
  createOverlayLayout,
  overlayLayoutProvider,
} from '@retikz/layout';
import { embed } from '@retikz/vanilla';
import type { InputEmbed, InputEmbedAdapter } from '@retikz/vanilla';

import type { InputLayoutItem } from './_adapter';
import { createLayoutInputEmbedAdapter } from './_adapter';

/** 叠放布局嵌入项在场景归一化中使用的稳定类型标识 */
const overlayLayoutEmbedKind = `${LAYOUT_NAMESPACE}.${LayoutType.Overlay}`;

/** 传给 `overlayLayout` 的叠放布局子项配置，省略固定的 `kind` 字段，保留 `IROverlayLayoutItem` 的定位、偏移与层级字段，并将 `child` 放宽为任意 Vanilla 子图形输入 */
export type InputOverlayLayoutItem = InputLayoutItem<IROverlayLayoutItem>;

/** 传给 `overlayLayout` 的叠放布局容器配置，继承 `@retikz/layout` 的容器箱体与默认对齐选项，并支持辅助参考线与 Vanilla 子项输入 */
export type OverlayLayoutOptions = Omit<InputOverlayLayoutConfig, 'children'> & {
  /** 布局辅助参考线绘制配置；可直接传入绘制函数，或指定作用范围（默认仅作用于当前容器，设为 `'subtree'` 时同时覆盖后代布局） */
  guides?: InputLayoutGuides;
  /**
   * 按声明顺序排列的叠放布局直属子项列表
   * @default []
   */
  children?: ReadonlyArray<InputOverlayLayoutItem>;
};

/**
 * 叠放布局的 Vanilla 嵌入适配器
 * @description 在场景归一化阶段将 `OverlayLayoutOptions` 中的直属子项转换为 Core IR，生成叠放布局复合节点，
 * 同时注册 `overlayLayoutProvider`、汇总子级依赖并转发 `guides` 等运行时输入
 */
export const overlayLayoutInputEmbedAdapter: InputEmbedAdapter<OverlayLayoutOptions> = createLayoutInputEmbedAdapter<
  OverlayLayoutOptions,
  InputOverlayLayoutItem,
  IROverlayLayoutItem
>({
  kind: overlayLayoutEmbedKind,
  provider: overlayLayoutProvider,
  createItem: (entry, child) => ({ ...entry, kind: LayoutItemKind.Overlay, child }),
  createNode: (input, items) => createOverlayLayout({ ...input, children: items }),
});

/**
 * 创建叠放布局容器的 Vanilla 嵌入输入
 * @param options 容器箱体、默认对齐、辅助参考线及直属子项配置
 * @param authoring 可选的自定义来源元数据，会在场景归一化时原样保留供上层消费，不进入持久化 IR
 * @returns 可直接加入场景或父级布局的 `InputEmbed` 对象
 */
export const overlayLayout = (options: OverlayLayoutOptions, authoring?: unknown): InputEmbed<OverlayLayoutOptions> =>
  embed({
    adapter: overlayLayoutInputEmbedAdapter,
    props: options,
    ...(authoring === undefined ? {} : { authoring }),
  });
