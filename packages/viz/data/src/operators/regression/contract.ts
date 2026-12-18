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
 * 组合回归拟合的运行时上下文，供方法按声明顺序调用子回归模型
 * @template TModel 子回归拟合回调的返回类型；默认允许同步或异步模型，同步执行入口会收窄为 `DataRegressionModel`
 */
export type DataRegressionFitContext<TModel = DataRegressionModel | Promise<DataRegressionModel>> =
  DataRegressionFitOptions &
    Readonly<{
      /** 按 `definition.regressions` 中的顺序拟合指定下标的子回归，自动继承当前预测域 */
      fitRegression: (index: number, pairs: ReadonlyArray<DataRegressionPair>) => TModel;
    }>;

/** 经精确解析与实现绑定后的单次回归拟合句柄 */
export type DataRegressionResolution = Readonly<{
  /** 拟合单组观测数据，返回包装异常与非有限值检查后的模型 */
  fit: (pairs: ReadonlyArray<DataRegressionPair>, options?: DataRegressionFitOptions) => DataRegressionModel;
  /** 校验预测区间是否合法 */
  assertExtent: (extent: readonly [number, number]) => void;
}>;

/**
 * 内置与自定义回归方法共用的语义定义契约
 * @template TOperation Schema 解析后传给子回归声明与预测域校验回调的参数类型
 * @template TKind 回归方法的唯一注册名称
 */
export type DataRegressionDefinition<TOperation = IRDataRegressionMethod, TKind extends string = string> = {
  /** 回归方法唯一注册键，须与 `schema` 声明的 `kind` 字面量一致 */
  kind: TKind;
  /** 精确参数 Schema，输入须满足 JSON 契约且 `kind` 字段与定义一致 */
  schema: ZodType<TOperation, IRDataRegressionMethod & { kind: NoInfer<TKind> }>;
  /** 根据已校验参数声明所需的有序子回归方法 */
  regressions?: (operation: TOperation) => ReadonlyArray<IRDataRegressionMethod>;
  /** 校验预测区间是否满足方法专有定义域约束 */
  assertExtent?: (operation: TOperation, extent: readonly [number, number]) => void;
};

/** 回归注册表保存的参数类型擦除定义，调用前须先经自身 `schema` 校验 */
export type AnyDataRegressionDefinition = {
  /** 回归方法唯一注册键 */
  kind: string;
  /** 精确参数校验 Schema */
  schema: ZodType;
  /** 根据已校验参数声明有序子回归方法 */
  regressions?: (operation: never) => ReadonlyArray<IRDataRegressionMethod>;
  /** 校验预测区间是否满足当前回归方法的定义域约束 */
  assertExtent?: (operation: never, extent: readonly [number, number]) => void;
};

/** 回归算子的静态规划树（不含运行时执行状态） */
export type DataRegressionOperator = Readonly<{
  /** 数据变换算子类别 */
  type: 'regression';
  /** 经 Schema 精确解析后的回归方法声明 */
  operation: IRDataRegressionMethod;
  /** 命中的回归方法语义定义 */
  definition: AnyDataRegressionDefinition;
  /** 按声明顺序排列的子回归算子列表 */
  regressions: ReadonlyArray<DataRegressionOperator>;
}>;

/** 同步回归拟合回调，子回归回调只返回同步模型 */
type SynchronousRegressionFit<TOperation> = (
  pairs: ReadonlyArray<DataRegressionPair>,
  operation: TOperation,
  context: DataRegressionFitContext<DataRegressionModel>,
) => DataRegressionModel;

/** 异步回归拟合回调，支持等待异步子回归模型 */
type AsynchronousRegressionFit<TOperation> = (
  pairs: ReadonlyArray<DataRegressionPair>,
  operation: TOperation,
  context: DataRegressionFitContext,
) => DataRegressionModel | Promise<DataRegressionModel>;

/** 回归计算能力联合：须至少提供同步 `fit` 或异步 `fitAsync` 之一 */
type RegressionComputation<TOperation> =
  | Readonly<{
      /** 同步拟合入口；启用时整棵子回归树须具备同步实现 */
      fit: SynchronousRegressionFit<TOperation>;
      /** 可选异步拟合入口；省略时异步执行器复用同步实现 */
      fitAsync?: AsynchronousRegressionFit<TOperation>;
    }>
  | Readonly<{
      /** 可选同步拟合入口；省略时不可用于同步执行入口 */
      fit?: SynchronousRegressionFit<TOperation>;
      /** 异步拟合入口，可组合同步或异步子回归 */
      fitAsync: AsynchronousRegressionFit<TOperation>;
    }>;

/**
 * 绑定指定回归语义定义的计算实现，显式声明同步或异步能力
 * @template TOperation Schema 解析后的参数类型
 */
export type DataRegressionImplementation<TOperation = IRDataRegressionMethod> = Readonly<{
  /** 对应的回归语义定义身份 */
  definition: DataRegressionDefinition<TOperation>;
}> &
  RegressionComputation<TOperation>;

/** 回归实现注册表保存的参数擦除条目 */
export type AnyDataRegressionImplementation = Readonly<{
  /** 对应的回归语义定义身份 */
  definition: AnyDataRegressionDefinition;
}> &
  RegressionComputation<never>;

/** 同步执行入口要求的回归计算实现，必须显式提供 `fit` */
export type AnySynchronousDataRegressionImplementation = Readonly<{
  /** 对应的回归语义定义身份 */
  definition: AnyDataRegressionDefinition;
  /** 同步拟合入口 */
  fit: SynchronousRegressionFit<never>;
  /** 可选异步拟合入口（同步执行路径不调用） */
  fitAsync?: AsynchronousRegressionFit<never>;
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
 * 声明具备同步拟合能力的回归计算实现，保留精确参数类型关联
 * @template TOperation Schema 解析后的参数类型
 * @param implementation 包含同步 `fit` 入口的回归实现
 * @returns 原样返回传入的实现对象
 */
export function defineDataRegressionImplementation<TOperation>(
  implementation: DataRegressionImplementation<TOperation> & { fit: SynchronousRegressionFit<TOperation> },
): DataRegressionImplementation<TOperation> & { fit: SynchronousRegressionFit<TOperation> };
/**
 * 声明回归计算实现，保留异步或混合入口的精确参数类型关联
 * @template TOperation Schema 解析后的参数类型
 * @param implementation 回归计算实现
 * @returns 原样返回传入的实现对象
 */
export function defineDataRegressionImplementation<TOperation>(
  implementation: DataRegressionImplementation<TOperation>,
): DataRegressionImplementation<TOperation>;
export function defineDataRegressionImplementation<TOperation>(
  implementation: DataRegressionImplementation<TOperation>,
): DataRegressionImplementation<TOperation> {
  return implementation;
}
