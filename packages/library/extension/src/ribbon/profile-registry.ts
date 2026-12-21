import { NonNegativeNumberSchema } from '@retikz/foundation';
import { strictObject } from 'zod';

import { RetikzExtensionError, RetikzExtensionErrorCode } from '../errors';
import { BuiltinRibbonWidthProfile } from './constants';
import { defineRibbonWidthProfile } from './profile-contract';
import type { RibbonWidthProfileDefinition } from './profile-contract';

/**
 * 内置的中部鼓起（`bulge`）流带宽度函数定义
 * @description 沿中心线按正弦半波（`sin(π * offset)`）从两端的 `base` 宽度平滑过渡到中点的 `peak` 宽度，适用于中间加宽或收缩的流带
 */
export const bulgeRibbonWidthProfileDefinition = defineRibbonWidthProfile({
  name: BuiltinRibbonWidthProfile.Bulge,
  paramsSchema: strictObject({
    base: NonNegativeNumberSchema.describe('Width at both endpoints.'),
    peak: NonNegativeNumberSchema.describe('Width at the midpoint; may be smaller than base.'),
  }),
  widthAt: ({ offset, params }) => {
    const t = Math.sin(Math.PI * offset);
    return params.base + (params.peak - params.base) * t;
  },
});

/** 内置的流带宽度函数定义集合，创建流带路径定义时默认注册 */
export const BUILTIN_RIBBON_WIDTH_PROFILES = [bulgeRibbonWidthProfileDefinition] as const;

/** 合并内置与自定义流带宽度函数定义并生成按名称索引的只读注册表；同名且同引用时去重，同名但指向不同定义对象时抛出 `RetikzExtensionError`（`RegistryConflict`） */
export const resolveRibbonWidthProfileRegistry = (
  builtins: ReadonlyArray<RibbonWidthProfileDefinition>,
  custom: ReadonlyArray<RibbonWidthProfileDefinition> = [],
): ReadonlyMap<string, RibbonWidthProfileDefinition> => {
  const registry = new Map<string, RibbonWidthProfileDefinition>();

  for (const definition of [...builtins, ...custom]) {
    const previous = registry.get(definition.name);
    if (previous !== undefined && previous !== definition) {
      throw new RetikzExtensionError({
        code: RetikzExtensionErrorCode.RegistryConflict,
        message: `Ribbon width profile '${definition.name}' is defined more than once.`,
        details: { name: definition.name },
      });
    }

    registry.set(definition.name, definition);
  }

  return registry;
};
