import type { AnyCoreDependencyProvider, CompositeInputBinding, CoreProviderKey, IRChild } from '@retikz/core';
import type { InputLayoutGuides } from '@retikz/layout';
import { RetikzLayoutError, RetikzLayoutErrorCode } from '@retikz/layout';
import type {
  EmbedChildrenNormalizationResult,
  InputChild,
  InputEmbedAdapter,
  InputEmbedAuthoringSite,
  InputEmbedContext,
  InputEmbedContribution,
} from '@retikz/vanilla';

const EMPTY_RUNTIME_INPUTS: ReadonlyArray<CompositeInputBinding> = Object.freeze([]);

/** 将单子项布局 IR 条目中的固定 `kind` 省略，并将 `child` 放宽为任意 Vanilla 子图形输入 */
export type InputLayoutItem<TItem> = TItem extends unknown
  ? Omit<TItem, 'kind' | 'child'> & {
      /** 放入当前布局槽位的单个子图形输入（如节点、路径、作用域或嵌套嵌入组件） */
      child: InputChild;
    }
  : never;

/** 校验并提取场景归一化提供的 `normalizeChildren` 回调 */
export const requireNormalizeChildren = (
  context: InputEmbedContext,
  operation: string,
): ((children: ReadonlyArray<InputChild>) => EmbedChildrenNormalizationResult) => {
  const normalizeChildren = context.normalizeChildren;
  if (normalizeChildren === undefined) {
    throw new RetikzLayoutError({
      code: RetikzLayoutErrorCode.AuthoringInvalid,
      message: 'Layout inputs require Kernel Vanilla normalizeScene.',
      details: { operation },
    });
  }
  return normalizeChildren;
};

/** 构造无子项布局容器的最小 `InputEmbedContribution` */
export const createEmptyLayoutContribution = (
  node: IRChild,
  provider: AnyCoreDependencyProvider,
  guides: InputLayoutGuides | undefined,
): InputEmbedContribution => ({
  node,
  runtimeInputs: guides === undefined ? EMPTY_RUNTIME_INPUTS : Object.freeze([{ path: [], input: { guides } }]),
  providerDependencies: { roots: [provider.key], providers: [provider] },
});

/** 创建跨子项汇总依赖、作者来源与重映射后运行时输入绑定的贡献收集器 */
export const createLayoutContributionCollector = (
  provider: AnyCoreDependencyProvider,
  guides: InputLayoutGuides | undefined,
) => {
  const roots: Array<CoreProviderKey> = [provider.key];
  const providers: Array<AnyCoreDependencyProvider> = [provider];
  const authoringSites: Array<InputEmbedAuthoringSite> = [];
  const runtimeInputs: Array<CompositeInputBinding> = guides === undefined ? [] : [{ path: [], input: { guides } }];

  const appendNormalized = (
    normalized: EmbedChildrenNormalizationResult,
    pathPrefix: ReadonlyArray<string | number>,
  ): void => {
    if (normalized.providerDependencies.roots.length > 0) roots.push(...normalized.providerDependencies.roots);
    if (normalized.providerDependencies.providers.length > 0)
      providers.push(...normalized.providerDependencies.providers);
    if (normalized.authoringSites.length > 0) authoringSites.push(...normalized.authoringSites);

    if (normalized.runtimeInputs !== undefined && normalized.runtimeInputs.length > 0) {
      for (const binding of normalized.runtimeInputs) {
        runtimeInputs.push({ ...binding, path: [...pathPrefix, ...binding.path.slice(1)] });
      }
    }
  };

  const finish = (node: IRChild): InputEmbedContribution => ({
    node,
    runtimeInputs: runtimeInputs.length === 0 ? EMPTY_RUNTIME_INPUTS : Object.freeze(runtimeInputs),
    providerDependencies: { roots, providers },
    ...(authoringSites.length === 0 ? {} : { authoringSites: Object.freeze(authoringSites) }),
  });

  return { appendNormalized, finish };
};

/** 为单子项布局容器创建 `InputEmbedAdapter`，统一归一化子项、组装 IR 条目并汇总依赖与运行时输入 */
export const createLayoutInputEmbedAdapter = <
  TOptions extends Readonly<{
    children?: ReadonlyArray<TInputItem>;
    guides?: InputLayoutGuides;
  }>,
  TInputItem extends Readonly<{ child: InputChild }>,
  TIrItem,
>(
  config: Readonly<{
    kind: string;
    provider: AnyCoreDependencyProvider;
    createItem: (entry: TInputItem, child: IRChild) => TIrItem;
    createNode: (input: Omit<TOptions, 'children' | 'guides'>, items: Array<TIrItem>) => IRChild;
  }>,
): InputEmbedAdapter<TOptions> => ({
  kind: config.kind,
  lower: (props, context) => {
    const normalizeChildren = requireNormalizeChildren(context, 'normalizeLayoutItems');
    const { children, guides, ...input } = props;
    const inputs = children ?? [];
    if (inputs.length === 0) {
      return createEmptyLayoutContribution(config.createNode(input, []), config.provider, guides);
    }

    // 先完成所有子树归一化，保持子树错误先于布局槽位数量错误
    const normalizedChildren = inputs.map(entry => normalizeChildren([entry.child]));
    const collector = createLayoutContributionCollector(config.provider, guides);
    const items: Array<TIrItem> = [];

    for (let index = 0; index < inputs.length; index++) {
      const entry = inputs[index];
      const normalized = normalizedChildren[index];
      if (normalized.children.length !== 1) {
        throw new RetikzLayoutError({
          code: RetikzLayoutErrorCode.AuthoringInvalid,
          message: 'Layout LayoutItem must normalize to exactly one Core child',
          details: { childCount: normalized.children.length },
        });
      }

      collector.appendNormalized(normalized, ['children', index, 'child']);
      items.push(config.createItem(entry, normalized.children[0]));
    }

    return collector.finish(config.createNode(input, items));
  },
});
