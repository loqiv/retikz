import type { IRFlexLayoutItem, InputFlexLayoutConfig, InputLayoutGuides } from '@retikz/layout';
import { LAYOUT_NAMESPACE, LayoutItemKind, LayoutType, createFlexLayout, flexLayoutProvider } from '@retikz/layout';
import { embed } from '@retikz/vanilla';
import type { InputEmbed, InputEmbedAdapter } from '@retikz/vanilla';

import type { InputLayoutItem } from './_adapter';
import { createLayoutInputEmbedAdapter } from './_adapter';

/** 弹性布局嵌入项在场景归一化中使用的稳定类型标识 */
const flexLayoutEmbedKind = `${LAYOUT_NAMESPACE}.${LayoutType.Flex}`;

/** 传给 `flexLayout` 的弹性布局子项配置，省略固定的 `kind` 字段，保留 `IRFlexLayoutItem` 的伸缩与对齐字段，并将 `child` 放宽为任意 Vanilla 子图形输入 */
export type InputFlexLayoutItem = InputLayoutItem<IRFlexLayoutItem>;

/** 传给 `flexLayout` 的弹性布局容器配置，继承 `@retikz/layout` 的容器箱体、主轴方向、换行、间距与对齐选项，并支持辅助参考线与 Vanilla 子项输入 */
export type FlexLayoutOptions = Omit<InputFlexLayoutConfig, 'children'> & {
  /** 布局辅助参考线绘制配置；可直接传入绘制函数，或指定作用范围（默认仅作用于当前容器，设为 `'subtree'` 时同时覆盖后代布局） */
  guides?: InputLayoutGuides;
  /**
   * 按声明顺序排列的弹性布局直属子项列表
   * @default []
   */
  children?: ReadonlyArray<InputFlexLayoutItem>;
};

/**
 * 弹性布局的 Vanilla 嵌入适配器
 * @description 在场景归一化阶段将 `FlexLayoutOptions` 中的直属子项转换为 Core IR，生成弹性布局复合节点，
 * 同时注册 `flexLayoutProvider`、汇总子级依赖并转发 `guides` 等运行时输入
 */
export const flexLayoutInputEmbedAdapter: InputEmbedAdapter<FlexLayoutOptions> = createLayoutInputEmbedAdapter<
  FlexLayoutOptions,
  InputFlexLayoutItem,
  IRFlexLayoutItem
>({
  kind: flexLayoutEmbedKind,
  provider: flexLayoutProvider,
  createItem: (entry, child) => ({ ...entry, kind: LayoutItemKind.Flex, child }),
  createNode: (input, items) => createFlexLayout({ ...input, children: items }),
});

/**
 * 创建弹性布局容器的 Vanilla 嵌入输入
 * @param options 容器箱体、主轴方向、换行、间距、对齐、辅助参考线及直属子项配置
 * @param authoring 可选的自定义来源元数据，会在场景归一化时原样保留供上层消费，不进入持久化 IR
 * @returns 可直接加入场景或父级布局的 `InputEmbed` 对象
 */
export const flexLayout = (options: FlexLayoutOptions, authoring?: unknown): InputEmbed<FlexLayoutOptions> =>
  embed({
    adapter: flexLayoutInputEmbedAdapter,
    props: options,
    ...(authoring === undefined ? {} : { authoring }),
  });
