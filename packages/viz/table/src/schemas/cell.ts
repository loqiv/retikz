import { BoxSpacingValueSchema, ChildSchema } from '@retikz/core';
import { ScalarValueSchema } from '@retikz/data';
import { NonBlankStringSchema, PositiveIntegerSchema } from '@retikz/foundation';
import type { ValueOf } from '@retikz/foundation';
import { array, boolean, discriminatedUnion, enum as zodEnum, literal, number, strictObject, string, union } from 'zod';
import type { infer as ZodInfer } from 'zod';

import { TableCellBordersSchema } from './border';
import { TableFormatterReferenceSchema } from './formatter';
import { TablePresentationReferenceSchema } from './presentation';

/** Cell 在表格语义区域中的位置 */
export const TableCellLocation = {
  /** 列表头区域 */
  ColumnHeader: 'columnHeader',
  /** 明细数据区域 */
  Body: 'body',
} as const;

/** 单元格语义区域类型 */
export type TableCellLocation = ValueOf<typeof TableCellLocation>;

/** Cell 可承担的语义角色 */
export const TableCellRole = {
  /** 列表头标签 */
  ColumnHeader: 'columnHeader',
  /** 明细数据值 */
  Data: 'data',
} as const;

/** 单元格语义角色类型 */
export type TableCellRole = ValueOf<typeof TableCellRole>;

/** 单元格载荷类型枚举 */
export const TableCellPayloadKind = {
  /** 经格式化与呈现能力转换为内容的标量值 */
  Value: 'value',
  /** 直接放置的 Core 子节点 */
  Content: 'content',
} as const;

/** 单元格载荷类型 */
export type TableCellPayloadKind = ValueOf<typeof TableCellPayloadKind>;

/** Cell 内容横向对齐值 */
export const TableHorizontalAlignment = {
  /** 对齐到较小 x 坐标 */
  Start: 'start',
  /** 居中对齐 */
  Center: 'center',
  /** 对齐到较大 x 坐标 */
  End: 'end',
} as const;

/** 单元格横向对齐方式 */
export type TableHorizontalAlignment = ValueOf<typeof TableHorizontalAlignment>;

/** Cell 内容纵向对齐值 */
export const TableVerticalAlignment = {
  /** 对齐到较小 y 坐标 */
  Start: 'start',
  /** 居中对齐 */
  Center: 'center',
  /** 对齐到较大 y 坐标 */
  End: 'end',
} as const;

/** 单元格纵向对齐方式 */
export type TableVerticalAlignment = ValueOf<typeof TableVerticalAlignment>;

/** 单元格内容尺寸适配策略枚举 */
export const TableCellFitPolicy = {
  /** 保持内容原始尺寸 */
  None: 'none',
  /** 等比缩放以完整放入内容区 */
  Contain: 'contain',
  /** 等比缩放以完全覆盖内容区 */
  Cover: 'cover',
  /** 分别按横纵轴缩放以填满内容区 */
  Stretch: 'stretch',
} as const;

/** 单元格内容尺寸适配策略 */
export type TableCellFitPolicy = ValueOf<typeof TableCellFitPolicy>;

/** 单元格内容溢出策略枚举 */
export const TableCellOverflowPolicy = {
  /** 超出内容区的部分保持可见 */
  Visible: 'visible',
  /** 超出内容区的部分按内容区边界裁剪 */
  Clip: 'clip',
} as const;

/** 单元格内容溢出策略 */
export type TableCellOverflowPolicy = ValueOf<typeof TableCellOverflowPolicy>;

/** 单元格所属语义区域 */
export const TableCellLocationSchema = zodEnum(TableCellLocation).describe(
  'Semantic Table region occupied by the Cell.',
);

/** 单元格语义角色 */
export const TableCellRoleSchema = zodEnum(TableCellRole).describe('Semantic role assigned to a Table Cell.');

/** 单元格内容横向对齐方式 */
export const TableHorizontalAlignmentSchema = zodEnum(TableHorizontalAlignment).describe(
  'Horizontal alignment of content inside a Table Cell content box.',
);

/** 单元格内容纵向对齐方式 */
export const TableVerticalAlignmentSchema = zodEnum(TableVerticalAlignment).describe(
  'Vertical alignment of content inside a Table Cell content box.',
);

/** 单元格内容尺寸适配策略 */
export const TableCellFitPolicySchema = zodEnum(TableCellFitPolicy).describe(
  'Final content scaling policy inside a Table Cell.',
);

/** 单元格内容溢出策略 */
export const TableCellOverflowPolicySchema = zodEnum(TableCellOverflowPolicy).describe(
  'Visible or clipped overflow policy for Table Cell content.',
);

/** 单元格行列跨度配置 */
export const TableCellSpanSchema = strictObject({
  rows: PositiveIntegerSchema.optional().describe('Positive number of consecutive rows covered by the Cell.'),
  columns: PositiveIntegerSchema.optional().describe('Positive number of consecutive columns covered by the Cell.'),
}).describe('Optional rectangular Table Cell span; omitted axes use 1 at runtime.');

/** 单元格布局策略配置 */
export const TableCellLayoutSchema = strictObject({
  padding: BoxSpacingValueSchema.optional().describe('Padding inside the Table Cell box.'),
  horizontalAlign: TableHorizontalAlignmentSchema.optional().describe(
    'Horizontal content alignment. Omitted fields use center at runtime.',
  ),
  verticalAlign: TableVerticalAlignmentSchema.optional().describe(
    'Vertical content alignment. Omitted fields use center at runtime.',
  ),
  wrap: boolean().optional().describe('Whether to request width-constrained child layout. Omitted fields use false.'),
  fit: TableCellFitPolicySchema.optional().describe(
    'Final content scaling policy. Omitted fields use none at runtime.',
  ),
  overflow: TableCellOverflowPolicySchema.optional().describe(
    'Content overflow policy. Omitted fields use visible at runtime.',
  ),
  borders: TableCellBordersSchema.optional().describe('Optional per-side Table Cell border candidates.'),
}).describe('Table Cell padding, alignment, reflow, fit, overflow, and border options.');

/** 单元格标量值载荷配置 */
export const TableCellValuePayloadSchema = strictObject({
  kind: literal(TableCellPayloadKind.Value).describe('Discriminator for a scalar value Cell payload.'),
  value: ScalarValueSchema.describe('JSON scalar value presented as Core content at runtime.'),
  formatter: TableFormatterReferenceSchema.optional().describe(
    'Optional formatter provider reference. Omitted fields use the built-in identity formatter.',
  ),
  presentation: TablePresentationReferenceSchema.optional().describe(
    'Optional presentation provider reference. Omitted fields use the built-in text presentation.',
  ),
}).describe('Scalar value Cell payload resolved through the presentation registry.');

/** 单元格直接内容载荷配置 */
export const TableCellContentPayloadSchema = strictObject({
  kind: literal(TableCellPayloadKind.Content).describe('Discriminator for a direct Core child Cell payload.'),
  content: ChildSchema.describe('Direct JSON-safe Core or Tier 2 child authored in Cell-local coordinates.'),
}).describe('Direct Core child Cell payload that bypasses value presentation.');

/** 单元格内容载荷配置 */
export const TableCellPayloadSchema = discriminatedUnion('kind', [
  TableCellValuePayloadSchema,
  TableCellContentPayloadSchema,
]).describe('Table Cell payload: a scalar value presentation or direct Core child content.');

const manualTableCellSharedShape = {
  id: NonBlankStringSchema.optional().describe('Optional stable Cell id.'),
  location: TableCellLocationSchema.optional().describe(
    'Optional semantic location. Omitted fields derive from the containing row kind.',
  ),
  roles: array(TableCellRoleSchema)
    .min(1)
    .optional()
    .describe('Optional semantic roles. Omitted fields derive from the containing row kind.'),
  span: TableCellSpanSchema.optional().describe('Optional rectangular Cell span. Omitted fields use 1 × 1.'),
  layout: TableCellLayoutSchema.optional().describe('Optional Cell layout policy with runtime defaults.'),
};

/** 手工表格标量值单元格配置 */
export const ManualTableValueCellSchema = strictObject({
  ...manualTableCellSharedShape,
  value: ScalarValueSchema.describe('JSON scalar value presented as Core content at runtime.'),
  formatter: TableFormatterReferenceSchema.optional().describe(
    'Optional formatter provider reference. Omitted fields use the built-in identity formatter.',
  ),
  presentation: TablePresentationReferenceSchema.optional().describe(
    'Optional presentation provider reference. Omitted fields use the built-in text presentation.',
  ),
}).describe('Manual Table Cell authored from a scalar value.');

/** 手工表格直接内容单元格配置 */
export const ManualTableContentCellSchema = strictObject({
  ...manualTableCellSharedShape,
  content: ChildSchema.describe('Direct JSON-safe Core or Tier 2 child authored in Cell-local coordinates.'),
}).describe('Manual Table Cell authored from direct Core child content.');

/** 手工表格单元格配置 */
export const ManualTableCellSchema = union([
  string().describe('String shorthand for a value Cell.'),
  number().describe('Number shorthand for a value Cell.'),
  boolean().describe('Boolean shorthand for a value Cell.'),
  ManualTableValueCellSchema,
  ManualTableContentCellSchema,
]).describe('Manual Table Cell entry authored as scalar shorthand or a rich value/content object.');

/** 单元格矩形跨度 IR */
export type IRTableCellSpan = ZodInfer<typeof TableCellSpanSchema>;

/** 单元格布局策略 IR */
export type IRTableCellLayout = ZodInfer<typeof TableCellLayoutSchema>;

/** 单元格载荷 IR */
export type IRTableCellPayload = ZodInfer<typeof TableCellPayloadSchema>;

/** 标量值单元格载荷 IR */
export type IRTableCellValuePayload = ZodInfer<typeof TableCellValuePayloadSchema>;

/** 直接内容单元格载荷 IR */
export type IRTableCellContentPayload = ZodInfer<typeof TableCellContentPayloadSchema>;

/** 手工表格单元格输入 IR */
export type IRManualTableCell = ZodInfer<typeof ManualTableCellSchema>;
