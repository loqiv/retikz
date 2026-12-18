import { LayoutAlignmentGuideDimension } from '@retikz/core';
import type { BoundsInsets, BoundsRect } from '@retikz/math';

import type { LayoutAlignment, LayoutAlignmentWithBaseline } from './constants';
import { LayoutSpacingKind } from './constants';
import type { LayoutAxisSpan } from './geometry';
import { alignedSlotStart, outsetLayoutRect } from './geometry';
import type { ItemGeometry } from './group';
import type { LayoutArtifactItemBase, LayoutArtifactRect, LayoutSpacingArtifact } from './schema';

/** 间距计算共享的轴向与交叉轴范围 */
type LayoutSpacingCrossAxis = Readonly<{
  /** 间距所在的主轴方向 */
  axis: LayoutAlignmentGuideDimension;
  /** 间距区域在交叉轴上的起始坐标 */
  crossStart: number;
  /** 间距区域在交叉轴上的尺寸 */
  crossSize: number;
}>;

/** 单段间距区域的写入参数 */
type InputLayoutSpacing = LayoutSpacingCrossAxis &
  Readonly<{
    /** 间距类型（固定间距或分布间距） */
    kind: LayoutSpacingKind;
    /** 间距区域在主轴上的起始坐标 */
    mainStart: number;
    /** 间距区域在主轴上的长度 */
    mainSize: number;
  }>;

/** 相邻两项之间空隙拆分的输入参数 */
type InputLayoutSpacingInterval = LayoutSpacingCrossAxis &
  Readonly<{
    /** 空隙在主轴上的起始坐标 */
    start: number;
    /** 空隙在主轴上的结束坐标 */
    end: number;
    /** 居中保留的固定间距长度 */
    gap: number;
  }>;

/** 收集单轴首尾与项间间距片段的输入参数 */
type InputAxisSpacingSegments = LayoutSpacingCrossAxis &
  Readonly<{
    /** 沿主轴有序排列的子项或轨道区间列表 */
    segments: ReadonlyArray<LayoutAxisSpan>;
    /** 容器内容区在主轴上的起始坐标 */
    containerStart: number;
    /** 容器内容区在主轴上的长度 */
    containerSize: number;
    /** 相邻区间之间的固定间距长度 */
    gap: number;
  }>;

/** 构造通用子项布局产物所需的定位数据 */
type InputLayoutArtifactItem = Readonly<{
  /** 子项的稳定标识 */
  key: string;
  /** 子项在作者声明列表中的零基索引 */
  sourceIndex: number;
  /** 子项的四边外边距 */
  margin: BoundsInsets;
  /** 父容器为子项分配的最终槽位矩形 */
  slotBounds: BoundsRect;
  /** 子项在最终定位阶段的布局结果 */
  result: ItemGeometry & { visualBounds: BoundsRect };
  /** 将子项内容放置到最终位置的二维平移量 */
  translation: Readonly<{ x: number; y: number }>;
}>;

/** 将一段正长度的间距区域追加到间距产物列表中，`mainSize <= 0` 时忽略 */
const appendLayoutSpacing = (target: Array<LayoutSpacingArtifact>, input: InputLayoutSpacing): void => {
  if (input.mainSize <= 0) return;

  target.push({
    kind: input.kind,
    axis: input.axis,
    bounds:
      input.axis === LayoutAlignmentGuideDimension.X
        ? { x: input.mainStart, y: input.crossStart, width: input.mainSize, height: input.crossSize }
        : { x: input.crossStart, y: input.mainStart, width: input.crossSize, height: input.mainSize },
  });
};

/** 将相邻两项之间的正长度空隙拆分为居中的固定间距与两侧分布间距并追加到产物列表 */
const appendLayoutSpacingInterval = (target: Array<LayoutSpacingArtifact>, input: InputLayoutSpacingInterval): void => {
  const size = input.end - input.start;
  if (size <= 0) return;

  const gapSize = Math.min(input.gap, size);
  const gapStart = input.start + (size - gapSize) / 2;
  appendLayoutSpacing(target, {
    kind: LayoutSpacingKind.Distributed,
    axis: input.axis,
    mainStart: input.start,
    mainSize: gapStart - input.start,
    crossStart: input.crossStart,
    crossSize: input.crossSize,
  });
  appendLayoutSpacing(target, {
    kind: LayoutSpacingKind.Gap,
    axis: input.axis,
    mainStart: gapStart,
    mainSize: gapSize,
    crossStart: input.crossStart,
    crossSize: input.crossSize,
  });
  appendLayoutSpacing(target, {
    kind: LayoutSpacingKind.Distributed,
    axis: input.axis,
    mainStart: gapStart + gapSize,
    mainSize: input.end - gapStart - gapSize,
    crossStart: input.crossStart,
    crossSize: input.crossSize,
  });
};

/** 收集沿单轴排列的各段区间在容器首尾及相邻项之间的间距区域，`segments` 为空时不写入 */
export const appendAxisSpacingSegments = (
  target: Array<LayoutSpacingArtifact>,
  input: InputAxisSpacingSegments,
): void => {
  if (input.segments.length === 0) return;

  appendLayoutSpacing(target, {
    kind: LayoutSpacingKind.Distributed,
    axis: input.axis,
    mainStart: input.containerStart,
    mainSize: input.segments[0].start - input.containerStart,
    crossStart: input.crossStart,
    crossSize: input.crossSize,
  });

  for (let index = 1; index < input.segments.length; index += 1) {
    const previous = input.segments[index - 1];
    appendLayoutSpacingInterval(target, {
      axis: input.axis,
      start: previous.start + previous.size,
      end: input.segments[index].start,
      gap: input.gap,
      crossStart: input.crossStart,
      crossSize: input.crossSize,
    });
  }

  const last = input.segments[input.segments.length - 1];
  appendLayoutSpacing(target, {
    kind: LayoutSpacingKind.Distributed,
    axis: input.axis,
    mainStart: last.start + last.size,
    mainSize: input.containerStart + input.containerSize - last.start - last.size,
    crossStart: input.crossStart,
    crossSize: input.crossSize,
  });
};

/** 按主轴方向（水平优先）、主轴起点、交叉轴起点、间距类型（固定间距优先）的顺序排序并返回新数组 */
export const sortLayoutSpacing = (spacing: ReadonlyArray<LayoutSpacingArtifact>): Array<LayoutSpacingArtifact> =>
  [...spacing].sort((first, second) => {
    if (first.axis !== second.axis) return first.axis === LayoutAlignmentGuideDimension.X ? -1 : 1;

    const firstMain = first.axis === LayoutAlignmentGuideDimension.X ? first.bounds.x : first.bounds.y;
    const secondMain = second.axis === LayoutAlignmentGuideDimension.X ? second.bounds.x : second.bounds.y;
    if (firstMain !== secondMain) return firstMain - secondMain;

    const firstCross = first.axis === LayoutAlignmentGuideDimension.X ? first.bounds.y : first.bounds.x;
    const secondCross = second.axis === LayoutAlignmentGuideDimension.X ? second.bounds.y : second.bounds.x;
    if (firstCross !== secondCross) return firstCross - secondCross;
    if (first.kind === second.kind) return 0;

    return first.kind === LayoutSpacingKind.Gap ? -1 : 1;
  });

/** 按给定偏移量平移矩形并保持宽高不变，常用于转换到容器分配坐标系 */
export const translateLayoutRect = (rect: BoundsRect, translation: { x: number; y: number }): LayoutArtifactRect => ({
  x: rect.x + translation.x,
  y: rect.y + translation.y,
  width: rect.width,
  height: rect.height,
});

/** 在可用矩形区域内按水平与垂直对齐方式定位子项的真实槽位矩形 */
export const alignResolvedLayoutSlot = (
  available: BoundsRect,
  result: Pick<ItemGeometry, 'slotSize'>,
  horizontal: LayoutAlignment,
  vertical: LayoutAlignmentWithBaseline,
): BoundsRect => ({
  x: alignedSlotStart(available.x, available.width, result.slotSize.width, horizontal),
  y: alignedSlotStart(available.y, available.height, result.slotSize.height, vertical),
  width: result.slotSize.width,
  height: result.slotSize.height,
});

/** 根据子项的最终槽位、布局结果与平移量构造通用的子项布局产物 */
export const createLayoutArtifactItem = (input: InputLayoutArtifactItem): LayoutArtifactItemBase => ({
  key: input.key,
  sourceIndex: input.sourceIndex,
  marginBounds: outsetLayoutRect(input.slotBounds, input.margin),
  slotBounds: input.slotBounds,
  allocationBounds: translateLayoutRect(input.result.allocationBounds, input.translation),
  visualBounds: translateLayoutRect(input.result.visualBounds, input.translation),
  translation: input.translation,
});
