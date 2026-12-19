import type { DataRecord } from '../../_shared';
import { buildImplementationRegistry } from '../../_shared';
import { RetikzDataError } from '../../error';
import type { DataTransformContext } from '../../transform';
import type { AnyDataReducerDefinition, AnyDataReducerImplementation, DataReducerOperator } from './contract';
import { BUILTIN_DATA_REDUCER_IMPLEMENTATIONS, BUILTIN_DATA_REDUCERS } from './definitions';
import type { IRDataReducerOperation } from './schema';

/** 使用命中的归约定义 Schema 精确解析并收窄参数，失败时统一包装为 `RetikzDataError` */
const parseReducerOperation = (definition: AnyDataReducerDefinition, operation: IRDataReducerOperation): never => {
  try {
    return definition.schema.parse(operation) as never;
  } catch (cause) {
    if (cause instanceof RetikzDataError) throw cause;
    throw new RetikzDataError(`data: reducer "${operation.kind}" could not be parsed`, { cause });
  }
};

/** 从注册表查询统计归约定义，未注册时抛出带注册入口提示的错误 */
const requireReducerDefinition = (
  operation: IRDataReducerOperation,
  registry: ReadonlyMap<string, AnyDataReducerDefinition>,
): AnyDataReducerDefinition => {
  const definition = registry.get(operation.kind);
  if (definition === undefined) {
    throw new RetikzDataError(
      `data: reducer kind "${operation.kind}" is not registered; pass a DataReducerDefinition via options.dataReducerDefinitions`,
    );
  }

  return definition;
};

/**
 * 构建统计归约定义注册表，合并内置与自定义定义并校验名称冲突
 * @param custom 自定义统计归约定义列表；省略时仅包含内置定义
 * @returns 每次调用独立创建的名称到定义映射
 * @throws {RetikzDataError} 归约名称重复时抛出
 */
export const resolveDataReducerRegistry = (
  custom?: ReadonlyArray<AnyDataReducerDefinition>,
): Map<string, AnyDataReducerDefinition> => {
  const registry = new Map(BUILTIN_DATA_REDUCERS.map(def => [def.kind, def] as const));

  for (const def of custom ?? []) {
    const { kind } = def;
    if (registry.has(kind)) throw new RetikzDataError(`data: duplicate statistics reducer registration: "${kind}"`);
    registry.set(kind, def);
  }

  return registry;
};

/**
 * 构建统计归约同步计算实现注册表，校验每个实现与已注册语义定义一一对应
 * @param definitions 已注册的统计归约语义定义映射；省略时使用 `resolveDataReducerRegistry()`
 * @param custom 自定义归约计算实现列表；省略时仅包含内置实现
 * @returns 名称到同步计算实现的映射
 * @throws {RetikzDataError} 实现重复注册、对应定义未注册，或关联的语义定义对象不一致
 */
export const resolveDataReducerImplementationRegistry = (
  definitions: ReadonlyMap<string, AnyDataReducerDefinition> = resolveDataReducerRegistry(),
  custom: ReadonlyArray<AnyDataReducerImplementation> = [],
): Map<string, AnyDataReducerImplementation> =>
  buildImplementationRegistry(definitions, [...BUILTIN_DATA_REDUCER_IMPLEMENTATIONS, ...custom]);

/** 解析并校验统计归约算子声明，绑定对应语义定义与规范参数 */
export const resolveReducerOperator = (
  operation: IRDataReducerOperation,
  registry: ReadonlyMap<string, AnyDataReducerDefinition> = resolveDataReducerRegistry(),
): DataReducerOperator => {
  const definition = requireReducerDefinition(operation, registry);
  return {
    type: 'reducer',
    operation: parseReducerOperation(definition, operation),
    definition,
  };
};

/** 解析统计归约操作并绑定同步计算实现，返回可供多个分组复用的执行函数 */
export const resolveReducerComputation = (
  operation: IRDataReducerOperation,
  context: DataTransformContext,
): ((rows: Array<DataRecord>) => DataRecord) => {
  const registry = context.registries?.reducers ?? resolveDataReducerRegistry();
  const definition = requireReducerDefinition(operation, registry);
  const parsed = parseReducerOperation(definition, operation);
  const implementation = (
    context.registries?.reducerImplementations ?? resolveDataReducerImplementationRegistry(registry)
  ).get(operation.kind);
  if (implementation === undefined)
    throw new RetikzDataError(`data: reducer "${operation.kind}" has no local implementation`);

  return rows => {
    let out: DataRecord;

    try {
      out = implementation.reduce(rows, parsed, context);
    } catch (cause) {
      if (cause instanceof RetikzDataError) throw cause;
      throw new RetikzDataError(`data: reducer "${operation.kind}" failed`, { cause });
    }

    if (context.lineage !== undefined) {
      context.lineage.recordReducerOperation({
        operation,
        rows,
        inputFields: definition.inputFields?.(parsed) ?? [],
        outputFields: definition.outputs(parsed).map(descriptor => descriptor.field),
      });
    }

    return out;
  };
};
