import { RetikzLaneError, RetikzLaneErrorCode } from '../../errors';
import type { BranchDiagramDefinitionOptions, BranchLayoutDefinition } from '../contract';
import { lanesBranchLayoutDefinition } from './lanes';

/** 合并多处贡献的 Branch 布局与主题选项，校验注册表唯一性并选定默认布局定义。默认布局冲突、同名定义冲突或默认布局未注册时抛出 `RetikzLaneError` */
export const resolveBranchDefinitionOptions = (optionSets: ReadonlyArray<BranchDiagramDefinitionOptions>) => {
  const registry = new Map<string, BranchLayoutDefinition>([
    [lanesBranchLayoutDefinition.name, lanesBranchLayoutDefinition],
  ]);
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

  const options: BranchDiagramDefinitionOptions = {
    laneThemeDefinitions: [...new Set(optionSets.flatMap(value => value.laneThemeDefinitions ?? []))],
  };

  return { definition, options };
};
