import { BuiltinLayoutAlignmentGuideName, LayoutAlignmentGuideDimension } from '@retikz/core';
import type { BoundsRect } from '@retikz/math';

import type { LayoutAlignment, LayoutAlignmentWithBaseline } from '../_layout';
import {
  alignAllocationInSlot,
  compensatedLayoutSum,
  contentRectOf,
  positionedLayoutSlotOf,
  calculateLayoutSelfAxisOffset,
  structuralGuideOffsetOf,
} from '../_layout';
import type { SelectedItem } from '../_layout/layout-session';
import type { CanonicalOverlayLayoutItem } from './resolve';
import { LayoutSizeParticipation, OverlayPlacementKind } from './schema';

/** 叠放尺寸轮廓计算所需的公共子项配置字段 */
type OverlayProfileBase = Pick<CanonicalOverlayLayoutItem, 'placement' | 'margin' | 'offset' | 'sizeParticipation'>;

/** 计算叠放容器水平内容宽度所需的子项输入 */
export type OverlayWidthProfileItem = OverlayProfileBase & {
  /** 子项在当前模式下的水平槽位宽度测量结果 */
  slotWidth: number;
};

/** 计算叠放容器垂直内容高度与基线度量所需的子项输入 */
export type OverlayHeightProfileItem =
  | (OverlayProfileBase & {
      /** 参与首基线或末基线对齐的垂直对齐方式 */
      alignment: BuiltinLayoutAlignmentGuideName;
      /** 基线对齐所需的完整子项布局测量结果 */
      yResult: SelectedItem;
    })
  | (OverlayProfileBase & {
      /** 不含基线的垂直对齐方式 */
      alignment: LayoutAlignment;
      /** 子项在当前模式下的垂直槽位高度 */
      slotHeight: number;
    });

/** 计算单个叠放子项槽位矩形与最终平移量所需的输入 */
type InputOverlayItemPlacement = Pick<CanonicalOverlayLayoutItem, 'placement' | 'margin' | 'offset'> & {
  /** 容器中可用于放置子项的内容区域矩形 */
  content: BoundsRect;
  /** 子项在水平槽位内生效的对齐方式 */
  justify: LayoutAlignment;
  /** 子项在垂直槽位内生效的对齐方式 */
  align: LayoutAlignmentWithBaseline;
  /** 用于定位真实分配边界的子项测量结果 */
  result: SelectedItem;
};

/** 汇总参与同一基线对齐的对齐模式子项的最大上伸量与下伸量，无匹配参与者时返回 `undefined` */
const baselineMetricOf = (
  items: ReadonlyArray<OverlayHeightProfileItem>,
  name: BuiltinLayoutAlignmentGuideName,
): { ascent: number; descent: number } | undefined => {
  let ascent = 0;
  let descent = 0;
  let hasParticipant = false;

  for (const item of items) {
    if (item.placement.kind !== OverlayPlacementKind.Aligned || item.alignment !== name) continue;
    const guide = structuralGuideOffsetOf(item.yResult, LayoutAlignmentGuideDimension.Y, name);
    ascent = Math.max(ascent, item.margin.top + guide.offset);
    descent = Math.max(descent, item.yResult.slotSize.height - guide.offset + item.margin.bottom);
    hasParticipant = true;
  }

  return hasParticipant ? { ascent, descent } : undefined;
};

/** 计算叠放容器的非负水平内容宽度贡献，仅统计 `sizeParticipation` 为 `include` 的子项 */
export const calculateOverlayWidth = (items: ReadonlyArray<OverlayWidthProfileItem>): number => {
  let width = 0;
  for (const item of items) {
    if (item.sizeParticipation !== LayoutSizeParticipation.Include) continue;
    const slotWidth = item.slotWidth;
    const extent =
      item.placement.kind === OverlayPlacementKind.Aligned
        ? compensatedLayoutSum([item.margin.left, slotWidth, item.margin.right])
        : item.placement.at.x +
          item.offset.x -
          calculateLayoutSelfAxisOffset(item.placement.self, 'x', slotWidth) +
          slotWidth +
          item.margin.right;
    width = Math.max(width, extent, 0);
  }
  return width;
};

/** 计算叠放容器的非负垂直内容高度贡献及可选首末基线度量，仅统计 `sizeParticipation` 为 `include` 的子项 */
export const calculateOverlayHeight = (items: ReadonlyArray<OverlayHeightProfileItem>) => {
  const included = items.filter(item => item.sizeParticipation === LayoutSizeParticipation.Include);
  let height = 0;

  for (const item of included) {
    const slotHeight = 'slotHeight' in item ? item.slotHeight : item.yResult.slotSize.height;
    if (item.placement.kind === OverlayPlacementKind.Aligned) {
      height = Math.max(height, compensatedLayoutSum([item.margin.top, slotHeight, item.margin.bottom]));
      continue;
    }

    const slotY =
      item.placement.at.y + item.offset.y - calculateLayoutSelfAxisOffset(item.placement.self, 'y', slotHeight);
    height = Math.max(height, slotY + slotHeight + item.margin.bottom, 0);
  }

  const firstBaseline = baselineMetricOf(included, BuiltinLayoutAlignmentGuideName.FirstBaseline);
  const lastBaseline = baselineMetricOf(included, BuiltinLayoutAlignmentGuideName.LastBaseline);
  if (firstBaseline !== undefined) height = Math.max(height, firstBaseline.ascent + firstBaseline.descent);
  if (lastBaseline !== undefined) height = Math.max(height, lastBaseline.ascent + lastBaseline.descent);

  return {
    height,
    ...(firstBaseline === undefined ? {} : { firstBaseline }),
    ...(lastBaseline === undefined ? {} : { lastBaseline }),
  };
};

/** 计算单个叠放子项的解析槽位矩形及二维平移量（对齐模式扣除外边距后叠加偏移，坐标模式按目标点与支点定位） */
export const placeOverlayItem = (
  input: InputOverlayItemPlacement,
): { slot: BoundsRect; translation: { x: number; y: number } } => {
  const slot: BoundsRect =
    input.placement.kind === OverlayPlacementKind.Aligned
      ? contentRectOf(input.content, input.margin)
      : positionedLayoutSlotOf({
          content: input.content,
          at: input.placement.at,
          self: input.placement.self,
          offset: input.offset,
          size: input.result.slotSize,
        });
  const base = {
    x: alignAllocationInSlot(slot, input.result.allocationBounds, 'x', input.justify),
    y: alignAllocationInSlot(slot, input.result.allocationBounds, 'y', input.align),
  };

  return {
    slot,
    translation:
      input.placement.kind === OverlayPlacementKind.Aligned
        ? { x: base.x + input.offset.x, y: base.y + input.offset.y }
        : base,
  };
};

/** 按 `zIndex` 升序与作者声明顺序计算叠放子项的稳定绘制顺序，返回 `sourceIndex` 数组 */
export const sortOverlayPaintOrder = (items: ReadonlyArray<{ sourceIndex: number; zIndex: number }>): Array<number> =>
  [...items]
    .sort((first, second) => first.zIndex - second.zIndex || first.sourceIndex - second.sourceIndex)
    .map(item => item.sourceIndex);
