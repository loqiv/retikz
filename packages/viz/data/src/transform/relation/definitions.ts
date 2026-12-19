import { FieldMeasurementType } from '../../model';
import { defineDataTransform, defineDataTransformImplementation } from '../contract';
import { plannedSelectorFields, resolvePlannedSelector } from '../operators';
import { applyRelate, relationEndpointOutputField } from './apply';
import { RelateParamsSchema } from './schema';

/** `relate` 变换语义定义：声明源/目标端点选择器算子，并将输出模型替换为分组键、端点字段与配对度量 */
export const relateTransformDefinition = defineDataTransform({
  kind: 'relate',
  paramsSchema: RelateParamsSchema,
  operators: (operation, context) => [
    resolvePlannedSelector(operation.params.source.selector, context),
    resolvePlannedSelector(operation.params.target.selector, context),
  ],
  inputFields: (operation, context) => [
    ...(operation.params.groupBy ?? []),
    ...plannedSelectorFields(operation.params.source.selector, context),
    ...plannedSelectorFields(operation.params.target.selector, context),
    ...Object.values(operation.params.source.fields),
    ...Object.values(operation.params.target.fields),
    ...(operation.params.measures ?? []).map(measure => measure.field),
  ],
  outputModel: operation => ({
    kind: 'replace',
    fields: [
      ...(operation.params.groupBy ?? []).map(field => ({ field, type: { from: field } }) as const),
      ...Object.entries(operation.params.source.fields).map(([field, sourceField]) => ({
        field: relationEndpointOutputField('source', field),
        type: { from: sourceField },
      })),
      ...Object.entries(operation.params.target.fields).map(([field, sourceField]) => ({
        field: relationEndpointOutputField('target', field),
        type: { from: sourceField },
      })),
      ...(operation.params.measures ?? []).flatMap(measure => [
        { field: measure.as, type: FieldMeasurementType.Continuous } as const,
        ...(measure.labelAs !== undefined
          ? [{ field: measure.labelAs, type: FieldMeasurementType.Categorical } as const]
          : []),
      ]),
    ],
  }),
});

/** `relate` 变换内置实现：按组选取源行与目标行并生成关系记录 */
export const relateTransformImplementation = defineDataTransformImplementation({
  definition: relateTransformDefinition,
  apply: (rows, operation, context) => applyRelate(rows, operation, context),
});
