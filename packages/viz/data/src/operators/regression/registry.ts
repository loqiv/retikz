import { RetikzDataError } from '../../error';
import { buildImplementationRegistry } from '../../shared';
import type {
  AnyDataRegressionDefinition,
  AnyDataRegressionImplementation,
  DataRegressionFitOptions,
  DataRegressionModel,
  DataRegressionOperator,
  DataRegressionPair,
  DataRegressionResolution,
} from './contract';
import { BUILTIN_DATA_REGRESSION_IMPLEMENTATIONS, BUILTIN_DATA_REGRESSIONS } from './definitions';
import type { IRDataRegressionMethod } from './schema';

/**
 * 构建回归方法定义注册表，合并内置与自定义定义并校验名称冲突
 * @param custom 自定义回归方法定义列表；省略时仅包含内置定义
 * @returns 每次调用独立创建的名称到定义映射
 * @throws {RetikzDataError} 方法名称重复时抛出
 */
export const resolveDataRegressionRegistry = (
  custom: ReadonlyArray<AnyDataRegressionDefinition> = [],
): Map<string, AnyDataRegressionDefinition> => {
  const registry = new Map<string, AnyDataRegressionDefinition>();

  for (const definition of [...BUILTIN_DATA_REGRESSIONS, ...custom]) {
    const { kind } = definition;
    if (registry.has(kind)) throw new RetikzDataError(`data: duplicate regression registration: "${kind}"`);
    registry.set(kind, definition);
  }

  return registry;
};

/**
 * 构建回归方法计算实现注册表，校验每个实现与已注册语义定义一一对应
 * @template TImplementation 自定义回归实现类型，默认限定为同步实现
 * @param definitions 已注册的回归语义定义映射；省略时使用 `resolveDataRegressionRegistry()`
 * @param custom 自定义回归计算实现列表；省略时仅包含内置实现
 * @returns 名称到计算实现的映射，保留同步或异步结果类型
 * @throws {RetikzDataError} 实现重复注册、对应定义未注册，或关联的语义定义对象不一致
 */
export const resolveDataRegressionImplementationRegistry = <
  TImplementation extends AnyDataRegressionImplementation = AnyDataRegressionImplementation<DataRegressionModel>,
>(
  definitions: ReadonlyMap<string, AnyDataRegressionDefinition> = resolveDataRegressionRegistry(),
  custom: ReadonlyArray<TImplementation> = [],
): Map<string, TImplementation | AnyDataRegressionImplementation<DataRegressionModel>> =>
  buildImplementationRegistry(definitions, [...BUILTIN_DATA_REGRESSION_IMPLEMENTATIONS, ...custom]);

/** 统一包装回归执行过程中的异常，附带当前方法信息与错误码；已附带方法信息的同类错误直接透传 */
const regressionBoundary = <T>(method: IRDataRegressionMethod, action: () => T): T => {
  try {
    return action();
  } catch (cause) {
    if (cause instanceof RetikzDataError && cause.details.regressionMethod !== undefined) throw cause;

    throw new RetikzDataError(
      `data: regression "${method.kind}" failed${cause instanceof RetikzDataError ? `: ${cause.message}` : ''}`,
      { cause, regressionMethod: method, ...(cause instanceof RetikzDataError ? { code: cause.code } : {}) },
    );
  }
};

/** 包装回归模型的 `predict` 方法，在预测抛错或返回非有限数值时抛出带方法信息的 `RetikzDataError` */
const wrapRegressionModel = (method: IRDataRegressionMethod, model: DataRegressionModel): DataRegressionModel => ({
  predict: x =>
    regressionBoundary(method, () => {
      const value = model.predict(x);
      if (!Number.isFinite(value)) throw new RetikzDataError('data: regression produced a non-finite prediction');
      return value;
    }),
});

/** 解析单个原子回归方法并校验参数，绑定命中的语义定义 */
export const resolveRegressionOperator = (
  operation: IRDataRegressionMethod,
  registry: ReadonlyMap<string, AnyDataRegressionDefinition> = resolveDataRegressionRegistry(),
): DataRegressionOperator =>
  regressionBoundary(operation, () => {
    const definition = registry.get(operation.kind);
    if (definition === undefined) throw new RetikzDataError(`data: regression "${operation.kind}" is not registered`);
    const parsed = definition.schema.parse(operation) as IRDataRegressionMethod;
    return { type: 'regression', operation: parsed, definition };
  });

/** 在单个已解析回归算子上执行同步拟合，应用预测域校验与非有限预测保护 */
export const fitRegressionOperatorSync = (
  operator: DataRegressionOperator,
  implementation: AnyDataRegressionImplementation<DataRegressionModel>,
  pairs: ReadonlyArray<DataRegressionPair>,
  options: DataRegressionFitOptions = {},
): DataRegressionModel =>
  regressionBoundary(operator.operation, () => {
    if (options.extent !== undefined) operator.definition.assertExtent?.(operator.operation as never, options.extent);
    const model = implementation.fit(pairs, operator.operation as never);
    return wrapRegressionModel(operator.operation, model);
  });

/** 在单个已解析回归算子上执行异步拟合，应用预测域校验与非有限预测保护 */
export const fitRegressionOperatorAsync = async (
  operator: DataRegressionOperator,
  implementation: AnyDataRegressionImplementation,
  pairs: ReadonlyArray<DataRegressionPair>,
  options: DataRegressionFitOptions = {},
): Promise<DataRegressionModel> => {
  try {
    if (options.extent !== undefined) operator.definition.assertExtent?.(operator.operation as never, options.extent);
    const model = await implementation.fit(pairs, operator.operation as never);
    return wrapRegressionModel(operator.operation, model);
  } catch (cause) {
    return regressionBoundary(operator.operation, () => {
      throw cause;
    });
  }
};

/**
 * 精确解析一次方法参数，返回可供多个分组消费的拟合入口
 * @param method 拟合方法与参数
 * @param registry 拟合语义定义；省略时使用内置定义
 * @param implementations 同步拟合实现；省略时按语义注册表建立内置实现映射
 * @returns 参数只解析一次、可用于多个分组的拟合入口
 * @throws {RetikzDataError} 方法未注册、参数解析失败或缺少本地同步实现；返回入口在计算失败时也会抛出
 */
export const resolveDataRegression = (
  method: IRDataRegressionMethod,
  registry: ReadonlyMap<string, AnyDataRegressionDefinition> = resolveDataRegressionRegistry(),
  implementations: ReadonlyMap<
    string,
    AnyDataRegressionImplementation<DataRegressionModel>
  > = resolveDataRegressionImplementationRegistry<AnyDataRegressionImplementation<DataRegressionModel>>(registry),
): DataRegressionResolution => {
  const operator = resolveRegressionOperator(method, registry);
  const implementation = implementations.get(operator.operation.kind);
  if (implementation === undefined) throw new RetikzDataError('data: regression operator has no local implementation');
  if (implementation.definition !== operator.definition)
    throw new RetikzDataError(`data: regression "${operator.operation.kind}" references a different Definition`);

  return {
    fit: (pairs, options = {}) => fitRegressionOperatorSync(operator, implementation, pairs, options),
    assertExtent: extent =>
      regressionBoundary(operator.operation, () =>
        operator.definition.assertExtent?.(operator.operation as never, extent),
      ),
  };
};
