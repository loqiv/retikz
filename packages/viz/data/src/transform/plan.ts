import type { FieldModel } from '../model';
import type { AnyDataReducerDefinition, IRDataReducerOperation } from '../operators/reducer';
import type { DataRegressionOperator } from '../operators/regression';
import type { AnyDataSelectorDefinition, IRDataSelectorOperation } from '../operators/selector';
import type { AnyDataTransformDefinition } from './contract';
import type { IRDataExecution } from './declaration';
import type { IRDataTransform } from './types';

/** 变换阶段解析出的子算子及本次请求的语义身份 */
export type DataTransformOperator =
  | Readonly<{
      /** 区分归约、行选择与拟合算子 */
      type: 'reducer';
      /** 该算子的精确操作声明 */
      operation: IRDataReducerOperation;
      /** 与操作匹配的语义定义 */
      definition: AnyDataReducerDefinition;
    }>
  | Readonly<{
      /** 区分归约、行选择与拟合算子 */
      type: 'selector';
      /** 该算子的精确操作声明 */
      operation: IRDataSelectorOperation;
      /** 与操作匹配的语义定义 */
      definition: AnyDataSelectorDefinition;
    }>
  | DataRegressionOperator;

/** 按声明顺序解析的单个变换阶段 */
export type DataTransformStage = Readonly<{
  /** 当前阶段的唯一语义身份 */
  definition: AnyDataTransformDefinition;
  /** 精确 schema 解析后的参数 */
  operation: IRDataTransform;
  /** 此声明的稀疏配置 */
  dataExecution?: IRDataExecution;
  /** 当前阶段声明的全部解析后子算子 */
  operators: Array<DataTransformOperator>;
  /** 当前阶段的完整预期输出模型 */
  outputModel: FieldModel;
}>;

/** 不依赖行数据的语义解析结果 */
export type DataTransformResolution = Readonly<{
  /** 第一阶段输入模型 */
  inputModel: FieldModel;
  /** 固定声明顺序的阶段 */
  stages: Array<DataTransformStage>;
}>;
