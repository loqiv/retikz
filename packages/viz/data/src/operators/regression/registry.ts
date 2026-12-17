import { RetikzDataError } from '../../error';
import { buildImplementationRegistry } from '../../shared';
import type {
  AnyRegressionDefinition,
  AnyRegressionImplementation,
  AnySynchronousRegressionImplementation,
  RegressionResolution,
  RegressionOperator,
  RegressionFitOptions,
  RegressionModel,
  RegressionPair,
} from './contract';
import { BUILTIN_REGRESSION_IMPLEMENTATIONS, BUILTIN_REGRESSIONS } from './definitions';
import type { IRRegressionMethod } from './schema';

/**
 * 构建回归方法定义注册表，合并内置与自定义定义并校验名称冲突
 * @param custom 自定义回归方法定义列表；省略时仅包含内置定义
 * @returns 每次调用独立创建的名称到定义映射
 * @throws {RetikzDataError} 方法名称重复时抛出
 */
export const resolveRegressionRegistry = (
  custom: ReadonlyArray<AnyRegressionDefinition> = [],
): Map<string, AnyRegressionDefinition> => {
  const registry = new Map<string, AnyRegressionDefinition>();

  for (const definition of [...BUILTIN_REGRESSIONS, ...custom]) {
    const { kind } = definition;
    if (registry.has(kind)) throw new RetikzDataError(`data: duplicate regression registration: "${kind}"`);
    registry.set(kind, definition);
  }

  return registry;
};

/**
 * 构建回归方法计算实现注册表，校验每个实现与已注册语义定义一一对应
 * @template TImplementation 自定义回归实现类型，默认限定为同步实现
 * @param definitions 已注册的回归语义定义映射；省略时使用 `resolveRegressionRegistry()`
 * @param custom 自定义回归计算实现列表；省略时仅包含内置实现
 * @returns 名称到计算实现的映射，保留同步或异步结果类型
 * @throws {RetikzDataError} 实现重复注册、对应定义未注册，或关联的语义定义对象不一致
 */
export const resolveRegressionImplementationRegistry = <
  TImplementation extends AnyRegressionImplementation = AnySynchronousRegressionImplementation,
>(
  definitions: ReadonlyMap<string, AnyRegressionDefinition> = resolveRegressionRegistry(),
  custom: ReadonlyArray<TImplementation> = [],
): Map<string, TImplementation | AnySynchronousRegressionImplementation> =>
  buildImplementationRegistry(definitions, [...BUILTIN_REGRESSION_IMPLEMENTATIONS, ...custom]);

/** 统一包装回归执行过程中的异常，附带当前方法信息与错误码；已附带方法信息的同类错误直接透传 */
const regressionBoundary = <T>(method: IRRegressionMethod, action: () => T): T => {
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

/** 解析回归方法及其传递子回归，生成无循环的静态算子树 */
export const resolveRegressionOperator = (
  operation: IRRegressionMethod,
  registry: ReadonlyMap<string, AnyRegressionDefinition> = resolveRegressionRegistry(),
): RegressionOperator => {
  const prepare = (method: IRRegressionMethod, ancestors: ReadonlyArray<string>): RegressionOperator =>
    regressionBoundary(method, () => {
      if (ancestors.includes(method.kind))
        throw new RetikzDataError(`data: cyclic regression operator: ${[...ancestors, method.kind].join(' -> ')}`);
      const definition = registry.get(method.kind);
      if (definition === undefined) throw new RetikzDataError(`data: regression "${method.kind}" is not registered`);
      const parsed = definition.schema.parse(method) as IRRegressionMethod;
      const regressions = (definition.regressions?.(parsed as never) ?? []).map(child =>
        prepare(child, [...ancestors, method.kind]),
      );
      return { type: 'regression', operation: parsed, definition, regressions };
    });
  return prepare(operation, []);
};

/** 检查回归算子树中每个节点是否具备匹配的实现及所需的同步/异步能力 */
export const hasRegressionImplementations = (
  operator: RegressionOperator,
  implementations: ReadonlyMap<string, AnyRegressionImplementation>,
  mode: 'sync' | 'async' = 'async',
): boolean => {
  const implementation = implementations.get(operator.operation.kind);
  if (implementation === undefined) return false;
  if (implementation.definition !== operator.definition)
    throw new RetikzDataError(`data: regression "${operator.operation.kind}" references a different Definition`);
  const childMode = mode === 'async' && implementation.fitAsync !== undefined ? 'async' : 'sync';
  if (childMode === 'sync' && implementation.fit === undefined) return false;
  return operator.regressions.every(child => hasRegressionImplementations(child, implementations, childMode));
};

/** 包装回归模型的 `predict` 方法，在预测抛错或返回非有限数值时抛出带方法信息的 `RetikzDataError` */
const wrapRegressionModel = (method: IRRegressionMethod, model: RegressionModel): RegressionModel => ({
  predict: x =>
    regressionBoundary(method, () => {
      const value = model.predict(x);
      if (!Number.isFinite(value)) throw new RetikzDataError('data: regression produced a non-finite prediction');
      return value;
    }),
});

/** 在已预检的回归算子树上执行同步拟合，按声明下标递归调用子回归模型 */
const fitPreparedRegression = (
  node: RegressionOperator,
  implementations: ReadonlyMap<string, AnyRegressionImplementation>,
  pairs: ReadonlyArray<RegressionPair>,
  options: RegressionFitOptions,
): RegressionModel =>
  regressionBoundary(node.operation, () => {
    const implementation = implementations.get(node.operation.kind);
    if (implementation?.fit === undefined) throw new RetikzDataError('data: missing prepared synchronous regression');
    if (options.extent !== undefined) node.definition.assertExtent?.(node.operation as never, options.extent);
    const model = implementation.fit(pairs, node.operation as never, {
      ...options,
      fitRegression: (index, observations) => {
        const child = node.regressions.at(index);
        if (child === undefined || index < 0) throw new RetikzDataError('data: undeclared regression operator');
        return fitPreparedRegression(child, implementations, observations, options);
      },
    });
    return wrapRegressionModel(node.operation, model);
  });

/** 将已解析的回归算子树与同步计算实现绑定为可复用的拟合句柄 */
export const resolvePreparedRegression = (
  operator: RegressionOperator,
  implementations: ReadonlyMap<string, AnySynchronousRegressionImplementation>,
): RegressionResolution => {
  if (!hasRegressionImplementations(operator, implementations, 'sync'))
    throw new RetikzDataError('data: regression operator has no local implementation');
  return {
    fit: (pairs, options = {}) => fitPreparedRegression(operator, implementations, pairs, options),
    assertExtent: extent =>
      regressionBoundary(operator.operation, () =>
        operator.definition.assertExtent?.(operator.operation as never, extent),
      ),
  };
};

/**
 * 精确解析一次方法参数，返回可供多个分组消费的拟合入口
 * @param method 拟合方法与参数
 * @param registry 拟合语义定义；省略时使用内置定义
 * @param implementations 同步拟合实现；省略时按语义注册表建立内置实现映射
 * @returns 参数只解析一次、可用于多个分组的拟合入口
 * @throws {RetikzDataError} 方法未注册或参数解析失败；返回入口在计算失败时也会抛出
 */
export const resolveRegression = (
  method: IRRegressionMethod,
  registry: ReadonlyMap<string, AnyRegressionDefinition> = resolveRegressionRegistry(),
  implementations: ReadonlyMap<
    string,
    AnySynchronousRegressionImplementation
  > = resolveRegressionImplementationRegistry<AnySynchronousRegressionImplementation>(registry),
): RegressionResolution => resolvePreparedRegression(resolveRegressionOperator(method, registry), implementations);

/** 在已预检的回归算子树上执行异步拟合，按声明顺序调用子回归并保留原始异常原因 */
export const fitPreparedRegressionAsync = async (
  operator: RegressionOperator,
  implementations: ReadonlyMap<string, AnyRegressionImplementation>,
  pairs: ReadonlyArray<RegressionPair>,
  options: RegressionFitOptions = {},
): Promise<RegressionModel> => {
  try {
    const implementation = implementations.get(operator.operation.kind);
    if (implementation === undefined) throw new RetikzDataError('data: missing prepared regression');
    if (implementation.fitAsync === undefined) return fitPreparedRegression(operator, implementations, pairs, options);
    if (options.extent !== undefined) operator.definition.assertExtent?.(operator.operation as never, options.extent);
    const model = await implementation.fitAsync(pairs, operator.operation as never, {
      ...options,
      fitRegression: (index, observations) => {
        const child = operator.regressions.at(index);
        if (child === undefined || index < 0) throw new RetikzDataError('data: undeclared regression operator');
        return fitPreparedRegressionAsync(child, implementations, observations, options);
      },
    });
    return wrapRegressionModel(operator.operation, model);
  } catch (cause) {
    return regressionBoundary(operator.operation, () => {
      throw cause;
    });
  }
};
