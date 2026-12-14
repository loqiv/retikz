import type { WithRequiredProperties } from '@retikz/foundation';
import type { BoundsInsets } from '@retikz/math';

import type { CanonicalLayoutContainerBox, IRLayoutContainerBox } from '../_layout';
import { resolveLayoutContainerBox, resolveLayoutItemMargin } from '../_layout';
import { GridLayoutSchema, GridPlacementSchema } from './schema';
import type { IRGridLayout, IRGridLayoutItem, IRGridPlacement } from './schema';

const DEFAULT_GRID_ROWS = GridLayoutSchema.shape.rows.parse(undefined);

const DEFAULT_GRID_CHILDREN = GridLayoutSchema.shape.children.parse(undefined);

const DEFAULT_GRID_PLACEMENT_SPAN = GridPlacementSchema.shape.span.parse(undefined);
const DEFAULT_GRID_IMPLICIT_COLUMN = GridLayoutSchema.shape.implicitColumn.parse(undefined);
const DEFAULT_GRID_IMPLICIT_ROW = GridLayoutSchema.shape.implicitRow.parse(undefined);
const DEFAULT_GRID_AUTO_FLOW = GridLayoutSchema.shape.autoFlow.parse(undefined);
const DEFAULT_GRID_OVERLAP = GridLayoutSchema.shape.overlap.parse(undefined);
const DEFAULT_GRID_GAP = GridLayoutSchema.shape.gap.parse(undefined);
const DEFAULT_GRID_JUSTIFY_ITEMS = GridLayoutSchema.shape.justifyItems.parse(undefined);
const DEFAULT_GRID_ALIGN_ITEMS = GridLayoutSchema.shape.alignItems.parse(undefined);
const DEFAULT_GRID_JUSTIFY_CONTENT = GridLayoutSchema.shape.justifyContent.parse(undefined);
const DEFAULT_GRID_ALIGN_CONTENT = GridLayoutSchema.shape.alignContent.parse(undefined);

/** 已补齐默认跨度的单轴网格放置配置 */
export type CanonicalGridPlacement = WithRequiredProperties<IRGridPlacement, 'span'>;

/** 已展开外边距并补齐行列放置默认跨度的网格子项配置 */
export type CanonicalGridLayoutItem = Omit<IRGridLayoutItem, 'margin' | 'column' | 'row'> & {
  /** 展开为四边数值的子项外边距 */
  margin: BoundsInsets;
  /** 已补齐默认跨度的列放置配置 */
  column: CanonicalGridPlacement;
  /** 已补齐默认跨度的行放置配置 */
  row: CanonicalGridPlacement;
};

/** 供网格布局求解器直接消费的完整容器配置，所有省略字段均已补齐默认值 */
export type CanonicalGridLayout = Pick<IRGridLayout, 'id' | 'key'> &
  Required<
    Omit<IRGridLayout, keyof IRLayoutContainerBox | 'children' | 'gap' | 'id' | 'key' | 'paintOnly' | 'pointerEvents'>
  > &
  CanonicalLayoutContainerBox & {
    /** 已展开为独立行列数值的轨道间距配置 */
    gap: Exclude<NonNullable<IRGridLayout['gap']>, number>;
    /** 按作者顺序排列的已解析网格子项列表 */
    children: Array<CanonicalGridLayoutItem>;
  };

/**
 * 补齐单轴放置配置的默认跨度，省略起点时保持为空以交由自动放置
 * @param source 作者声明的单轴放置配置
 * @returns 跨度已确定的单轴放置配置
 */
const resolveGridPlacement = (source: IRGridPlacement | undefined): CanonicalGridPlacement => ({
  ...source,
  span: source?.span ?? DEFAULT_GRID_PLACEMENT_SPAN,
});

/**
 * 解析网格布局输入节点，补齐容器盒模型、轨道默认值、对齐策略及子项外边距与跨度
 * @param source 网格布局的原始输入节点
 * @returns 字段完整、可供布局管线直接求解的网格容器配置
 */
export const resolveGridLayout = (source: IRGridLayout): CanonicalGridLayout => {
  const gap = source.gap ?? DEFAULT_GRID_GAP;
  return {
    ...source,
    ...resolveLayoutContainerBox(source),
    rows: source.rows ?? [...DEFAULT_GRID_ROWS],
    implicitColumn: source.implicitColumn ?? DEFAULT_GRID_IMPLICIT_COLUMN,
    implicitRow: source.implicitRow ?? DEFAULT_GRID_IMPLICIT_ROW,
    autoFlow: source.autoFlow ?? DEFAULT_GRID_AUTO_FLOW,
    overlap: source.overlap ?? DEFAULT_GRID_OVERLAP,
    gap: typeof gap === 'number' ? { column: gap, row: gap } : gap,
    justifyItems: source.justifyItems ?? DEFAULT_GRID_JUSTIFY_ITEMS,
    alignItems: source.alignItems ?? DEFAULT_GRID_ALIGN_ITEMS,
    justifyContent: source.justifyContent ?? DEFAULT_GRID_JUSTIFY_CONTENT,
    alignContent: source.alignContent ?? DEFAULT_GRID_ALIGN_CONTENT,
    children: (source.children ?? DEFAULT_GRID_CHILDREN).map(item => ({
      ...item,
      margin: resolveLayoutItemMargin(item.margin),
      column: resolveGridPlacement(item.column),
      row: resolveGridPlacement(item.row),
    })),
  };
};
