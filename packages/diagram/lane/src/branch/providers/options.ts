import { resolveLaneDefinitionOptions } from '../../_lane';
import { RetikzLaneError, RetikzLaneErrorCode } from '../../errors';
import type { BranchDiagramDefinitionOptions, BranchLayoutCatalogEntry, BranchLayoutDefinition } from '../contract';
import { lanesBranchLayoutDefinition } from './lanes';

/** `@retikz/lane` 内置的全部 Branch 布局定义集合 */
export const BUILTIN_BRANCH_LAYOUT_DEFINITIONS: ReadonlyArray<BranchLayoutDefinition> = Object.freeze([
  lanesBranchLayoutDefinition,
]);

const resolveBranchLayoutRegistry = (
  optionSets: ReadonlyArray<Pick<BranchDiagramDefinitionOptions, 'branchLayouts' | 'defaultBranchLayout'>>,
) => {
  const registry = new Map<string, BranchLayoutDefinition>(
    BUILTIN_BRANCH_LAYOUT_DEFINITIONS.map(definition => [definition.name, definition]),
  );
  const names = new Set<string>();

  for (const options of optionSets) {
    if (options.defaultBranchLayout !== undefined) names.add(options.defaultBranchLayout);

    for (const definition of options.branchLayouts ?? []) {
      const previous = registry.get(definition.name);
      if (previous !== undefined && previous !== definition)
        throw new RetikzLaneError({
          code: RetikzLaneErrorCode.ProviderDefinitionDuplicate,
          message: `Duplicate Branch layout '${definition.name}'.`,
          details: { key: definition.name },
        });

      registry.set(definition.name, definition);
    }
  }

  if (names.size > 1)
    throw new RetikzLaneError({
      code: RetikzLaneErrorCode.ProviderDefinitionInvalid,
      message: 'Conflicting default Branch layouts.',
      details: { availableKeys: [...names] },
    });

  const name = [...names][0] ?? lanesBranchLayoutDefinition.name;
  const definition = registry.get(name);
  if (definition === undefined)
    throw new RetikzLaneError({
      code: RetikzLaneErrorCode.ProviderDefinitionNotRegistered,
      message: `Unknown Branch layout '${name}'.`,
      details: { key: name, availableKeys: [...registry.keys()] },
    });

  return { registry, definition };
};

/** 合并 Branch 布局与主题选项，选定默认布局定义并构建 Lane 主题注册表。默认布局冲突、同名定义冲突或默认布局未注册时抛出 `RetikzLaneError` */
export const resolveBranchDefinitionOptions = (optionSets: ReadonlyArray<BranchDiagramDefinitionOptions>) => {
  const { definition } = resolveBranchLayoutRegistry(optionSets);
  const registries = resolveLaneDefinitionOptions({
    laneThemeDefinitions: [...new Set(optionSets.flatMap(value => value.laneThemeDefinitions ?? []))],
  });

  return { definition, registries };
};

/**
 * 从当前生效的 Branch 布局注册表生成可 JSON 序列化的布局目录，供外部工具查询可用布局
 * @param options 自定义布局列表与默认布局名称；省略时列出内置布局并标记 `lanes` 为默认
 * @returns 按内置优先、自定义在后的顺序排列的布局目录条目数组
 * @throws {RetikzLaneError} 布局名称冲突或默认布局未注册时抛出对应错误码
 */
export const buildBranchLayoutCatalog = (
  options: Pick<BranchDiagramDefinitionOptions, 'branchLayouts' | 'defaultBranchLayout'> = {},
): ReadonlyArray<BranchLayoutCatalogEntry> => {
  const { registry, definition } = resolveBranchLayoutRegistry([options]);
  return [...registry.values()].map(item => ({
    name: item.name,
    description: item.description,
    isDefault: item === definition,
  }));
};
