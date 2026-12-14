import type { AnyCoreDependencyProvider, CoreProviderKey } from '@retikz/core';
import type { AssertEqual } from '@retikz/foundation';
import type { GraphDefinitionOptions } from '@retikz/graph';
import { createGraphProviders } from '@retikz/graph';

import { RetikzGraphVanillaError, RetikzGraphVanillaErrorCode } from './errors';

const sameProviderKey = (left: CoreProviderKey, right: CoreProviderKey): boolean =>
  left.capability === right.capability &&
  ('namespace' in left ? left.namespace : undefined) === ('namespace' in right ? right.namespace : undefined) &&
  ('type' in left ? left.type : undefined) === ('type' in right ? right.type : undefined) &&
  ('name' in left ? left.name : undefined) === ('name' in right ? right.name : undefined);

const providerLabelOf = (key: CoreProviderKey): string =>
  'namespace' in key ? `${key.namespace}.${key.type}` : `${key.capability}.${key.name}`;

/** 扩展定义收集与 Source 剔除必须遍历同一组完整的字段 */
export const graphDefinitionKeys = [
  'entityRoles',
  'entityKinds',
  'entityPredicates',
  'relationRoles',
  'relationKinds',
  'relationPredicates',
  'graphThemeDefinitions',
] as const satisfies ReadonlyArray<keyof GraphDefinitionOptions>;

const graphDefinitionKeysCheck: AssertEqual<(typeof graphDefinitionKeys)[number], keyof GraphDefinitionOptions> = true;
void graphDefinitionKeysCheck;

/**
 * 以指定 Graph 复合组件提供者为根，按依赖图收集完整的 Core 依赖提供者集合
 * @param rootKey 根提供者标识键
 * @param options 可选的自定义 Graph 扩展定义配置，默认为空对象
 * @param childRoots 额外需要一并纳入的嵌套子提供者标识键列表，默认为空数组
 * @returns 包含去重根键列表与完整传递依赖提供者的贡献对象
 * @throws {RetikzGraphVanillaError} 根提供者或传递依赖缺失时抛出 `GRAPH_VANILLA_PROVIDER_MISSING` 或 `GRAPH_VANILLA_PROVIDER_DEPENDENCY_MISSING`
 */
export const createGraphProviderDependencies = (
  rootKey: CoreProviderKey,
  options: GraphDefinitionOptions = {},
  childRoots: ReadonlyArray<CoreProviderKey> = [],
) => {
  const providers = graphDefinitionKeys.some(key => options[key] !== undefined)
    ? createGraphProviders(options)
    : createGraphProviders();
  const output: Array<AnyCoreDependencyProvider> = [];
  const visited = new Set<AnyCoreDependencyProvider>();

  const visit = (provider: AnyCoreDependencyProvider): void => {
    if (visited.has(provider)) return;

    visited.add(provider);
    output.push(provider);

    for (const dependency of provider.dependencies ?? []) {
      const candidate = providers.find(entry => sameProviderKey(entry.key, dependency));
      if (candidate === undefined) {
        const label = providerLabelOf(dependency);
        throw new RetikzGraphVanillaError({
          code: RetikzGraphVanillaErrorCode.ProviderDependencyMissing,
          message: `Graph provider catalog is missing dependency '${label}'.`,
          details: { dependency: label },
        });
      }

      visit(candidate);
    }
  };

  const roots = [rootKey, ...childRoots];
  for (const key of roots) {
    const root = providers.find(provider => sameProviderKey(provider.key, key));
    if (root === undefined) {
      const provider = providerLabelOf(key);
      throw new RetikzGraphVanillaError({
        code: RetikzGraphVanillaErrorCode.ProviderMissing,
        message: `Graph provider catalog is missing provider '${provider}'.`,
        details: { provider },
      });
    }

    visit(root);
  }

  return {
    roots,
    providers: output,
  };
};
