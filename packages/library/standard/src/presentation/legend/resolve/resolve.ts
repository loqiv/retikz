import { resolveLayoutContainerBox } from '@retikz/layout';

import { LegendContentKind } from '../constants';
import { LegendItemsContentSchema, LegendRampContentSchema, LegendSchema } from '../schema';
import type { IRLegend } from '../schema';
import type { CanonicalLegend } from './types';

const DEFAULT_TITLE_GAP = LegendSchema.shape.titleGap.parse(undefined);
const DEFAULT_CONTENT_ALIGN = LegendSchema.shape.contentAlign.parse(undefined);
const DEFAULT_ITEMS_DIRECTION = LegendItemsContentSchema.shape.direction.parse(undefined);
const DEFAULT_ITEMS_WRAP = LegendItemsContentSchema.shape.wrap.parse(undefined);
const DEFAULT_ITEMS_GAP = LegendItemsContentSchema.shape.gap.parse(undefined);
const DEFAULT_ITEMS_SAMPLE_GAP = LegendItemsContentSchema.shape.sampleGap.parse(undefined);
const DEFAULT_ITEMS_SAMPLE_ALIGN = LegendItemsContentSchema.shape.sampleAlign.parse(undefined);
const DEFAULT_RAMP_DIRECTION = LegendRampContentSchema.shape.direction.parse(undefined);
const DEFAULT_RAMP_SAMPLE_GAP = LegendRampContentSchema.shape.sampleGap.parse(undefined);

/** 补齐图例默认布局属性并将内边距与离散图例单数值 `gap` 展开为标准结构 */
export const resolveLegend = (source: IRLegend): CanonicalLegend => {
  const content = source.content;
  return {
    ...source,
    ...resolveLayoutContainerBox(source),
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
          }
        : {
            ...content,
            direction: content.direction ?? DEFAULT_RAMP_DIRECTION,
            sampleGap: content.sampleGap ?? DEFAULT_RAMP_SAMPLE_GAP,
          },
  };
};
