import type { IRLayoutItem, LayoutGuideInput } from '@retikz/layout';
import { RetikzLayoutError, RetikzLayoutErrorCode } from '@retikz/layout';
import type { InputChild, InputEmbedAuthoringSite, InputEmbedContext, InputEmbedContribution } from '@retikz/vanilla';

type CoreProviderContribution = InputEmbedContribution['providerDependencies'];

type LayoutInput<TItem extends IRLayoutItem> = {
  children?: ReadonlyArray<Omit<TItem, 'child'> & { child: InputChild }>;
  guides?: LayoutGuideInput;
  provider: CoreProviderContribution['providers'][number];
  createNode: (items: Array<TItem>) => InputEmbedContribution['node'];
};

/**
 * 汇总布局子项的依赖、来源和绑定，将布局提供者排在子项之前
 * @param context 宿主嵌入上下文
 * @param input 布局子项、辅助线及对应的节点工厂和提供者
 * @returns 带有相对运行时输入路径的布局贡献
 */
export const lowerLayout = <TItem extends IRLayoutItem>(
  context: InputEmbedContext,
  input: LayoutInput<TItem>,
): InputEmbedContribution => {
  const { children, guides, provider, createNode } = input;
  const normalizeChildren = context.normalizeChildren;
  if (normalizeChildren === undefined)
    throw new RetikzLayoutError({
      code: RetikzLayoutErrorCode.AuthoringInvalid,
      message: 'Layout inputs require Kernel Vanilla normalizeScene.',
      details: { operation: 'normalizeLayoutItems' },
    });

  const inputs = children ?? [];
  // 先完成所有子树归一化，保持子树错误先于布局槽位数量错误。
  const normalizedChildren = inputs.map(input => normalizeChildren([input.child]));
  const items: Array<TItem> = [];
  const roots: Array<CoreProviderContribution['roots'][number]> = [provider.key];
  const providers: Array<CoreProviderContribution['providers'][number]> = [provider];
  const authoringSites: Array<InputEmbedAuthoringSite> = [];
  const runtimeInputs: Array<NonNullable<InputEmbedContribution['runtimeInputs']>[number]> = [];

  if (guides !== undefined) runtimeInputs.push({ path: [], input: { guides } });

  for (const [index, entry] of inputs.entries()) {
    const normalized = normalizedChildren[index];
    if (normalized.children.length !== 1) {
      throw new RetikzLayoutError({
        code: RetikzLayoutErrorCode.AuthoringInvalid,
        message: 'Layout LayoutItem must normalize to exactly one Core child',
        details: { childCount: normalized.children.length },
      });
    }

    roots.push(...normalized.providerDependencies.roots);
    providers.push(...normalized.providerDependencies.providers);
    authoringSites.push(...normalized.authoringSites);

    for (const binding of normalized.runtimeInputs ?? [])
      runtimeInputs.push({ ...binding, path: ['children', items.length, 'child', ...binding.path.slice(1)] });
    items.push({ ...entry, child: normalized.children[0] } as TItem);
  }

  return {
    node: createNode(items),
    runtimeInputs: Object.freeze(runtimeInputs),
    providerDependencies: { roots, providers },
    ...(authoringSites.length === 0 ? {} : { authoringSites: Object.freeze(authoringSites) }),
  };
};
