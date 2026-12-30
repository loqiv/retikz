import { RetikzPlotError, RetikzPlotErrorCode } from '../../../error';
import type { AnyMarkLowerDefinition } from './contract';
import { intervalMarkLowerDefinition } from './interval';
import { linkMarkLowerDefinition } from './link';
import { pathMarkLowerDefinition } from './path';
import { pointMarkLowerDefinition } from './point';

/** 内置四类图元下沉定义集合（保留名 `'point'`、`'interval'`、`'path'`、`'link'`，与外部自定义定义共享同一协议） */
export const BUILTIN_MARK_LOWERS: ReadonlyArray<AnyMarkLowerDefinition> = Object.freeze([
  pointMarkLowerDefinition,
  intervalMarkLowerDefinition,
  pathMarkLowerDefinition,
  linkMarkLowerDefinition,
]);

/** 内置图元下沉保留名集合 */
export const BUILTIN_MARK_LOWER_NAMES: ReadonlySet<string> = new Set(BUILTIN_MARK_LOWERS.map(def => def.name));

/**
 * 合并内置与外部自定义 Mark 下沉定义注册表
 * @description 内置四类图元与外部自定义下沉器按同一 `name` 唯一注册；重复名称或与内置保留名冲突时抛出 `ProviderDuplicate`
 * @param custom 可选的外部自定义下沉定义列表
 * @returns 只读名称索引注册表
 */
export const resolveMarkLowerRegistry = (
  custom?: ReadonlyArray<AnyMarkLowerDefinition>,
): ReadonlyMap<string, AnyMarkLowerDefinition> => {
  const registry = new Map<string, AnyMarkLowerDefinition>();
  for (const definition of BUILTIN_MARK_LOWERS) {
    registry.set(definition.name, definition);
  }

  for (const definition of custom ?? []) {
    if (BUILTIN_MARK_LOWER_NAMES.has(definition.name)) {
      throw new RetikzPlotError(
        `plot: custom mark lower "${definition.name}" collides with a built-in mark lower name`,
        {
          code: RetikzPlotErrorCode.ProviderDuplicate,
          details: { providerKey: definition.name },
        },
      );
    }
    if (registry.has(definition.name)) {
      throw new RetikzPlotError(`plot: duplicate custom mark lower registration: "${definition.name}"`, {
        code: RetikzPlotErrorCode.ProviderDuplicate,
        details: { providerKey: definition.name },
      });
    }
    registry.set(definition.name, definition);
  }

  return registry;
};
