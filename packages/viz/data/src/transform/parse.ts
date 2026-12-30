import { ZodError } from 'zod';

import { RetikzDataError, RetikzDataErrorCode } from '../error';
import type { FieldModel } from '../model';
import { resolveDataReducerRegistry } from '../operators/reducer';
import { resolveDataRegressionRegistry } from '../operators/regression';
import { resolveDataSelectorRegistry } from '../operators/selector';
import type {
  AnyDataTransformDefinition,
  DataOperatorRegistries,
  DataTransformDefinitionRegistries,
  DataTransformOperator,
  DataTransformOutputModelDescriptor,
  DataTransformSemanticContext,
} from './contract';
import { createOperatorPlanContext } from './operators';
import { resolveDataTransformRegistry } from './registry';
import type { IRDataExecution, IRDataTransform, IRDataTransformDeclaration } from './schema';

/** 经对应语义定义 Schema 校验后的变换声明 */
export type ParsedDataTransformDeclaration = Readonly<{
  /** 与声明匹配的数据变换语义定义 */
  definition: AnyDataTransformDefinition;
  /** 已通过精确 Schema 解析的数据变换声明 */
  declaration: IRDataTransformDeclaration;
}>;

/** 使用变换注册表逐项校验变换声明参数，供后续模型推导与计算复用；变换未注册或参数 Schema 校验失败时抛错 */
export const parseDataTransformDeclarations = (
  declarations: ReadonlyArray<IRDataTransformDeclaration>,
  registry: ReadonlyMap<string, AnyDataTransformDefinition>,
): Array<ParsedDataTransformDeclaration> =>
  declarations.map((declaration, operationIndex) => {
    const definition = registry.get(declaration.operation.kind);
    if (definition === undefined) {
      const available = [...registry.keys()].sort();
      throw new RetikzDataError(`data: transform "${declaration.operation.kind}" is not registered`, {
        code: RetikzDataErrorCode.ProviderUnknown,
        operationIndex,
        providerKey: declaration.operation.kind,
        available,
      });
    }

    try {
      return { definition, declaration: { ...declaration, operation: definition.schema.parse(declaration.operation) } };
    } catch (cause) {
      if (cause instanceof ZodError) {
        const issues = cause.issues.map(issue => ({
          path: issue.path.map(String).join('.'),
          message: issue.message,
        }));
        const firstIssue = issues.at(0);
        const detail =
          firstIssue === undefined
            ? undefined
            : firstIssue.path.length > 0
              ? `${firstIssue.path}: ${firstIssue.message}`
              : firstIssue.message;
        throw new RetikzDataError(
          `data: transform at index ${operationIndex} could not be parsed${detail === undefined ? '' : `: ${detail}`}`,
          {
            code: RetikzDataErrorCode.TransformParseFailed,
            cause,
            operationIndex,
            providerKey: declaration.operation.kind,
            ...(firstIssue !== undefined && firstIssue.path.length > 0 ? { path: firstIssue.path } : {}),
            issues,
          },
        );
      }
      const detail = cause instanceof RetikzDataError ? cause.message : undefined;
      throw new RetikzDataError(
        `data: transform at index ${operationIndex} could not be parsed${detail === undefined ? '' : `: ${detail}`}`,
        {
          code: RetikzDataErrorCode.TransformParseFailed,
          cause,
          operationIndex,
          providerKey: declaration.operation.kind,
        },
      );
    }
  });

/** 仅执行层使用的预检结果，保留覆盖列与类型继承关系，避免绑定后重新运行语义回调。 */
const stageSemantics = Symbol('stage semantics');

type StageSemantics = Readonly<{ inputFields: Array<string>; output: DataTransformOutputModelDescriptor }>;

/** 读取解析阶段固定的字段语义。 */
export const readStageSemantics = (
  stage: DataTransformStage & { [stageSemantics]?: StageSemantics },
): StageSemantics => {
  const semantics = stage[stageSemantics];
  if (semantics === undefined) throw new RetikzDataError('data: unresolved transform stage');
  return semantics;
};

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

/** 语义解析阶段使用的选项 */
export type DataTransformResolveOptions = Readonly<{
  /** 数据变换与算子语义定义注册表集合 */
  registries?: DataTransformDefinitionRegistries;
}>;

/** 收集单阶段输出模型中属于新增或重写的派生字段名（排除 `replace` 中原样透传的同名源字段） */
export const collectDerivedOutputFields = (output: DataTransformOutputModelDescriptor): Array<string> => {
  const fields: Array<string> = [];

  for (const descriptor of output.kind === 'preserve' ? output.outputs : output.fields) {
    if (
      output.kind === 'preserve' ||
      descriptor.type === undefined ||
      typeof descriptor.type === 'string' ||
      descriptor.type.from !== descriptor.field
    ) {
      fields.push(descriptor.field);
    }
  }

  return fields;
};

/**
 * 根据单阶段的 `outputModel` 语义声明推进完整字段模型
 * @param input 当前阶段输入的完整字段模型
 * @param output 本阶段保留或替换字段的语义声明
 * @returns 推进后的新字段模型数组
 * @throws {RetikzDataError} 输出字段重复或类型继承引用不存在的输入字段时抛出
 */
export const resolveDataTransformOutputModel = (
  input: FieldModel,
  output: DataTransformOutputModelDescriptor,
): FieldModel => {
  const fields =
    output.kind === 'preserve'
      ? new Map(input.map(field => [field.name, field]))
      : new Map<string, FieldModel[number]>();
  const descriptors = output.kind === 'preserve' ? output.outputs : output.fields;
  const seen = new Set<string>();

  for (const descriptor of descriptors) {
    if (seen.has(descriptor.field)) {
      throw new RetikzDataError(`data: duplicate output field "${descriptor.field}"`, {
        code: RetikzDataErrorCode.TransformResolveFailed,
        path: descriptor.field,
      });
    }

    seen.add(descriptor.field);
    let source: FieldModel[number] | undefined;
    if (descriptor.type !== undefined && typeof descriptor.type !== 'string') {
      const sourceName = descriptor.type.from;
      source = input.find(field => field.name === sourceName);
      if (source === undefined) {
        throw new RetikzDataError(`data: output references unknown field "${descriptor.type.from}"`, {
          code: RetikzDataErrorCode.FieldMissing,
          path: descriptor.type.from,
        });
      }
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
  inferMissingFields = false,
): DataTransformResolution => {
  let model = inputModel;
  const registries: Required<DataOperatorRegistries> = {
    reducers: options.registries?.reducers ?? resolveDataReducerRegistry(),
    selectors: options.registries?.selectors ?? resolveDataSelectorRegistry(),
    regressions: options.registries?.regressions ?? resolveDataRegressionRegistry(),
  };
  const stages = declarations.map(({ definition, declaration }, operationIndex) => {
    try {
      const operation = declaration.operation;
      let context = createOperatorPlanContext({ model, registries });
      const inputFields = definition.inputFields?.(operation as never, context) ?? [];
      for (const field of inputFields) {
        if (context.model.some(candidate => candidate.name === field)) continue;
        if (!inferMissingFields) {
          throw new RetikzDataError(`data: missing input field "${field}"`, {
            code: RetikzDataErrorCode.FieldMissing,
            path: field,
          });
        }
        if (context.model === model) context = { ...context, model: [...model] };
        context.model.push({ name: field });
      }

      definition.assert?.(operation as never, context);
      const operators = definition.operators?.(operation as never, context) ?? [];
      const output = definition.outputModel(operation as never, context);
      model = resolveDataTransformOutputModel(context.model, output);
      if (output.kind === 'replace') inferMissingFields = false;

      return {
        definition,
        operation,
        operators,
        [stageSemantics]: { inputFields, output },
        outputModel: model,
        ...(declaration.dataExecution === undefined ? {} : { dataExecution: declaration.dataExecution }),
      };
    } catch (cause) {
      throw new RetikzDataError(
        `data: transform at index ${operationIndex} could not be resolved${cause instanceof RetikzDataError ? `: ${cause.message}` : ''}`,
        {
          cause,
          operationIndex,
          ...(cause instanceof RetikzDataError
            ? {
                code:
                  cause.code === RetikzDataErrorCode.Default ? RetikzDataErrorCode.TransformResolveFailed : cause.code,
                ...(cause.details.regressionMethod === undefined
                  ? {}
                  : { regressionMethod: cause.details.regressionMethod }),
                ...(cause.details.path === undefined ? {} : { path: cause.details.path }),
                ...(cause.details.providerKey === undefined ? {} : { providerKey: cause.details.providerKey }),
                ...(cause.details.available === undefined ? {} : { available: cause.details.available }),
                ...(cause.details.issues === undefined ? {} : { issues: cause.details.issues }),
              }
            : { code: RetikzDataErrorCode.TransformResolveFailed }),
        },
      );
    }
  });

  return { inputModel, stages };
};

/**
 * 解析并校验整条数据变换链的语义与字段模型演进，不执行行级计算
 * @param declarations 按执行顺序排列的变换声明列表
 * @param inputModel 首阶段可见的完整字段模型
 * @param options 请求级语义解析选项，通过 `registries` 注入自定义定义注册表；省略时使用内置定义
 * @returns 包含全部阶段、规范操作与预期输出模型的变换计划
 * @throws {RetikzDataError} 变换未注册、参数无效、输入字段缺失或语义校验失败时抛出
 */
export const resolveDataTransforms = (
  declarations: ReadonlyArray<IRDataTransformDeclaration>,
  inputModel: FieldModel,
  options: DataTransformResolveOptions = {},
): DataTransformResolution =>
  resolveParsedDataTransforms(
    parseDataTransformDeclarations(declarations, options.registries?.transforms ?? resolveDataTransformRegistry()),
    inputModel,
    options,
  );

/**
 * 收集单个数据变换读取的输入字段与新产出的派生字段，供宿主执行严格字段校验
 * @param transform 待分析的变换操作
 * @param registry 变换定义注册表；省略时使用内置定义
 * @param semantic 算子语义定义注册表与可选输入模型；省略时使用内置定义与空模型
 * @returns 该变换读取的输入字段集合与新产出的派生字段集合
 * @throws {RetikzDataError} 变换未注册、参数解析或字段语义回调失败
 */
export const collectDataTransformFields = (
  transform: IRDataTransform,
  registry: ReadonlyMap<string, AnyDataTransformDefinition> = resolveDataTransformRegistry(),
  semantic: Partial<DataTransformSemanticContext> = {},
): { inputFields: Set<string>; derivedOutputs: Set<string> } => {
  const definition = registry.get(transform.kind);
  if (definition === undefined) {
    const available = [...registry.keys()].sort();
    throw new RetikzDataError(`data: transform "${transform.kind}" is not registered`, {
      code: RetikzDataErrorCode.ProviderUnknown,
      providerKey: transform.kind,
      available,
    });
  }

  try {
    const operation = definition.schema.parse(transform) as never;
    const context = createOperatorPlanContext({ registries: semantic.registries, model: semantic.model ?? [] });
    const inputFields = new Set(definition.inputFields?.(operation, context) ?? []);
    const derivedOutputs = new Set(collectDerivedOutputFields(definition.outputModel(operation, context)));

    return { inputFields, derivedOutputs };
  } catch (cause) {
    if (cause instanceof RetikzDataError) throw cause;
    throw new RetikzDataError(`data: could not resolve fields for transform "${transform.kind}"`, { cause });
  }
};
