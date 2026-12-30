import type { KeyedLayoutItem } from '../_layout';
import { LAYOUT_MAX_TRACKS_PER_AXIS } from '../_layout';
import { RetikzLayoutError, RetikzLayoutErrorCode } from '../errors';
import type { MeasuredGridItem } from './layout';
import type { CanonicalGridLayoutItem } from './resolve';
import { GridAutoFlow, GridOverlapPolicy } from './schema';

/** 网格单元格放置求解器所需的子项位置摘要 */
type GridPlacementItem = Pick<KeyedLayoutItem<CanonicalGridLayoutItem>, 'key' | 'column' | 'row'> &
  Pick<MeasuredGridItem, 'sourceIndex'>;

/** 单个网格子项经放置求解后得到的零基行列区域 */
type CompiledGridPlacement = Pick<KeyedLayoutItem<CanonicalGridLayoutItem>, 'key'> & Omit<MeasuredGridItem, 'authored'>;

/** 网格单元格放置求解器的输出结果，包含最终网格维度与逐项位置 */
type GridPlacementResult = {
  /** 包含自动扩展隐式列在内的最终列数 */
  columnCount: number;
  /** 包含自动扩展隐式行在内的最终行数 */
  rowCount: number;
  /** 按作者顺序排列的子项行列放置结果 */
  items: Array<CompiledGridPlacement>;
};

/** 已被子项占用的零基半开网格区域 */
type OccupiedRect = {
  /** 占用该区域的子项键 */
  key: string;
  /** 起始列索引（含） */
  columnStart: number;
  /** 结束列索引（不含） */
  columnEnd: number;
  /** 起始行索引（含） */
  rowStart: number;
  /** 结束行索引（不含） */
  rowEnd: number;
};

/** 网格单元格放置求解器的轨道与流向配置 */
type GridPlacementOptions = Readonly<{
  /** 容器显式声明的列轨道数量 */
  explicitColumns: number;
  /** 容器显式声明的行轨道数量，初始行维度至少保留 1 行 */
  explicitRows: number;
  /** 完全自动定位子项的填充方向 */
  autoFlow: GridAutoFlow;
  /** 行列均显式定位的子项发生区域重叠时的处理策略 */
  overlap: GridOverlapPolicy;
}>;

/** 计算单轴放置区域的结束轨道索引（不含），超出 `LAYOUT_MAX_TRACKS_PER_AXIS` 时抛出 `PlacementInvalid` 错误 */
const guardedEnd = (start: number, span: number, axis: 'column' | 'row', key: string): number => {
  if (start > LAYOUT_MAX_TRACKS_PER_AXIS - span) {
    throw new RetikzLayoutError({
      code: RetikzLayoutErrorCode.PlacementInvalid,
      message: `GridLayout item '${key}' exceeds the ${axis} track guard`,
      details: { axis, key, span, start, trackGuard: LAYOUT_MAX_TRACKS_PER_AXIS },
    });
  }

  return start + span;
};

/** 分三阶段（双显式、单显式、自动流游标）求解网格子项的行列位置与隐式轨道维度。禁止重叠时冲突或超轨道上限抛出 `PlacementInvalid` 错误 */
export const assignGridCells = (
  items: ReadonlyArray<GridPlacementItem>,
  options: GridPlacementOptions,
): GridPlacementResult => {
  let columnCount = options.explicitColumns;
  let rowCount = Math.max(options.explicitRows, 1);
  const occupied: Array<OccupiedRect> = [];
  const resolved: Array<CompiledGridPlacement> = Array.from({ length: items.length });

  // 按行优先维护已占用的最末单元格。候选起点越过它时不可能重叠；
  // 回填、乱序及跨行仍按登记顺序返回首个冲突，保持游标跳转语义
  let lastRow = -1;
  let lastColumnEnd = 0;
  const firstOverlap = (candidate: Omit<OccupiedRect, 'key'>): OccupiedRect | undefined => {
    if (candidate.rowStart > lastRow || (candidate.rowStart === lastRow && candidate.columnStart >= lastColumnEnd)) {
      return undefined;
    }
    return occupied.find(
      rect =>
        candidate.columnStart < rect.columnEnd &&
        rect.columnStart < candidate.columnEnd &&
        candidate.rowStart < rect.rowEnd &&
        rect.rowStart < candidate.rowEnd,
    );
  };

  const register = (placement: CompiledGridPlacement, allowOverlap = false): void => {
    const rect: OccupiedRect = {
      key: placement.key,
      columnStart: placement.columnStart,
      columnEnd: placement.columnStart + placement.columnSpan,
      rowStart: placement.rowStart,
      rowEnd: placement.rowStart + placement.rowSpan,
    };
    const conflict = allowOverlap ? undefined : firstOverlap(rect);
    if (conflict !== undefined) {
      throw new RetikzLayoutError({
        code: RetikzLayoutErrorCode.PlacementInvalid,
        message: `GridLayout item '${placement.key}' (col ${rect.columnStart}..${rect.columnEnd}, row ${rect.rowStart}..${rect.rowEnd}) overlaps an occupied explicit area owned by '${conflict.key}' (col ${conflict.columnStart}..${conflict.columnEnd}, row ${conflict.rowStart}..${conflict.rowEnd})`,
        details: {
          key: placement.key,
          phase: 'explicit-placement',
          relatedIds: [placement.key, conflict.key],
          conflictKey: conflict.key,
          candidate: {
            columnStart: rect.columnStart,
            columnEnd: rect.columnEnd,
            rowStart: rect.rowStart,
            rowEnd: rect.rowEnd,
          },
          occupied: {
            columnStart: conflict.columnStart,
            columnEnd: conflict.columnEnd,
            rowStart: conflict.rowStart,
            rowEnd: conflict.rowEnd,
          },
        },
      });
    }

    occupied.push(rect);
    const finalRow = rect.rowEnd - 1;
    if (finalRow > lastRow) {
      lastRow = finalRow;
      lastColumnEnd = rect.columnEnd;
    } else if (finalRow === lastRow) {
      lastColumnEnd = Math.max(lastColumnEnd, rect.columnEnd);
    }
    resolved[placement.sourceIndex] = placement;
    columnCount = Math.max(columnCount, rect.columnEnd);
    rowCount = Math.max(rowCount, rect.rowEnd);
  };

  for (const item of items) {
    const columnStart = item.column.start;
    const rowStart = item.row.start;
    if (columnStart === undefined || rowStart === undefined) continue;

    const columnSpan = item.column.span;
    const rowSpan = item.row.span;
    guardedEnd(columnStart, columnSpan, 'column', item.key);
    guardedEnd(rowStart, rowSpan, 'row', item.key);
    register(
      {
        key: item.key,
        sourceIndex: item.sourceIndex,
        columnStart,
        columnSpan,
        rowStart,
        rowSpan,
      },
      options.overlap === GridOverlapPolicy.Allow,
    );
  }

  for (const item of items) {
    const { start: columnStart, span: columnSpan } = item.column;
    const { start: rowStart, span: rowSpan } = item.row;
    if ((columnStart !== undefined) === (rowStart !== undefined)) continue;
    if (rowStart !== undefined) {
      const rowEnd = guardedEnd(rowStart, rowSpan, 'row', item.key);
      rowCount = Math.max(rowCount, rowEnd);
      let resolvedColumnStart = 0;

      for (;;) {
        const columnEnd = guardedEnd(resolvedColumnStart, columnSpan, 'column', item.key);
        const collision = firstOverlap({ columnStart: resolvedColumnStart, columnEnd, rowStart, rowEnd });
        if (collision === undefined) break;
        resolvedColumnStart = collision.columnEnd;
      }

      register(
        {
          key: item.key,
          sourceIndex: item.sourceIndex,
          columnStart: resolvedColumnStart,
          columnSpan,
          rowStart,
          rowSpan,
        },
        true,
      );
    } else if (columnStart !== undefined) {
      const columnEnd = guardedEnd(columnStart, columnSpan, 'column', item.key);
      columnCount = Math.max(columnCount, columnEnd);
      let resolvedRowStart = 0;

      for (;;) {
        const rowEnd = guardedEnd(resolvedRowStart, rowSpan, 'row', item.key);
        const collision = firstOverlap({ columnStart, columnEnd, rowStart: resolvedRowStart, rowEnd });
        if (collision === undefined) break;
        resolvedRowStart = collision.rowEnd;
      }

      register(
        {
          key: item.key,
          sourceIndex: item.sourceIndex,
          columnStart,
          columnSpan,
          rowStart: resolvedRowStart,
          rowSpan,
        },
        true,
      );
    }
  }

  let cursorColumn = 0;
  let cursorRow = 0;

  for (const item of items) {
    if (item.column.start !== undefined || item.row.start !== undefined) continue;

    const columnSpan = item.column.span;
    const rowSpan = item.row.span;
    if (options.autoFlow === GridAutoFlow.Row) {
      guardedEnd(0, columnSpan, 'column', item.key);
      columnCount = Math.max(columnCount, columnSpan);
    } else {
      guardedEnd(0, rowSpan, 'row', item.key);
      rowCount = Math.max(rowCount, rowSpan);
    }

    for (;;) {
      if (options.autoFlow === GridAutoFlow.Row && cursorColumn > columnCount - columnSpan) {
        cursorColumn = 0;
        cursorRow += 1;
      }

      if (options.autoFlow === GridAutoFlow.Column && cursorRow > rowCount - rowSpan) {
        cursorRow = 0;
        cursorColumn += 1;
      }

      const columnEnd = guardedEnd(cursorColumn, columnSpan, 'column', item.key);
      const rowEnd = guardedEnd(cursorRow, rowSpan, 'row', item.key);
      const collision = firstOverlap({ columnStart: cursorColumn, columnEnd, rowStart: cursorRow, rowEnd });
      if (collision === undefined) break;
      if (options.autoFlow === GridAutoFlow.Row) cursorColumn = collision.columnEnd;
      else cursorRow = collision.rowEnd;
    }

    const placement = {
      key: item.key,
      sourceIndex: item.sourceIndex,
      columnStart: cursorColumn,
      columnSpan,
      rowStart: cursorRow,
      rowSpan,
    };
    register(placement, true);
    if (options.autoFlow === GridAutoFlow.Row) cursorColumn += columnSpan;
    else cursorRow += rowSpan;
  }

  return {
    columnCount,
    rowCount,
    items: resolved,
  };
};
