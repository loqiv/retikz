import type { CanonicalSpacingScale } from '@retikz/core';
import type { WithRequiredProperties } from '@retikz/foundation';
import { resolveUniqueId } from '@retikz/foundation';
import { resolveLayoutContainerBox } from '@retikz/layout';
import type { CanonicalLayoutContainerBox } from '@retikz/layout';

import { LegendContentKind } from './constants';
import { LegendItemsContentSchema, LegendRampContentSchema, LegendSchema } from './schema';
import type { IRLegend, IRLegendItem, IRLegendItemsContent, IRLegendRampContent, IRLegendTick } from './schema';

const DEFAULT_TITLE_GAP = LegendSchema.shape.titleGap.parse(undefined);
const DEFAULT_CONTENT_ALIGN = LegendSchema.shape.contentAlign.parse(undefined);
const DEFAULT_ITEMS_DIRECTION = LegendItemsContentSchema.shape.direction.parse(undefined);
const DEFAULT_ITEMS_WRAP = LegendItemsContentSchema.shape.wrap.parse(undefined);
const DEFAULT_ITEMS_GAP = LegendItemsContentSchema.shape.gap.parse(undefined);
const DEFAULT_ITEMS_SAMPLE_GAP = LegendItemsContentSchema.shape.sampleGap.parse(undefined);
const DEFAULT_ITEMS_SAMPLE_ALIGN = LegendItemsContentSchema.shape.sampleAlign.parse(undefined);
const DEFAULT_RAMP_DIRECTION = LegendRampContentSchema.shape.direction.parse(undefined);
const DEFAULT_RAMP_SAMPLE_GAP = LegendRampContentSchema.shape.sampleGap.parse(undefined);

/** 为缺失 `key` 的图例条目或刻度按顺序补齐容器内唯一有效键（默认 `<prefix>:<索引>`，冲突时避让已有键） */
const resolveLegendKeys = <TEntry extends { key?: string }>(
  entries: ReadonlyArray<TEntry>,
  prefix: 'item' | 'tick',
): Array<WithRequiredProperties<TEntry, 'key'>> => {
  const usedKeys = new Set(entries.flatMap(entry => (entry.key === undefined ? [] : [entry.key])));

  return entries.map((entry, index) => {
    if (entry.key !== undefined) return entry as WithRequiredProperties<TEntry, 'key'>;

    const key = resolveUniqueId(`${prefix}:${index}`, usedKeys);
    usedKeys.add(key);

    return { ...entry, key };
  });
};

/** 已补齐所有默认值并展开行列间距与有效键的离散图例内容配置 */
type CanonicalLegendItemsContent = Required<Omit<IRLegendItemsContent, 'gap' | 'items'>> & {
  /** 已展开为独立行距与列距的图例项间距 */
  gap: Exclude<NonNullable<IRLegendItemsContent['gap']>, number>;
  /** 已补齐容器内唯一有效键的离散图例项列表 */
  items: Array<WithRequiredProperties<IRLegendItem, 'key'>>;
};

/** 已补齐排列方向、样本间距与有效键的连续图例内容配置 */
export type CanonicalLegendRampContent = Required<Omit<IRLegendRampContent, 'ticks'>> & {
  /** 已补齐容器内唯一有效键的连续图例刻度列表 */
  ticks: Array<WithRequiredProperties<IRLegendTick, 'key'>>;
};

/** 已解析容器盒模型及所有布局默认值的图例配置 */
export type CanonicalLegend = Omit<IRLegend, keyof CanonicalLayoutContainerBox | 'content'> &
  CanonicalLayoutContainerBox &
  Required<Pick<IRLegend, 'titleGap' | 'contentAlign'>> & {
    /** 已补齐默认值的离散图例或连续图例内容 */
    content: CanonicalLegendItemsContent | CanonicalLegendRampContent;
  };

/** 补齐图例默认布局属性、缺省条目/刻度有效键，并将内边距与离散图例单数值 `gap` 展开为标准结构 */
export const resolveLegend = (source: IRLegend, spacing?: CanonicalSpacingScale): CanonicalLegend => {
  const content = source.content;
  return {
    ...source,
    ...resolveLayoutContainerBox(source, spacing),
    titleGap: source.titleGap ?? DEFAULT_TITLE_GAP,
    contentAlign: source.contentAlign ?? DEFAULT_CONTENT_ALIGN,
    content:
      content.kind === LegendContentKind.Items
        ? {
            ...content,
            direction: content.direction ?? DEFAULT_ITEMS_DIRECTION,
            wrap: content.wrap ?? DEFAULT_ITEMS_WRAP,
            sampleGap: content.sampleGap ?? DEFAULT_ITEMS_SAMPLE_GAP,
            sampleAlign: content.sampleAlign ?? DEFAULT_ITEMS_SAMPLE_ALIGN,
            gap: (() => {
              const gap = content.gap ?? DEFAULT_ITEMS_GAP;
              return typeof gap === 'number' ? { row: gap, column: gap } : gap;
            })(),
            items: resolveLegendKeys(content.items, 'item'),
          }
        : {
            ...content,
            direction: content.direction ?? DEFAULT_RAMP_DIRECTION,
            sampleGap: content.sampleGap ?? DEFAULT_RAMP_SAMPLE_GAP,
            ticks: resolveLegendKeys(content.ticks, 'tick'),
          },
  };
};
