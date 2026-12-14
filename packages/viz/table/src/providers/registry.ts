import { RetikzTableError } from '../error';

/** 单元格扩展按名称注册，内置与自定义定义均不得重名 */
export const resolveCellDefinitionRegistry = <TDefinition extends { readonly name: string }>(
  builtins: ReadonlyArray<TDefinition>,
  custom: ReadonlyArray<TDefinition> | undefined,
  label: string,
): ReadonlyMap<string, TDefinition> => {
  const registry = new Map<string, TDefinition>();
  for (const definitions of [builtins, custom ?? []]) {
    for (const definition of definitions) {
      if (registry.has(definition.name)) {
        throw new RetikzTableError(`duplicate cell ${label} registration: "${definition.name}"`);
      }
      registry.set(definition.name, definition);
    }
  }
  return registry;
};

/** 按名查找单元格扩展，缺失时指明对应的注册选项 */
export const requireCellDefinition = <TDefinition>(
  name: string,
  registry: ReadonlyMap<string, TDefinition>,
  { label, option }: { label: string; option: string },
): TDefinition => {
  const definition = registry.get(name);
  if (definition !== undefined) return definition;
  throw new RetikzTableError(`Cell ${label} "${name}" is not registered; pass a definition via options.${option}`);
};
