import type { LayoutAlignmentGuideDimension, LayoutAxisProposal, LayoutProposal } from '@retikz/core';
import type { BoundsInsets } from '@retikz/math';

import type { ItemGeometry } from '../_layout/group';
import { FlexLayoutDirection } from './schema';

/** 读取子项布局结果在指定物理坐标轴上的槽位尺寸 */
export const slotSizeOn = (result: ItemGeometry, axis: LayoutAlignmentGuideDimension): number =>
  axis === 'x' ? result.slotSize.width : result.slotSize.height;

/** 将主轴与交叉轴的单轴尺寸提案映射为物理 `x`/`y` 双轴布局提案 */
export const physicalProposal = (
  mainAxis: LayoutAlignmentGuideDimension,
  main: LayoutAxisProposal,
  cross: LayoutAxisProposal,
): LayoutProposal => (mainAxis === 'x' ? { x: main, y: cross } : { x: cross, y: main });

/** 根据 Flex 主轴排布方向提取子项在主轴起始侧与结束侧的外边距 */
export const mainMarginsOf = (margin: BoundsInsets, direction: FlexLayoutDirection): { start: number; end: number } => {
  switch (direction) {
    case FlexLayoutDirection.Row:
      return { start: margin.left, end: margin.right };
    case FlexLayoutDirection.RowReverse:
      return { start: margin.right, end: margin.left };
    case FlexLayoutDirection.Column:
      return { start: margin.top, end: margin.bottom };
    default:
      return { start: margin.bottom, end: margin.top };
  }
};

/** 提取子项在交叉轴物理起点侧与终点侧的外边距 */
export const crossMarginsOf = (
  margin: BoundsInsets,
  crossAxis: LayoutAlignmentGuideDimension,
): { start: number; end: number } =>
  crossAxis === 'x' ? { start: margin.left, end: margin.right } : { start: margin.top, end: margin.bottom };
