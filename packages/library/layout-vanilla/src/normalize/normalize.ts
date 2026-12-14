import type {
  IRFlexLayoutItem,
  IRGridLayoutItem,
  IROverlayLayoutItem,
  IRTrackLayoutItem,
  IRTrackLayoutSlot,
  LayoutAlignment,
  LayoutGuideInput,
} from '@retikz/layout';
import { RetikzLayoutError, RetikzLayoutErrorCode } from '@retikz/layout';
import type { InputChild, InputEmbedAuthoringSite, InputEmbedContext, InputEmbedContribution } from '@retikz/vanilla';

import type { InputTrackLayoutItem, InputTrackLayoutSlot } from './types';

type CoreProviderContribution = InputEmbedContribution['providerDependencies'];

type SingleChildLayoutItem = IRFlexLayoutItem | IRGridLayoutItem | IROverlayLayoutItem;

type LayoutInput<TItem extends SingleChildLayoutItem> = {
  children?: ReadonlyArray<Omit<TItem, 'child'> & { child: InputChild }>;
  guides?: LayoutGuideInput;
  provider: CoreProviderContribution['providers'][number];
  createNode: (items: Array<TItem>) => InputEmbedContribution['node'];
};

type TrackLayoutInput = {
  children?: ReadonlyArray<InputTrackLayoutItem>;
  guides?: LayoutGuideInput;
  provider: CoreProviderContribution['providers'][number];
  createNode: (items: Array<IRTrackLayoutItem>) => InputEmbedContribution['node'];
};

/** 判断多槽输入项是否为带 `child` 字段的槽位包装对象 */
const isWrappedTrackSlot = (
  slot: InputTrackLayoutSlot,
): slot is Readonly<{ child: InputChild | null; justify?: LayoutAlignment }> =>
  typeof slot === 'object' && slot !== null && 'child' in slot && !('type' in slot) && !('adapter' in slot);

/**
 * 汇总布局子项的依赖、来源和绑定，将布局提供者排在子项之前
 * @param context 宿主嵌入上下文
 * @param input 布局子项、辅助线及对应的节点工厂和提供者
 * @returns 带有相对运行时输入路径的布局贡献
 */
export const lowerLayout = <TItem extends SingleChildLayoutItem>(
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
  const normalizedChildren = inputs.map(entry => normalizeChildren([entry.child]));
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

/**
 * 汇总多槽轨道流布局条目的依赖、来源与槽位级运行时输入绑定，区分裸槽位与对象包装槽位的源路径
 * @param context 宿主嵌入上下文
 * @param input 多槽条目列表、辅助线及对应的节点工厂与提供者
 * @returns 带有精确多槽相对运行时输入路径的布局贡献
 */
export const lowerTrackLayout = (context: InputEmbedContext, input: TrackLayoutInput): InputEmbedContribution => {
  const { children, guides, provider, createNode } = input;
  const normalizeChildren = context.normalizeChildren;
  if (normalizeChildren === undefined) {
    throw new RetikzLayoutError({
      code: RetikzLayoutErrorCode.AuthoringInvalid,
      message: 'Layout inputs require Kernel Vanilla normalizeScene.',
      details: { operation: 'normalizeTrackLayoutItems' },
    });
  }

  const inputs = children ?? [];
  const items: Array<IRTrackLayoutItem> = [];
  const roots: Array<CoreProviderContribution['roots'][number]> = [provider.key];
  const providers: Array<CoreProviderContribution['providers'][number]> = [provider];
  const authoringSites: Array<InputEmbedAuthoringSite> = [];
  const runtimeInputs: Array<NonNullable<InputEmbedContribution['runtimeInputs']>[number]> = [];

  if (guides !== undefined) runtimeInputs.push({ path: [], input: { guides } });

  for (const [itemIndex, entry] of inputs.entries()) {
    const slots: Array<IRTrackLayoutSlot> = [];

    for (const [slotIndex, slot] of entry.slots.entries()) {
      if (slot === null) {
        slots.push(null);
        continue;
      }

      const wrapped = isWrappedTrackSlot(slot);
      const rawChild = wrapped ? slot.child : slot;
      const justify = wrapped ? slot.justify : undefined;
      if (rawChild === null) {
        slots.push(justify === undefined ? null : { child: null, justify });
        continue;
      }

      const normalized = normalizeChildren([rawChild]);
      if (normalized.children.length !== 1) {
        throw new RetikzLayoutError({
          code: RetikzLayoutErrorCode.AuthoringInvalid,
          message: 'TrackLayout slot must normalize to exactly one Core child',
          details: { childCount: normalized.children.length, itemIndex, slotIndex },
        });
      }

      roots.push(...normalized.providerDependencies.roots);
      providers.push(...normalized.providerDependencies.providers);
      authoringSites.push(...normalized.authoringSites);

      const prefix = wrapped
        ? (['children', itemIndex, 'slots', slotIndex, 'child'] as const)
        : (['children', itemIndex, 'slots', slotIndex] as const);
      for (const binding of normalized.runtimeInputs ?? []) {
        runtimeInputs.push({ ...binding, path: [...prefix, ...binding.path.slice(1)] });
      }

      slots.push(
        wrapped
          ? { child: normalized.children[0], ...(justify === undefined ? {} : { justify }) }
          : normalized.children[0],
      );
    }

    items.push({ ...entry, slots });
  }

  return {
    node: createNode(items),
    runtimeInputs: Object.freeze(runtimeInputs),
    providerDependencies: { roots, providers },
    ...(authoringSites.length === 0 ? {} : { authoringSites: Object.freeze(authoringSites) }),
  };
};
