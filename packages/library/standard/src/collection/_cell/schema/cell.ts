import {
  GraphicStrokeSchema,
  ChildSchema,
  GraphicColorSchema,
  GraphicOpacitySchema,
  GraphicFillSchema,
  TextVisualSchema,
  ScopePropertiesSchema,
} from '@retikz/core';
import type { IRChild } from '@retikz/core';
import { NonNegativeNumberSchema } from '@retikz/foundation';
import { literal, strictObject, string, union } from 'zod';
import type { input, RefinementCtx } from 'zod';

import { SurfaceSchema } from '../../../presentation/surface';

/** 集合单元格视觉样式配置 */
export const CellStyleSchema = strictObject({
  ...GraphicColorSchema.shape,
  ...GraphicOpacitySchema.shape,
  ...GraphicStrokeSchema.shape,
  ...GraphicFillSchema.shape,
  ...TextVisualSchema.shape,
  cornerRadius: SurfaceSchema.shape.cornerRadius.unwrap().optional(),
}).describe('Sparse visual overrides for a collection cell.');

/** 集合单元格尺寸与布局配置 */
export const CellLayoutSchema = strictObject({
  width: union([NonNegativeNumberSchema, literal('auto')])
    .optional()
    .describe('Fixed cell border-box width; auto uses the structure natural sizing.'),
  height: union([NonNegativeNumberSchema, literal('auto')])
    .optional()
    .describe('Fixed cell border-box height; auto uses the structure natural sizing.'),
  padding: SurfaceSchema.shape.padding.unwrap().optional(),
  overflow: SurfaceSchema.shape.overflow.unwrap().optional(),
}).describe('Sparse cell dimensions, padding and overflow overrides.');

/** 集合单个单元格配置 */
export const CellSchema = strictObject({
  id: ScopePropertiesSchema.shape.id,
  content: union([string(), ChildSchema])
    .optional()
    .describe('Optional text or one drawable child; omitted content leaves an empty cell.'),
  style: CellStyleSchema.optional(),
  layout: CellLayoutSchema.optional(),
}).describe('A drawable cell with optional allocation identity.');

/** 集合共享默认单元格配置 */
export const CellDefaultSchema = CellSchema.pick({ style: true, layout: true }).describe(
  'Sparse shared cell style and layout defaults; explicit cell fields take precedence.',
);

/** 普通单元格基础视觉默认值 */
export const CellDefaultsSchema = CellStyleSchema.extend({
  fill: CellStyleSchema.shape.fill.default('currentColor'),
  opacity: CellStyleSchema.shape.opacity.default({ fill: 0.14 }),
  stroke: CellStyleSchema.shape.stroke.default('none'),
  cornerRadius: CellStyleSchema.shape.cornerRadius.default(0),
}).describe('Resolved base cell visual defaults.');

/** 键单元格基础视觉默认值 */
export const KeyCellDefaultsSchema = CellDefaultsSchema.extend({
  opacity: CellDefaultsSchema.shape.opacity.default({ fill: 0.4 }),
});

/** 普通单元格基础布局默认值 */
export const CellLayoutDefaultsSchema = CellLayoutSchema.extend({
  padding: CellLayoutSchema.shape.padding.default(8),
  overflow: CellLayoutSchema.shape.overflow.default('visible'),
}).describe('Base cell layout defaults applied after inheritance.');

/** 嵌套集合外层单元格视觉默认值 */
export const NestedCollectionCellDefaultsSchema = CellDefaultsSchema.extend({
  fill: CellStyleSchema.shape.fill.default('none'),
});

/** 嵌套集合外层单元格布局默认值 */
export const NestedCollectionCellLayoutDefaultsSchema = CellLayoutDefaultsSchema.extend({
  padding: CellLayoutSchema.shape.padding.default(0),
});

/** 集合单元格的输入结构，支持在 `content` 中传入纯文本或单个绘图子项，供数组、映射等集合组件共用 */
export type IRCell = Omit<input<typeof CellSchema>, 'content'> & {
  /** 单元格内的纯文本或单个绘图子项；省略时保留空格 */
  content?: string | IRChild;
};

/** 集合单元格稀疏视觉样式的输入类型 */
export type IRCellStyle = input<typeof CellStyleSchema>;

/** 集合单元格稀疏布局配置的输入类型 */
export type IRCellLayout = input<typeof CellLayoutSchema>;

/** 校验队列与栈的显式单元格标识，按输入顺序报告每个重复项 */
export const refineLinearCellIds = (
  node: { items?: ReadonlyArray<string | { id?: string }> },
  context: RefinementCtx,
): void => {
  const ids = new Set<string>();
  node.items?.forEach((cell, index) => {
    if (typeof cell === 'string' || cell.id === undefined) return;
    if (ids.has(cell.id))
      context.addIssue({ code: 'custom', path: ['items', index, 'id'], message: `Duplicate cell id '${cell.id}'.` });
    ids.add(cell.id);
  });
};
