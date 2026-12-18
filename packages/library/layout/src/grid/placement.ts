import type { LayoutAxisProposal } from '@retikz/core';
import { BuiltinLayoutAlignmentGuideName, LayoutAlignmentGuideDimension } from '@retikz/core';

import type { LayoutAxisSpan } from '../_layout';
import {
  LayoutAlignment,
  LayoutAlignmentWithBaseline,
  alignAllocationInSlot,
  alignResolvedLayoutSlot,
  boundedAxisProposal,
  contentRectOf,
  exactAxisProposal,
  findAlignmentGuidePosition,
  structuralGuideOffsetOf,
} from '../_layout';
import type { GroupDemand, ItemGeometry } from '../_layout/group';
import type { MeasuredGridItem, PlacedGridItem } from './layout';
import { gridSpanRange, calculateGridRowMetrics } from './layout';
import type { GridGroup } from './resolve';

/** 执行网格子项最终探测、行基线度量与坐标定位所需的上下文输入 */
type InputGridPlacement<TResult extends ItemGeometry> = Readonly<{
  /** 核心编译器传入的布局求值上下文 */
  context: GroupDemand<TResult>;
  /** 已补齐默认值的规范化网格容器配置 */
  node: GridGroup;
  /** 按作者顺序排列的已分配轨道子项列表 */
  measured: ReadonlyArray<MeasuredGridItem>;
  /** 按物理行索引分组的单行跨度子项列表 */
  singleRowItems: ReadonlyArray<ReadonlyArray<MeasuredGridItem>>;
  /** 已定位的列轨道物理区间列表 */
  positionedColumns: ReadonlyArray<LayoutAxisSpan>;
  /** 已定位的行轨道物理区间列表 */
  positionedRows: ReadonlyArray<LayoutAxisSpan>;
}>;

/**
 * 根据子项生效的对齐方式构造单轴尺寸建议
 * @description 拉伸对齐时要求子项采用精确尺寸，其余对齐方式仅限制最大可用尺寸
 * @param alignment 子项在当前轴上生效的对齐方式
 * @param size 槽位在当前轴上的可用尺寸
 * @returns 传递给子项试算的单轴尺寸建议
 */
export const itemAxisProposal = (alignment: LayoutAlignmentWithBaseline, size: number): LayoutAxisProposal =>
  alignment === LayoutAlignment.Stretch ? exactAxisProposal(size) : boundedAxisProposal(size);

/**
 * 基于最终行列轨道完成所有网格子项的探测、行基线度量与坐标定位
 * @description 先按扣除子项外边距后的槽位尺寸发起最终布局探测，再汇总单行基线目标并逐项计算水平与垂直平移量
 * @param input 网格最终定位所需的上下文、容器配置、子项列表及已定位的行列轨道
 * @returns 按作者声明顺序排列的已定位网格子项列表
 */
export const placeGridItems = <TResult extends ItemGeometry>({
  context,
  node,
  measured,
  singleRowItems,
  positionedColumns,
  positionedRows,
}: InputGridPlacement<TResult>): Array<PlacedGridItem<TResult>> => {
  const itemCells = measured.map(item => {
    const column = gridSpanRange(positionedColumns, item.columnStart, item.columnSpan);
    const row = gridSpanRange(positionedRows, item.rowStart, item.rowSpan);
    const slot = contentRectOf(
      { x: column.start, y: row.start, width: column.size, height: row.size },
      item.authored.margin,
    );
    return { row, slot };
  });

  const finalResults: Array<TResult> = measured.map((item, index) => {
    const { slot } = itemCells[index];
    return context.layout(item.sourceIndex, {
      x: itemAxisProposal(item.authored.justifySelf ?? node.justifyItems, slot.width),
      y: itemAxisProposal(item.authored.alignSelf ?? node.alignItems, slot.height),
    });
  });

  const finalRowMetrics = singleRowItems.map(singleRow =>
    calculateGridRowMetrics(
      singleRow.map(item => ({
        alignment: item.authored.alignSelf ?? node.alignItems,
        margin: item.authored.margin,
        result: finalResults[item.sourceIndex],
      })),
    ),
  );

  return measured.map((item, index) => {
    const result = finalResults[item.sourceIndex];
    const { row, slot } = itemCells[index];
    const justify = item.authored.justifySelf ?? node.justifyItems;
    const alignment = item.authored.alignSelf ?? node.alignItems;
    let resolvedSlot = alignResolvedLayoutSlot(slot, result, justify, alignment);
    const x = alignAllocationInSlot(slot, result.allocationBounds, 'x', justify);
    let y: number;

    if (
      item.rowSpan === 1 &&
      (alignment === LayoutAlignmentWithBaseline.FirstBaseline ||
        alignment === LayoutAlignmentWithBaseline.LastBaseline)
    ) {
      const isFirst = alignment === LayoutAlignmentWithBaseline.FirstBaseline;
      const guideName = isFirst
        ? BuiltinLayoutAlignmentGuideName.FirstBaseline
        : BuiltinLayoutAlignmentGuideName.LastBaseline;
      const metrics = finalRowMetrics[item.rowStart];
      const target = isFirst
        ? row.start + (metrics.firstTarget ?? 0)
        : row.start + row.size - (metrics.size - (metrics.lastTarget ?? metrics.size));
      y = target - findAlignmentGuidePosition(result, LayoutAlignmentGuideDimension.Y, guideName).position;
      resolvedSlot = {
        ...resolvedSlot,
        y: target - structuralGuideOffsetOf(result, LayoutAlignmentGuideDimension.Y, guideName).offset,
      };
    } else {
      y = alignAllocationInSlot(slot, result.allocationBounds, 'y', alignment);
    }

    return {
      sourceIndex: item.sourceIndex,
      columnStart: item.columnStart,
      columnSpan: item.columnSpan,
      rowStart: item.rowStart,
      rowSpan: item.rowSpan,
      margin: item.authored.margin,
      slotBounds: resolvedSlot,
      alignment,
      result,
      translation: { x, y },
    };
  });
};
