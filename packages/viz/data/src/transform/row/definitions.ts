import { FieldMeasurementType } from '../../model';
import { defineDataTransform, defineDataTransformImplementation } from '../contract';
import { plannedSelectorFields, resolvePlannedSelector } from '../operators';
import { applySelect, applySort } from './apply';
import { SelectParamsSchema, SortParamsSchema } from './schema';

/** `sort` 变换语义定义：读取排序与可选分组字段，仅重排行顺序而不改变字段模型 */
export const sortTransformDefinition = defineDataTransform({
  kind: 'sort',
  paramsSchema: SortParamsSchema,
  inputFields: operation => [operation.params.field, ...(operation.params.groupBy ?? [])],
  outputModel: () => ({ kind: 'preserve', outputs: [] }),
});

/** `sort` 变换内置实现：在各分组内按目标字段稳定排序 */
export const sortTransformImplementation = defineDataTransformImplementation({
  definition: sortTransformDefinition,
  apply: (rows, operation) => applySort(rows, operation),
});

/** `select` 变换语义定义：按选择器筛选代表行，保留原字段模型并可选追加排名字段 */
export const selectTransformDefinition = defineDataTransform({
  kind: 'select',
  paramsSchema: SelectParamsSchema,
  operators: (operation, context) => [resolvePlannedSelector(operation.params.selector, context)],
  inputFields: (operation, context) => [
    ...(operation.params.groupBy ?? []),
    ...plannedSelectorFields(operation.params.selector, context),
  ],
  outputModel: operation => ({
    kind: 'preserve',
    outputs:
      operation.params.rankAs === undefined
        ? []
        : [{ field: operation.params.rankAs, type: FieldMeasurementType.Continuous }],
  }),
});

/** `select` 变换内置实现：按组筛选代表行并按需写入一基排名 */
export const selectTransformImplementation = defineDataTransformImplementation({
  definition: selectTransformDefinition,
  apply: (rows, operation, context) => applySelect(rows, operation, context),
});
