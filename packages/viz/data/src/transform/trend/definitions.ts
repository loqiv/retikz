import { FieldMeasurementType } from '../../model';
import { BuiltinDataRegressionMethod, resolveRegressionOperator } from '../../operators/regression';
import { defineDataTransform, defineDataTransformImplementation } from '../contract';
import { expandSmoothRegressionMethods } from './auto-regression';
import { SmoothParamsSchema } from './schema';
import { applySmooth, smoothInputFields } from './smooth';

/** `smooth` 变换语义定义：声明回归方法算子（`auto` 展开为扁平候选列表），并将输出模型替换为分组键与预测采样坐标字段 */
export const smoothTransformDefinition = defineDataTransform({
  kind: 'smooth',
  paramsSchema: SmoothParamsSchema,
  operators: (operation, context) =>
    expandSmoothRegressionMethods(operation.params.method ?? { kind: BuiltinDataRegressionMethod.Linear }).map(method =>
      resolveRegressionOperator(method, context.registries?.regressions),
    ),
  inputFields: operation => smoothInputFields(operation),
  outputModel: operation => ({
    kind: 'replace',
    fields: [
      ...(operation.params.groupBy ?? []).map(field => ({ field, type: { from: field } }) as const),
      { field: operation.params.xAs, type: FieldMeasurementType.Continuous },
      { field: operation.params.yAs, type: FieldMeasurementType.Continuous },
    ],
  }),
});

/** `smooth` 变换内置实现：按组拟合回归模型并等距输出趋势预测点 */
export const smoothTransformImplementation = defineDataTransformImplementation({
  definition: smoothTransformDefinition,
  apply: (rows, operation, context) => applySmooth(rows, operation, context),
});
