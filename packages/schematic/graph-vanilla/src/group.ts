import { groupProviderKey } from '@retikz/graph';
import type { InputEmbedAdapter } from '@retikz/vanilla';

import { GROUP_EMBED_KIND } from './constants';
import { createGraphInputEmbed } from './input-embed';
import type { InputGroup, WithoutInputType } from './normalize';
import { createGraphProviderDependencies } from './providers';
import { normalizeGraphAuthoringChildren } from './semantic-children';

/** `group()` 接收的分组配置项 */
export type GroupOptions = WithoutInputType<InputGroup>;

const inputOf = (props: GroupOptions): InputGroup => ({ type: 'group', ...props });

/** 将 Vanilla 分组嵌入节点转换为 Graph 分组 IR 并收集依赖提供者的适配器 */
export const groupInputEmbedAdapter: InputEmbedAdapter<GroupOptions> = {
  kind: GROUP_EMBED_KIND,
  lower: (props, context) => {
    const input = inputOf(props);
    const normalized = normalizeGraphAuthoringChildren(input.children ?? [], context, 'Group.children');
    const dependencies = createGraphProviderDependencies(groupProviderKey, undefined, normalized.providerRoots);
    const nestedDeps = normalized.nested?.providerDependencies;
    const hasNestedDeps = nestedDeps !== undefined && (nestedDeps.roots.length > 0 || nestedDeps.providers.length > 0);

    return {
      node: normalized.normalizers.normalizeGroup(input),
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
 * 创建 Graph 分组嵌入节点，用于在 Vanilla 场景中包裹带外框的子图内容
 * @param input 分组外框、标题区、局部上下文与子节点配置
 * @returns 可供 Vanilla 场景消费的嵌入节点
 */
export const group = (input: GroupOptions) => createGraphInputEmbed(groupInputEmbedAdapter, input, input.id);
