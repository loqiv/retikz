import { RetikzDataError } from '../error';
import type { AnyStatisticsReducerImplementation, IRDataReducerOperation } from '../operators/reducer';
import { BUILTIN_STATISTICS_REDUCER_IMPLEMENTATIONS, resolveStatisticsReducerRegistry } from '../operators/reducer';
import type { AnyRegressionImplementation, RegressionFitOptions, RegressionPair } from '../operators/regression';
import {
  BUILTIN_REGRESSION_IMPLEMENTATIONS,
  hasRegressionImplementations,
  fitPreparedRegressionAsync,
} from '../operators/regression';
import type { AnyRowSelectorImplementation, IRDataSelectorOperation } from '../operators/selector';
import { BUILTIN_ROW_SELECTOR_IMPLEMENTATIONS, resolveRowSelectorRegistry } from '../operators/selector';
import type { AnyTransformImplementation, DataTransformStage, TransformContext } from '../transform';
import { createAsyncBuiltinTransformImplementations } from '../transform';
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
  transforms: ReadonlyMap<string, AnyTransformImplementation>,
): ((stage: DataTransformStage) => ((context: TransformContext) => AnyTransformImplementation) | undefined) => {
  const reducers = indexImplementations<AnyStatisticsReducerImplementation>(
    BUILTIN_STATISTICS_REDUCER_IMPLEMENTATIONS,
    options.statisticsReducerImplementations ?? [],
  );
  const selectors = indexImplementations<AnyRowSelectorImplementation>(
    BUILTIN_ROW_SELECTOR_IMPLEMENTATIONS,
    options.rowSelectorImplementations ?? [],
  );
  const regressions = indexImplementations<AnyRegressionImplementation>(
    BUILTIN_REGRESSION_IMPLEMENTATIONS,
    options.regressionImplementations ?? [],
  );

  return stage => {
    const transform = transforms.get(stage.operation.kind);
    if (transform === undefined) return undefined;
    if (transform.definition !== stage.definition)
      throw new RetikzDataError(`data: "${stage.operation.kind}" references a different Definition`);

    for (const operator of stage.operators) {
      if (operator.type === 'regression' && !hasRegressionImplementations(operator, regressions)) return undefined;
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
      const reducerDefinitions = resolveStatisticsReducerRegistry([
        ...new Set(
          reducerOperators.flatMap(operator =>
            !BUILTIN_STATISTICS_REDUCER_IMPLEMENTATIONS.some(
              implementation => implementation.definition === operator.definition,
            )
              ? [operator.definition]
              : [],
          ),
        ),
      ]);
      const selectorDefinitions = resolveRowSelectorRegistry([
        ...new Set(
          selectorOperators.flatMap(operator =>
            !BUILTIN_ROW_SELECTOR_IMPLEMENTATIONS.some(
              implementation => implementation.definition === operator.definition,
            )
              ? [operator.definition]
              : [],
          ),
        ),
      ]);
      context.statisticsReducerRegistry = reducerDefinitions;
      context.rowSelectorRegistry = selectorDefinitions;

      let reducerIndex = 0;
      let selectorIndex = 0;
      const computation = {
        reduce: async (
          rows: Parameters<AnyStatisticsReducerImplementation['reduce']>[0],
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
          rows: Parameters<AnyRowSelectorImplementation['select']>[0],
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

      const operator = stage.operators.find(candidate => candidate.type === 'regression');
      const regression = {
        fit: async (pairs: ReadonlyArray<RegressionPair>, fitOptions?: RegressionFitOptions) => {
          if (operator?.type !== 'regression') throw new RetikzDataError('data: undeclared regression operator');
          return fitPreparedRegressionAsync(operator, regressions, pairs, fitOptions);
        },
        assertExtent: (extent: [number, number]) => {
          if (operator?.type === 'regression') operator.definition.assertExtent?.(operator.operation as never, extent);
        },
      };

      const asyncTransforms = indexImplementations<AnyTransformImplementation>(
        createAsyncBuiltinTransformImplementations(computation, regression),
        options.transformImplementations ?? [],
      );
      const implementation = asyncTransforms.get(stage.operation.kind);
      if (implementation === undefined || implementation.definition !== stage.definition)
        throw new RetikzDataError(`data: "${stage.operation.kind}" has no matching local implementation`);

      return implementation;
    };
  };
};
