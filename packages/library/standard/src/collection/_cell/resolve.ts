import { resolveBoxSpacing, resolveGraphicOpacity } from '@retikz/core';
import type { IRChild, CanonicalSpacingScale } from '@retikz/core';
import type { JsonValue, PropertyPath } from '@retikz/foundation';
import type { BoundsInsets } from '@retikz/math';
import type { input } from 'zod';

import { STANDARD_NAMESPACE } from '../../_shared';
import type { IRSurface } from '../../presentation/surface';
import { StandardCollectionType } from '../constants';
import { mergeCollectionStyle } from '../style';
import { createDataCell, DEFAULT_DATA_EXPAND } from './data';
import type { DataExpandSchema } from './data';
import {
  CellDefaultsSchema,
  CellLayoutDefaultsSchema,
  CollectionArrowSchema,
  KeyCellDefaultsSchema,
  NestedCollectionCellDefaultsSchema,
  NestedCollectionCellLayoutDefaultsSchema,
  OpenBorderSchema,
  OperationArrowSchema,
} from './schema';
import type { IRCell, IRCellLayout, IRCellStyle, LinearCellSkeletonSchema } from './schema';

const DEFAULT_STYLE = CellDefaultsSchema.parse({});
const DEFAULT_NESTED_STYLE = NestedCollectionCellDefaultsSchema.parse({});
const DEFAULT_FILL_OPACITY = resolveGraphicOpacity(DEFAULT_STYLE.opacity).fillOpacity!;
const DEFAULT_KEY_FILL_OPACITY = resolveGraphicOpacity(
  KeyCellDefaultsSchema.shape.opacity.parse(undefined),
).fillOpacity!;
const DEFAULT_LAYOUT = CellLayoutDefaultsSchema.parse({});
const DEFAULT_NESTED_LAYOUT = NestedCollectionCellLayoutDefaultsSchema.parse({});
const DEFAULT_BORDER_STYLE = OpenBorderSchema.shape.style.unwrap().parse({});
const DEFAULT_ARROWS = CollectionArrowSchema.parse(undefined);
const DEFAULT_ARROW = OperationArrowSchema.parse(undefined);

const NESTED_COLLECTION_TYPES: ReadonlySet<string> = new Set([
  StandardCollectionType.Array,
  StandardCollectionType.Map,
  StandardCollectionType.Matrix,
  StandardCollectionType.Chain,
  StandardCollectionType.Stack,
  StandardCollectionType.Queue,
  StandardCollectionType.Tree,
]);

/** 单元格解析器接收的单格输入，在通用 `IRCell` 基础上额外允许按内容宽度自适应的布局策略 */
export type CellResolveSource = Omit<IRCell, 'layout'> & {
  /** 单元格布局覆写，支持数组专属的 `'content'` 宽度策略 */
  layout?: Omit<IRCellLayout, 'width'> & {
    /** 单元格宽度；支持固定数值、随集合规则计算的 `'auto'`，或仅由内容决定的 `'content'` */
    width?: number | 'auto' | 'content';
  };
};

/** 解析单个单元格时传入的继承配置、角色标记与源码位置信息 */
export type CellResolveContext = {
  /** 显式绘图内容在作者输入中的属性路径，供编译测量阶段关联原始子节点 */
  contentPath?: PropertyPath;
  /** 所属集合的全局单元格样式配置，优先级低于角色样式与单格样式 */
  overallStyle?: IRCellStyle;
  /** 所属集合的全局单元格布局配置，优先级低于角色布局与单格布局 */
  overallLayout?: CellResolveSource['layout'];
  /** 单元格在结构中承担特定角色（如 Map 键或值）时的样式覆写 */
  roleStyle?: IRCellStyle;
  /** 单元格在结构中承担特定角色（如 Map 键或值）时的布局覆写 */
  roleLayout?: IRCellLayout;
  /**
   * 标记当前单元格是否为 Map 键单元格；为 `true` 且未指定填充不透明度时回退采用 `KeyCellDefaultsSchema` 的默认值
   * @default false
   */
  isKey?: boolean;
  /** 当前宿主主题的已解析间距比例尺，供单元格内边距 `$spacing.*` 令牌解析 */
  spacing?: CanonicalSpacingScale;
};

/** 已完成样式继承、文本展开与默认值补全的规范化单元格，供测量与排布阶段直接消费 */
export type CanonicalCell = Omit<CellResolveSource, 'content' | 'style' | 'layout'> & {
  /** 除主 `id` 外指向同一单元格的附加引用标识列表 */
  aliasIds?: Array<string>;
  /** 显式绘图内容在作者输入中的属性路径，仅在内容为绘图对象且提供路径时保留 */
  contentPath?: PropertyPath;

  /** 单元格内的绘图子项；原始字符串输入已展开为文本节点，省略时表示空格 */
  content?: IRChild;
  /** 合并集合整体、角色、单格覆写及基础默认值后的最终单元格视觉样式 */
  style: NonNullable<IRCell['style']> & {
    /** 最终生效的单元格背景填充 */
    fill: NonNullable<NonNullable<IRCell['style']>['fill']>;
    /** 最终生效的不透明度配置，保证包含填充不透明度 `fill`，按需保留整体与描边不透明度 */
    opacity: { overall?: number; fill: number; stroke?: number };
    /** 最终生效的单元格边框描边样式 */
    stroke: NonNullable<NonNullable<IRCell['style']>['stroke']>;
    /** 最终生效的单元格圆角半径 */
    cornerRadius: number;
  };
  /** 合并继承配置并补齐四边内边距与溢出策略后的最终单元格布局 */
  layout: Omit<NonNullable<CellResolveSource['layout']>, 'padding' | 'overflow'> & {
    /** 内容与单元格边框之间的四边内边距数值 */
    padding: BoundsInsets;
    /** 内容超出单元格边界时的可见或裁剪策略 */
    overflow: NonNullable<IRSurface['overflow']>;
  };
};

/** 按单元格自身、角色、集合整体与基础默认值的优先级合并为规范化单元格；嵌套标准集合默认无填充零内边距，设固定宽或高且未指定溢出策略时默认 `'clip'`，字符串内容展开为无框文本节点 */
export const resolveCell = (source: string | CellResolveSource, context: CellResolveContext): CanonicalCell => {
  const { overallStyle, overallLayout, roleStyle, roleLayout, isKey = false } = context;
  const cell = typeof source === 'string' ? { content: source } : source;
  const content = cell.content;
  const nestedCollection =
    content !== undefined &&
    typeof content !== 'string' &&
    'namespace' in content &&
    content.namespace === STANDARD_NAMESPACE &&
    NESTED_COLLECTION_TYPES.has(content.type);
  const defaultVisual = nestedCollection ? DEFAULT_NESTED_STYLE : DEFAULT_STYLE;
  const layoutDefaults = nestedCollection ? DEFAULT_NESTED_LAYOUT : DEFAULT_LAYOUT;
  const style = mergeCollectionStyle(overallStyle, roleStyle, cell.style);
  const width = cell.layout?.width ?? roleLayout?.width ?? overallLayout?.width;
  const height = cell.layout?.height ?? roleLayout?.height ?? overallLayout?.height;
  const fixed = typeof width === 'number' || typeof height === 'number';

  return {
    ...cell,
    ...(typeof content === 'object' && context.contentPath !== undefined ? { contentPath: context.contentPath } : {}),
    content:
      typeof cell.content === 'string'
        ? {
            type: 'node',
            position: [0, 0],
            text: cell.content,
            style: { fill: 'none', stroke: 'none' },
            layout: { padding: 0, margin: 0 },
          }
        : cell.content,
    style: {
      ...style,
      fill: style.fill ?? defaultVisual.fill,
      stroke: style.stroke ?? defaultVisual.stroke,
      cornerRadius: style.cornerRadius ?? defaultVisual.cornerRadius,
      opacity: {
        ...(typeof style.opacity === 'number' ? { overall: style.opacity } : style.opacity),
        fill:
          resolveGraphicOpacity(style.opacity).fillOpacity ?? (isKey ? DEFAULT_KEY_FILL_OPACITY : DEFAULT_FILL_OPACITY),
      },
    },
    layout: {
      ...(width === undefined ? {} : { width }),
      ...(height === undefined ? {} : { height }),
      padding: resolveBoxSpacing(
        cell.layout?.padding ?? roleLayout?.padding ?? overallLayout?.padding ?? layoutDefaults.padding,
        0,
        context.spacing,
      ),
      overflow:
        cell.layout?.overflow ??
        roleLayout?.overflow ??
        overallLayout?.overflow ??
        (fixed ? 'clip' : layoutDefaults.overflow),
    },
  };
};

/** 展开双向开关，独立指定箭头时只补齐缺省的一侧 */
export const resolveCollectionArrows = (arrow: input<typeof CollectionArrowSchema> = DEFAULT_ARROWS) =>
  typeof arrow === 'boolean'
    ? { input: arrow, output: arrow }
    : { input: arrow.input ?? DEFAULT_ARROW, output: arrow.output ?? DEFAULT_ARROW };

/** 补全线性集合的开口边框和操作箭头共用的路径外观 */
export const resolveOpenBorderStyle = (style: input<typeof OpenBorderSchema>['style']) => ({
  ...style,
  stroke: style?.stroke ?? DEFAULT_BORDER_STYLE.stroke,
  strokeWidth: style?.strokeWidth ?? DEFAULT_BORDER_STYLE.strokeWidth,
  fill: style?.fill ?? DEFAULT_BORDER_STYLE.fill,
});

/** 将一维集合的 `data` 或 `skeleton` 展开为单元格列表：`data` 按 `dataExpand`（默认 `true`）递归转换，`skeleton` 优先按 `labels` 生成（空串视为空格）否则按 `count` 生成空格 */
export const expandLinearCells = (
  source:
    | { data: ReadonlyArray<JsonValue>; dataExpand?: input<typeof DataExpandSchema>; skeleton?: never }
    | { data?: never; dataExpand?: never; skeleton: input<typeof LinearCellSkeletonSchema> },
  inheritContentWidth = false,
): Array<IRCell> => {
  if (source.data !== undefined) {
    const expansion = source.dataExpand ?? DEFAULT_DATA_EXPAND;
    return source.data.map(value => createDataCell(value, expansion, inheritContentWidth));
  }

  const { skeleton } = source;
  return skeleton.labels !== undefined
    ? skeleton.labels.map(content => (content === '' ? {} : { content }))
    : Array.from({ length: skeleton.count }, () => ({}));
};
