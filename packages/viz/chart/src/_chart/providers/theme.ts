import type { CanonicalTheme } from '@retikz/core';
import { NonBlankStringSchema } from '@retikz/foundation';
import { custom, strictObject, ZodError } from 'zod';

import { RetikzChartError, RetikzChartErrorCode } from '../../error';
import type { ChartThemeDefinition, ChartThemeSource } from '../contract';

const ChartThemeDefinitionRuntimeSchema = strictObject({
  name: NonBlankStringSchema,
  base: NonBlankStringSchema.optional(),
  resolve: custom<(theme: CanonicalTheme) => ChartThemeSource>(value => typeof value === 'function', {
    message: 'Chart theme definition must provide a resolve(theme) function',
  }),
});

const pathOf = (prefix: ReadonlyArray<string | number>, error: ZodError): ReadonlyArray<string | number> => {
  const issue = error.issues.at(0);
  const issuePath = (issue?.path ?? []).map(segment => (typeof segment === 'symbol' ? String(segment) : segment));
  const unknownKey = issue?.code === 'unrecognized_keys' ? issue.keys.at(0) : undefined;

  return unknownKey === undefined
    ? [...prefix, ...issuePath]
    : [...prefix, ...issuePath, typeof unknownKey === 'symbol' ? String(unknownKey) : unknownKey];
};

const invalidThemeDefinition = (error: ZodError): RetikzChartError =>
  new RetikzChartError({
    code: RetikzChartErrorCode.ProviderRegistryInvalid,
    message: 'Chart theme definition has an invalid declaration',
    details: { path: pathOf(['themes'], error) },
    cause: error,
  });

/** 校验单个命名 Chart 主题定义的结构合法性；不符合运行时定义契约时抛出 `CHART_PROVIDER_REGISTRY_INVALID` */
export const parseChartThemeDefinition = (theme: ChartThemeDefinition): ChartThemeDefinition => {
  try {
    return ChartThemeDefinitionRuntimeSchema.parse(theme);
  } catch (error) {
    if (error instanceof ZodError) throw invalidThemeDefinition(error);
    throw error;
  }
};

/** 校验所有已注册命名主题的 `base` 依赖完整性与无环性；父主题缺失或继承成环时抛错 */
export const assertChartThemeBases = (themes: ReadonlyMap<string, ChartThemeDefinition>): void => {
  for (const theme of themes.values()) {
    const visiting = new Set<string>();
    let current: string | undefined = theme.name;

    while (current !== undefined) {
      if (visiting.has(current)) {
        throw new RetikzChartError({
          code: RetikzChartErrorCode.ProviderThemeCycle,
          message: `Chart theme inheritance cycle detected at "${current}"`,
          details: { path: ['themes', theme.name, 'base'], theme: current },
        });
      }

      visiting.add(current);
      const definition = themes.get(current);
      if (definition === undefined) {
        throw new RetikzChartError({
          code: RetikzChartErrorCode.ProviderDependencyMissing,
          message: `Chart theme "${theme.name}" references unknown base "${current}"`,
          details: { path: ['themes', theme.name, 'base'], base: current },
        });
      }

      current = definition.base;
    }
  }
};

const resolveChartThemeChain = (
  name: string,
  themes: ReadonlyMap<string, ChartThemeDefinition>,
  path: ReadonlyArray<string | number>,
): ReadonlyArray<ChartThemeDefinition> => {
  const chain: Array<ChartThemeDefinition> = [];
  const visiting = new Set<string>();
  let current: string | undefined = name;

  while (current !== undefined) {
    if (visiting.has(current)) {
      throw new RetikzChartError({
        code: RetikzChartErrorCode.ProviderThemeCycle,
        message: `Chart theme inheritance cycle detected at "${current}"`,
        details: { path },
      });
    }

    visiting.add(current);
    const definition = themes.get(current);
    if (definition === undefined) {
      throw new RetikzChartError({
        code: RetikzChartErrorCode.ProviderDefinitionUnknown,
        message: `Chart theme "${current}" is not registered`,
        details: { path, available: [...themes.keys()].sort() },
      });
    }

    chain.unshift(definition);
    current = definition.base;
  }

  return chain;
};

/** 按 Core 主题名称从祖先到当前主题顺序展开适用的 Chart 主题继承链；未命名主题返回空数组，缺注册或成环时抛错 */
export const resolveChartThemeDefinitions = (
  theme: CanonicalTheme,
  themes: ReadonlyMap<string, ChartThemeDefinition>,
): ReadonlyArray<ChartThemeDefinition> =>
  theme.name === undefined ? [] : resolveChartThemeChain(theme.name, themes, ['theme', 'name']);
