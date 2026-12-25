import { ScalarValueSchema } from '@retikz/data';
import { NonBlankStringSchema, NonNegativeIntegerSchema } from '@retikz/foundation';
import type { ValueOf } from '@retikz/foundation';
import { array, boolean, enum as zodEnum, literal, number, strictObject, string, tuple, union } from 'zod';
import type { ZodType, infer as ZodInfer } from 'zod';

import { TableCellSourceKind } from '../shared';
import { TableCellStyleSchema } from './appearance';
import { TableCellLocationSchema, TableCellPayloadKind, TableCellRoleSchema } from './cell';
import { TableFormatterReferenceSchema } from './formatter';
import { TablePresentationReferenceSchema } from './presentation';

const SELECTOR_CONDITION_FIELDS = [
  'cellIds',
  'rowIds',
  'columnIds',
  'rowIndices',
  'columnIndices',
  'locations',
  'roles',
  'sourceKinds',
  'fields',
  'payloadKinds',
  'value',
] as const;

/** 单元格原始值谓词类型枚举 */
export const TableValuePredicateKind = {
  /** 严格标量相等 */
  Equal: 'equal',
  /** 严格标量集合成员 */
  OneOf: 'oneOf',
  /** 同类型字符串或数值关系比较 */
  Compare: 'compare',
  /** 同类型字符串或数值区间 */
  Between: 'between',
  /** 是否为 `null` 的判定 */
  Null: 'null',
} as const;

/** 单元格原始值谓词类型 */
export type TableValuePredicateKind = ValueOf<typeof TableValuePredicateKind>;

/** 单元格原始值关系比较运算符枚举 */
export const TableValueCompareOperator = {
  /** 小于 */
  LessThan: 'lt',
  /** 小于或等于 */
  LessThanOrEqual: 'lte',
  /** 大于 */
  GreaterThan: 'gt',
  /** 大于或等于 */
  GreaterThanOrEqual: 'gte',
} as const;

/** 单元格原始值关系比较运算符 */
export type TableValueCompareOperator = ValueOf<typeof TableValueCompareOperator>;

const uniqueArray = <T extends ZodType>(item: T, message: string) =>
  array(item)
    .min(1)
    .superRefine((values, context) => {
      const seen = new Set<unknown>();
      values.forEach((value, index) => {
        if (seen.has(value)) context.addIssue({ code: 'custom', path: [index], message });
        seen.add(value);
      });
    });

const ComparableScalarSchema = union([string(), number()]);

/** 单元格值严格相等谓词配置 */
export const TableValueEqualPredicateSchema = strictObject({
  kind: literal(TableValuePredicateKind.Equal).describe('Discriminator for strict scalar equality.'),
  value: ScalarValueSchema.describe('JSON scalar compared without coercion.'),
}).describe('Strict equality predicate over one JSON scalar.');

/** 单元格值集合成员谓词配置 */
export const TableValueOneOfPredicateSchema = strictObject({
  kind: literal(TableValuePredicateKind.OneOf).describe('Discriminator for strict scalar membership.'),
  values: uniqueArray(ScalarValueSchema, 'duplicate scalar predicate value').describe(
    'Nonempty unique JSON scalars compared without coercion.',
  ),
}).describe('Strict membership predicate over unique JSON scalars.');

/** 单元格值关系比较谓词配置 */
export const TableValueComparePredicateSchema = strictObject({
  kind: literal(TableValuePredicateKind.Compare).describe('Discriminator for ordered scalar comparison.'),
  operator: zodEnum(TableValueCompareOperator).describe('Relational comparison operator.'),
  value: ComparableScalarSchema.describe('String or number operand compared only with a raw value of the same type.'),
}).describe('Same-type relational predicate over a raw string or number.');

const TableValueBetweenBoundsOptionsShape = {
  kind: literal(TableValuePredicateKind.Between).describe('Discriminator for an ordered inclusive range.'),
  includeMin: boolean().optional().describe('Whether the lower bound is inclusive. Omitted fields use true.'),
  includeMax: boolean().optional().describe('Whether the upper bound is inclusive. Omitted fields use true.'),
} as const;

const TableValueNumberBetweenPredicateSchema = strictObject({
  ...TableValueBetweenBoundsOptionsShape,
  min: number().describe('Lower numeric bound.'),
  max: number().describe('Upper numeric bound (must be >= min).'),
})
  .refine(predicate => predicate.min <= predicate.max, {
    path: ['max'],
    message: 'max must be greater than or equal to min',
  })
  .describe('Numeric ordered range predicate over a raw number.');

const TableValueStringBetweenPredicateSchema = strictObject({
  ...TableValueBetweenBoundsOptionsShape,
  min: string().describe('Lower string bound.'),
  max: string().describe('Upper string bound (must be >= min lexicographically).'),
})
  .refine(predicate => predicate.min <= predicate.max, {
    path: ['max'],
    message: 'max must be greater than or equal to min',
  })
  .describe('String ordered range predicate over a raw string.');

/** 单元格值区间范围谓词配置 */
export const TableValueBetweenPredicateSchema = union([
  TableValueNumberBetweenPredicateSchema,
  TableValueStringBetweenPredicateSchema,
]).describe('Same-type ordered range predicate over a raw string or number.');

/** 单元格空值判定谓词配置 */
export const TableValueNullPredicateSchema = strictObject({
  kind: literal(TableValuePredicateKind.Null).describe('Discriminator for null or non-null selection.'),
  isNull: boolean().optional().describe('Whether to select null. Omitted fields use true.'),
}).describe('Predicate selecting null or every non-null JSON scalar.');

/** 单元格原始值谓词配置 */
export const TableValuePredicateSchema = union([
  TableValueEqualPredicateSchema,
  TableValueOneOfPredicateSchema,
  TableValueComparePredicateSchema,
  TableValueBetweenPredicateSchema,
  TableValueNullPredicateSchema,
]).describe('Closed predicate evaluated against a canonical raw Cell scalar.');

const selectorShape = {
  cellIds: uniqueArray(NonBlankStringSchema, 'duplicate Cell id').optional().describe('Cell identity membership.'),
  rowIds: uniqueArray(NonBlankStringSchema, 'duplicate row id').optional().describe('Origin row identity membership.'),
  columnIds: uniqueArray(NonBlankStringSchema, 'duplicate column id')
    .optional()
    .describe('Origin column identity membership.'),
  rowIndices: uniqueArray(NonNegativeIntegerSchema, 'duplicate row index')
    .optional()
    .describe('Origin row index membership.'),
  columnIndices: uniqueArray(NonNegativeIntegerSchema, 'duplicate column index')
    .optional()
    .describe('Origin column index membership.'),
  locations: uniqueArray(TableCellLocationSchema, 'duplicate Cell location')
    .optional()
    .describe('Canonical Cell location membership.'),
  roles: strictObject({
    any: uniqueArray(TableCellRoleSchema, 'duplicate any-role')
      .optional()
      .describe('At least one listed role must be present.'),
    all: uniqueArray(TableCellRoleSchema, 'duplicate all-role')
      .optional()
      .describe('Every listed role must be present.'),
  })
    .refine(roles => roles.any !== undefined || roles.all !== undefined, {
      message: 'roles must declare any or all',
    })
    .describe('Any-role and all-role conditions over canonical Cell roles.')
    .optional(),
  sourceKinds: uniqueArray(zodEnum(TableCellSourceKind), 'duplicate Cell source kind')
    .optional()
    .describe('Canonical Cell source discriminator membership.'),
  fields: uniqueArray(NonBlankStringSchema, 'duplicate source field')
    .optional()
    .describe('Field-source name membership; generated sources never match.'),
  payloadKinds: uniqueArray(zodEnum(TableCellPayloadKind), 'duplicate payload kind')
    .optional()
    .describe('Canonical value/content payload discriminator membership.'),
  value: TableValuePredicateSchema.optional().describe('Predicate over the canonical raw value payload.'),
  negate: boolean().optional().describe('Whether to negate the combined conditions inside their evaluation domain.'),
};

/** 单元格匹配选择器配置 */
export const TableCellSelectorSchema = strictObject(selectorShape)
  .superRefine((selector, context) => {
    const hasCondition = SELECTOR_CONDITION_FIELDS.some(field => selector[field] !== undefined);
    if (!hasCondition) context.addIssue({ code: 'custom', message: 'selector must declare at least one condition' });
    if (
      selector.value !== undefined &&
      selector.payloadKinds !== undefined &&
      (selector.payloadKinds.length !== 1 || selector.payloadKinds[0] !== TableCellPayloadKind.Value)
    ) {
      context.addIssue({
        code: 'custom',
        path: ['payloadKinds'],
        message: 'payloadKinds must be exactly ["value"] when a value predicate is present',
      });
    }
  })
  .describe('Flat JSON-safe selector over canonical Table Cell metadata and raw values.');

/** 仅匹配值单元格的选择器配置（用于视觉编码等仅消费标量值的通道） */
export const TableValueCellSelectorSchema = strictObject({
  ...selectorShape,
  payloadKinds: tuple([literal(TableCellPayloadKind.Value)])
    .optional()
    .describe('Restricted to ["value"] because visual encodings only read value Cell payloads.'),
})
  .superRefine((selector, context) => {
    const hasCondition = SELECTOR_CONDITION_FIELDS.some(field => selector[field] !== undefined);
    if (!hasCondition) context.addIssue({ code: 'custom', message: 'selector must declare at least one condition' });
  })
  .describe('Flat JSON-safe selector restricted to canonical Table value Cells.');

/** 单元格条件覆盖规则配置 */
export const TableCellRuleSchema = strictObject({
  selector: TableCellSelectorSchema.describe('Canonical Table Cell selection conditions.'),
  formatter: TableFormatterReferenceSchema.optional().describe('Formatter override for matching value Cells.'),
  presentation: TablePresentationReferenceSchema.optional().describe('Presentation override for matching value Cells.'),
  style: TableCellStyleSchema.optional().describe('Style patch for matching Cells.'),
})
  .refine(rule => rule.formatter !== undefined || rule.presentation !== undefined || rule.style !== undefined, {
    message: 'rule must declare formatter, presentation, or style',
  })
  .describe('Ordered formatter, presentation, and style override for matching Cells.');

/** 表格单元格选择器 IR */
export type IRTableCellSelector = ZodInfer<typeof TableCellSelectorSchema>;

/** 基于表格原始标量值的谓词 IR */
export type IRTableValuePredicate = ZodInfer<typeof TableValuePredicateSchema>;

/** 按顺序应用的表格单元格规则 IR */
export type IRTableCellRule = ZodInfer<typeof TableCellRuleSchema>;
