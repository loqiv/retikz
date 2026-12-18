import { RetikzDataError } from '../error';
import type { AnyDataTransformDefinition, DataTransformSemanticContext } from './contract';
import { resolveDataTransformRegistry } from './definitions';
import { createStatisticPlanContext } from './statistic-plan';
import type { IRDataTransform } from './types';

/**
 * 收集单个数据变换读取的输入字段与新产出的派生字段，供宿主执行严格字段校验
 * @param transform 待分析的变换操作
 * @param registry 变换定义注册表；省略时使用内置定义
 * @param semantic 统计定义与可选输入模型；省略时使用空模型
 * @returns 该变换读取的输入字段集合与新产出的派生字段集合
 * @throws {RetikzDataError} 变换未注册、参数解析或字段语义回调失败
 */
export const collectDataTransformFields = (
  transform: IRDataTransform,
  registry: ReadonlyMap<string, AnyDataTransformDefinition> = resolveDataTransformRegistry(),
  semantic: Omit<DataTransformSemanticContext, 'model'> & Partial<Pick<DataTransformSemanticContext, 'model'>> = {},
): { inputFields: Set<string>; derivedOutputs: Set<string> } => {
  const definition = registry.get(transform.kind);
  if (definition === undefined) throw new RetikzDataError(`data: transform "${transform.kind}" is not registered`);

  try {
    const operation = definition.schema.parse(transform) as never;
    const context = createStatisticPlanContext({ ...semantic, model: semantic.model ?? [] });
    const inputFields = new Set(definition.inputFields?.(operation, context) ?? []);
    const derivedOutputs = new Set<string>();
    const output = definition.outputModel(operation, context);

    for (const descriptor of output.kind === 'preserve' ? output.outputs : output.fields) {
      if (
        output.kind === 'preserve' ||
        descriptor.type === undefined ||
        typeof descriptor.type === 'string' ||
        descriptor.type.from !== descriptor.field
      )
        derivedOutputs.add(descriptor.field);
    }

    return { inputFields, derivedOutputs };
  } catch (cause) {
    if (cause instanceof RetikzDataError) throw cause;
    throw new RetikzDataError(`data: could not resolve fields for transform "${transform.kind}"`, { cause });
  }
};
