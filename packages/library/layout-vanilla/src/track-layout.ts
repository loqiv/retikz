import { LAYOUT_NAMESPACE, LayoutType, createTrackLayout, trackLayoutProvider } from '@retikz/layout';
import { embed } from '@retikz/vanilla';
import type { InputEmbed, InputEmbedAdapter } from '@retikz/vanilla';

import type { TrackLayoutOptions } from './normalize';
import { lowerTrackLayout } from './normalize';

/** 多槽轨道流布局嵌入项在场景归一化中使用的稳定类型标识 */
const trackLayoutEmbedKind = `${LAYOUT_NAMESPACE}.${LayoutType.Track}`;

/**
 * 多槽轨道流布局的 Vanilla 嵌入适配器
 * @description 在场景归一化阶段将 `TrackLayoutOptions` 中的多槽条目转换为 Core IR，生成轨道流复合节点，
 * 同时注册 `trackLayoutProvider`、汇总槽位子级依赖并转发 `guides` 与多槽运行时输入绑定
 */
export const trackLayoutInputEmbedAdapter: InputEmbedAdapter<TrackLayoutOptions> = {
  kind: trackLayoutEmbedKind,
  lower: (props, context) => {
    const { children, guides, ...input } = props;
    return lowerTrackLayout(context, {
      children,
      guides,
      provider: trackLayoutProvider,
      createNode: items => createTrackLayout({ ...input, children: items }),
    });
  },
};

/**
 * 创建多槽轨道流布局容器的 Vanilla 嵌入输入
 * @param options 容器箱体、排布方向、折列、轨道作用域、槽轨道定义、间距、对齐、辅助参考线及多槽条目配置
 * @param authoring 可选的自定义来源元数据，会在场景归一化时原样保留供上层消费，不进入持久化 IR
 * @returns 可直接加入场景或父级布局的 `InputEmbed` 对象
 */
export const trackLayout = (options: TrackLayoutOptions, authoring?: unknown): InputEmbed<TrackLayoutOptions> =>
  embed({
    adapter: trackLayoutInputEmbedAdapter,
    props: options,
    ...(authoring === undefined ? {} : { authoring }),
  });
