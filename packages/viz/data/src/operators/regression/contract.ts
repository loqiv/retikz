import type { Awaitable } from '@retikz/foundation';
import type { ZodType } from 'zod';

import type { IRDataRegressionMethod } from './schema';

/** 单条有限数值回归观测点 */
export type DataRegressionPair = Readonly<{
  /** 自变量值 */
  x: number;
  /** 因变量值 */
  y: number;
}>;

/** 运行时回归拟合模型 */
export type DataRegressionModel = Readonly<{
  /**
   * 根据自变量 `x` 预测数据空间中的因变量值
   * @param x 输入自变量
   * @returns 对应的预测因变量值
   */
  predict: (x: number) => number;
}>;

/** 单组回归拟合请求的附加选项 */
export type DataRegressionFitOptions = Readonly<{
  /** 当前分组最终采用的预测区间 `[min, max]` */
  extent?: readonly [number, number];
}>;

/**
 * 内置与自定义回归方法共用的语义定义契约
 * @template TOperation Schema 解析后传给预测域校验与拟合回调的参数类型
 * @template TKind 回归方法的唯一注册名称
 */
export type DataRegressionDefinition<TOperation = IRDataRegressionMethod, TKind extends string = string> = {
  /** 回归方法唯一注册键，须与 `schema` 声明的 `kind` 字面量一致 */
  kind: TKind;
  /** 精确参数 Schema，输入须满足 JSON 契约且 `kind` 字段与定义一致 */
  schema: ZodType<TOperation, IRDataRegressionMethod & { kind: NoInfer<TKind> }>;
  /** 校验预测区间是否满足方法专有定义域约束 */
  assertExtent?: (operation: TOperation, extent: readonly [number, number]) => void;
};

/** 回归注册表保存的参数类型擦除定义，调用前须先经自身 `schema` 校验 */
export type AnyDataRegressionDefinition = {
  /** 回归方法唯一注册键 */
  kind: string;
  /** 精确参数校验 Schema */
  schema: ZodType;
  /** 校验预测区间是否满足当前回归方法的定义域约束 */
  assertExtent?: (operation: never, extent: readonly [number, number]) => void;
};

/** 经语义解析并绑定定义的单个回归算子 */
export type DataRegressionOperator = Readonly<{
  /** 数据变换算子类别 */
  type: 'regression';
  /** 经 Schema 精确解析后的回归方法声明 */
  operation: IRDataRegressionMethod;
  /** 命中的回归方法语义定义 */
  definition: AnyDataRegressionDefinition;
}>;

/**
 * 绑定指定回归语义定义的计算实现
 * @template TOperation Schema 解析后传给 `fit` 的参数类型
 * @template TResult 拟合模型或其 Promise 类型
 */
export type DataRegressionImplementation<
  TOperation = IRDataRegressionMethod,
  TResult extends Awaitable<DataRegressionModel> = Awaitable<DataRegressionModel>,
> = Readonly<{
  /** 对应的回归语义定义身份 */
  definition: DataRegressionDefinition<TOperation>;
  /** 对单组有限数值观测点执行拟合并返回预测模型 */
  fit: (pairs: ReadonlyArray<DataRegressionPair>, operation: TOperation) => TResult;
}>;

/**
 * 回归实现注册表保存的参数擦除条目
 * @template TResult `fit` 回调的返回类型，默认允许同步或异步
 */
export type AnyDataRegressionImplementation<
  TResult extends Awaitable<DataRegressionModel> = Awaitable<DataRegressionModel>,
> = Readonly<{
  /** 对应的回归语义定义身份 */
  definition: AnyDataRegressionDefinition;
  /** 对已解析参数执行回归拟合 */
  fit: (pairs: ReadonlyArray<DataRegressionPair>, operation: never) => TResult;
}>;

/** 仅允许同步返回的回归计算实现 */
export type AnySynchronousDataRegressionImplementation = AnyDataRegressionImplementation<DataRegressionModel>;

/** 经精确解析与实现绑定后的单次回归拟合句柄 */
export type DataRegressionResolution = Readonly<{
  /** 拟合单组观测数据，返回包装异常与非有限值检查后的模型 */
  fit: (pairs: ReadonlyArray<DataRegressionPair>, options?: DataRegressionFitOptions) => DataRegressionModel;
  /** 校验预测区间是否合法 */
  assertExtent: (extent: readonly [number, number]) => void;
}>;

/**
 * 声明回归方法语义定义，保留 `kind`、Schema 与回调之间的参数类型推导
 * @template TKind 回归方法的唯一注册名称
 * @template TOperation Schema 解析后的参数类型
 * @param definition 回归方法语义定义
 * @returns 原样返回传入的定义对象
 */
export const defineDataRegression = <const TKind extends string, TOperation>(
  definition: DataRegressionDefinition<TOperation, TKind>,
): DataRegressionDefinition<TOperation, TKind> => definition;

/**
 * 声明回归计算实现，保留语义定义与 `fit` 参数的类型关联
 * @template TOperation Schema 解析后传给 `fit` 的参数类型
 * @template TResult 拟合模型或其 Promise 类型
 * @param implementation 回归计算实现；不会自动注册
 * @returns 原样返回传入的实现对象
 */
export const defineDataRegressionImplementation = <TOperation, TResult extends Awaitable<DataRegressionModel>>(
  implementation: DataRegressionImplementation<TOperation, TResult>,
): DataRegressionImplementation<TOperation, TResult> => implementation;
