import { LayoutAlignmentGuideDimension } from '@retikz/core';
import type { BoundsRect } from '@retikz/math';

import type { LayoutSpacingArtifact, LayoutTrackArtifact } from '../_layout';
import { LayoutItemKind, appendAxisSpacingSegments, sortLayoutSpacing } from '../_layout';
import type { TrackLayoutArtifact } from './schema';
import { TrackLayoutDirection } from './schema';

type TrackLayoutArtifactItem = TrackLayoutArtifact['items'][number];

/** 构造轨道产物时单条物理行或物理列的已求解内部状态 */
export type CompiledTrackLayoutLine = Readonly<{
  /** 物理行或物理列在容器分配坐标系中的边界 */
  bounds: BoundsRect;
  /** 属于该物理行或物理列的作者条目零基索引列表 */
  itemIndexes: ReadonlyArray<number>;
  /** 该物理行或物理列已求解的槽轨道几何 */
  tracks: ReadonlyArray<LayoutTrackArtifact>;
}>;

/** 构造轨道布局编译产物所需的全部已求解几何与间距参数 */
type InputTrackLayoutArtifact = Readonly<{
  /** 容器自身的最终分配矩形 */
  allocation: BoundsRect;
  /** 扣除内边距后的容器内容矩形 */
  content: BoundsRect;
  /** 条目主排布方向 */
  direction: TrackLayoutDirection;
  /** 相邻行与相邻列的固定间距 */
  gap: Readonly<{ row: number; column: number }>;
  /** 条目内相邻槽之间的固定水平间距 */
  slotGap: number;
  /** 按作者顺序排列的已求解条目产物 */
  items: ReadonlyArray<TrackLayoutArtifactItem>;
  /** 按作者顺序对应的每个条目已定位有效槽轨道区间 */
  itemTracks: ReadonlyArray<ReadonlyArray<LayoutTrackArtifact>>;
  /** 按物理排布顺序排列的已求解行或列数据 */
  lines: ReadonlyArray<CompiledTrackLayoutLine>;
}>;

/**
 * 汇总轨道容器的分配边界、条目与槽位定位、物理行/列及间距片段，生成可序列化编译产物
 * @param input 已完成定位的容器、条目、物理行/列及间距配置
 * @returns 符合 `TrackLayoutArtifactSchema` 契约的轨道布局产物
 */
export const createTrackLayoutArtifact = (input: InputTrackLayoutArtifact): TrackLayoutArtifact => {
  const spacing: Array<LayoutSpacingArtifact> = [];
  const isHorizontal = input.direction === TrackLayoutDirection.Horizontal;

  if (input.lines.length > 0) {
    appendAxisSpacingSegments(spacing, {
      axis: isHorizontal ? LayoutAlignmentGuideDimension.Y : LayoutAlignmentGuideDimension.X,
      segments: input.lines.map(line => ({
        start: isHorizontal ? line.bounds.y : line.bounds.x,
        size: isHorizontal ? line.bounds.height : line.bounds.width,
      })),
      containerStart: isHorizontal ? input.content.y : input.content.x,
      containerSize: isHorizontal ? input.content.height : input.content.width,
      crossStart: isHorizontal ? input.content.x : input.content.y,
      crossSize: isHorizontal ? input.content.width : input.content.height,
      gap: isHorizontal ? input.gap.row : input.gap.column,
    });
  }

  for (const line of input.lines) {
    if (line.itemIndexes.length > 0) {
      appendAxisSpacingSegments(spacing, {
        axis: isHorizontal ? LayoutAlignmentGuideDimension.X : LayoutAlignmentGuideDimension.Y,
        segments: line.itemIndexes.map(index => {
          const item = input.items[index];
          return {
            start: isHorizontal ? item.marginBounds.x : item.marginBounds.y,
            size: isHorizontal ? item.marginBounds.width : item.marginBounds.height,
          };
        }),
        containerStart: isHorizontal ? input.content.x : input.content.y,
        containerSize: isHorizontal ? input.content.width : input.content.height,
        crossStart: isHorizontal ? line.bounds.y : line.bounds.x,
        crossSize: isHorizontal ? line.bounds.height : line.bounds.width,
        gap: isHorizontal ? input.gap.column : input.gap.row,
      });
    }

    for (const itemIndex of line.itemIndexes) {
      const item = input.items[itemIndex];
      const tracks = input.itemTracks[itemIndex];
      if (tracks.length > 1) {
        appendAxisSpacingSegments(spacing, {
          axis: LayoutAlignmentGuideDimension.X,
          segments: tracks,
          containerStart: item.itemBounds.x,
          containerSize: item.itemBounds.width,
          crossStart: item.itemBounds.y,
          crossSize: item.itemBounds.height,
          gap: input.slotGap,
        });
      }
    }
  }

  return {
    kind: LayoutItemKind.Track,
    container: {
      allocationBounds: input.allocation,
      contentBounds: input.content,
    },
    items: [...input.items],
    lines: input.lines.map(line => ({
      bounds: line.bounds,
      itemKeys: line.itemIndexes.map(index => input.items[index].key),
      tracks: [...line.tracks],
    })),
    spacing: sortLayoutSpacing(spacing),
  };
};
