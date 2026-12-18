import type {
  CompositeChildHandle,
  CompositeLayoutContext,
  CompositeOutputContext,
  LayoutAlignmentGuide,
  LayoutChildHandle,
} from '@retikz/core';
import { BuiltinLayoutAlignmentGuideName, LayoutAlignmentGuideDimension } from '@retikz/core';
import type { BoundsInsets, BoundsRect } from '@retikz/math';

import type { LayoutTrackArtifact } from '../_layout';
import {
  LayoutAlignment,
  LayoutAlignmentWithBaseline,
  alignAllocationInSlot,
  alignedSlotStart,
  calculateOutgoingPlacedGuide,
  calculateSpaceDistribution,
  compensatedLayoutSum,
  exactLayoutProposal,
  outsetLayoutRect,
  selectItem,
  structuralGuideOffsetOf,
  translateLayoutRect,
} from '../_layout';
import type { SelectedItem } from '../_layout/layout-session';
import type { CompiledTrackLayoutLine } from './artifact';
import { createTrackLayoutArtifact } from './artifact';
import type { MeasuredTrackSlot, TrackWidths } from './flow';
import { positionTracks, sumWithGap } from './flow';
import type { CanonicalTrackLayout } from './resolve';
import type { TrackLayoutArtifact } from './schema';
import { TrackLayoutDirection } from './schema';

type Item = TrackLayoutArtifact['items'][number];

type TrackLayoutArtifactSlot = Omit<NonNullable<Item['slots'][number]>, 'visualBounds'> & {
  selected: LayoutChildHandle;
};

type TrackLayoutArtifactItem = Omit<Item, 'slots'> & { slots: Array<TrackLayoutArtifactSlot | null> };

/** 单个非空槽位绑定句柄与初始固有尺寸（固定轨道且无需初测高度时跳过） */
export type TrackBoundSlot = MeasuredTrackSlot &
  Readonly<{
    handle: CompositeChildHandle;
    justify: LayoutAlignment;
  }>;

/** 已完成槽位绑定与固有初测的轨道条目 */
export type TrackBoundItem = Readonly<{
  key: string;
  margin: BoundsInsets;
  alignSelf?: LayoutAlignmentWithBaseline;
  nonNullSlotCount: number;
  slots: ReadonlyArray<TrackBoundSlot | null>;
}>;

/** 单条条目内经宽度约束重测后求得的垂直行高与首末基线目标偏移 */
export type TrackItemRowMetrics = Readonly<{
  /** 条目最终内容行高 */
  height: number;
  /** 条目选择的首行或末行基线相对内容顶边的偏移 */
  baselineTarget?: number;
}>;

type PlaceTrackLayoutInput = Readonly<{
  context: CompositeLayoutContext;
  node: CanonicalTrackLayout;

  content: BoundsRect;
  boundItems: ReadonlyArray<TrackBoundItem>;
  frozenX: TrackWidths;
  remeasuredResults: ReadonlyArray<ReadonlyArray<SelectedItem | null>>;
  rowMetrics: ReadonlyArray<TrackItemRowMetrics>;
  lineHeights: ReadonlyArray<number>;
  naturalContentHeight: number;
}>;

type PlacedReplayEntry = Readonly<{
  sourceIndex: number;
  alignment: LayoutAlignmentWithBaseline;
  result: SelectedItem;
  translation: Readonly<{ x: number; y: number }>;
}>;

/** Track 布局输出阶段生成产物所需的行、槽位与条目几何快照 */
export type TrackLayoutCapture = {
  lines: Array<CompiledTrackLayoutLine>;
  itemTracks: Array<Array<LayoutTrackArtifact>>;
  items: Array<TrackLayoutArtifactItem>;
};

/** Track 放置阶段产出的重放列表、对外对齐线与产物快照 */
export type PlacedTrackLayout = {
  placedForReplay: Array<PlacedReplayEntry>;
  alignmentGuides: Array<LayoutAlignmentGuide> | undefined;
  capture: TrackLayoutCapture;
};

/** 判断对齐方式是否为首行或末行基线对齐 */
export const isBaselineAlignment = (align: LayoutAlignmentWithBaseline): boolean =>
  align === LayoutAlignmentWithBaseline.FirstBaseline || align === LayoutAlignmentWithBaseline.LastBaseline;

/** 读取槽位布局结果中的真实水平基线偏移；缺失真实基线时返回 `undefined` 以统一回退 `start` */
export const realSlotBaselineOffset = (
  result: SelectedItem,
  align: LayoutAlignmentWithBaseline,
): number | undefined => {
  const guideName =
    align === LayoutAlignmentWithBaseline.FirstBaseline
      ? BuiltinLayoutAlignmentGuideName.FirstBaseline
      : BuiltinLayoutAlignmentGuideName.LastBaseline;
  const found = structuralGuideOffsetOf(result, LayoutAlignmentGuideDimension.Y, guideName);
  return found.real ? found.offset : undefined;
};

/**
 * 在容器内容区内完成行/列分布、槽位对齐与最终回放收集，并按需构建只读产物与外发基线
 * @param input 已完成宽度冻结与纵轴重测的布局状态
 * @returns 待回放槽位列表、外发基线参考线与可选编译产物
 */
export const placeTrackLayout = (input: PlaceTrackLayoutInput) => {
  const {
    context,
    node,
    content,
    boundItems,
    frozenX,
    remeasuredResults,
    rowMetrics,
    lineHeights,
    naturalContentHeight,
  } = input;
  const isHorizontal = node.direction === TrackLayoutDirection.Horizontal;
  const trackWidthsByItem = frozenX.trackWidthsByItem;
  const capture = {
    items: Array.from<TrackLayoutArtifactItem>({ length: boundItems.length }),
    itemTracks: Array.from<Array<LayoutTrackArtifact>>({ length: boundItems.length }),
    lines: new Array<CompiledTrackLayoutLine>(),
  };
  const placedForReplay: Array<PlacedReplayEntry> = [];
  let firstItemEnd = 0;
  let lastItemStart = 0;

  const placeItemSlots = (itemIndex: number, itemX: number, itemY: number): BoundsRect => {
    const start = placedForReplay.length;
    const item = boundItems[itemIndex];
    const align = item.alignSelf ?? node.alignItems;
    const metrics = rowMetrics[itemIndex];
    const trackWidths = trackWidthsByItem[itemIndex];
    const itemCapture = {
      slots: Array.from<TrackLayoutArtifactSlot | null>({ length: item.slots.length }).fill(null),
      tracks: new Array<LayoutTrackArtifact>(),
    };

    let trackX = itemX;
    for (let slotIndex = 0; slotIndex < trackWidths.length; slotIndex += 1) {
      const trackWidth = trackWidths[slotIndex];
      itemCapture.tracks.push({ start: trackX, size: trackWidth });
      const bound = slotIndex < item.slots.length ? item.slots[slotIndex] : null;
      const measured = slotIndex < item.slots.length ? remeasuredResults[itemIndex][slotIndex] : null;
      if (bound !== null && measured !== null) {
        const slotWidth = bound.justify === LayoutAlignment.Stretch ? trackWidth : measured.slotSize.width;
        const slotHeight = align === LayoutAlignmentWithBaseline.Stretch ? metrics.height : measured.slotSize.height;
        const slotX = alignedSlotStart(trackX, trackWidth, slotWidth, bound.justify);
        let slotY: number;
        let resolvedAlignment: LayoutAlignmentWithBaseline = align;
        if (isBaselineAlignment(align)) {
          const baselineOffset = realSlotBaselineOffset(measured, align);
          if (baselineOffset !== undefined && metrics.baselineTarget !== undefined) {
            slotY = itemY + metrics.baselineTarget - baselineOffset;
          } else {
            resolvedAlignment = LayoutAlignment.Start;
            slotY = itemY;
          }
        } else {
          slotY = alignedSlotStart(itemY, metrics.height, slotHeight, align);
        }

        const slotBounds: BoundsRect = { x: slotX, y: slotY, width: slotWidth, height: slotHeight };
        const finalResult =
          measured.slotSize.width === slotBounds.width && measured.slotSize.height === slotBounds.height
            ? measured
            : selectItem(context, bound.handle, exactLayoutProposal(slotBounds));
        const translation = {
          x: alignAllocationInSlot(
            slotBounds,
            finalResult.allocationBounds,
            LayoutAlignmentGuideDimension.X,
            bound.justify,
          ),
          y: isBaselineAlignment(resolvedAlignment)
            ? slotBounds.y - finalResult.allocationBounds.y
            : alignAllocationInSlot(
                slotBounds,
                finalResult.allocationBounds,
                LayoutAlignmentGuideDimension.Y,
                resolvedAlignment,
              ),
        };
        placedForReplay.push({
          sourceIndex: slotIndex,
          alignment: resolvedAlignment,
          result: finalResult,
          translation,
        });
        {
          itemCapture.slots[slotIndex] = {
            slotBounds,
            allocationBounds: translateLayoutRect(finalResult.allocationBounds, translation),
            selected: finalResult.selected,
            translation,
          };
        }
      }
      trackX += trackWidth + node.slotGap;
    }

    const innerWidth = sumWithGap(trackWidths, node.slotGap);
    const itemBounds: BoundsRect = { x: itemX, y: itemY, width: innerWidth, height: metrics.height };
    const marginBounds = outsetLayoutRect(itemBounds, item.margin);
    {
      capture.items[itemIndex] = {
        key: item.key,
        sourceIndex: itemIndex,
        marginBounds,
        itemBounds,
        slots: itemCapture.slots,
      };
      capture.itemTracks[itemIndex] = itemCapture.tracks;
    }

    if (placedForReplay.length > start) {
      if (start === 0) firstItemEnd = placedForReplay.length;
      lastItemStart = start;
    }
    return marginBounds;
  };

  if (isHorizontal) {
    const yDistribution = calculateSpaceDistribution(
      node.alignContent,
      content.height - naturalContentHeight,
      frozenX.lines.length,
    );
    let rowY = content.y + yDistribution.leading;

    for (const [lineIndex, line] of frozenX.lines.entries()) {
      const lineHeight = lineHeights[lineIndex];
      const empty = line.itemIndexes.length === 0;
      const xDistribution = calculateSpaceDistribution(
        node.justifyContent,
        content.width - line.width,
        empty ? 1 : line.itemIndexes.length,
      );
      const lineStartX = content.x + xDistribution.leading;
      let cursorX = lineStartX;

      for (const itemIndex of line.itemIndexes) {
        const item = boundItems[itemIndex];
        const marginBounds = placeItemSlots(itemIndex, cursorX + item.margin.left, rowY + item.margin.top);
        cursorX += marginBounds.width + node.gap.column + xDistribution.between;
      }

      {
        const resolvedLineWidth = empty
          ? line.width
          : Math.max(
              0,
              compensatedLayoutSum([line.width, Math.max(0, line.itemIndexes.length - 1) * xDistribution.between]),
            );
        capture.lines.push({
          bounds: { x: lineStartX, y: rowY, width: resolvedLineWidth, height: lineHeight },
          itemIndexes: line.itemIndexes,
          tracks: empty
            ? positionTracks(line.tracks, lineStartX, node.slotGap)
            : line.itemIndexes.flatMap(index => capture.itemTracks[index]),
        });
      }
      rowY += lineHeight + node.gap.row + yDistribution.between;
    }
  } else {
    const totalColsWidth = sumWithGap(
      frozenX.lines.map(line => line.width),
      node.gap.column,
    );
    const xDistribution = calculateSpaceDistribution(
      node.justifyContent,
      content.width - totalColsWidth,
      frozenX.lines.length,
    );
    let columnX = content.x + xDistribution.leading;

    for (const [lineIndex, line] of frozenX.lines.entries()) {
      const colWidth = line.width;
      const colHeight = lineHeights[lineIndex];
      const maxMarginLeft = line.marginLeft;
      const yDistribution = calculateSpaceDistribution(
        node.alignContent,
        content.height - colHeight,
        line.itemIndexes.length,
      );
      const lineStartY = content.y + yDistribution.leading;
      let cursorY = lineStartY;
      for (const itemIndex of line.itemIndexes) {
        const item = boundItems[itemIndex];
        const marginBounds = placeItemSlots(itemIndex, columnX + maxMarginLeft, cursorY + item.margin.top);
        cursorY += marginBounds.height + node.gap.row + yDistribution.between;
      }

      {
        const resolvedColHeight =
          line.itemIndexes.length === 0
            ? 0
            : Math.max(
                0,
                compensatedLayoutSum([colHeight, Math.max(0, line.itemIndexes.length - 1) * yDistribution.between]),
              );
        capture.lines.push({
          bounds: { x: columnX, y: lineStartY, width: colWidth, height: resolvedColHeight },
          itemIndexes: line.itemIndexes,
          tracks: positionTracks(line.tracks, columnX + maxMarginLeft, node.slotGap),
        });
      }
      columnX += colWidth + node.gap.column + xDistribution.between;
    }
  }

  let alignmentGuides: Array<LayoutAlignmentGuide> | undefined;
  if (placedForReplay.length > 0) {
    alignmentGuides = [
      {
        dimension: LayoutAlignmentGuideDimension.Y,
        name: BuiltinLayoutAlignmentGuideName.FirstBaseline,
        position: calculateOutgoingPlacedGuide(
          placedForReplay.slice(0, firstItemEnd),
          BuiltinLayoutAlignmentGuideName.FirstBaseline,
          'track',
        ),
      },
      {
        dimension: LayoutAlignmentGuideDimension.Y,
        name: BuiltinLayoutAlignmentGuideName.LastBaseline,
        position: calculateOutgoingPlacedGuide(
          placedForReplay.slice(lastItemStart),
          BuiltinLayoutAlignmentGuideName.LastBaseline,
          'track',
        ),
      },
    ];
  }

  return { placedForReplay, alignmentGuides, capture };
};

/** 在输出阶段按需补齐各槽位视觉包络并构造 Track 布局产物 */
export const captureTrackLayout = (
  context: CompositeOutputContext,
  node: CanonicalTrackLayout,
  allocation: BoundsRect,
  content: BoundsRect,
  capture: TrackLayoutCapture,
) =>
  createTrackLayoutArtifact({
    allocation,
    content,
    direction: node.direction,
    gap: node.gap,
    slotGap: node.slotGap,
    lines: capture.lines,
    itemTracks: capture.itemTracks,
    items: capture.items.map(item => ({
      ...item,
      slots: item.slots.map(slot => {
        if (!slot) return null;
        const { selected, ...geometry } = slot;
        return {
          ...geometry,
          visualBounds: translateLayoutRect(
            context.measureVisualBounds(selected) ?? { x: 0, y: 0, width: 0, height: 0 },
            geometry.translation,
          ),
        };
      }),
    })),
  });
