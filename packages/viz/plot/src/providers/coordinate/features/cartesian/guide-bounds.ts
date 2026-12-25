import type { AxisAlignedBounds, BoundsInsets, BoundsRect } from '@retikz/math';
import { mergeBounds } from '@retikz/math';

import type { AxisTextLayout, CoordinateAxisLayout } from '../../../../contract';
import type { IRPlotAxisGuide } from '../../../../schemas';
import { AxisPlacementKind } from '../../../../schemas';
import { calculateAxisTextBounds } from '../../_shared';

const overflowFromBounds = (bounds: AxisAlignedBounds | undefined, width: number, height: number): BoundsInsets => {
  if (bounds === undefined) return { top: 0, right: 0, bottom: 0, left: 0 };

  return {
    top: Math.max(0, -bounds.minY),
    right: Math.max(0, bounds.maxX - width),
    bottom: Math.max(0, bounds.maxY - height),
    left: Math.max(0, -bounds.minX),
  };
};

/** 计算非原点二维笛卡尔坐标轴可见刻度标签相对画布四边的视觉溢出；结构化忽略轴标题与原点轴 */
export const calculateGuideOverflow = (
  guides: ReadonlyArray<IRPlotAxisGuide>,
  axisLayouts: ReadonlyArray<CoordinateAxisLayout | null>,
  { width, height }: Readonly<{ width: number; height: number }>,
): BoundsInsets => {
  let bounds: AxisAlignedBounds | undefined;
  axisLayouts.forEach((layout, index) => {
    if (layout === null) return;
    if (guides[index]?.placement?.kind === AxisPlacementKind.Origin) return;
    for (const label of layout.tickLabels) {
      bounds = mergeBounds(bounds, calculateAxisTextBounds(label));
    }
  });

  return overflowFromBounds(bounds, width, height);
};

/**
 * 按一维居中内接轴的几何灵敏度，将各溢出文本项（含刻度标签与轴标题）直接换算为四边留白增量
 * @description 非限制边轴心仅随单边留白移动一半（灵敏度 `0.5`）；限制边按节点在 `plotArea` 中的相对位置夹紧到 `[0.5, 1]`
 */
export const calculateCartesian1DAxisReserveDelta = (
  axisLayouts: ReadonlyArray<CoordinateAxisLayout | null>,
  {
    plotArea,
    isXLimiting,
    isYLimiting,
    width,
    height,
  }: Readonly<{
    plotArea: BoundsRect;
    isXLimiting: boolean;
    isYLimiting: boolean;
    width: number;
    height: number;
  }>,
): BoundsInsets => {
  const delta: BoundsInsets = { top: 0, right: 0, bottom: 0, left: 0 };
  const sensitivityOf = (offsetFromOppositeEdge: number, span: number, limiting: boolean): number => {
    if (!limiting || span <= 1e-6) return 0.5;
    return Math.max(0.5, Math.min(1, offsetFromOppositeEdge / span));
  };

  const applyItem = (item: AxisTextLayout): void => {
    const bounds = calculateAxisTextBounds(item);
    const [nodeX, nodeY] = item.position;

    const topOverflow = -bounds.minY;
    if (topOverflow > 0) {
      const needed = topOverflow / sensitivityOf(plotArea.y + plotArea.height - nodeY, plotArea.height, isYLimiting);
      if (needed > delta.top) delta.top = needed;
    }

    const bottomOverflow = bounds.maxY - height;
    if (bottomOverflow > 0) {
      const needed = bottomOverflow / sensitivityOf(nodeY - plotArea.y, plotArea.height, isYLimiting);
      if (needed > delta.bottom) delta.bottom = needed;
    }

    const leftOverflow = -bounds.minX;
    if (leftOverflow > 0) {
      const needed = leftOverflow / sensitivityOf(plotArea.x + plotArea.width - nodeX, plotArea.width, isXLimiting);
      if (needed > delta.left) delta.left = needed;
    }

    const rightOverflow = bounds.maxX - width;
    if (rightOverflow > 0) {
      const needed = rightOverflow / sensitivityOf(nodeX - plotArea.x, plotArea.width, isXLimiting);
      if (needed > delta.right) delta.right = needed;
    }
  };

  for (const layout of axisLayouts) {
    if (layout === null) continue;
    for (const label of layout.tickLabels) applyItem(label);
    if (layout.title !== undefined) applyItem(layout.title);
  }

  return delta;
};
