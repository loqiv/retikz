import { RetikzDataError } from '../error';
import type { FieldModel } from '../model';
import { resolveDataReducerRegistry } from '../operators/reducer';
import { resolveDataRegressionRegistry } from '../operators/regression';
import { resolveDataSelectorRegistry } from '../operators/selector';
import type { AnyDataTransformDefinition, DataTransformOutputModel, DataTransformSemanticContext } from './contract';
import type { IRDataTransformDeclaration } from './declaration';
import { resolveDataTransformRegistry } from './definitions';
import type { DataTransformResolution } from './plan';
import { createStatisticPlanContext } from './statistic-plan';

/** 经对应语义定义 Schema 校验后的变换声明 */
export type ParsedDataTransformDeclaration = Readonly<{
  /** 与声明匹配的数据变换语义定义 */
  definition: AnyDataTransformDefinition;
  /** 已通过精确 Schema 解析的数据变换声明 */
  declaration: IRDataTransformDeclaration;
}>;

/**
 * 使用变换注册表逐项校验变换声明参数，供后续模型推导与计算复用
 * @param declarations 待校验的变换声明列表
 * @param registry 变换语义定义注册表
 * @returns 绑定了定义与规范参数的解析结果列表
 * @throws {RetikzDataError} 变换类型未注册或参数 Schema 校验失败时抛出
 */
export const parseDataTransformDeclarations = (
  declarations: ReadonlyArray<IRDataTransformDeclaration>,
  registry: ReadonlyMap<string, AnyDataTransformDefinition>,
): Array<ParsedDataTransformDeclaration> =>
  declarations.map((declaration, operationIndex) => {
    const definition = registry.get(declaration.operation.kind);
    if (definition === undefined)
      throw new RetikzDataError(`data: transform "${declaration.operation.kind}" is not registered`, {
        operationIndex,
      });

    try {
      return { definition, declaration: { ...declaration, operation: definition.schema.parse(declaration.operation) } };
    } catch (cause) {
      throw new RetikzDataError(`data: transform at index ${operationIndex} could not be parsed`, {
        cause,
        operationIndex,
      });
    }
  });

/** 语义解析阶段使用的注册表集合 */
export type DataTransformResolveOptions = Omit<DataTransformSemanticContext, 'model'> &
  Readonly<{
    /** 内置与自定义数据变换定义的注册表 */
    dataTransformRegistry?: ReadonlyMap<string, AnyDataTransformDefinition>;
  }>;

/**
 * 根据单阶段的 `outputModel` 语义声明推进完整字段模型
 * @param input 当前阶段输入的完整字段模型
 * @param output 本阶段保留或替换字段的语义声明
 * @returns 推进后的新字段模型数组
 * @throws {RetikzDataError} 输出字段重复或类型继承引用不存在的输入字段时抛出
 */
export const resolveDataTransformOutputModel = (input: FieldModel, output: DataTransformOutputModel): FieldModel => {
  const fields =
    output.kind === 'preserve'
      ? new Map(input.map(field => [field.name, field]))
      : new Map<string, FieldModel[number]>();
  const descriptors = output.kind === 'preserve' ? output.outputs : output.fields;
  const seen = new Set<string>();

  for (const descriptor of descriptors) {
    if (seen.has(descriptor.field)) throw new RetikzDataError(`data: duplicate output field "${descriptor.field}"`);

    seen.add(descriptor.field);
    let source: FieldModel[number] | undefined;
    if (descriptor.type !== undefined && typeof descriptor.type !== 'string') {
      const sourceName = descriptor.type.from;
      source = input.find(field => field.name === sourceName);
      if (source === undefined)
        throw new RetikzDataError(`data: output references unknown field "${descriptor.type.from}"`);
    }

    fields.set(
      descriptor.field,
      source === undefined
        ? { name: descriptor.field, ...(typeof descriptor.type === 'string' ? { type: descriptor.type } : {}) }
        : { ...source, name: descriptor.field },
    );
  }

  return [...fields.values()];
};

/** 逐阶段解析已校验变换声明的输入字段、子算子与输出字段模型 */
export const resolveParsedDataTransforms = (
  declarations: ReadonlyArray<ParsedDataTransformDeclaration>,
  inputModel: FieldModel,
  options: DataTransformResolveOptions = {},
): DataTransformResolution => {
  let model = inputModel;
  const registries = {
    dataReducerRegistry: options.dataReducerRegistry ?? resolveDataReducerRegistry(),
    dataSelectorRegistry: options.dataSelectorRegistry ?? resolveDataSelectorRegistry(),
    dataRegressionRegistry: options.dataRegressionRegistry ?? resolveDataRegressionRegistry(),
  };
  const stages = declarations.map(({ definition, declaration }, operationIndex) => {
    try {
      const operation = declaration.operation;
      const context = createStatisticPlanContext({ model, ...registries });

      for (const field of definition.inputFields?.(operation as never, context) ?? []) {
        if (!model.some(candidate => candidate.name === field))
          throw new RetikzDataError(`data: missing input field "${field}"`);
      }

      definition.assert?.(operation as never, context);
      const operators = definition.operators?.(operation as never, context) ?? [];
      model = resolveDataTransformOutputModel(model, definition.outputModel(operation as never, context));

      return {
        definition,
        operation,
        operators,
        outputModel: model,
        ...(declaration.dataExecution === undefined ? {} : { dataExecution: declaration.dataExecution }),
      };
    } catch (cause) {
      throw new RetikzDataError(
        `data: transform at index ${operationIndex} could not be resolved${cause instanceof RetikzDataError ? `: ${cause.message}` : ''}`,
        { cause, operationIndex },
      );
    }
  });

  return { inputModel, stages };
};

/**
 * 解析并校验整条数据变换链的语义与字段模型演进，不执行行级计算
 * @param declarations 按执行顺序排列的变换声明列表
 * @param inputModel 首阶段可见的完整字段模型
 * @param options 请求级语义注册表；省略时使用内置定义
 * @returns 包含全部阶段、规范操作与预期输出模型的变换计划
 * @throws {RetikzDataError} 变换未注册、参数无效、输入字段缺失或语义校验失败时抛出
 */
export const resolveDataTransforms = (
  declarations: ReadonlyArray<IRDataTransformDeclaration>,
  inputModel: FieldModel,
  options: DataTransformResolveOptions = {},
): DataTransformResolution =>
  resolveParsedDataTransforms(
    parseDataTransformDeclarations(declarations, options.dataTransformRegistry ?? resolveDataTransformRegistry()),
    inputModel,
    options,
  );
