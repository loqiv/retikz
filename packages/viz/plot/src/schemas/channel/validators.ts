import type {
  CssColorValue,
  IRContextualColor,
  IRFont,
  IRNodeLabelSidePosition,
  IRShapeValue,
  NodeLabelSchema,
  PathLabelSchema,
} from '@retikz/core';
import {
  CssColorSchema,
  FontWeightKeyword,
  NodeLabelPlacement,
  NodeLabelPosition,
  PathLabelPosition,
  ShapeValueSchema,
  Side,
} from '@retikz/core';
import { isRecord } from '@retikz/foundation';
import { isFiniteNumber } from '@retikz/math';
import type { infer as ZodInfer } from 'zod';

/** Core 节点标签位置叶子值类型 */
export type PlotNodeLabelPositionValue = ZodInfer<typeof NodeLabelSchema.shape.position>;

/** Core 路径标签位置叶子值类型 */
export type PlotPathLabelPositionValue = ZodInfer<typeof PathLabelSchema.shape.position>;

/** Core 节点标签旋转叶子值类型 */
export type PlotNodeLabelRotateValue = ZodInfer<typeof NodeLabelSchema.shape.rotate>;

const PLAIN_CSS_COLOR_PATTERN = /^\s*[^$\s]/u;
const FONT_WEIGHT_KEYWORDS: ReadonlySet<string> = new Set(Object.values(FontWeightKeyword));
const NODE_LABEL_POSITIONS: ReadonlySet<string> = new Set(Object.values(NodeLabelPosition));
const PATH_LABEL_POSITIONS: ReadonlySet<string> = new Set(Object.values(PathLabelPosition));
const NODE_LABEL_PLACEMENTS: ReadonlySet<string> = new Set(Object.values(NodeLabelPlacement));
const NODE_LABEL_ROTATE_KEYWORDS: ReadonlySet<string> = new Set(['none', 'radial', 'tangent']);
const NODE_LABEL_SIDES: ReadonlySet<string> = new Set(Object.values(Side));

const isNormalizedFraction = (value: unknown): value is number => isFiniteNumber(value) && value >= 0 && value <= 1;

const parseNodeLabelSidePosition = (value: unknown): IRNodeLabelSidePosition | undefined => {
  if (!isRecord(value)) return undefined;
  for (const key of Object.keys(value)) {
    if (key !== 'side' && key !== 'fraction') return undefined;
  }
  const { side, fraction } = value;
  if (typeof side !== 'string' || !NODE_LABEL_SIDES.has(side)) return undefined;
  if (fraction === undefined) return { side: side as Side };
  if (!isNormalizedFraction(fraction)) return undefined;
  return { side: side as Side, fraction };
};

/** 校验值是否为合法 Core CSS 颜色字符串或颜色 Token 引用（等价于 `CssColorSchema`） */
export const isValidCssColor = (value: unknown): value is CssColorValue => {
  if (typeof value !== 'string') return false;
  if (PLAIN_CSS_COLOR_PATTERN.test(value)) return true;
  return value.startsWith('$') && CssColorSchema.safeParse(value).success;
};

/** 解析 Core 字体粗细叶子值（数字或字重关键字），非法时返回 `undefined` */
export const parsePlotFontWeight = (value: unknown): IRFont['weight'] | undefined => {
  if (isFiniteNumber(value)) return value;
  return typeof value === 'string' && FONT_WEIGHT_KEYWORDS.has(value) ? (value as FontWeightKeyword) : undefined;
};

/** 解析 Core 节点标签位置叶子值，非法时返回 `undefined` */
export const parsePlotNodeLabelPosition = (value: unknown): PlotNodeLabelPositionValue | undefined => {
  if (isFiniteNumber(value)) return value;
  if (typeof value === 'string') {
    return NODE_LABEL_POSITIONS.has(value) ? (value as NodeLabelPosition) : undefined;
  }
  return parseNodeLabelSidePosition(value);
};

/** 解析 Core 路径标签位置叶子值，非法时返回 `undefined` */
export const parsePlotPathLabelPosition = (value: unknown): PlotPathLabelPositionValue | undefined => {
  if (isNormalizedFraction(value)) return value;
  return typeof value === 'string' && PATH_LABEL_POSITIONS.has(value) ? (value as PathLabelPosition) : undefined;
};

/** 解析 Core 节点标签内外放置叶子值，非法时返回 `undefined` */
export const parsePlotNodeLabelPlacement = (value: unknown): NodeLabelPlacement | undefined =>
  typeof value === 'string' && NODE_LABEL_PLACEMENTS.has(value) ? (value as NodeLabelPlacement) : undefined;

/** 解析 Core 节点标签旋转叶子值，非法时返回 `undefined` */
export const parsePlotNodeLabelRotate = (value: unknown): PlotNodeLabelRotateValue | undefined => {
  if (isFiniteNumber(value)) return value;
  return typeof value === 'string' && NODE_LABEL_ROTATE_KEYWORDS.has(value)
    ? (value as PlotNodeLabelRotateValue)
    : undefined;
};

/** 解析 Core 上下文颜色叶子值（支持 CSS 颜色串与 `[0, 1]` 归一化权重），非法时返回 `undefined` */
export const parsePlotContextualColor = (value: unknown): IRContextualColor | undefined =>
  isValidCssColor(value) || isNormalizedFraction(value) ? value : undefined;

/** 校验值是否为合法 Core 节点形状值 */
export const isValidShapeValue = (value: unknown): value is IRShapeValue => ShapeValueSchema.safeParse(value).success;
