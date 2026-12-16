import type { InputEmbedAdapter, InputEmbedContribution } from '@retikz/vanilla';

/** 两种图共有的 Diagram 与 Graph 提供者选项；具体图补齐并校验完整键集 */
export const sharedDiagramDefinitionKeys = {
  diagramThemeDefinitions: true,
  entityRoles: true,
  entityKinds: true,
  entityPredicates: true,
  relationRoles: true,
  relationKinds: true,
  relationPredicates: true,
  graphThemeDefinitions: true,
} as const;

/** 在 Source 归一化之前按完整字段集拆出扩展选项，包括显式 undefined */
export const createDiagramInputAdapter = <TInput extends object, TDefinitions extends object>(
  kind: string,
  fields: Record<keyof TDefinitions, true>,
  normalize: (input: TInput) => InputEmbedContribution['node'],
  createContribution: (options: Partial<TDefinitions>) => InputEmbedContribution['providerDependencies'],
): InputEmbedAdapter<TInput & TDefinitions> => {
  const keys = Object.keys(fields) as Array<keyof TDefinitions>;
  let defaultContribution: InputEmbedContribution['providerDependencies'] | undefined;
  return {
    kind,
    lower: props => {
      let hasAnyField = false;
      let hasDefinedExtension = false;
      for (const key of keys) {
        if (key in props) {
          hasAnyField = true;
          if (props[key] !== undefined) {
            hasDefinedExtension = true;
            break;
          }
        }
      }

      if (!hasAnyField) {
        return {
          node: normalize(props),
          providerDependencies: (defaultContribution ??= createContribution({})),
        };
      }

      const input = { ...props };
      let definitions: Partial<TDefinitions> | undefined;
      for (const key of keys) {
        if (key in props) {
          if (hasDefinedExtension && props[key] !== undefined) {
            definitions ??= {};
            definitions[key] = props[key];
          }
          Reflect.deleteProperty(input, key);
        }
      }
      return {
        node: normalize(input),
        providerDependencies:
          definitions === undefined
            ? (defaultContribution ??= createContribution({}))
            : createContribution(definitions),
      };
    },
  };
};
