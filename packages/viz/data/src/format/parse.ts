import { RetikzDataError, RetikzDataErrorCode } from '../error';
import type { FieldMeasurementTypeMap, IRDataModel, CanonicalFieldValue } from '../model';
import type { FieldFormatDefinition } from './contract';
import { resolveFormatRegistry } from './definitions';

/**
 * 按数据模型中的 `format` 声明解析字段格式，并生成对应的类型覆盖与解析器映射
 * @description 仅处理 `userSourceFields` 中被引用的字段；字段省略 `type` 时采用格式蕴含类型
 * @param model 可选数据模型声明；省略时返回基础类型映射的浅拷贝和空解析器表
 * @param baseTypes 已解析的基础字段类型映射，不会被原地修改
 * @param userSourceFields 当前实际引用的源字段名集合
 * @param registry 格式注册表；省略时使用 `resolveFormatRegistry()`
 * @returns 更新后的字段类型映射与按字段名索引的值解析函数映射
 * @throws {RetikzDataError} 格式名称未注册，或字段显式声明的 `type` 与格式蕴含类型冲突
 */
export const resolveFieldFormats = (
  model: IRDataModel | undefined,
  baseTypes: FieldMeasurementTypeMap,
  userSourceFields: Set<string>,
  registry: ReadonlyMap<string, FieldFormatDefinition> = resolveFormatRegistry(),
): { fieldTypeMap: FieldMeasurementTypeMap; parsers: Map<string, (raw: unknown) => CanonicalFieldValue> } => {
  const fieldTypeMap: FieldMeasurementTypeMap = new Map(baseTypes);
  const parsers = new Map<string, (raw: unknown) => CanonicalFieldValue>();
  if (model === undefined) return { fieldTypeMap, parsers };

  for (const field of model) {
    if (field.format === undefined) continue;
    if (!userSourceFields.has(field.name)) continue;

    const definition = registry.get(field.format);
    if (definition === undefined) {
      throw new RetikzDataError(
        `data: field format "${field.format}" is not registered; pass a FieldFormatDefinition via options.formatDefinitions`,
        {
          code: RetikzDataErrorCode.ProviderUnknown,
          path: field.name,
          providerKey: field.format,
          available: [...registry.keys()].sort(),
        },
      );
    }

    const formatType = definition.type;
    if (field.type !== undefined && field.type !== formatType) {
      throw new RetikzDataError(
        `data: field "${field.name}" declares type "${field.type}" but format "${field.format}" implies "${formatType}" (incompatible)`,
        {
          code: RetikzDataErrorCode.FieldIncompatible,
          path: field.name,
          providerKey: field.format,
          expected: formatType,
          received: field.type,
        },
      );
    }

    fieldTypeMap.set(field.name, formatType);
    parsers.set(field.name, definition.parse);
  }

  return { fieldTypeMap, parsers };
};
