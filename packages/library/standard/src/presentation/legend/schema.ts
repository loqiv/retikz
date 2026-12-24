import { ChildSchema, CompositeBaseSchema, ScopePropertiesSchema } from '@retikz/core';
import type { IRScopeProperties } from '@retikz/core';
import { NonBlankStringSchema, NormalizedFractionSchema } from '@retikz/foundation';
import { LayoutAlignment, LayoutContainerBoxSchema, LayoutGapSchema, LayoutRowColumnGapSchema } from '@retikz/layout';
import { array, discriminatedUnion, enum as zodEnum, literal, strictObject, string, union } from 'zod';
import type { RefinementCtx, input as ZodInput } from 'zod';

import { STANDARD_NAMESPACE } from '../../_shared';
import { StandardPresentationType } from '../_shared/constants';
import { LegendContentKind, LegendDirection, LegendSampleAlignment, LegendWrap } from './constants';

/** 校验离散条目或连续刻度中显式提供的 `key` 在当前图例内不存在重复 */
const refineLegendKeys = (
  entries: ReadonlyArray<{ key?: string }>,
  pathPrefix: 'items' | 'ticks',
  context: RefinementCtx,
): void => {
  const seenKeys = new Set<string>();

  entries.forEach((entry, index) => {
    if (entry.key === undefined) return;
    if (seenKeys.has(entry.key)) {
      context.addIssue({
        code: 'custom',
        path: ['content', pathPrefix, index, 'key'],
        message: `Duplicate Legend key '${entry.key}'.`,
      });
    }

    seenKeys.add(entry.key);
  });
};

/** 图例标题与标签内容校验 schema，支持纯文本简写或任意可序列化核心子元素 */
const LegendTextOrChildSchema = union([string(), ChildSchema]).describe(
  'Plain text shorthand or JSON-safe Core child.',
);

/** 离散图例项校验 schema，包含可选稳定标识、视觉样本与可选说明标签 */
const LegendItemSchema = strictObject({
  /** 图例项在当前图例容器内的可选非空唯一标识；省略时在解析阶段自动生成容器内唯一键 */
  key: NonBlankStringSchema.optional().describe(
    'Optional container-local stable identity for this discrete legend item.',
  ),
  /** 用于直观展示该条目样式的可序列化核心子元素 */
  sample: ChildSchema.describe('JSON-safe Core child that visually demonstrates the item.'),
  /** 紧随样本显示的可选纯文本或说明标签子元素 */
  label: LegendTextOrChildSchema.optional().describe(
    'Optional plain text or JSON-safe Core child explaining the sample.',
  ),
}).describe('Canonical discrete item in a Standard Legend.');

/** 离散图例内容校验 schema，定义条目排列方向、折行策略、间距、对齐方式与条目列表 */
export const LegendItemsContentSchema = strictObject({
  /** 内容形态判别字段，固定为离散条目形态 */
  kind: literal(LegendContentKind.Items).describe('Discriminator for a list of discrete sample-label items.'),
  /**
   * 离散图例项沿主轴排列的物理方向
   * @default LegendDirection.Vertical
   */
  direction: zodEnum(LegendDirection)
    .default(LegendDirection.Vertical)
    .describe('Physical main-axis direction used to place items in authored order.'),
  /**
   * 主轴空间受限时是否折分出新的行或列
   * @default LegendWrap.NoWrap
   */
  wrap: zodEnum(LegendWrap)
    .default(LegendWrap.NoWrap)
    .describe('Whether constrained items form additional rows or columns.'),
  /**
   * 相邻行与相邻列之间的间距，传入单个数值时同时作用于行距与列距
   * @default 8
   */
  gap: LayoutRowColumnGapSchema.default(8).describe(
    'Physical gaps between adjacent rows and columns; a number applies uniformly to both axes.',
  ),
  /**
   * 单个图例项中视觉样本与说明标签之间的水平间距
   * @default 8
   */
  sampleGap: LayoutGapSchema.default(8).describe('Horizontal gap between an item sample and its label.'),
  /**
   * 单个图例项中视觉样本与说明标签沿纵轴的对齐方式
   * @default LegendSampleAlignment.Center
   */
  sampleAlign: zodEnum(LegendSampleAlignment)
    .default(LegendSampleAlignment.Center)
    .describe('Physical y-axis alignment between each item sample and label.'),
  /** 按声明顺序排列的离散图例项列表，显式提供的 `key` 在当前图例内必须唯一 */
  items: array(LegendItemSchema).describe('Discrete legend items in stable authored order.'),
}).describe('Canonical discrete-items content for a Standard Legend.');

/** 连续图例刻度校验 schema，定义可选刻度标识、沿样本主轴的归一化位置与可选标签 */
const LegendTickSchema = strictObject({
  /** 刻度在当前图例容器内的可选非空唯一标识；省略时在解析阶段自动生成容器内唯一键 */
  key: NonBlankStringSchema.optional().describe(
    'Optional container-local stable identity for this continuous legend tick.',
  ),
  /** 刻度沿连续样本主轴的归一化位置，范围在 `0` 到 `1` 之间 */
  offset: NormalizedFractionSchema.describe('Normalized authored position along the sample main axis.'),
  /** 标注该刻度含义的可选纯文本或说明子元素 */
  label: LegendTextOrChildSchema.optional().describe(
    'Optional plain text or JSON-safe Core child explaining the tick position.',
  ),
}).describe('Canonical normalized tick in a continuous Standard Legend.');

/** 连续图例内容校验 schema，定义单个连续色带样本、主轴方向、标签间距与归一化刻度列表 */
export const LegendRampContentSchema = strictObject({
  /** 内容形态判别字段，固定为连续色带形态 */
  kind: literal(LegendContentKind.Ramp).describe('Discriminator for one continuous sample with normalized ticks.'),
  /**
   * 解析刻度归一化位置所沿用的物理主轴方向
   * @default LegendDirection.Vertical
   */
  direction: zodEnum(LegendDirection)
    .default(LegendDirection.Vertical)
    .describe('Physical axis along which normalized tick offsets are resolved.'),
  /** 呈现连续渐变或标尺样式的视觉样本子元素 */
  sample: ChildSchema.describe('JSON-safe Core child that displays the continuous visual sample.'),
  /**
   * 连续样本边缘到刻度标签区域之间的间距
   * @default 8
   */
  sampleGap: LayoutGapSchema.default(8).describe('Physical gap from the sample to the optional tick-label region.'),
  /** 按归一化位置非递减顺序排列的刻度列表，显式提供的 `key` 在当前图例内必须唯一 */
  ticks: array(LegendTickSchema).describe('Normalized ticks in stable non-decreasing authored order.'),
}).describe('Canonical continuous-ramp content for a Standard Legend.');

/**
 * 标准图例复合节点校验 schema
 * @description 在基础字段校验之外，额外检查离散条目或连续刻度的 `key` 唯一性，并要求连续图例刻度的 `offset` 按声明顺序非递减
 */
export const LegendSchema = CompositeBaseSchema.extend({
  /** 复合节点命名空间，固定为标准库命名空间 */
  namespace: literal(STANDARD_NAMESPACE).describe('Composite namespace for Standard drawing capabilities.'),
  /** 复合节点类型标识，固定为 `'legend'` */
  type: literal(StandardPresentationType.Legend).describe('Composite type for an already-resolved visual legend.'),
  ...ScopePropertiesSchema.shape,
  /** 显示在图例正文上方的可选纯文本或标题子元素 */
  title: LegendTextOrChildSchema.optional().describe(
    'Optional plain text or JSON-safe Core child displayed above the legend body.',
  ),
  /**
   * 标题与正文之间的垂直间距，仅在标题存在且正文非空时生效
   * @default 8
   */
  titleGap: LayoutGapSchema.default(8).describe(
    'Vertical gap used only when both the title and a non-empty body are present.',
  ),
  /**
   * 标题与正文两个结构块在图例内容区域内的水平对齐方式
   * @default LayoutAlignment.Start
   */
  contentAlign: zodEnum([LayoutAlignment.Start, LayoutAlignment.Center, LayoutAlignment.End])
    .default(LayoutAlignment.Start)
    .describe('Physical x-axis alignment of title and body structural blocks within the Legend content box.'),
  ...LayoutContainerBoxSchema.shape,
  /** 离散条目列表或连续色带刻度形式的图例正文内容 */
  content: discriminatedUnion('kind', [LegendItemsContentSchema, LegendRampContentSchema]).describe(
    'Already-resolved discrete or continuous legend presentation.',
  ),
})
  .superRefine((legend, context) => {
    if (legend.content.kind === LegendContentKind.Items) {
      refineLegendKeys(legend.content.items, 'items', context);
      return;
    }

    refineLegendKeys(legend.content.ticks, 'ticks', context);
    legend.content.ticks.forEach((tick, index) => {
      const previous = legend.content.kind === LegendContentKind.Ramp ? legend.content.ticks[index - 1] : undefined;
      if (previous !== undefined && tick.offset < previous.offset) {
        context.addIssue({
          code: 'custom',
          path: ['content', 'ticks', index, 'offset'],
          message: 'Legend tick offsets must be in non-decreasing authored order.',
        });
      }
    });
  })
  .describe(
    'Use content.direction for item or ramp orientation. Set contentAlign only for explicit overall alignment. Keep requested wrapping and drawing positions; sample text is not an id.',
  );

/** 离散图例项的可序列化 IR 类型 */
export type IRLegendItem = ZodInput<typeof LegendItemSchema>;

/** 离散图例内容的可序列化 IR 输入类型，允许省略带有默认值的布局选项 */
export type IRLegendItemsContent = ZodInput<typeof LegendItemsContentSchema>;

/** 连续图例刻度的可序列化 IR 类型 */
export type IRLegendTick = ZodInput<typeof LegendTickSchema>;

/** 连续图例内容的可序列化 IR 输入类型，允许省略带有默认值的方向与间距选项 */
export type IRLegendRampContent = ZodInput<typeof LegendRampContentSchema>;

/** 标准图例复合节点的可序列化 IR 类型 */
export type IRLegend = Omit<ZodInput<typeof LegendSchema>, keyof IRScopeProperties> & IRScopeProperties;
