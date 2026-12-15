import type { AnyCoreDependencyProvider, CoreProviderKey } from '@retikz/core';
import type { AssertEqual } from '@retikz/foundation';
import type { GraphDefinitionOptions } from '@retikz/graph';
import { createGraphProviders } from '@retikz/graph';

import { RetikzGraphVanillaError, RetikzGraphVanillaErrorCode } from './errors';

const isProviderKeyEqual = (left: CoreProviderKey, right: CoreProviderKey): boolean =>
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

const MAX_DEFAULT_DEPENDENCIES_CACHE_SIZE = 64;

let defaultGraphProviders: ReadonlyArray<AnyCoreDependencyProvider> | undefined;
let defaultProviderByKey: Map<string, AnyCoreDependencyProvider> | undefined;
const defaultDependenciesCache = new Map<
  string,
  Readonly<{ roots: ReadonlyArray<CoreProviderKey>; providers: ReadonlyArray<AnyCoreDependencyProvider> }>
>();

const providerCacheKeyOf = (key: CoreProviderKey): string => `${key.capability}:${providerLabelOf(key)}`;

const buildProviderIndex = (
  providers: ReadonlyArray<AnyCoreDependencyProvider>,
): Map<string, AnyCoreDependencyProvider> => {
  const index = new Map<string, AnyCoreDependencyProvider>();
  for (const provider of providers) {
    index.set(providerCacheKeyOf(provider.key), provider);
  }
  return index;
};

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
): Readonly<{ roots: ReadonlyArray<CoreProviderKey>; providers: ReadonlyArray<AnyCoreDependencyProvider> }> => {
  const hasCustomOptions = graphDefinitionKeys.some(key => options[key] !== undefined);
  let cacheKey: string | undefined;
  if (!hasCustomOptions) {
    cacheKey =
      childRoots.length === 0
        ? providerCacheKeyOf(rootKey)
        : `${providerCacheKeyOf(rootKey)}|${childRoots.map(providerCacheKeyOf).join('|')}`;
    const cached = defaultDependenciesCache.get(cacheKey);
    if (cached !== undefined) return cached;
  }

  let providerIndex: Map<string, AnyCoreDependencyProvider>;
  if (hasCustomOptions) {
    providerIndex = buildProviderIndex(createGraphProviders(options));
  } else {
    defaultGraphProviders ??= createGraphProviders();
    defaultProviderByKey ??= buildProviderIndex(defaultGraphProviders);
    providerIndex = defaultProviderByKey;
  }

  const output: Array<AnyCoreDependencyProvider> = [];
  const visited = new Set<AnyCoreDependencyProvider>();

  const visit = (provider: AnyCoreDependencyProvider): void => {
    if (visited.has(provider)) return;

    visited.add(provider);
    output.push(provider);

    for (const dependency of provider.dependencies ?? []) {
      const candidate = providerIndex.get(providerCacheKeyOf(dependency));
      if (candidate === undefined || !isProviderKeyEqual(candidate.key, dependency)) {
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

  const roots = childRoots.length === 0 ? [rootKey] : [rootKey, ...childRoots];
  for (const key of roots) {
    const root = providerIndex.get(providerCacheKeyOf(key));
    if (root === undefined || !isProviderKeyEqual(root.key, key)) {
      const label = providerLabelOf(key);
      throw new RetikzGraphVanillaError({
        code: RetikzGraphVanillaErrorCode.ProviderMissing,
        message: `Graph provider catalog is missing provider '${label}'.`,
        details: { provider: label },
      });
    }

    visit(root);
  }

  const result = Object.freeze({
    roots: Object.freeze(roots),
    providers: Object.freeze(output),
  });
  if (cacheKey !== undefined) {
    if (defaultDependenciesCache.size >= MAX_DEFAULT_DEPENDENCIES_CACHE_SIZE) {
      const oldestKey = defaultDependenciesCache.keys().next().value;
      if (oldestKey !== undefined) defaultDependenciesCache.delete(oldestKey);
    }
    defaultDependenciesCache.set(cacheKey, result);
  }
  return result;
};
