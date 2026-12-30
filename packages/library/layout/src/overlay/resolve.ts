import type { CanonicalSpacingScale } from '@retikz/core';
import type { BoundsInsets } from '@retikz/math';

import type { CanonicalLayoutContainerBox, IRLayoutContainerBox, IRLayoutSelfPoint } from '../_layout';
import { resolveLayoutContainerBox, resolveLayoutItemMargin } from '../_layout';
import { OverlayLayoutItemSchema, OverlayLayoutSchema, OverlayPlacementSchema } from './schema';
import type { IROverlayLayout, IROverlayLayoutItem, IROverlayPlacement } from './schema';

const DEFAULT_OVERLAY_CHILDREN = OverlayLayoutSchema.shape.children.parse(undefined);
const DEFAULT_OVERLAY_JUSTIFY_ITEMS = OverlayLayoutSchema.shape.justifyItems.parse(undefined);
const DEFAULT_OVERLAY_ALIGN_ITEMS = OverlayLayoutSchema.shape.alignItems.parse(undefined);
const DEFAULT_OVERLAY_PLACEMENT = OverlayPlacementSchema.parse(undefined);
const DEFAULT_OVERLAY_SELF = OverlayLayoutItemSchema.options[1].shape.placement.shape.self.parse(undefined);
const DEFAULT_OVERLAY_ITEM_FIELDS = OverlayLayoutItemSchema.options[0].shape;
const DEFAULT_OVERLAY_OFFSET = DEFAULT_OVERLAY_ITEM_FIELDS.offset.parse(undefined);
const DEFAULT_OVERLAY_SIZE_PARTICIPATION = DEFAULT_OVERLAY_ITEM_FIELDS.sizeParticipation.parse(undefined);
const DEFAULT_OVERLAY_Z_INDEX = DEFAULT_OVERLAY_ITEM_FIELDS.zIndex.parse(undefined);

type DefinedOverlayPlacement = NonNullable<IROverlayPlacement>;
type PositionedPlacement = Extract<DefinedOverlayPlacement, { kind: 'positioned' }>;

/** 已补齐默认自身参考支点的叠放子项放置配置 */
type CanonicalOverlayPlacement =
  | Exclude<DefinedOverlayPlacement, PositionedPlacement>
  | (Omit<PositionedPlacement, 'self'> & {
      /** 坐标定位时用于对准目标位置的子项槽位参考支点 */
      self: IRLayoutSelfPoint;
    });

/** 已展开外边距并补齐定位模式、偏移与层级默认值的叠放子项配置 */
export type CanonicalOverlayLayoutItem = Omit<IROverlayLayoutItem, 'margin' | 'placement' | 'offset'> &
  Required<Pick<IROverlayLayoutItem, 'sizeParticipation' | 'zIndex'>> & {
    /** 展开为四边数值的子项外边距 */
    margin: BoundsInsets;
    /** 已确定放置模式并补齐默认自身参考支点的定位配置 */
    placement: CanonicalOverlayPlacement;
    /** 已补齐水平与垂直分量的放置后偏移量 */
    offset: Required<NonNullable<IROverlayLayoutItem['offset']>>;
  };

/** 供叠放布局求解器直接消费的完整容器配置，所有省略字段均已补齐默认值 */
export type CanonicalOverlayLayout = Pick<IROverlayLayout, 'id' | 'key'> &
  Required<
    Omit<
      IROverlayLayout,
      keyof IRLayoutContainerBox | 'children' | 'id' | 'key' | 'paintOnly' | 'pointerEvents' | 'class'
    >
  > &
  CanonicalLayoutContainerBox & {
    /** 按作者顺序排列的已解析叠放子项列表 */
    children: Array<CanonicalOverlayLayoutItem>;
  };

/** 解析叠放布局输入节点并补齐盒模型、默认对齐及各子项的定位、支点、偏移、尺寸参与与层级默认值 */
export const resolveOverlayLayout = (
  source: IROverlayLayout,
  spacing?: CanonicalSpacingScale,
): CanonicalOverlayLayout => ({
  ...source,
  ...resolveLayoutContainerBox(source, spacing),
  justifyItems: source.justifyItems ?? DEFAULT_OVERLAY_JUSTIFY_ITEMS,
  alignItems: source.alignItems ?? DEFAULT_OVERLAY_ALIGN_ITEMS,
  children: (source.children ?? DEFAULT_OVERLAY_CHILDREN).map(item => ({
    ...item,
    margin: resolveLayoutItemMargin(item.margin, spacing),
    placement:
      item.placement === undefined
        ? DEFAULT_OVERLAY_PLACEMENT
        : item.placement.kind === 'aligned'
          ? item.placement
          : item.placement.self === undefined
            ? { ...item.placement, self: DEFAULT_OVERLAY_SELF }
            : { ...item.placement, self: item.placement.self },
    offset: {
      x: item.offset?.x ?? DEFAULT_OVERLAY_OFFSET.x,
      y: item.offset?.y ?? DEFAULT_OVERLAY_OFFSET.y,
    },
    sizeParticipation: item.sizeParticipation ?? DEFAULT_OVERLAY_SIZE_PARTICIPATION,
    zIndex: item.zIndex ?? DEFAULT_OVERLAY_Z_INDEX,
  })),
});
