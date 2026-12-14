import type { IRChild } from '@retikz/core';
import { LayoutIntrinsicMode } from '@retikz/core';
import type { BoundsInsets } from '@retikz/math';

import type { CanonicalLayoutContainerBox, IRLayoutContainerBox, IRLayoutTrackSize } from '../_layout';
import { LayoutAlignment, resolveLayoutContainerBox, resolveLayoutItemMargin } from '../_layout';
import type { IRTrackLayout, IRTrackLayoutItem, IRTrackLayoutSlot, IRTrackLayoutTrack } from './schema';
import { TrackLayoutSchema } from './schema';

const DEFAULT_TRACK_CHILDREN = TrackLayoutSchema.shape.children.parse(undefined);
const DEFAULT_TRACK_DIRECTION = TrackLayoutSchema.shape.direction.parse(undefined);
const DEFAULT_TRACK_WRAP = TrackLayoutSchema.shape.wrap.parse(undefined);
const DEFAULT_TRACK_SCOPE = TrackLayoutSchema.shape.trackScope.parse(undefined);
const DEFAULT_TRACK_TRACKS = TrackLayoutSchema.shape.tracks.parse(undefined);
const DEFAULT_TRACK_SLOT_GAP = TrackLayoutSchema.shape.slotGap.parse(undefined);
const DEFAULT_TRACK_GAP = TrackLayoutSchema.shape.gap.parse(undefined);
const DEFAULT_TRACK_ALIGN_ITEMS = TrackLayoutSchema.shape.alignItems.parse(undefined);
const DEFAULT_TRACK_JUSTIFY_CONTENT = TrackLayoutSchema.shape.justifyContent.parse(undefined);
const DEFAULT_TRACK_ALIGN_CONTENT = TrackLayoutSchema.shape.alignContent.parse(undefined);

const DEFAULT_FIRST_TRACK_SIZE: IRLayoutTrackSize = { kind: 'content', mode: LayoutIntrinsicMode.Natural };
const DEFAULT_REST_TRACK_SIZE: IRLayoutTrackSize = { kind: 'fraction', factor: 1 };

/** 已补全默认尺寸策略与水平对齐方式的单槽轨道配置 */
export type CanonicalTrackLayoutTrack = Readonly<{
  /** 已确定的轨道尺寸策略 */
  size: IRLayoutTrackSize;
  /** 已确定的槽内默认水平对齐方式 */
  justify: LayoutAlignment;
}>;

/** 已规范化的单槽内容，保留源 IR 是否为包装对象的路径形态 */
export type CanonicalTrackLayoutSlot = Readonly<{
  /** 非空子图形节点 */
  child: IRChild;
  /** 可选的单槽水平对齐覆写 */
  justify?: LayoutAlignment;
  /** 源 IR 中该槽位是否为带 `child` 字段的包装对象 */
  wrapped: boolean;
}> | null;

/** 已展开外边距与槽位形态的轨道流条目配置 */
export type CanonicalTrackLayoutItem = Omit<IRTrackLayoutItem, 'margin' | 'slots'> & {
  /** 已展开为四边数值的条目外边距 */
  margin: BoundsInsets;
  /** 与源顺序一致的规范化槽位列表，空槽为 `null` */
  slots: Array<CanonicalTrackLayoutSlot>;
};

/** 供轨道流求解管线使用的完整规范化容器配置 */
export type CanonicalTrackLayout = Omit<IRTrackLayout, keyof IRLayoutContainerBox | 'children' | 'gap' | 'tracks'> &
  CanonicalLayoutContainerBox &
  Required<
    Pick<
      IRTrackLayout,
      'direction' | 'wrap' | 'trackScope' | 'slotGap' | 'alignItems' | 'justifyContent' | 'alignContent'
    >
  > & {
    /** 已展开为独立行列数值的间距配置 */
    gap: Exclude<NonNullable<IRTrackLayout['gap']>, number>;
    /** 显式声明的原始槽轨道配置列表 */
    tracks: ReadonlyArray<IRTrackLayoutTrack>;
    /** 按声明顺序排列的已规范化条目列表 */
    children: Array<CanonicalTrackLayoutItem>;
  };

/** 判断原始槽位轨道定义是否为纯轨道尺寸简写 */
const isLayoutTrackSize = (track: IRTrackLayoutTrack): track is IRLayoutTrackSize => 'kind' in track;

/**
 * 按槽位零基索引规范化单槽轨道的尺寸与水平对齐配置
 * @description 槽 0 默认采用自然内容宽与起始对齐；其余槽默认采用 `1fr` 比例宽与拉伸对齐
 * @param track 可选的作者声明轨道配置
 * @param index 槽位零基索引
 * @returns 补全默认尺寸与水平对齐后的规范化轨道配置
 */
export const resolveTrackLayoutTrack = (
  track: IRTrackLayoutTrack | undefined,
  index: number,
): CanonicalTrackLayoutTrack => {
  const defaultSize = index === 0 ? DEFAULT_FIRST_TRACK_SIZE : DEFAULT_REST_TRACK_SIZE;
  const defaultJustify = index === 0 ? LayoutAlignment.Start : LayoutAlignment.Stretch;
  if (track === undefined) return { size: defaultSize, justify: defaultJustify };
  return isLayoutTrackSize(track)
    ? { size: track, justify: defaultJustify }
    : { size: track.size ?? defaultSize, justify: track.justify ?? defaultJustify };
};

/**
 * 按给定槽位总数生成完整规范化轨道数组，缺失槽位沿用默认推导规则
 * @param authored 作者显式声明的轨道配置列表
 * @param slotCount 最终槽位轨道总数
 * @returns 长度为 `slotCount` 的规范化轨道配置列表
 */
export const materializeTrackLayoutTracks = (
  authored: ReadonlyArray<IRTrackLayoutTrack> | undefined,
  slotCount: number,
): Array<CanonicalTrackLayoutTrack> =>
  Array.from({ length: slotCount }, (_, index) => resolveTrackLayoutTrack(authored?.[index], index));

/** 将源 IR 槽位规范化为统一的空槽或非空槽描述 */
const resolveTrackLayoutSlot = (slot: IRTrackLayoutSlot): CanonicalTrackLayoutSlot => {
  if (slot === null) return null;
  if ('type' in slot) return { child: slot, wrapped: false };
  return slot.child === null
    ? null
    : {
        child: slot.child,
        ...(slot.justify === undefined ? {} : { justify: slot.justify }),
        wrapped: true,
      };
};

/**
 * 将稀疏的轨道流源 IR 补全默认值并展开简写，生成可供测量与求解使用的规范化配置
 * @param source 原始轨道流布局源 IR 配置
 * @returns 已补全容器盒模型、排布参数、间距与槽位结构的规范化配置
 */
export const resolveTrackLayout = (source: IRTrackLayout): CanonicalTrackLayout => {
  const gap = source.gap ?? DEFAULT_TRACK_GAP;
  return {
    ...source,
    ...resolveLayoutContainerBox(source),
    direction: source.direction ?? DEFAULT_TRACK_DIRECTION,
    wrap: source.wrap ?? DEFAULT_TRACK_WRAP,
    trackScope: source.trackScope ?? DEFAULT_TRACK_SCOPE,
    tracks: source.tracks ?? DEFAULT_TRACK_TRACKS,
    slotGap: source.slotGap ?? DEFAULT_TRACK_SLOT_GAP,
    gap: typeof gap === 'number' ? { column: gap, row: gap } : gap,
    alignItems: source.alignItems ?? DEFAULT_TRACK_ALIGN_ITEMS,
    justifyContent: source.justifyContent ?? DEFAULT_TRACK_JUSTIFY_CONTENT,
    alignContent: source.alignContent ?? DEFAULT_TRACK_ALIGN_CONTENT,
    children: (source.children ?? DEFAULT_TRACK_CHILDREN).map(item => ({
      ...item,
      margin: resolveLayoutItemMargin(item.margin),
      slots: item.slots.map(resolveTrackLayoutSlot),
    })),
  };
};
