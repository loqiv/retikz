import type {
  IRTrackLayoutItem,
  IRTrackLayoutSlot,
  InputLayoutGuides,
  InputTrackLayoutConfig,
  LayoutAlignment,
} from '@retikz/layout';
import {
  LAYOUT_NAMESPACE,
  LayoutItemKind,
  LayoutType,
  RetikzLayoutError,
  RetikzLayoutErrorCode,
  createTrackLayout,
  trackLayoutProvider,
} from '@retikz/layout';
import { embed } from '@retikz/vanilla';
import type { InputChild, InputEmbed, InputEmbedAdapter } from '@retikz/vanilla';

import { createEmptyLayoutContribution, createLayoutContributionCollector, requireNormalizeChildren } from './_adapter';

/** 多槽轨道布局嵌入项在场景归一化中使用的稳定类型标识 */
const trackLayoutEmbedKind = `${LAYOUT_NAMESPACE}.${LayoutType.Track}`;

/** 传给 `trackLayout` 的单个槽位输入，支持直接 Vanilla 子图形、`null` 空槽或带水平对齐覆写的包装对象 */
export type InputTrackLayoutSlot =
  | InputChild
  | null
  | Readonly<{
      /** 放入当前槽位的单个 Vanilla 子图形输入；为 `null` 时表示显式空槽占位 */
      child: InputChild | null;
      /** 可选的单槽水平对齐覆写 */
      justify?: LayoutAlignment;
    }>;

/** 传给 `trackLayout` 的多槽轨道条目配置，省略固定的 `kind` 字段，保留 `IRTrackLayoutItem` 的标识、外边距与对齐字段，并将槽位放宽为 Vanilla 子图形输入 */
export type InputTrackLayoutItem = Omit<IRTrackLayoutItem, 'kind' | 'slots'> & {
  /** 按从左到右排列的槽位输入列表 */
  slots: ReadonlyArray<InputTrackLayoutSlot>;
};

/** 传给 `trackLayout` 的多槽轨道布局容器配置，继承 `@retikz/layout` 的方向、折列、轨道作用域、轨道定义与间距对齐选项，并支持辅助参考线与 Vanilla 条目输入 */
export type TrackLayoutOptions = Omit<InputTrackLayoutConfig, 'children'> & {
  /** 布局辅助参考线绘制配置；可直接传入绘制函数，或指定作用范围（默认仅作用于当前容器，设为 `'subtree'` 时同时覆盖后代布局） */
  guides?: InputLayoutGuides;
  /**
   * 按声明顺序排列的轨道布局直属条目列表
   * @default []
   */
  children?: ReadonlyArray<InputTrackLayoutItem>;
};

/** 判断多槽输入项是否为带 `child` 字段的槽位包装对象 */
const isWrappedTrackSlot = (
  slot: InputTrackLayoutSlot,
): slot is Readonly<{ child: InputChild | null; justify?: LayoutAlignment }> =>
  typeof slot === 'object' && slot !== null && 'child' in slot && !('type' in slot) && !('adapter' in slot);

/**
 * 多槽轨道布局的 Vanilla 嵌入适配器
 * @description 在场景归一化阶段将 `TrackLayoutOptions` 中的多槽条目转换为 Core IR，生成轨道复合节点，
 * 同时注册 `trackLayoutProvider`、汇总槽位子级依赖并转发 `guides` 与多槽运行时输入绑定
 */
export const trackLayoutInputEmbedAdapter: InputEmbedAdapter<TrackLayoutOptions> = {
  kind: trackLayoutEmbedKind,
  lower: (props, context) => {
    const normalizeChildren = requireNormalizeChildren(context, 'normalizeTrackLayoutItems');
    const { children, guides, ...input } = props;
    const inputs = children ?? [];
    if (inputs.length === 0) {
      return createEmptyLayoutContribution(createTrackLayout({ ...input, children: [] }), trackLayoutProvider, guides);
    }

    const collector = createLayoutContributionCollector(trackLayoutProvider, guides);
    const items: Array<IRTrackLayoutItem> = [];

    for (let itemIndex = 0; itemIndex < inputs.length; itemIndex++) {
      const entry = inputs[itemIndex];
      const slots: Array<IRTrackLayoutSlot> = [];

      for (let slotIndex = 0; slotIndex < entry.slots.length; slotIndex++) {
        const slot = entry.slots[slotIndex];
        if (slot === null) {
          slots.push(null);
          continue;
        }

        const wrapped = isWrappedTrackSlot(slot);
        const rawChild = wrapped ? slot.child : slot;
        const justify = wrapped ? slot.justify : undefined;
        if (rawChild === null) {
          slots.push(justify === undefined ? null : { child: null, justify });
          continue;
        }

        const normalized = normalizeChildren([rawChild]);
        if (normalized.children.length !== 1) {
          throw new RetikzLayoutError({
            code: RetikzLayoutErrorCode.AuthoringInvalid,
            message: 'TrackLayout slot must normalize to exactly one Core child',
            details: { childCount: normalized.children.length, itemIndex, slotIndex },
          });
        }

        const prefix = wrapped
          ? (['children', itemIndex, 'slots', slotIndex, 'child'] as const)
          : (['children', itemIndex, 'slots', slotIndex] as const);
        collector.appendNormalized(normalized, prefix);

        slots.push(
          wrapped
            ? { child: normalized.children[0], ...(justify === undefined ? {} : { justify }) }
            : normalized.children[0],
        );
      }

      items.push({ ...entry, kind: LayoutItemKind.Track, slots });
    }

    return collector.finish(createTrackLayout({ ...input, children: items }));
  },
};

/**
 * 创建多槽轨道布局容器的 Vanilla 嵌入输入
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
