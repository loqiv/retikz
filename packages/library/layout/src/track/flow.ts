import type { BoundsInsets, BoundsRect } from '@retikz/math';

import type { IRLayoutTrackSize, LayoutTrackArtifact, LayoutTrackConstraint } from '../_layout';
import {
  LayoutAlignment,
  LayoutDistribution,
  alignedSlotStart,
  assertFiniteNonNegative,
  compensatedLayoutSum,
  outsetLayoutRect,
  applyFractionTrackSizes,
  calculateSpaceDistribution,
  calculateLayoutTrackProfiles,
  calculateLayoutTracks,
} from '../_layout';
import { RetikzLayoutError, RetikzLayoutErrorCode } from '../errors';
import { formFlexLines, calculateFlexLineMainProfile } from '../flex';
import type { FlexMainItem } from '../flex';
import type { CanonicalTrackLayoutTrack } from './resolve';
import { materializeTrackLayoutTracks } from './resolve';
import type { IRTrackLayoutTrack, TrackLayoutWrap } from './schema';
import { TrackLayoutDirection, TrackLayoutTrackScope } from './schema';

const ZERO_MARGIN: BoundsInsets = { top: 0, right: 0, bottom: 0, left: 0 };

/** 已测得最小与自然结构尺寸的单槽测量信息 */
export type TrackFlowMeasuredSlot = Readonly<{
  /** 槽位内容的最小结构尺寸 */
  minimum: Readonly<{
    /** 最小结构宽度 */
    width: number;
    /** 最小结构高度 */
    height: number;
  }>;
  /** 槽位内容的自然结构尺寸 */
  natural: Readonly<{
    /** 自然结构宽度 */
    width: number;
    /** 自然结构高度 */
    height: number;
  }>;
}>;

/** 多槽轨道流中的单个排布条目 */
export type TrackFlowItem = Readonly<{
  /** 条目的稳定身份键 */
  key: string;
  /** 对应作者数组的零基索引 */
  sourceIndex: number;
  /** 按槽位顺序排列的测量信息，空槽为 `null` */
  slots: ReadonlyArray<TrackFlowMeasuredSlot | null>;
  /** 可选的四边条目外边距，默认四边均为 `0` */
  margin?: BoundsInsets;
  /** 可选的条目级纵轴对齐覆写 */
  alignSelf?: LayoutAlignment;
}>;

/** 多槽轨道流纯几何求解器的配置选项 */
export type TrackFlowOptions = Readonly<{
  /** 条目排布主方向（垂直按列或水平按行） */
  direction: TrackLayoutDirection;
  /** 主轴超限时是否允许按整条折列或折行 */
  wrap: TrackLayoutWrap;
  /**
   * 内容驱动槽轨道的宽度对齐作用域
   * @default TrackLayoutTrackScope.Uniform
   */
  trackScope?: TrackLayoutTrackScope;
  /**
   * 可选显式槽轨道定义；省略或不足最大槽数时，槽 0 默认 `content(natural)` + `start`，其余槽默认 `1fr` + `stretch`
   * @default []
   */
  tracks?: ReadonlyArray<IRTrackLayoutTrack>;
  /** 条目内相邻槽之间的水平物理间距 */
  slotGap: number;
  /** 相邻行与相邻列之间的物理间距 */
  gap: Readonly<{
    /** 相邻两行之间的垂直物理间距 */
    row: number;
    /** 相邻两列之间的水平物理间距 */
    column: number;
  }>;
  /**
   * 条目内各槽在条目行高内的垂直对齐方式
   * @default LayoutAlignment.Start
   */
  alignItems?: LayoutAlignment;
  /**
   * 物理水平方向剩余空间分布方式
   * @default LayoutDistribution.Start
   */
  justifyContent?: LayoutDistribution;
  /**
   * 物理垂直方向剩余空间分布方式
   * @default LayoutDistribution.Start
   */
  alignContent?: LayoutDistribution;
  /** 主轴有限可用尺寸（垂直模式为高、水平模式为宽） */
  availableMainSize?: number;
  /** 交叉轴有限可用尺寸（垂直模式为宽、水平模式为高） */
  availableCrossSize?: number;
  /**
   * 最终规划在容器局部坐标系中的起点原点
   * @default { x: 0, y: 0 }
   */
  origin?: Readonly<{
    /** 起点水平坐标 */
    x: number;
    /** 起点垂直坐标 */
    y: number;
  }>;
}>;

/** 多槽轨道流中单条物理列或物理行的轮廓与轨道几何 */
export type TrackFlowLine = Readonly<{
  /** 当前行或列包含的输入项零基索引，保持输入顺序 */
  itemIndexes: ReadonlyArray<number>;
  /** 当前物理行或列在容器局部坐标系中的边界矩形 */
  bounds: BoundsRect;
  /** 当前物理行或列中已求解的槽轨道（`start` 为容器局部绝对 `x` 坐标） */
  tracks: ReadonlyArray<LayoutTrackArtifact>;
  /** 当前行或列的最小主轴尺寸 */
  minimumMainSize: number;
  /** 当前行或列的自然主轴尺寸 */
  naturalMainSize: number;
  /** 当前行或列的最小交叉轴尺寸 */
  minimumCrossSize: number;
  /** 当前行或列的自然交叉轴尺寸 */
  naturalCrossSize: number;
}>;

/** 单个条目求解后得到的外边距边界、条目边界与全部槽位矩形 */
export type TrackFlowItemSlots = Readonly<{
  /** 对应作者数组的零基索引 */
  sourceIndex: number;
  /** 所属物理行或列的零基索引 */
  lineIndex: number;
  /** 含条目外边距的外部边界矩形 */
  marginBounds: BoundsRect;
  /** 不含外边距的条目槽位总边界矩形 */
  itemBounds: BoundsRect;
  /** 与输入槽位等长的槽位矩形列表，空槽为 `null` */
  slots: ReadonlyArray<BoundsRect | null>;
}>;

/** 多槽轨道流纯几何求解规划 */
export type TrackFlowPlan = Readonly<{
  /** 覆盖全部条目与轨道的整体边界矩形 */
  bounds: BoundsRect;
  /** 按排布顺序排列的各物理列或物理行轮廓 */
  lines: ReadonlyArray<TrackFlowLine>;
  /** 与输入顺序一致的各条目及槽位定位结果 */
  slots: ReadonlyArray<TrackFlowItemSlots>;
  /** 整个轨道流的最小主轴尺寸 */
  minimumMainSize: number;
  /** 整个轨道流的自然主轴尺寸 */
  naturalMainSize: number;
  /** 整个轨道流的最小交叉轴尺寸 */
  minimumCrossSize: number;
  /** 整个轨道流的自然交叉轴尺寸 */
  naturalCrossSize: number;
}>;

/** 计算单个非空槽位最终矩形所需的轨道与对齐参数 */
type TrackSlotRectInput = Readonly<{
  /** 目标轨道的水平起始坐标 */
  trackStart: number;
  /** 目标轨道的分配宽度 */
  trackWidth: number;
  /** 所属条目的垂直起始坐标 */
  itemY: number;
  /** 所属条目的最终行高 */
  rowHeight: number;
  /** 当前槽位的测量尺寸信息 */
  slot: TrackFlowMeasuredSlot;
  /** 槽位在轨道宽度内的水平对齐方式 */
  justify: LayoutAlignment;
  /** 槽位在条目行高内的垂直对齐方式 */
  align: LayoutAlignment;
}>;

/** 按迭代方式求序列中的最大值，避免大数组展开触发参数数量上限 */
const maxOf = <TItem>(items: ReadonlyArray<TItem>, getValue: (item: TItem) => number, fallback = 0): number => {
  let result = fallback;
  for (const item of items) {
    const value = getValue(item);
    if (value > result) result = value;
  }
  return result;
};

/** 校验矩形四个数值均为有限数且宽高非负 */
const assertFiniteRect = (rect: BoundsRect, label: string): void => {
  if (
    !Number.isFinite(rect.x) ||
    !Number.isFinite(rect.y) ||
    !Number.isFinite(rect.width) ||
    !Number.isFinite(rect.height) ||
    rect.width < 0 ||
    rect.height < 0
  ) {
    throw new RetikzLayoutError({
      code: RetikzLayoutErrorCode.GeometryInvalid,
      message: `TrackFlow ${label} must be a finite non-negative rectangle`,
      details: { label, rect },
    });
  }
};

/** 校验最终规划中的所有坐标与尺寸均为有限有效值 */
const assertFinitePlan = (plan: TrackFlowPlan): void => {
  assertFiniteRect(plan.bounds, 'plan bounds');
  assertFiniteNonNegative(plan.minimumMainSize, 'minimum main size', 'TrackFlow ');
  assertFiniteNonNegative(plan.naturalMainSize, 'natural main size', 'TrackFlow ');
  assertFiniteNonNegative(plan.minimumCrossSize, 'minimum cross size', 'TrackFlow ');
  assertFiniteNonNegative(plan.naturalCrossSize, 'natural cross size', 'TrackFlow ');

  for (const [lineIndex, line] of plan.lines.entries()) {
    assertFiniteRect(line.bounds, `line ${lineIndex} bounds`);
    for (const [trackIndex, track] of line.tracks.entries()) {
      if (!Number.isFinite(track.start) || !Number.isFinite(track.size) || track.size < 0) {
        throw new RetikzLayoutError({
          code: RetikzLayoutErrorCode.GeometryInvalid,
          message: `TrackFlow line ${lineIndex} track ${trackIndex} must be finite`,
          details: { lineIndex, trackIndex, track },
        });
      }
    }
  }

  for (const [itemIndex, entry] of plan.slots.entries()) {
    assertFiniteRect(entry.marginBounds, `item ${itemIndex} margin bounds`);
    assertFiniteRect(entry.itemBounds, `item ${itemIndex} item bounds`);
    for (const [slotIndex, rect] of entry.slots.entries()) {
      if (rect !== null) assertFiniteRect(rect, `item ${itemIndex} slot ${slotIndex} bounds`);
    }
  }
};

/** 计算覆盖全部物理行/列的实际外接矩形（保留起点侧负向溢出） */
const boundsOfLines = (lines: ReadonlyArray<TrackFlowLine>, origin: Readonly<{ x: number; y: number }>): BoundsRect => {
  if (lines.length === 0) return { x: origin.x, y: origin.y, width: 0, height: 0 };

  let minX = Number.POSITIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;
  for (const line of lines) {
    minX = Math.min(minX, line.bounds.x);
    minY = Math.min(minY, line.bounds.y);
    maxX = Math.max(maxX, line.bounds.x + line.bounds.width);
    maxY = Math.max(maxY, line.bounds.y + line.bounds.height);
  }
  return { x: minX, y: minY, width: Math.max(0, maxX - minX), height: Math.max(0, maxY - minY) };
};

/** 校验轨道流输入数值均为有限非负数 */
const assertTrackFlowInputs = (options: TrackFlowOptions & Readonly<{ items: ReadonlyArray<TrackFlowItem> }>): void => {
  assertFiniteNonNegative(options.slotGap, 'slot gap', 'TrackFlow ');
  assertFiniteNonNegative(options.gap.row, 'row gap', 'TrackFlow ');
  assertFiniteNonNegative(options.gap.column, 'column gap', 'TrackFlow ');
  if (options.availableMainSize !== undefined) {
    assertFiniteNonNegative(options.availableMainSize, 'available main size', 'TrackFlow ');
  }
  if (options.availableCrossSize !== undefined) {
    assertFiniteNonNegative(options.availableCrossSize, 'available cross size', 'TrackFlow ');
  }
  if (options.origin !== undefined && (!Number.isFinite(options.origin.x) || !Number.isFinite(options.origin.y))) {
    throw new RetikzLayoutError({
      code: RetikzLayoutErrorCode.GeometryInvalid,
      message: 'TrackFlow origin must be finite',
      details: { origin: options.origin },
    });
  }

  for (const [itemIndex, item] of options.items.entries()) {
    const margin = item.margin ?? ZERO_MARGIN;
    assertFiniteNonNegative(margin.top, `item ${itemIndex} margin top`, 'TrackFlow ');
    assertFiniteNonNegative(margin.right, `item ${itemIndex} margin right`, 'TrackFlow ');
    assertFiniteNonNegative(margin.bottom, `item ${itemIndex} margin bottom`, 'TrackFlow ');
    assertFiniteNonNegative(margin.left, `item ${itemIndex} margin left`, 'TrackFlow ');
    for (const [slotIndex, slot] of item.slots.entries()) {
      if (slot === null) continue;
      assertFiniteNonNegative(slot.minimum.width, `item ${itemIndex} slot ${slotIndex} minimum width`, 'TrackFlow ');
      assertFiniteNonNegative(slot.minimum.height, `item ${itemIndex} slot ${slotIndex} minimum height`, 'TrackFlow ');
      assertFiniteNonNegative(slot.natural.width, `item ${itemIndex} slot ${slotIndex} natural width`, 'TrackFlow ');
      assertFiniteNonNegative(slot.natural.height, `item ${itemIndex} slot ${slotIndex} natural height`, 'TrackFlow ');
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

/** 计算条目各非空槽在最小或自然模式下的最大高度 */
const itemContentHeightOf = (item: TrackFlowItem, mode: 'minimum' | 'natural'): number => {
  let height = 0;
  for (const slot of item.slots) {
    if (slot !== null) height = Math.max(height, slot[mode].height);
  }
  return height;
};

/** 按条目实际存在的槽位稀疏聚合轨道内容尺寸约束（O(实际槽位总数)） */
const constraintsForItems = (
  items: ReadonlyArray<TrackFlowItem>,
  itemIndexes: ReadonlyArray<number>,
  slotCount: number,
): Array<LayoutTrackConstraint> => {
  const bySlot = new Map<number, { min: number; nat: number }>();
  for (const itemIndex of itemIndexes) {
    const itemSlots = items[itemIndex].slots;
    const limit = Math.min(itemSlots.length, slotCount);
    for (let slotIndex = 0; slotIndex < limit; slotIndex += 1) {
      const slot = itemSlots[slotIndex];
      if (slot === null) continue;
      const existing = bySlot.get(slotIndex);
      if (existing === undefined) {
        bySlot.set(slotIndex, { min: slot.minimum.width, nat: slot.natural.width });
      } else {
        if (slot.minimum.width > existing.min) existing.min = slot.minimum.width;
        if (slot.natural.width > existing.nat) existing.nat = slot.natural.width;
      }
    }
  }

  return Array.from(bySlot.entries())
    .sort(([a], [b]) => a - b)
    .map(([start, value]) => ({ start, span: 1, minimum: value.min, natural: value.nat }));
};

/** 计算一段连续轨道加上其间固定槽间距后的总宽度 */
const spanWidthOf = (sizes: ReadonlyArray<number>, count: number, slotGap: number): number => {
  if (count <= 0) return 0;
  return compensatedLayoutSum([...sizes.slice(0, count), Math.max(0, count - 1) * slotGap]);
};

/** 计算条目内部基于已定轨道宽的宽度（尾部缺失槽且无显式非内容轨时不追加多余 `slotGap`） */
const itemInnerWidthOf = (
  item: TrackFlowItem,
  trackDefs: ReadonlyArray<IRLayoutTrackSize>,
  trackSizes: ReadonlyArray<number>,
  slotGap: number,
): number => {
  const count = activeTrackCountOf(trackDefs, lastNonNullSlotIndex(item.slots) + 1);
  return spanWidthOf(trackSizes, Math.min(count, trackSizes.length), slotGap);
};

/** 计算条目水平方向外边距总和 */
const marginXOf = (item: TrackFlowItem): number => {
  const margin = item.margin ?? ZERO_MARGIN;
  return compensatedLayoutSum([margin.left, margin.right]);
};

/** 计算条目垂直方向外边距总和 */
const marginYOf = (item: TrackFlowItem): number => {
  const margin = item.margin ?? ZERO_MARGIN;
  return compensatedLayoutSum([margin.top, margin.bottom]);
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

/**
 * 根据轨道配置与单条测量信息计算单个非空槽位在目标轨道中的最终矩形
 * @param input 轨道范围、条目行高、槽位测量尺寸及水平与垂直对齐方式
 * @returns 对齐后的槽位最终边界矩形
 */
const slotRectOf = (input: TrackSlotRectInput): BoundsRect => {
  const width = input.justify === LayoutAlignment.Stretch ? input.trackWidth : input.slot.natural.width;
  const height = input.align === LayoutAlignment.Stretch ? input.rowHeight : input.slot.natural.height;
  return {
    x: alignedSlotStart(input.trackStart, input.trackWidth, width, input.justify),
    y: alignedSlotStart(input.itemY, input.rowHeight, height, input.align),
    width,
    height,
  };
};

/** 构造所有条目在水平模式下的初始轨道宽度与外部主轴尺寸项 */
const horizontalItemMetrics = (
  items: ReadonlyArray<TrackFlowItem>,
  canonicalTracks: ReadonlyArray<CanonicalTrackLayoutTrack>,
  trackScope: TrackLayoutTrackScope,
  slotGap: number,
  finiteX: boolean,
): {
  trackDefs: ReadonlyArray<IRLayoutTrackSize>;
  itemTrackNaturals: Array<Array<number>>;
  mainItems: Array<FlexMainItem>;
} => {
  const trackDefs = canonicalTracks.map(track => track.size);
  const allIndexes = items.map((_, index) => index);
  const shared =
    trackScope === TrackLayoutTrackScope.Uniform && trackDefs.length > 0
      ? calculateLayoutTrackProfiles(trackDefs, constraintsForItems(items, allIndexes, trackDefs.length), finiteX)
      : undefined;

  const itemTrackNaturals: Array<Array<number>> = [];
  const mainItems: Array<FlexMainItem> = [];

  for (const [index, item] of items.entries()) {
    const activeCount = activeTrackCountOf(trackDefs, lastNonNullSlotIndex(item.slots) + 1);
    let minTracks: Array<number>;
    let natTracks: Array<number>;
    if (shared !== undefined) {
      minTracks = shared.minimum.slice(0, activeCount);
      natTracks = shared.natural.slice(0, activeCount);
    } else {
      const localDefs = trackDefs.slice(0, activeCount);
      const localSolved = calculateLayoutTrackProfiles(
        localDefs,
        constraintsForItems(items, [index], activeCount),
        finiteX,
      );
      minTracks = localSolved.minimum;
      natTracks = localSolved.natural;
    }

    const margin = item.margin ?? ZERO_MARGIN;
    const minInner = spanWidthOf(minTracks, activeCount, slotGap);
    const natInner = spanWidthOf(natTracks, activeCount, slotGap);
    itemTrackNaturals.push(natTracks);
    mainItems.push({
      key: item.key,
      sourceIndex: item.sourceIndex,
      flexBaseSlot: natInner,
      min: minInner,
      grow: 0,
      shrink: 0,
      marginStart: margin.left,
      marginEnd: margin.right,
    });
  }

  return { trackDefs, itemTrackNaturals, mainItems };
};

/** 构造所有条目在垂直模式下的主轴（物理 `y`）尺寸项 */
const verticalMainItems = (items: ReadonlyArray<TrackFlowItem>): Array<FlexMainItem> =>
  items.map(item => {
    const margin = item.margin ?? ZERO_MARGIN;
    return {
      key: item.key,
      sourceIndex: item.sourceIndex,
      flexBaseSlot: itemContentHeightOf(item, 'natural'),
      min: itemContentHeightOf(item, 'minimum'),
      grow: 0,
      shrink: 0,
      marginStart: margin.top,
      marginEnd: margin.bottom,
    };
  });

/**
 * 计算多槽轨道流沿主轴方向的最小与自然固有尺寸轮廓
 * @param options 轨道流配置选项与待排布条目列表
 * @returns 主轴最小尺寸与自然尺寸轮廓
 * @throws {RetikzLayoutError} 当输入间距、尺寸或坐标非有限非负时抛出 `RetikzLayoutErrorCode.GeometryInvalid`
 */
export const calculateTrackFlowIntrinsicMainProfile = (
  options: TrackFlowOptions & Readonly<{ items: ReadonlyArray<TrackFlowItem> }>,
): Readonly<{ minimum: number; natural: number }> => {
  assertTrackFlowInputs(options);

  const explicitTrackCount = options.tracks?.length ?? 0;
  const maxItemSlotCount = options.items.reduce((max, item) => Math.max(max, lastNonNullSlotIndex(item.slots) + 1), 0);
  const slotCount = Math.max(explicitTrackCount, maxItemSlotCount);
  if (options.items.length === 0) {
    if (options.direction === TrackLayoutDirection.Horizontal && slotCount > 0) {
      const tracks = materializeTrackLayoutTracks(options.tracks, slotCount).map(track => track.size);
      const solved = calculateLayoutTracks(tracks, [], {
        gap: options.slotGap,
        distribution: LayoutDistribution.Start,
      });
      return {
        minimum: spanWidthOf(solved.minimumProfile, slotCount, options.slotGap),
        natural: spanWidthOf(solved.naturalProfile, slotCount, options.slotGap),
      };
    }
    return { minimum: 0, natural: 0 };
  }

  const mainGap = options.direction === TrackLayoutDirection.Horizontal ? options.gap.column : options.gap.row;
  const trackScope = options.trackScope ?? TrackLayoutTrackScope.Uniform;
  const canonicalTracks = materializeTrackLayoutTracks(options.tracks, slotCount);
  const mainItems =
    options.direction === TrackLayoutDirection.Horizontal
      ? horizontalItemMetrics(options.items, canonicalTracks, trackScope, options.slotGap, false).mainItems
      : verticalMainItems(options.items);
  const indexes = options.items.map((_, index) => index);
  const unwrapped = calculateFlexLineMainProfile(mainItems, indexes, mainGap);
  if (options.wrap === 'nowrap') return unwrapped;

  return {
    minimum: maxOf(indexes, index => calculateFlexLineMainProfile(mainItems, [index], 0).minimum),
    natural: unwrapped.natural,
  };
};

/** 供编译管线使用的轻量级水平冻结规划（不分配未消费的槽位矩形） */
export type TrackFlowFrozenXLine = Readonly<{
  /** 当前行或列包含的输入项零基索引 */
  itemIndexes: ReadonlyArray<number>;
  /** 当前行或列在水平方向的总宽（垂直模式为列宽含外边距，水平模式为行宽） */
  width: number;
  /** 垂直模式下为本列共享的轨道宽度；空列表时为显式空轨宽度 */
  tracks: ReadonlyArray<number>;
}>;

/** 供编译管线直接消费的逐条冻结轨道宽度与行/列分组 */
export type TrackFlowFrozenX = Readonly<{
  /** 按物理顺序排列的行或列分组与轨宽 */
  lines: ReadonlyArray<TrackFlowFrozenXLine>;
  /** 按输入顺序对应的每个条目已冻结轨道宽度（长度即该条目的有效轨道数） */
  trackWidthsByItem: ReadonlyArray<ReadonlyArray<number>>;
  /** 水平方向最小固有内容宽 */
  minimumX: number;
  /** 水平方向自然固有内容宽 */
  naturalX: number;
}>;

type HorizontalLineWork = Readonly<{
  itemIndexes: ReadonlyArray<number>;
  mainProfile: Readonly<{ minimum: number; natural: number }>;
  minCross: number;
  natCross: number;
  activeCounts: ReadonlyArray<number>;
  itemFinalTracks: Array<Array<number>>;
  rowWidth: number;
}>;

type VerticalColumnWork = Readonly<{
  itemIndexes: ReadonlyArray<number>;
  mainProfile: Readonly<{ minimum: number; natural: number }>;
  colSlotCount: number;
  colDefs: ReadonlyArray<IRLayoutTrackSize>;
  minTracks: ReadonlyArray<number>;
  finalTracks: Array<number>;
  maxMarginLeft: number;
  maxMarginX: number;
  minCross: number;
  natCross: number;
}>;

/** 计算水平模式下的行分组与冻结轨道宽度（不分配槽位矩形） */
const solveHorizontalLineWork = (
  options: TrackFlowOptions & Readonly<{ items: ReadonlyArray<TrackFlowItem> }>,
  canonicalTracks: ReadonlyArray<CanonicalTrackLayoutTrack>,
  trackScope: TrackLayoutTrackScope,
): { lineWork: Array<HorizontalLineWork>; minimumX: number; naturalX: number } => {
  const { items, slotGap, gap } = options;
  const { trackDefs, itemTrackNaturals, mainItems } = horizontalItemMetrics(
    items,
    canonicalTracks,
    trackScope,
    slotGap,
    options.availableMainSize !== undefined,
  );
  const lineGroups = formFlexLines(mainItems, {
    wrap: options.wrap,
    gap: gap.column,
    ...(options.availableMainSize === undefined ? {} : { availableMainSize: options.availableMainSize }),
  });

  const lineWork: Array<HorizontalLineWork> = lineGroups.map(itemIndexes => {
    const mainProfile = calculateFlexLineMainProfile(mainItems, itemIndexes, gap.column);
    const minCross = maxOf(
      itemIndexes,
      index => itemContentHeightOf(items[index], 'minimum') + marginYOf(items[index]),
    );
    const natCross = maxOf(
      itemIndexes,
      index => itemContentHeightOf(items[index], 'natural') + marginYOf(items[index]),
    );

    const activeCounts = itemIndexes.map(index =>
      activeTrackCountOf(trackDefs, lastNonNullSlotIndex(items[index].slots) + 1),
    );
    const itemFinalTracks = itemIndexes.map((index, pos) => [...itemTrackNaturals[index].slice(0, activeCounts[pos])]);

    if (options.availableMainSize !== undefined) {
      const fixedGaps = compensatedLayoutSum([
        Math.max(0, itemIndexes.length - 1) * gap.column,
        ...itemIndexes.map((index, pos) => marginXOf(items[index]) + Math.max(0, activeCounts[pos] - 1) * slotGap),
      ]);
      solveMultiGroupFractions(
        itemFinalTracks.map((sizes, pos) => ({ trackDefs: trackDefs.slice(0, activeCounts[pos]), sizes })),
        Math.max(0, options.availableMainSize - fixedGaps),
      );
    }

    const rowWidth = compensatedLayoutSum([
      Math.max(0, itemIndexes.length - 1) * gap.column,
      ...itemIndexes.map(
        (index, pos) => marginXOf(items[index]) + spanWidthOf(itemFinalTracks[pos], activeCounts[pos], slotGap),
      ),
    ]);

    return { itemIndexes, mainProfile, minCross, natCross, activeCounts, itemFinalTracks, rowWidth };
  });

  return {
    lineWork,
    minimumX: maxOf(lineWork, line => line.mainProfile.minimum),
    naturalX: maxOf(lineWork, line => line.mainProfile.natural),
  };
};

/** 计算垂直模式下的列分组与冻结轨道宽度（不分配槽位矩形） */
const solveVerticalColumnWork = (
  options: TrackFlowOptions & Readonly<{ items: ReadonlyArray<TrackFlowItem> }>,
  canonicalTracks: ReadonlyArray<CanonicalTrackLayoutTrack>,
  trackScope: TrackLayoutTrackScope,
  slotCount: number,
): { colWork: Array<VerticalColumnWork>; colWidths: Array<number>; minimumX: number; naturalX: number } => {
  const { items, slotGap, gap } = options;
  const trackDefs = canonicalTracks.map(track => track.size);
  const mainItems = verticalMainItems(items);
  const lineGroups = formFlexLines(mainItems, {
    wrap: options.wrap,
    gap: gap.row,
    ...(options.availableMainSize === undefined ? {} : { availableMainSize: options.availableMainSize }),
  });

  const allIndexes = items.map((_, index) => index);
  const finiteX = options.availableCrossSize !== undefined;
  const shared =
    trackScope === TrackLayoutTrackScope.Uniform && slotCount > 0
      ? calculateLayoutTrackProfiles(trackDefs, constraintsForItems(items, allIndexes, slotCount), finiteX)
      : undefined;

  const colWork: Array<VerticalColumnWork> = lineGroups.map(itemIndexes => {
    const mainProfile = calculateFlexLineMainProfile(mainItems, itemIndexes, gap.row);
    const maxColSlotCount = maxOf(itemIndexes, index => lastNonNullSlotIndex(items[index].slots) + 1);
    const colSlotCount = activeTrackCountOf(trackDefs, maxColSlotCount);
    const colDefs = trackDefs.slice(0, colSlotCount);
    let minTracks: Array<number>;
    let natTracks: Array<number>;
    if (shared !== undefined) {
      minTracks = shared.minimum.slice(0, colSlotCount);
      natTracks = shared.natural.slice(0, colSlotCount);
    } else {
      const localSolved = calculateLayoutTrackProfiles(
        colDefs,
        constraintsForItems(items, itemIndexes, colSlotCount),
        finiteX,
      );
      minTracks = localSolved.minimum;
      natTracks = localSolved.natural;
    }

    const maxMarginLeft = maxOf(itemIndexes, index => (items[index].margin ?? ZERO_MARGIN).left);
    const maxMarginRight = maxOf(itemIndexes, index => (items[index].margin ?? ZERO_MARGIN).right);
    const maxMarginX = compensatedLayoutSum([maxMarginLeft, maxMarginRight]);
    const minCross = spanWidthOf(minTracks, colSlotCount, slotGap) + maxMarginX;
    const natCross = spanWidthOf(natTracks, colSlotCount, slotGap) + maxMarginX;

    return {
      itemIndexes,
      mainProfile,
      colSlotCount,
      colDefs,
      minTracks,
      finalTracks: [...natTracks],
      maxMarginLeft,
      maxMarginX,
      minCross,
      natCross,
    };
  });

  if (options.availableCrossSize !== undefined) {
    const fixedGaps = compensatedLayoutSum([
      Math.max(0, colWork.length - 1) * gap.column,
      ...colWork.map(col => col.maxMarginX + Math.max(0, col.colSlotCount - 1) * slotGap),
    ]);
    solveMultiGroupFractions(
      colWork.map(col => ({ trackDefs: col.colDefs, sizes: col.finalTracks })),
      Math.max(0, options.availableCrossSize - fixedGaps),
    );
  }

  const colWidths = colWork.map(col => spanWidthOf(col.finalTracks, col.colSlotCount, slotGap) + col.maxMarginX);
  const minimumX = compensatedLayoutSum([
    ...colWork.map(col => col.minCross),
    Math.max(0, colWork.length - 1) * gap.column,
  ]);
  const naturalX = compensatedLayoutSum([
    ...colWork.map(col => col.natCross),
    Math.max(0, colWork.length - 1) * gap.column,
  ]);

  return { colWork, colWidths, minimumX, naturalX };
};

/** 供编译管线使用的轻量级水平轨道宽冻结入口，直接返回逐条轨道宽度而不构造槽位矩形 */
export const solveTrackFlowFrozenX = (
  options: TrackFlowOptions & Readonly<{ items: ReadonlyArray<TrackFlowItem> }>,
): TrackFlowFrozenX => {
  assertTrackFlowInputs(options);

  const trackScope = options.trackScope ?? TrackLayoutTrackScope.Uniform;
  const explicitTrackCount = options.tracks?.length ?? 0;
  const maxItemSlotCount = maxOf(options.items, item => lastNonNullSlotIndex(item.slots) + 1);
  const slotCount = Math.max(explicitTrackCount, maxItemSlotCount);
  const canonicalTracks = materializeTrackLayoutTracks(options.tracks, slotCount);

  if (options.items.length === 0) {
    const trackDefs = canonicalTracks.map(track => track.size);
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
    const width = spanWidthOf(solved.sizes, activeEmptyTracks, options.slotGap);
    return {
      lines: [{ itemIndexes: [], width, tracks: solved.sizes }],
      trackWidthsByItem: [],
      minimumX: spanWidthOf(solved.minimumProfile, activeEmptyTracks, options.slotGap),
      naturalX: spanWidthOf(solved.naturalProfile, activeEmptyTracks, options.slotGap),
    };
  }

  const trackWidthsByItem: Array<Array<number>> = Array.from({ length: options.items.length }, () => []);
  if (options.direction === TrackLayoutDirection.Horizontal) {
    const { lineWork, minimumX, naturalX } = solveHorizontalLineWork(options, canonicalTracks, trackScope);
    const lines = lineWork.map(line => {
      for (const [pos, itemIndex] of line.itemIndexes.entries()) {
        trackWidthsByItem[itemIndex] = line.itemFinalTracks[pos];
      }
      return { itemIndexes: line.itemIndexes, width: line.rowWidth, tracks: [] };
    });
    return { lines, trackWidthsByItem, minimumX, naturalX };
  }

  const { colWork, colWidths, minimumX, naturalX } = solveVerticalColumnWork(
    options,
    canonicalTracks,
    trackScope,
    slotCount,
  );
  const lines = colWork.map((col, index) => {
    for (const itemIndex of col.itemIndexes) {
      const activeCount = activeTrackCountOf(col.colDefs, lastNonNullSlotIndex(options.items[itemIndex].slots) + 1);
      trackWidthsByItem[itemIndex] = col.finalTracks.slice(0, activeCount);
    }
    return { itemIndexes: col.itemIndexes, width: colWidths[index], tracks: col.finalTracks };
  });
  return { lines, trackWidthsByItem, minimumX, naturalX };
};

/**
 * 求解多槽轨道流的完整纯几何布局规划，包含行/列分组、轨道起点与宽度以及所有条目与槽位矩形
 * @param options 轨道流配置选项与待排布条目列表
 * @returns 包含整体边界、各物理行/列轮廓与全部槽位定位结果的纯几何规划
 * @throws {RetikzLayoutError} 当输入间距、尺寸、坐标或算术结果非有限非负时抛出 `RetikzLayoutErrorCode.GeometryInvalid`
 */
export const solveTrackFlowPlan = (
  options: TrackFlowOptions & Readonly<{ items: ReadonlyArray<TrackFlowItem> }>,
): TrackFlowPlan => {
  assertTrackFlowInputs(options);

  const origin = options.origin ?? { x: 0, y: 0 };
  const trackScope = options.trackScope ?? TrackLayoutTrackScope.Uniform;
  const alignItems = options.alignItems ?? LayoutAlignment.Start;
  const justifyContent = options.justifyContent ?? LayoutDistribution.Start;
  const alignContent = options.alignContent ?? LayoutDistribution.Start;
  const explicitTrackCount = options.tracks?.length ?? 0;
  const maxItemSlotCount = options.items.reduce((max, item) => Math.max(max, lastNonNullSlotIndex(item.slots) + 1), 0);
  const slotCount = Math.max(explicitTrackCount, maxItemSlotCount);
  const canonicalTracks = materializeTrackLayoutTracks(options.tracks, slotCount);

  if (options.items.length === 0) {
    const trackDefs = canonicalTracks.map(track => track.size);
    const activeEmptyTracks = activeTrackCountOf(trackDefs, 0);
    if (activeEmptyTracks === 0) {
      return {
        bounds: { x: origin.x, y: origin.y, width: 0, height: 0 },
        lines: [],
        slots: [],
        minimumMainSize: 0,
        naturalMainSize: 0,
        minimumCrossSize: 0,
        naturalCrossSize: 0,
      };
    }

    const availableX =
      options.direction === TrackLayoutDirection.Horizontal ? options.availableMainSize : options.availableCrossSize;
    const solved = calculateLayoutTracks(trackDefs.slice(0, activeEmptyTracks), [], {
      gap: options.slotGap,
      ...(availableX === undefined ? {} : { availableSize: availableX }),
      distribution: LayoutDistribution.Start,
    });
    const totalWidth = spanWidthOf(solved.sizes, activeEmptyTracks, options.slotGap);
    const xDistribution =
      availableX === undefined
        ? { leading: 0, between: 0 }
        : calculateSpaceDistribution(justifyContent, availableX - totalWidth, 1);
    let cursorX = origin.x + xDistribution.leading;
    const tracks: Array<LayoutTrackArtifact> = solved.sizes.map(size => {
      const artifact = { start: cursorX, size };
      cursorX += size + options.slotGap;
      return artifact;
    });
    const minW = spanWidthOf(solved.minimumProfile, activeEmptyTracks, options.slotGap);
    const natW = spanWidthOf(solved.naturalProfile, activeEmptyTracks, options.slotGap);
    const lineBounds: BoundsRect = { x: origin.x + xDistribution.leading, y: origin.y, width: totalWidth, height: 0 };
    const emptyPlan: TrackFlowPlan = {
      bounds: lineBounds,
      lines: [
        {
          itemIndexes: [],
          bounds: lineBounds,
          tracks,
          minimumMainSize: options.direction === TrackLayoutDirection.Horizontal ? minW : 0,
          naturalMainSize: options.direction === TrackLayoutDirection.Horizontal ? natW : 0,
          minimumCrossSize: options.direction === TrackLayoutDirection.Horizontal ? 0 : minW,
          naturalCrossSize: options.direction === TrackLayoutDirection.Horizontal ? 0 : natW,
        },
      ],
      slots: [],
      minimumMainSize: options.direction === TrackLayoutDirection.Horizontal ? minW : 0,
      naturalMainSize: options.direction === TrackLayoutDirection.Horizontal ? natW : 0,
      minimumCrossSize: options.direction === TrackLayoutDirection.Horizontal ? 0 : minW,
      naturalCrossSize: options.direction === TrackLayoutDirection.Horizontal ? 0 : natW,
    };
    assertFinitePlan(emptyPlan);
    return emptyPlan;
  }

  if (options.direction === TrackLayoutDirection.Horizontal) {
    const horizontalPlan = solveHorizontalTrackFlow({
      options,
      origin,
      trackScope,
      alignItems,
      justifyContent,
      alignContent,
      canonicalTracks,
    });
    assertFinitePlan(horizontalPlan);
    return horizontalPlan;
  }

  const verticalPlan = solveVerticalTrackFlow({
    options,
    origin,
    trackScope,
    alignItems,
    justifyContent,
    alignContent,
    slotCount,
    canonicalTracks,
  });
  assertFinitePlan(verticalPlan);
  return verticalPlan;
};

type FlowSolveContext = Readonly<{
  options: TrackFlowOptions & Readonly<{ items: ReadonlyArray<TrackFlowItem> }>;
  origin: Readonly<{ x: number; y: number }>;
  trackScope: TrackLayoutTrackScope;
  alignItems: LayoutAlignment;
  justifyContent: LayoutDistribution;
  alignContent: LayoutDistribution;
  canonicalTracks: ReadonlyArray<CanonicalTrackLayoutTrack>;
}>;

/** 求解水平排布模式的多槽轨道流 */
const solveHorizontalTrackFlow = (context: FlowSolveContext): TrackFlowPlan => {
  const { options, origin, trackScope, alignItems, justifyContent, alignContent, canonicalTracks } = context;
  const { items, slotGap, gap } = options;
  const { lineWork, minimumX, naturalX } = solveHorizontalLineWork(options, canonicalTracks, trackScope);

  const totalNaturalHeight = compensatedLayoutSum([
    ...lineWork.map(line => line.natCross),
    Math.max(0, lineWork.length - 1) * gap.row,
  ]);
  const totalMinimumHeight = compensatedLayoutSum([
    ...lineWork.map(line => line.minCross),
    Math.max(0, lineWork.length - 1) * gap.row,
  ]);
  const yDistribution =
    options.availableCrossSize === undefined
      ? { leading: 0, between: 0 }
      : calculateSpaceDistribution(alignContent, options.availableCrossSize - totalNaturalHeight, lineWork.length);

  const lines: Array<TrackFlowLine> = [];
  const slots: Array<TrackFlowItemSlots> = Array.from({ length: items.length });
  let rowY = origin.y + yDistribution.leading;

  for (const [lineIndex, line] of lineWork.entries()) {
    const xDistribution =
      options.availableMainSize === undefined
        ? { leading: 0, between: 0 }
        : calculateSpaceDistribution(
            justifyContent,
            options.availableMainSize - line.rowWidth,
            line.itemIndexes.length,
          );
    let cursorX = origin.x + xDistribution.leading;
    const lineTracks: Array<LayoutTrackArtifact> = [];

    for (const [pos, itemIndex] of line.itemIndexes.entries()) {
      const item = items[itemIndex];
      const margin = item.margin ?? ZERO_MARGIN;
      const itemX = cursorX + margin.left;
      const itemY = rowY + margin.top;
      const rowHeight = itemContentHeightOf(item, 'natural');
      const itemAlign = item.alignSelf ?? alignItems;
      const activeCount = line.activeCounts[pos];
      const trackSizes = line.itemFinalTracks[pos];
      const itemSlotRects: Array<BoundsRect | null> = Array.from({ length: item.slots.length }, () => null);

      let trackX = itemX;
      for (let trackIndex = 0; trackIndex < activeCount; trackIndex += 1) {
        const trackWidth = trackSizes[trackIndex];
        lineTracks.push({ start: trackX, size: trackWidth });
        if (trackIndex < item.slots.length) {
          const measured = item.slots[trackIndex];
          if (measured !== null) {
            itemSlotRects[trackIndex] = slotRectOf({
              trackStart: trackX,
              trackWidth,
              itemY,
              rowHeight,
              slot: measured,
              justify: canonicalTracks[trackIndex].justify,
              align: itemAlign,
            });
          }
        }
        trackX += trackWidth + slotGap;
      }

      const itemInnerWidth = spanWidthOf(trackSizes, activeCount, slotGap);
      const itemBounds: BoundsRect = { x: itemX, y: itemY, width: itemInnerWidth, height: rowHeight };
      const marginBounds = outsetLayoutRect(itemBounds, margin);
      slots[itemIndex] = {
        sourceIndex: item.sourceIndex,
        lineIndex,
        marginBounds,
        itemBounds,
        slots: itemSlotRects,
      };
      cursorX += marginBounds.width + gap.column + xDistribution.between;
    }

    const lineStartX = origin.x + xDistribution.leading;
    const lineWidth = line.itemIndexes.length === 0 ? 0 : cursorX - gap.column - xDistribution.between - lineStartX;
    lines.push({
      itemIndexes: line.itemIndexes,
      bounds: { x: lineStartX, y: rowY, width: Math.max(0, lineWidth), height: line.natCross },
      tracks: lineTracks,
      minimumMainSize: line.mainProfile.minimum,
      naturalMainSize: line.mainProfile.natural,
      minimumCrossSize: line.minCross,
      naturalCrossSize: line.natCross,
    });
    rowY += line.natCross + gap.row + yDistribution.between;
  }

  return {
    bounds: boundsOfLines(lines, origin),
    lines,
    slots,
    minimumMainSize: minimumX,
    naturalMainSize: naturalX,
    minimumCrossSize: totalMinimumHeight,
    naturalCrossSize: totalNaturalHeight,
  };
};

/** 求解垂直排布模式的多槽轨道流 */
const solveVerticalTrackFlow = (context: FlowSolveContext & Readonly<{ slotCount: number }>): TrackFlowPlan => {
  const { options, origin, trackScope, alignItems, justifyContent, alignContent, slotCount, canonicalTracks } = context;
  const { items, slotGap, gap } = options;
  const { colWork, colWidths, minimumX, naturalX } = solveVerticalColumnWork(
    options,
    canonicalTracks,
    trackScope,
    slotCount,
  );
  const totalSolvedWidth = compensatedLayoutSum([...colWidths, Math.max(0, colWork.length - 1) * gap.column]);
  const xDistribution =
    options.availableCrossSize === undefined
      ? { leading: 0, between: 0 }
      : calculateSpaceDistribution(justifyContent, options.availableCrossSize - totalSolvedWidth, colWork.length);

  const lines: Array<TrackFlowLine> = [];
  const slots: Array<TrackFlowItemSlots> = Array.from({ length: items.length });
  let columnX = origin.x + xDistribution.leading;

  for (const [lineIndex, col] of colWork.entries()) {
    const yDistribution =
      options.availableMainSize === undefined
        ? { leading: 0, between: 0 }
        : calculateSpaceDistribution(
            alignContent,
            options.availableMainSize - col.mainProfile.natural,
            col.itemIndexes.length,
          );
    const colTracks: Array<LayoutTrackArtifact> = [];
    let trackCursorX = columnX + col.maxMarginLeft;
    for (let trackIndex = 0; trackIndex < col.colSlotCount; trackIndex += 1) {
      const size = col.finalTracks[trackIndex];
      colTracks.push({ start: trackCursorX, size });
      trackCursorX += size + slotGap;
    }

    let itemY = origin.y + yDistribution.leading;
    for (const itemIndex of col.itemIndexes) {
      const item = items[itemIndex];
      const margin = item.margin ?? ZERO_MARGIN;
      const contentY = itemY + margin.top;
      const rowHeight = itemContentHeightOf(item, 'natural');
      const itemAlign = item.alignSelf ?? alignItems;
      const itemSlotRects: Array<BoundsRect | null> = Array.from({ length: item.slots.length }, () => null);
      const limit = Math.min(item.slots.length, col.colSlotCount);

      for (let trackIndex = 0; trackIndex < limit; trackIndex += 1) {
        const measured = item.slots[trackIndex];
        if (measured === null) continue;
        const track = colTracks[trackIndex];
        itemSlotRects[trackIndex] = slotRectOf({
          trackStart: track.start,
          trackWidth: track.size,
          itemY: contentY,
          rowHeight,
          slot: measured,
          justify: canonicalTracks[trackIndex].justify,
          align: itemAlign,
        });
      }

      const itemInnerWidth = itemInnerWidthOf(item, col.colDefs, col.finalTracks, slotGap);
      const itemBounds: BoundsRect = {
        x: columnX + col.maxMarginLeft,
        y: contentY,
        width: itemInnerWidth,
        height: rowHeight,
      };
      const marginBounds = outsetLayoutRect(itemBounds, margin);
      slots[itemIndex] = {
        sourceIndex: item.sourceIndex,
        lineIndex,
        marginBounds,
        itemBounds,
        slots: itemSlotRects,
      };
      itemY += marginBounds.height + gap.row + yDistribution.between;
    }

    const colStartY = origin.y + yDistribution.leading;
    const colHeight = col.itemIndexes.length === 0 ? 0 : itemY - gap.row - yDistribution.between - colStartY;
    lines.push({
      itemIndexes: col.itemIndexes,
      bounds: { x: columnX, y: colStartY, width: colWidths[lineIndex], height: Math.max(0, colHeight) },
      tracks: colTracks,
      minimumMainSize: col.mainProfile.minimum,
      naturalMainSize: col.mainProfile.natural,
      minimumCrossSize: col.minCross,
      naturalCrossSize: col.natCross,
    });
    columnX += colWidths[lineIndex] + gap.column + xDistribution.between;
  }

  return {
    bounds: boundsOfLines(lines, origin),
    lines,
    slots,
    minimumMainSize: maxOf(colWork, col => col.mainProfile.minimum),
    naturalMainSize: maxOf(colWork, col => col.mainProfile.natural),
    minimumCrossSize: minimumX,
    naturalCrossSize: naturalX,
  };
};

/** 按增量偏移平移单个矩形 */
const shiftRect = (rect: BoundsRect, delta: Readonly<{ x: number; y: number }>): BoundsRect => ({
  x: rect.x + delta.x,
  y: rect.y + delta.y,
  width: rect.width,
  height: rect.height,
});

/**
 * 将已求解的多槽轨道流规划按增量偏移整体平移，保持各轨道与槽位尺寸不变
 * @param plan 已求解的轨道流规划
 * @param delta 水平与垂直增量偏移量
 * @returns 同步平移整体边界、各行/列边界、轨道起点与全部槽位坐标后的新规划
 * @throws {RetikzLayoutError} 当偏移量不是有限数时抛出 `RetikzLayoutErrorCode.GeometryInvalid`
 */
export const translateTrackFlowPlan = (
  plan: TrackFlowPlan,
  delta: Readonly<{ x: number; y: number }>,
): TrackFlowPlan => {
  if (!Number.isFinite(delta.x) || !Number.isFinite(delta.y)) {
    throw new RetikzLayoutError({
      code: RetikzLayoutErrorCode.GeometryInvalid,
      message: 'TrackFlow translation delta must be finite',
      details: { delta },
    });
  }

  const translated: TrackFlowPlan = {
    ...plan,
    bounds: shiftRect(plan.bounds, delta),
    lines: plan.lines.map(line => ({
      ...line,
      bounds: shiftRect(line.bounds, delta),
      tracks: line.tracks.map(track => ({ start: track.start + delta.x, size: track.size })),
    })),
    slots: plan.slots.map(entry => ({
      ...entry,
      marginBounds: shiftRect(entry.marginBounds, delta),
      itemBounds: shiftRect(entry.itemBounds, delta),
      slots: entry.slots.map(slot => (slot === null ? null : shiftRect(slot, delta))),
    })),
  };
  assertFinitePlan(translated);
  return translated;
};
