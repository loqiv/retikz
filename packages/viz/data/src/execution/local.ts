import { RetikzDataError } from '../error';
import type { AnyDataReducerImplementation, IRDataReducerOperation } from '../operators/reducer';
import { BUILTIN_DATA_REDUCER_IMPLEMENTATIONS, resolveDataReducerRegistry } from '../operators/reducer';
import type {
  AnyDataRegressionImplementation,
  DataRegressionFitOptions,
  DataRegressionPair,
} from '../operators/regression';
import {
  BUILTIN_DATA_REGRESSION_IMPLEMENTATIONS,
  fitRegressionOperatorAsync,
  resolveDataRegressionRegistry,
} from '../operators/regression';
import type { AnyDataSelectorImplementation, IRDataSelectorOperation } from '../operators/selector';
import { BUILTIN_DATA_SELECTOR_IMPLEMENTATIONS, resolveDataSelectorRegistry } from '../operators/selector';
import type { AnyDataTransformImplementation, DataTransformStage, DataTransformContext } from '../transform';
import { createAsyncBuiltinTransformImplementations, fitBestRegressionAsync, isAutoSmoothMethod } from '../transform';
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

/** 构建当前请求的本地实现索引，并为各阶段生成绑定子算子的准备函数 */
export const createLocalTransformPreparation = <TSource>(
  options: DataTransformExecutionOptions<TSource>,
  transforms: ReadonlyMap<string, AnyDataTransformImplementation>,
): ((stage: DataTransformStage) => ((context: DataTransformContext) => AnyDataTransformImplementation) | undefined) => {
  const reducers = indexImplementations<AnyDataReducerImplementation>(
    BUILTIN_DATA_REDUCER_IMPLEMENTATIONS,
    options.dataReducerImplementations ?? [],
  );
  const selectors = indexImplementations<AnyDataSelectorImplementation>(
    BUILTIN_DATA_SELECTOR_IMPLEMENTATIONS,
    options.dataSelectorImplementations ?? [],
  );
  const regressions = indexImplementations<AnyDataRegressionImplementation>(
    BUILTIN_DATA_REGRESSION_IMPLEMENTATIONS,
    options.dataRegressionImplementations ?? [],
  );

  return stage => {
    const transform = transforms.get(stage.operation.kind);
    if (transform === undefined) return undefined;
    if (transform.definition !== stage.definition)
      throw new RetikzDataError(`data: "${stage.operation.kind}" references a different Definition`);

    for (const operator of stage.operators) {
      const implementation =
        operator.type === 'reducer'
          ? reducers.get(operator.operation.kind)
          : operator.type === 'selector'
            ? selectors.get(operator.operation.kind)
            : regressions.get(operator.operation.kind);
      if (implementation === undefined) return undefined;
      if (implementation.definition !== operator.definition)
        throw new RetikzDataError(
          `data: ${operator.type} "${operator.operation.kind}" references a different Definition`,
        );
    }

    return context => {
      const reducerOperators = stage.operators.filter(operator => operator.type === 'reducer');
      const selectorOperators = stage.operators.filter(operator => operator.type === 'selector');
      const regressionOperators = stage.operators.filter(operator => operator.type === 'regression');
      const reducerDefinitions = resolveDataReducerRegistry([
        ...new Set(
          reducerOperators.flatMap(operator =>
            !BUILTIN_DATA_REDUCER_IMPLEMENTATIONS.some(
              implementation => implementation.definition === operator.definition,
            )
              ? [operator.definition]
              : [],
          ),
        ),
      ]);
      const selectorDefinitions = resolveDataSelectorRegistry([
        ...new Set(
          selectorOperators.flatMap(operator =>
            !BUILTIN_DATA_SELECTOR_IMPLEMENTATIONS.some(
              implementation => implementation.definition === operator.definition,
            )
              ? [operator.definition]
              : [],
          ),
        ),
      ]);
      const regressionDefinitions = resolveDataRegressionRegistry([
        ...new Set(
          regressionOperators.flatMap(operator =>
            !BUILTIN_DATA_REGRESSION_IMPLEMENTATIONS.some(
              implementation => implementation.definition === operator.definition,
            )
              ? [operator.definition]
              : [],
          ),
        ),
      ]);
      context.dataReducerRegistry = reducerDefinitions;
      context.dataSelectorRegistry = selectorDefinitions;
      context.dataRegressionRegistry = regressionDefinitions;

      let reducerIndex = 0;
      let selectorIndex = 0;
      const computation = {
        reduce: async (
          rows: Parameters<AnyDataReducerImplementation['reduce']>[0],
          operation: IRDataReducerOperation,
        ) => {
          const operator = reducerOperators[reducerIndex++ % reducerOperators.length];
          if (operator.operation.kind !== operation.kind)
            throw new RetikzDataError('data: undeclared reducer operator');

          const implementation = reducers.get(operation.kind);
          if (implementation === undefined) throw new RetikzDataError('data: missing prepared reducer');

          const result = await implementation.reduce(rows, operator.operation as never, context);
          context.lineage?.recordReducerOperation({
            operation,
            rows,
            inputFields: operator.definition.inputFields?.(operator.operation as never) ?? [],
            outputFields: operator.definition.outputs(operator.operation as never).map(field => field.field),
          });

          return result;
        },
        select: async (
          rows: Parameters<AnyDataSelectorImplementation['select']>[0],
          operation: IRDataSelectorOperation,
        ) => {
          const operator = selectorOperators[selectorIndex++ % selectorOperators.length];
          if (operator.operation.kind !== operation.kind)
            throw new RetikzDataError('data: undeclared selector operator');

          const implementation = selectors.get(operation.kind);
          if (implementation === undefined) throw new RetikzDataError('data: missing prepared selector');

          const result = await implementation.select(rows, operator.operation as never);
          context.lineage?.recordSelectorOperation({
            operation,
            rows,
            selectedRows: result.map(selection => selection.row),
            inputFields: operator.definition.inputFields?.(operator.operation as never) ?? [],
          });

          return result;
        },
      };

      const smoothMethod =
        stage.operation.kind === 'smooth' && 'method' in stage.operation.params
          ? stage.operation.params.method
          : undefined;
      const useAutoSelection =
        typeof smoothMethod === 'object' &&
        smoothMethod !== null &&
        !Array.isArray(smoothMethod) &&
        'kind' in smoothMethod &&
        typeof smoothMethod.kind === 'string' &&
        isAutoSmoothMethod({ kind: smoothMethod.kind });
      const regression = {
        fit: async (pairs: ReadonlyArray<DataRegressionPair>, fitOptions?: DataRegressionFitOptions) => {
          if (regressionOperators.length === 0) throw new RetikzDataError('data: undeclared regression operator');
          if (useAutoSelection) return fitBestRegressionAsync(regressionOperators, regressions, pairs, fitOptions);
          const operator = regressionOperators[0];
          const implementation = regressions.get(operator.operation.kind);
          if (implementation === undefined) throw new RetikzDataError('data: missing prepared regression');
          return fitRegressionOperatorAsync(operator, implementation, pairs, fitOptions);
        },
      };

      const asyncTransforms = indexImplementations<AnyDataTransformImplementation>(
        createAsyncBuiltinTransformImplementations(computation, regression),
        options.dataTransformImplementations ?? [],
      );
      const implementation = asyncTransforms.get(stage.operation.kind);
      if (implementation === undefined || implementation.definition !== stage.definition)
        throw new RetikzDataError(`data: "${stage.operation.kind}" has no matching local implementation`);

      return implementation;
    };
  };
};
