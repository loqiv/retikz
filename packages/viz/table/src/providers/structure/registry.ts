import type { AnyTableStructureDefinition } from '../../contract';
import { RetikzTableError, RetikzTableErrorCode } from '../../error';
import { RESERVED_TABLE_STRUCTURE_KINDS } from '../../schemas';
import { DETAIL_TABLE_STRUCTURE } from './detail';
import { MANUAL_TABLE_STRUCTURE } from './manual';

/** 内置表格结构定义列表 */
export const BUILTIN_TABLE_STRUCTURES: ReadonlyArray<AnyTableStructureDefinition> = [
  MANUAL_TABLE_STRUCTURE,
  DETAIL_TABLE_STRUCTURE,
];

const BUILTIN_STRUCTURE_KINDS = new Set(BUILTIN_TABLE_STRUCTURES.map(definition => definition.kind));

/**
 * 合并内置与自定义表格结构定义并构建只读注册表
 * @param custom 可选的自定义表格结构定义列表
 * @returns 按结构类型名索引的只读注册表
 * @throws {RetikzTableError} 当自定义定义 `kind` 与内置名或保留名冲突，或存在重复注册时抛出
 */
export const resolveTableStructureRegistry = (
  custom?: ReadonlyArray<AnyTableStructureDefinition>,
): ReadonlyMap<string, AnyTableStructureDefinition> => {
  const registry = new Map<string, AnyTableStructureDefinition>();

  for (const definition of BUILTIN_TABLE_STRUCTURES) {
    const { kind } = definition;
    if (registry.has(kind)) {
      throw new RetikzTableError({
        code: RetikzTableErrorCode.ProviderDuplicate,
        message: `table: duplicate built-in structure registration: "${kind}"`,
        details: { providerKey: kind },
      });
    }
    registry.set(kind, definition);
  }

  for (const definition of custom ?? []) {
    const { kind } = definition;

    if (BUILTIN_STRUCTURE_KINDS.has(kind)) {
      throw new RetikzTableError({
        code: RetikzTableErrorCode.ProviderDuplicate,
        message: `table: structure kind "${kind}" conflicts with a built-in definition`,
        details: { providerKey: kind },
      });
    }

    if ((RESERVED_TABLE_STRUCTURE_KINDS as ReadonlyArray<string>).includes(kind)) {
      throw new RetikzTableError({
        code: RetikzTableErrorCode.StructureInvalid,
        message: `table: structure kind "${kind}" is reserved for v0.1`,
        details: { providerKey: kind },
      });
    }

    if (registry.has(kind)) {
      throw new RetikzTableError({
        code: RetikzTableErrorCode.ProviderDuplicate,
        message: `table: duplicate structure registration: "${kind}"`,
        details: { providerKey: kind },
      });
    }

    registry.set(kind, definition);
  }

  return registry;
};

/** 从注册表中查找指定类型的表格结构定义，未注册时抛出错误 */
export const requireTableStructureDefinition = (
  kind: string,
  registry: ReadonlyMap<string, AnyTableStructureDefinition>,
): AnyTableStructureDefinition => {
  const definition = registry.get(kind);
  if (definition !== undefined) return definition;
  const available = [...registry.keys()].sort();
  throw new RetikzTableError({
    code: RetikzTableErrorCode.ProviderUnknown,
    message: `table: structure "${kind}" is not registered; pass it via options.structureDefinitions`,
    details: { providerKey: kind, available },
  });
};
