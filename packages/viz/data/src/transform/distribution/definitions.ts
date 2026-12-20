import { RetikzDataError } from '../../error';
import type { DataTransformOutputDescriptor } from '../../model';
import { FieldMeasurementType } from '../../model';
import type { DataTransformSemanticContext } from '../contract';
import { defineDataTransform, defineDataTransformImplementation } from '../contract';
import { plannedReducerFields, plannedReducerOutputs, resolvePlannedReducer } from '../operators';
import { applyBin, binMetricOperations, binOutputFields } from './bin';
import { applyDensity, densityInputFields } from './density';
import type { IRDataBinTransform } from './schema';
import { BinParamsSchema, DensityParamsSchema } from './schema';

/** 构造 `bin` 变换的替换型输出模型：包含分组键、分箱中点字段、区间上下界及箱内统计指标 */
const binOutputModel = (operation: IRDataBinTransform, context: DataTransformSemanticContext) => {
  const metrics = binMetricOperations(operation);
  const metricDescriptors = metrics.flatMap(metric => plannedReducerOutputs(metric, context));
  const output = binOutputFields(operation);
  const fields: Array<DataTransformOutputDescriptor> = [
    ...(operation.params.groupBy ?? []).map(field => ({ field, type: { from: field } as const })),
    { field: operation.params.field, type: { from: operation.params.field } },
    { field: output.startField, type: FieldMeasurementType.Continuous },
    { field: output.endField, type: FieldMeasurementType.Continuous },
    ...metricDescriptors,
  ];

  return { kind: 'replace' as const, fields };
};

/** `bin` 变换语义定义：声明分箱输入、统计指标算子及替换型输出模型 */
export const binTransformDefinition = defineDataTransform({
  kind: 'bin',
  paramsSchema: BinParamsSchema,
  assert: (operation, context) => {
    const groupFields = new Set(operation.params.groupBy ?? []);
    for (const metric of binMetricOperations(operation)) {
      for (const { field } of plannedReducerOutputs(metric, context)) {
        if (groupFields.has(field))
          throw new RetikzDataError(`data: reducer output field "${field}" must not collide with a groupBy field`);
      }
    }
  },
  operators: (operation, context) =>
    binMetricOperations(operation).map(metric => resolvePlannedReducer(metric, context)),
  inputFields: (operation, context) => [
    operation.params.field,
    ...(operation.params.groupBy ?? []),
    ...binMetricOperations(operation).flatMap(metric => plannedReducerFields(metric, context)),
  ],
  outputModel: binOutputModel,
});

/** `bin` 变换内置实现：按组对连续字段分箱并汇总各箱指标 */
export const binTransformImplementation = defineDataTransformImplementation({
  definition: binTransformDefinition,
  apply: (rows, operation, context) => applyBin(rows, operation, context),
});

/** `density` 变换语义定义：将输出模型替换为分组键、采样横坐标及核密度估计值字段 */
export const densityTransformDefinition = defineDataTransform({
  kind: 'density',
  paramsSchema: DensityParamsSchema,
  inputFields: operation => densityInputFields(operation),
  outputModel: operation => ({
    kind: 'replace',
    fields: [
      ...(operation.params.groupBy ?? []).map(field => ({ field, type: { from: field } }) as const),
      { field: operation.params.xAs, type: FieldMeasurementType.Continuous },
      { field: operation.params.densityAs, type: FieldMeasurementType.Continuous },
    ],
  }),
});

/** `density` 变换内置实现：按组执行一维高斯核密度估计并等距采样 */
export const densityTransformImplementation = defineDataTransformImplementation({
  definition: densityTransformDefinition,
  apply: (rows, operation, context) => applyDensity(rows, operation, context),
});
