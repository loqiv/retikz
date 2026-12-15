import type { GraphDefinitionOptions } from '@retikz/graph';
import { graphProviderKey } from '@retikz/graph';
import type { InputEmbedAdapter } from '@retikz/vanilla';

import { GRAPH_EMBED_KIND } from './constants';
import { createGraphInputEmbed } from './input-embed';
import type { InputGraph, WithoutInputType } from './normalize';
import { createGraphProviderDependencies, graphDefinitionKeys } from './providers';
import { normalizeGraphAuthoringChildren } from './semantic-children';

/** `graph()` 接收的图根配置项，包含 Graph 节点属性与自定义扩展定义 */
export type GraphOptions = WithoutInputType<InputGraph> & GraphDefinitionOptions;

/** 将 Vanilla Graph 嵌入节点转换为 Graph 根 IR 并收集依赖提供者的适配器 */
export const graphInputEmbedAdapter: InputEmbedAdapter<GraphOptions> = {
  kind: GRAPH_EMBED_KIND,
  lower: (props, context) => {
    let definitions: GraphDefinitionOptions | undefined;
    const input: InputGraph = { ...props, type: 'graph' };
    for (const key of graphDefinitionKeys) {
      if (key in props) {
        const value = props[key];
        if (value !== undefined) {
          definitions ??= {};
          (definitions as Record<string, unknown>)[key] = value;
        }
        Reflect.deleteProperty(input, key);
      }
    }
    const normalized = normalizeGraphAuthoringChildren(input.children ?? [], context, 'Graph.children');
    const dependencies = createGraphProviderDependencies(graphProviderKey, definitions, normalized.providerRoots);
    const nestedDeps = normalized.nested?.providerDependencies;
    const hasNestedDeps = nestedDeps !== undefined && (nestedDeps.roots.length > 0 || nestedDeps.providers.length > 0);

    return {
      node: normalized.normalizers.normalizeGraph(input),
      providerDependencies: hasNestedDeps
        ? {
            roots: [...dependencies.roots, ...nestedDeps.roots],
            providers: [...dependencies.providers, ...nestedDeps.providers],
          }
        : dependencies,
      ...(normalized.runtimeInputs === undefined ? {} : { runtimeInputs: normalized.runtimeInputs }),
      ...(normalized.nested === undefined ? {} : { authoringSites: normalized.nested.authoringSites }),
    };
  },
};

/**
 * 创建 Graph 根嵌入节点，用于在 Vanilla 场景中组织实体、关系、分组与局部上下文
 * @param input Graph 属性、子节点及可选的自定义扩展定义
 * @returns 可供 Vanilla 场景消费的嵌入节点
 */
export const graph = (input: GraphOptions) => createGraphInputEmbed(graphInputEmbedAdapter, input, input.id);
