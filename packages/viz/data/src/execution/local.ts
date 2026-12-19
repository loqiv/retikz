import { RetikzDataError } from '../error';
import type { AnyDataReducerDefinition, AnyDataReducerImplementation } from '../operators/reducer';
import { BUILTIN_DATA_REDUCER_IMPLEMENTATIONS, resolveDataReducerRegistry } from '../operators/reducer';
import type { AnyDataRegressionDefinition, AnyDataRegressionImplementation } from '../operators/regression';
import { BUILTIN_DATA_REGRESSION_IMPLEMENTATIONS, resolveDataRegressionRegistry } from '../operators/regression';
import type { AnyDataSelectorDefinition, AnyDataSelectorImplementation } from '../operators/selector';
import { BUILTIN_DATA_SELECTOR_IMPLEMENTATIONS, resolveDataSelectorRegistry } from '../operators/selector';
import type {
  AnyDataTransformImplementation,
  DataTransformContext,
  DataTransformRegistries,
  DataTransformStage,
} from '../transform';
import { BUILTIN_DATA_TRANSFORM_IMPLEMENTATIONS } from '../transform';
import type { DataTransformExecutionOptions } from './contract';

/** 按 `kind` 合并内置与自定义计算实现，拒绝重复注册 */
const indexImplementations = <T extends { definition: { kind: string } }>(
  builtin: ReadonlyArray<T>,
  custom: ReadonlyArray<T>,
): Map<string, T> => {
  const registry = new Map<string, T>();

  for (const implementation of [...builtin, ...custom]) {
    const { kind } = implementation.definition;
    if (registry.has(kind)) throw new RetikzDataError(`data: duplicate implementation registration: "${kind}"`);
    registry.set(kind, implementation);
  }

  return registry;
};

/** 收集阶段声明中非内置的自定义算子语义定义（按引用去重） */
const customDefinitionsOf = <TDefinition>(
  operators: ReadonlyArray<{ definition: TDefinition }>,
  builtinImplementations: ReadonlyArray<{ definition: TDefinition }>,
): Array<TDefinition> => {
  const builtins = new Set(builtinImplementations.map(implementation => implementation.definition));
  const custom = new Set<TDefinition>();
  for (const operator of operators) {
    if (!builtins.has(operator.definition)) custom.add(operator.definition);
  }
  return [...custom];
};

/** 执行器构造期一次性索引完成的本地变换与同步算子实现集合 */
export type LocalImplementationIndex = Readonly<{
  transforms: ReadonlyMap<string, AnyDataTransformImplementation>;
  reducers: ReadonlyMap<string, AnyDataReducerImplementation>;
  selectors: ReadonlyMap<string, AnyDataSelectorImplementation>;
  regressions: ReadonlyMap<string, AnyDataRegressionImplementation>;
}>;

/** 在执行器构造期一次性索引本地变换与三类同步子算子实现，重复注册立即报错 */
export const createLocalImplementationIndex = <TSource>(
  options: DataTransformExecutionOptions<TSource>,
): LocalImplementationIndex => ({
  transforms: indexImplementations<AnyDataTransformImplementation>(
    BUILTIN_DATA_TRANSFORM_IMPLEMENTATIONS,
    options.dataTransformImplementations ?? [],
  ),
  reducers: indexImplementations<AnyDataReducerImplementation>(
    BUILTIN_DATA_REDUCER_IMPLEMENTATIONS,
    options.dataReducerImplementations ?? [],
  ),
  selectors: indexImplementations<AnyDataSelectorImplementation>(
    BUILTIN_DATA_SELECTOR_IMPLEMENTATIONS,
    options.dataSelectorImplementations ?? [],
  ),
  regressions: indexImplementations<AnyDataRegressionImplementation>(
    BUILTIN_DATA_REGRESSION_IMPLEMENTATIONS,
    options.dataRegressionImplementations ?? [],
  ),
});

/** 为单个本地阶段校验子算子实现完整性并预构造该阶段复用的语义/实现注册表上下文 */
export const prepareLocalTransformStage = (
  stage: DataTransformStage,
  index: LocalImplementationIndex,
): ((context: DataTransformContext) => AnyDataTransformImplementation) | undefined => {
  const transform = index.transforms.get(stage.operation.kind);
  if (transform === undefined) return undefined;
  if (transform.definition !== stage.definition)
    throw new RetikzDataError(`data: "${stage.operation.kind}" references a different Definition`);

  const reducerOperators: Array<{ definition: AnyDataReducerDefinition }> = [];
  const selectorOperators: Array<{ definition: AnyDataSelectorDefinition }> = [];
  const regressionOperators: Array<{ definition: AnyDataRegressionDefinition }> = [];

  for (const operator of stage.operators) {
    const implementation =
      operator.type === 'reducer'
        ? index.reducers.get(operator.operation.kind)
        : operator.type === 'selector'
          ? index.selectors.get(operator.operation.kind)
          : index.regressions.get(operator.operation.kind);
    if (implementation === undefined) return undefined;
    if (implementation.definition !== operator.definition)
      throw new RetikzDataError(
        `data: ${operator.type} "${operator.operation.kind}" references a different Definition`,
      );

    if (operator.type === 'reducer') reducerOperators.push(operator);
    else if (operator.type === 'selector') selectorOperators.push(operator);
    else regressionOperators.push(operator);
  }

  const registries: DataTransformRegistries = {
    reducers: resolveDataReducerRegistry(customDefinitionsOf(reducerOperators, BUILTIN_DATA_REDUCER_IMPLEMENTATIONS)),
    selectors: resolveDataSelectorRegistry(
      customDefinitionsOf(selectorOperators, BUILTIN_DATA_SELECTOR_IMPLEMENTATIONS),
    ),
    regressions: resolveDataRegressionRegistry(
      customDefinitionsOf(regressionOperators, BUILTIN_DATA_REGRESSION_IMPLEMENTATIONS),
    ),
    reducerImplementations: index.reducers,
    selectorImplementations: index.selectors,
    regressionImplementations: index.regressions,
  };

  return context => {
    context.registries = {
      ...context.registries,
      ...registries,
    };
    return transform;
  };
};
