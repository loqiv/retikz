import type { BoundsInsets } from '@retikz/math';

import type { IRLayoutTrackSize, LayoutTrackArtifact, LayoutTrackConstraint } from '../_layout';
import {
  LayoutDistribution,
  assertFiniteNonNegative,
  compensatedLayoutSum,
  applyFractionTrackSizes,
  calculateLayoutTrackProfiles,
  calculateLayoutTracks,
} from '../_layout';
import { formFlexLines, calculateFlexLineMainProfile } from '../flex';
import type { FlexMainItem } from '../flex';
import type { CanonicalTrackLayout } from './resolve';
import { TrackLayoutDirection, TrackLayoutTrackScope } from './schema';

/** 仅包含轨宽求解和折列所需的初测尺寸，不依赖编译句柄 */
export type MeasuredTrackSlot = Readonly<{
  minimum: Readonly<{ width: number; height: number }>;
  natural: Readonly<{ width: number; height: number }>;
}>;

type MeasuredTrackItem = Readonly<{
  key: string;
  margin: BoundsInsets;
  slots: ReadonlyArray<MeasuredTrackSlot | null>;
}>;

type TrackWidthInput = Pick<CanonicalTrackLayout, 'direction' | 'wrap' | 'trackScope' | 'slotGap' | 'gap'> &
  Readonly<{
    items: ReadonlyArray<MeasuredTrackItem>;
    trackDefs: ReadonlyArray<IRLayoutTrackSize>;
    availableMainSize?: number;
    availableCrossSize?: number;
  }>;

/** 按迭代方式求序列中的最大值，避免大数组展开触发参数数量上限 */
export const maxOf = <TItem>(items: ReadonlyArray<TItem>, getValue: (item: TItem, index: number) => number): number => {
  let result = 0;
  for (let index = 0; index < items.length; index += 1) {
    const value = getValue(items[index], index);
    if (value > result) result = value;
  }
  return result;
};

/** 校验轨道流输入数值均为有限非负数 */
const assertTrackLayoutInputs = (options: TrackWidthInput): void => {
  assertFiniteNonNegative(options.slotGap, 'slot gap', 'TrackLayout ');
  assertFiniteNonNegative(options.gap.row, 'row gap', 'TrackLayout ');
  assertFiniteNonNegative(options.gap.column, 'column gap', 'TrackLayout ');
  if (options.availableMainSize !== undefined) {
    assertFiniteNonNegative(options.availableMainSize, 'available main size', 'TrackLayout ');
  }
  if (options.availableCrossSize !== undefined) {
    assertFiniteNonNegative(options.availableCrossSize, 'available cross size', 'TrackLayout ');
  }

  for (const [itemIndex, item] of options.items.entries()) {
    const margin = item.margin;
    assertFiniteNonNegative(margin.top, `item ${itemIndex} margin top`, 'TrackLayout ');
    assertFiniteNonNegative(margin.right, `item ${itemIndex} margin right`, 'TrackLayout ');
    assertFiniteNonNegative(margin.bottom, `item ${itemIndex} margin bottom`, 'TrackLayout ');
    assertFiniteNonNegative(margin.left, `item ${itemIndex} margin left`, 'TrackLayout ');
    for (const [slotIndex, slot] of item.slots.entries()) {
      if (slot === null) continue;
      assertFiniteNonNegative(slot.minimum.width, `item ${itemIndex} slot ${slotIndex} minimum width`, 'TrackLayout ');
      assertFiniteNonNegative(
        slot.minimum.height,
        `item ${itemIndex} slot ${slotIndex} minimum height`,
        'TrackLayout ',
      );
      assertFiniteNonNegative(slot.natural.width, `item ${itemIndex} slot ${slotIndex} natural width`, 'TrackLayout ');
      assertFiniteNonNegative(
        slot.natural.height,
        `item ${itemIndex} slot ${slotIndex} natural height`,
        'TrackLayout ',
      );
    }
  }
};

/** 查找条目内最后一个非空槽的零基索引，无非空槽时返回 `-1` */
export const lastNonNullSlotIndex = (slots: ReadonlyArray<unknown>): number => {
  for (let index = slots.length - 1; index >= 0; index -= 1) {
    if (slots[index] !== null && slots[index] !== undefined) return index;
  }
  return -1;
};

/** 判断单条轨道在无内容贡献时是否仍具有显式非内容宽度语义（如固定宽、比例或固定下限） */
const hasExplicitNonContentTrack = (track: IRLayoutTrackSize): boolean =>
  track.kind === 'fixed' ||
  track.kind === 'fraction' ||
  (track.kind === 'minmax' && (track.min.kind === 'fixed' || track.max.kind === 'fraction'));

/** 计算在当前显式轨道与条目槽位下，尾部保留的有效轨道数（忽略尾部无内容且无显式非内容语义的纯 content 空轨） */
const activeTrackCountOf = (trackDefs: ReadonlyArray<IRLayoutTrackSize>, maxNonNullSlotCount: number): number => {
  let count = maxNonNullSlotCount;
  for (let index = trackDefs.length - 1; index >= maxNonNullSlotCount; index -= 1) {
    if (hasExplicitNonContentTrack(trackDefs[index])) {
      count = index + 1;
      break;
    }
  }
  return count;
};

/** 按条目实际存在的槽位稀疏聚合轨道内容尺寸约束（O(实际槽位总数)） */
const constraintsForItems = (
  items: ReadonlyArray<MeasuredTrackItem>,
  itemIndexes: Iterable<number>,
): Array<LayoutTrackConstraint> => {
  const bySlot: Array<LayoutTrackConstraint | undefined> = [];
  for (const index of itemIndexes) {
    for (const [start, slot] of items[index].slots.entries()) {
      if (slot === null) continue;
      const prior = bySlot[start];
      if (prior) {
        prior.minimum = Math.max(prior.minimum, slot.minimum.width);
        prior.natural = Math.max(prior.natural, slot.natural.width);
      } else {
        bySlot[start] = { start, span: 1, minimum: slot.minimum.width, natural: slot.natural.width };
      }
    }
  }
  return bySlot.filter(entry => entry !== undefined);
};

/** uniform 共享全局轮廓，其他模式按横排条目或整列求解；比例分配会修改自然宽，不能共用该数组 */
const createTrackProfileResolver = ({ trackDefs, items, trackScope }: TrackWidthInput, finiteX: boolean) => {
  const shared =
    trackScope === TrackLayoutTrackScope.Uniform
      ? calculateLayoutTrackProfiles(trackDefs, constraintsForItems(items, items.keys()), finiteX)
      : undefined;
  return (indexes: ReadonlyArray<number>, count: number) =>
    shared === undefined
      ? calculateLayoutTrackProfiles(trackDefs.slice(0, count), constraintsForItems(items, indexes), finiteX)
      : { minimum: shared.minimum.slice(0, count), natural: shared.natural.slice(0, count) };
};

/** 汇总连续尺寸与相邻间距，空列表不产生间距 */
export const sumWithGap = (sizes: ReadonlyArray<number>, gap: number): number =>
  compensatedLayoutSum([...sizes, Math.max(0, sizes.length - 1) * gap]);

/** 将连续的轨道尺寸投影到容器的水平坐标系 */
export const positionTracks = (
  sizes: ReadonlyArray<number>,
  start: number,
  gap: number,
): Array<LayoutTrackArtifact> => {
  let cursor = start;
  return sizes.map(size => {
    const track = { start: cursor, size };
    cursor += size + gap;
    return track;
  });
};

/** 计算条目水平方向外边距总和 */
const marginXOf = (item: MeasuredTrackItem): number => {
  const margin = item.margin;
  return compensatedLayoutSum([margin.left, margin.right]);
};

/** 在单组或多组扁平轨道上统一执行有限水平预算下的比例份额求解 */
const solveMultiGroupFractions = (
  groups: ReadonlyArray<Readonly<{ trackDefs: ReadonlyArray<IRLayoutTrackSize>; sizes: Array<number> }>>,
  availableForTracks: number,
): void => {
  const flatDefs: Array<IRLayoutTrackSize> = [];
  const flatSizes: Array<number> = [];
  for (const group of groups) {
    flatDefs.push(...group.trackDefs);
    flatSizes.push(...group.sizes);
  }
  if (flatDefs.length === 0) return;

  applyFractionTrackSizes(flatDefs, flatSizes, Math.max(0, availableForTracks));
  let offset = 0;
  for (const group of groups) {
    for (let index = 0; index < group.sizes.length; index += 1) {
      group.sizes[index] = flatSizes[offset + index];
    }

    offset += group.sizes.length;
  }
};

/** 水平模式按条目自然宽度分行，再在各行内分配比例轨道 */
const solveRows = (options: TrackWidthInput): TrackWidths => {
  const { items, trackDefs, slotGap, gap, availableMainSize } = options;
  const resolveProfiles = createTrackProfileResolver(options, availableMainSize !== undefined);
  const trackWidthsByItem: Array<Array<number>> = [];
  const mainItems: Array<FlexMainItem> = [];

  for (const [index, item] of items.entries()) {
    const activeCount = activeTrackCountOf(trackDefs, lastNonNullSlotIndex(item.slots) + 1);
    const { minimum: minTracks, natural: natTracks } = resolveProfiles([index], activeCount);
    const margin = item.margin;
    const minInner = sumWithGap(minTracks, slotGap);
    const natInner = sumWithGap(natTracks, slotGap);
    trackWidthsByItem.push(natTracks);
    mainItems.push({
      key: item.key,
      sourceIndex: index,
      flexBaseSlot: natInner,
      min: minInner,
      grow: 0,
      shrink: 0,
      marginStart: margin.left,
      marginEnd: margin.right,
    });
  }

  const groups = formFlexLines(mainItems, { wrap: options.wrap, gap: gap.column, availableMainSize });
  let minimumX = 0;
  let naturalX = 0;
  const lines = groups.map(itemIndexes => {
    const profile = calculateFlexLineMainProfile(mainItems, itemIndexes, gap.column);
    minimumX = Math.max(minimumX, profile.minimum);
    naturalX = Math.max(naturalX, profile.natural);
    const gaps = Math.max(0, itemIndexes.length - 1) * gap.column;
    if (availableMainSize !== undefined) {
      const fixed = compensatedLayoutSum([
        gaps,
        ...itemIndexes.map(
          index => marginXOf(items[index]) + Math.max(0, trackWidthsByItem[index].length - 1) * slotGap,
        ),
      ]);
      solveMultiGroupFractions(
        itemIndexes.map(index => {
          const sizes = trackWidthsByItem[index];
          return { trackDefs: trackDefs.slice(0, sizes.length), sizes };
        }),
        availableMainSize - fixed,
      );
    }
    const width = compensatedLayoutSum([
      gaps,
      ...itemIndexes.map(index => {
        const { left, right } = items[index].margin;
        return compensatedLayoutSum([left, sumWithGap(trackWidthsByItem[index], slotGap), right]);
      }),
    ]);
    return { itemIndexes, width, tracks: [], marginLeft: 0 };
  });
  return { lines, trackWidthsByItem, minimumX, naturalX };
};

/** 构造所有条目在垂直模式下的主轴（物理 `y`）尺寸项 */
const verticalMainItems = (items: ReadonlyArray<MeasuredTrackItem>): Array<FlexMainItem> =>
  items.map((item, index) => {
    const margin = item.margin;
    let minimum = 0;
    let natural = 0;
    for (const slot of item.slots) {
      if (slot !== null) {
        minimum = Math.max(minimum, slot.minimum.height);
        natural = Math.max(natural, slot.natural.height);
      }
    }
    return {
      key: item.key,
      sourceIndex: index,
      flexBaseSlot: natural,
      min: minimum,
      grow: 0,
      shrink: 0,
      marginStart: margin.top,
      marginEnd: margin.bottom,
    };
  });

/** 供编译管线使用的轻量级水平冻结规划（不分配未消费的槽位矩形） */
type TrackLineWidths = Readonly<{
  /** 当前行或列包含的输入项零基索引 */
  itemIndexes: ReadonlyArray<number>;
  /** 当前行或列在水平方向的总宽（垂直模式为列宽含外边距，水平模式为行宽） */
  width: number;
  /** 垂直模式下为本列共享的轨道宽度；空列表时为显式空轨宽度 */
  tracks: ReadonlyArray<number>;
  /** 纵排列内共用的左侧外边距 */
  marginLeft: number;
}>;

/** 供编译管线直接消费的逐条冻结轨道宽度与行/列分组 */
type TrackWidths = Readonly<{
  /** 按物理顺序排列的行或列分组与轨宽 */
  lines: ReadonlyArray<TrackLineWidths>;
  /** 按输入顺序对应的每个条目已冻结轨道宽度（长度即该条目的有效轨道数） */
  trackWidthsByItem: ReadonlyArray<ReadonlyArray<number>>;
  /** 水平方向最小固有内容宽 */
  minimumX: number;
  /** 水平方向自然固有内容宽 */
  naturalX: number;
}>;

type VerticalColumnWork = Readonly<{
  itemIndexes: ReadonlyArray<number>;
  colDefs: ReadonlyArray<IRLayoutTrackSize>;
  finalTracks: Array<number>;
  maxMarginLeft: number;
  maxMarginX: number;
  minCross: number;
  natCross: number;
}>;

/** 计算垂直模式下的列分组与冻结轨道宽度（不分配槽位矩形） */
const solveColumns = (options: TrackWidthInput): TrackWidths => {
  const { trackDefs, items, slotGap, gap } = options;

  const mainItems = verticalMainItems(items);
  const lineGroups = formFlexLines(mainItems, {
    wrap: options.wrap,
    gap: gap.row,
    availableMainSize: options.availableMainSize,
  });

  const resolveProfiles = createTrackProfileResolver(options, options.availableCrossSize !== undefined);
  const colWork: Array<VerticalColumnWork> = lineGroups.map(itemIndexes => {
    const maxColSlotCount = maxOf(itemIndexes, index => lastNonNullSlotIndex(items[index].slots) + 1);
    const colSlotCount = activeTrackCountOf(trackDefs, maxColSlotCount);
    const colDefs = trackDefs.slice(0, colSlotCount);
    const { minimum: minTracks, natural: natTracks } = resolveProfiles(itemIndexes, colSlotCount);
    let maxMarginLeft = 0;
    let maxMarginRight = 0;
    for (const index of itemIndexes) {
      const { left, right } = items[index].margin;
      maxMarginLeft = Math.max(maxMarginLeft, left);
      maxMarginRight = Math.max(maxMarginRight, right);
    }
    const maxMarginX = compensatedLayoutSum([maxMarginLeft, maxMarginRight]);
    const minCross = sumWithGap(minTracks, slotGap) + maxMarginX;
    const natCross = sumWithGap(natTracks, slotGap) + maxMarginX;

    return {
      itemIndexes,
      colDefs,
      finalTracks: natTracks,
      maxMarginLeft,
      maxMarginX,
      minCross,
      natCross,
    };
  });

  if (options.availableCrossSize !== undefined) {
    const fixedGaps = compensatedLayoutSum([
      Math.max(0, colWork.length - 1) * gap.column,
      ...colWork.map(col => col.maxMarginX + Math.max(0, col.finalTracks.length - 1) * slotGap),
    ]);
    solveMultiGroupFractions(
      colWork.map(col => ({ trackDefs: col.colDefs, sizes: col.finalTracks })),
      options.availableCrossSize - fixedGaps,
    );
  }

  const trackWidthsByItem: Array<Array<number>> = Array.from({ length: items.length });
  const lines = colWork.map(col => {
    for (const index of col.itemIndexes) {
      const count = activeTrackCountOf(col.colDefs, lastNonNullSlotIndex(items[index].slots) + 1);
      trackWidthsByItem[index] = count === col.finalTracks.length ? col.finalTracks : col.finalTracks.slice(0, count);
    }
    return {
      itemIndexes: col.itemIndexes,
      width: sumWithGap(col.finalTracks, slotGap) + col.maxMarginX,
      tracks: col.finalTracks,
      marginLeft: col.maxMarginLeft,
    };
  });
  const minimumX = sumWithGap(
    colWork.map(col => col.minCross),
    gap.column,
  );
  const naturalX = sumWithGap(
    colWork.map(col => col.natCross),
    gap.column,
  );

  return { lines, trackWidthsByItem, minimumX, naturalX };
};

/** 无条目时仅显式的非内容轨道及其前置轨道占用空间 */
const solveEmptyTracks = (options: TrackWidthInput): TrackWidths => {
  const { trackDefs } = options;
  const activeEmptyTracks = activeTrackCountOf(trackDefs, 0);
  if (activeEmptyTracks === 0) {
    return { lines: [], trackWidthsByItem: [], minimumX: 0, naturalX: 0 };
  }

  const availableX =
    options.direction === TrackLayoutDirection.Horizontal ? options.availableMainSize : options.availableCrossSize;
  const solved = calculateLayoutTracks(trackDefs.slice(0, activeEmptyTracks), [], {
    gap: options.slotGap,
    ...(availableX === undefined ? {} : { availableSize: availableX }),
    distribution: LayoutDistribution.Start,
  });
  const width = sumWithGap(solved.sizes, options.slotGap);
  return {
    lines: [{ itemIndexes: [], width, tracks: solved.sizes, marginLeft: 0 }],
    trackWidthsByItem: [],
    minimumX: sumWithGap(solved.minimumProfile, options.slotGap),
    naturalX: sumWithGap(solved.naturalProfile, options.slotGap),
  };
};

/** 供编译管线使用的轻量级水平轨道宽冻结入口，直接返回逐条轨道宽度而不构造槽位矩形 */
export const solveTrackWidths = (options: TrackWidthInput): TrackWidths => {
  assertTrackLayoutInputs(options);

  if (options.items.length === 0) return solveEmptyTracks(options);
  return options.direction === TrackLayoutDirection.Horizontal ? solveRows(options) : solveColumns(options);
};
