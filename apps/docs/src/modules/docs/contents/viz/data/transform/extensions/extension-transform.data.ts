import {
  applyDataTransforms,
  DataTransformBindingClass,
  DataTransformFieldEffect,
  DataTransformPhase,
  defineDataTransform,
  defineDataTransformImplementation,
  FieldMeasurementType,
  resolveDataTransformRegistry,
} from '@retikz/data';
import type { DataRecord } from '@retikz/data';
import { z } from 'zod';

/** 自定义字段缩放示例的可写控件状态 */
export type ExtensionTransformValues = { factor: number };

/** 自定义变换演示的原始坐标数据 */
export const customTransformRows: Array<DataRecord> = [
  { x: 1, y: 2 },
  { x: 2, y: 4 },
  { x: 3, y: 3 },
  { x: 4, y: 7 },
  { x: 5, y: 5 },
];

/** 按 JSON-safe factor 生成派生字段的自定义 transform */
export const scaleField = defineDataTransform({
  kind: 'scale-field',
  paramsSchema: z.strictObject({
    field: z.string().min(1).describe('Input field read from each row'),
    as: z.string().min(1).describe('Output field written to each row'),
    factor: z.number().positive().describe('Serializable multiplication factor'),
  }),
  inputFields: operation => [operation.params.field],
  outputModel: operation => ({
    kind: 'preserve',
    outputs: [{ field: operation.params.as, type: FieldMeasurementType.Continuous }],
  }),
  schedule: {
    phase: DataTransformPhase.FieldDerive,
    bindingClass: DataTransformBindingClass.Field,
    fieldEffect: DataTransformFieldEffect.Preserve,
  },
});

/** scale-field 的本地计算实现 */
export const scaleFieldImplementation = defineDataTransformImplementation({
  definition: scaleField,
  apply: (rows, operation) =>
    rows.map(row => ({
      ...row,
      [operation.params.as]: Number(row[operation.params.field]) * operation.params.factor,
    })),
});

/** 合并内置与自定义变换定义的注册表 */
export const customTransformRegistry = resolveDataTransformRegistry([scaleField]);

/** 按受控倍数构造自定义 scale-field 操作声明 */
export const scaleFieldOperationOf = (values: ExtensionTransformValues) =>
  ({
    kind: 'scale-field',
    params: {
      field: 'x',
      as: 'scaledX',
      factor: values.factor,
    },
  }) as const;

/** 通过 applyDataTransforms 执行自定义变换并返回输出行 */
export const scaleFieldResultOf = (values: ExtensionTransformValues): Array<DataRecord> =>
  applyDataTransforms(customTransformRows, [scaleFieldOperationOf(values)], {
    registry: customTransformRegistry,
    dataTransformImplementations: [scaleFieldImplementation],
  }).rows;
