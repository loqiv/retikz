import type { CssColorValue, IRContextualColor, IRFont, IRShapeValue, NodeLabelPlacement } from '@retikz/core';
import {
  ContextualColorSchema,
  CssColorSchema,
  FontSchema,
  NodeLabelSchema,
  PathLabelSchema,
  ShapeValueSchema,
} from '@retikz/core';
import type { JsonValue } from '@retikz/foundation';
import { isFiniteNumber } from '@retikz/math';
import type { infer as ZodInfer, ZodType } from 'zod';

/** Core 节点标签位置叶子值类型 */
export type PlotNodeLabelPositionValue = ZodInfer<typeof NodeLabelSchema.shape.position>;

/** Core 路径标签位置叶子值类型 */
export type PlotPathLabelPositionValue = ZodInfer<typeof PathLabelSchema.shape.position>;

/** Core 节点标签旋转叶子值类型 */
export type PlotNodeLabelRotateValue = ZodInfer<typeof NodeLabelSchema.shape.rotate>;

const createSchemaParser =
  <T>(schema: ZodType<T>) =>
  (value: unknown): T | undefined => {
    const parsed = schema.safeParse(value);
    return parsed.success && parsed.data !== undefined ? parsed.data : undefined;
  };

/** 解析 Core 字体粗细叶子值（数字或字重关键字），非法时返回 `undefined` */
export const parsePlotFontWeight: (value: unknown) => IRFont['weight'] | undefined = createSchemaParser(
  FontSchema.shape.weight,
);

/** 解析 Core 节点标签位置叶子值，非法时返回 `undefined` */
export const parsePlotNodeLabelPosition: (value: unknown) => PlotNodeLabelPositionValue | undefined =
  createSchemaParser(NodeLabelSchema.shape.position);

/** 解析 Core 路径标签位置叶子值，非法时返回 `undefined` */
export const parsePlotPathLabelPosition: (value: unknown) => PlotPathLabelPositionValue | undefined =
  createSchemaParser(PathLabelSchema.shape.position);

/** 解析 Core 节点标签内外放置叶子值，非法时返回 `undefined` */
export const parsePlotNodeLabelPlacement: (value: unknown) => NodeLabelPlacement | undefined = createSchemaParser(
  NodeLabelSchema.shape.placement,
);

/** 解析 Core 节点标签旋转叶子值，非法时返回 `undefined` */
export const parsePlotNodeLabelRotate: (value: unknown) => PlotNodeLabelRotateValue | undefined = createSchemaParser(
  NodeLabelSchema.shape.rotate,
);

/** 解析 Core 上下文颜色叶子值（支持 CSS 颜色串与上下文色），非法时返回 `undefined` */
export const parsePlotContextualColor: (value: unknown) => IRContextualColor | undefined =
  createSchemaParser(ContextualColorSchema);

/** 解析 Core 标签文本颜色叶子值，非法时返回 `undefined` */
export const parsePlotNodeLabelTextColor: (value: unknown) => IRContextualColor | undefined = createSchemaParser(
  NodeLabelSchema.shape.textColor,
);

/** 将布尔值或布尔字符串分类值解析为绘图布尔属性，无法识别时返回 `undefined` */
export const parseBooleanChannelValue = (value: unknown): boolean | undefined => {
  if (typeof value === 'boolean') return value;
  switch (value) {
    case 'true':
      return true;
    case 'false':
      return false;
    default:
      return undefined;
  }
};

/** 解析非空、各项有限且非负的虚线序列，非法值返回 `undefined` */
export const parseDashPatternValue = (value: unknown): Array<number> | undefined =>
  Array.isArray(value) && value.length > 0 && value.every(item => isFiniteNumber(item) && item >= 0)
    ? value
    : undefined;

/** 解析有限正字号数值，非法时返回 `undefined` */
export const parsePositiveFontSize = (value: unknown): JsonValue | undefined =>
  isFiniteNumber(value) && value > 0 ? value : undefined;

/** 校验值是否为合法 Core CSS 颜色字符串 */
export const isValidCssColor = (value: unknown): value is CssColorValue =>
  typeof value === 'string' && CssColorSchema.safeParse(value).success;

/** 校验值是否为合法 Core 节点形状值 */
export const isValidShapeValue = (value: unknown): value is IRShapeValue => ShapeValueSchema.safeParse(value).success;
