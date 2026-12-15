import type {
  IRFlexLayoutItem,
  IRGridLayoutItem,
  IROverlayLayoutItem,
  IRTrackLayoutItem,
  IRTrackLayoutSlot,
  LayoutAlignment,
  InputLayoutGuides,
} from '@retikz/layout';
import { RetikzLayoutError, RetikzLayoutErrorCode } from '@retikz/layout';
import type { InputChild, InputEmbedAuthoringSite, InputEmbedContext, InputEmbedContribution } from '@retikz/vanilla';

import type { InputTrackLayoutItem, InputTrackLayoutSlot } from './types';

type LayoutRuntimeInputBinding = NonNullable<InputEmbedContribution['runtimeInputs']>[number];

const EMPTY_RUNTIME_INPUTS: ReadonlyArray<LayoutRuntimeInputBinding> = Object.freeze([]);

type CoreProviderContribution = InputEmbedContribution['providerDependencies'];

type SingleChildLayoutItem = IRFlexLayoutItem | IRGridLayoutItem | IROverlayLayoutItem;

type InputLayoutLower<TItem extends SingleChildLayoutItem> = {
  children?: ReadonlyArray<Omit<TItem, 'child'> & { child: InputChild }>;
  guides?: InputLayoutGuides;
  provider: CoreProviderContribution['providers'][number];
  createNode: (items: Array<TItem>) => InputEmbedContribution['node'];
};

type InputTrackLayoutLower = {
  children?: ReadonlyArray<InputTrackLayoutItem>;
  guides?: InputLayoutGuides;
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
  input: InputLayoutLower<TItem>,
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
  if (inputs.length === 0) {
    return {
      node: createNode([]),
      runtimeInputs: guides === undefined ? EMPTY_RUNTIME_INPUTS : Object.freeze([{ path: [], input: { guides } }]),
      providerDependencies: { roots: [provider.key], providers: [provider] },
    };
  }
  // 先完成所有子树归一化，保持子树错误先于布局槽位数量错误。
  const normalizedChildren = inputs.map(entry => normalizeChildren([entry.child]));
  const items = new Array<TItem>(inputs.length);
  const roots: Array<CoreProviderContribution['roots'][number]> = [provider.key];
  const providers: Array<CoreProviderContribution['providers'][number]> = [provider];
  const authoringSites: Array<InputEmbedAuthoringSite> = [];
  const runtimeInputs: Array<LayoutRuntimeInputBinding> = guides === undefined ? [] : [{ path: [], input: { guides } }];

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

    if (normalized.providerDependencies.roots.length > 0) roots.push(...normalized.providerDependencies.roots);
    if (normalized.providerDependencies.providers.length > 0)
      providers.push(...normalized.providerDependencies.providers);
    if (normalized.authoringSites.length > 0) authoringSites.push(...normalized.authoringSites);

    if (normalized.runtimeInputs !== undefined && normalized.runtimeInputs.length > 0) {
      for (const binding of normalized.runtimeInputs)
        runtimeInputs.push({ ...binding, path: ['children', index, 'child', ...binding.path.slice(1)] });
    }
    items[index] = { ...entry, child: normalized.children[0] } as TItem;
  }

  return {
    node: createNode(items),
    runtimeInputs: runtimeInputs.length === 0 ? EMPTY_RUNTIME_INPUTS : Object.freeze(runtimeInputs),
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
export const lowerTrackLayout = (context: InputEmbedContext, input: InputTrackLayoutLower): InputEmbedContribution => {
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
  if (inputs.length === 0) {
    return {
      node: createNode([]),
      runtimeInputs: guides === undefined ? EMPTY_RUNTIME_INPUTS : Object.freeze([{ path: [], input: { guides } }]),
      providerDependencies: { roots: [provider.key], providers: [provider] },
    };
  }
  const items = new Array<IRTrackLayoutItem>(inputs.length);
  const roots: Array<CoreProviderContribution['roots'][number]> = [provider.key];
  const providers: Array<CoreProviderContribution['providers'][number]> = [provider];
  const authoringSites: Array<InputEmbedAuthoringSite> = [];
  const runtimeInputs: Array<LayoutRuntimeInputBinding> = guides === undefined ? [] : [{ path: [], input: { guides } }];

  for (let itemIndex = 0; itemIndex < inputs.length; itemIndex++) {
    const entry = inputs[itemIndex];
    const slots = new Array<IRTrackLayoutSlot>(entry.slots.length);

    for (let slotIndex = 0; slotIndex < entry.slots.length; slotIndex++) {
      const slot = entry.slots[slotIndex];
      if (slot === null) {
        slots[slotIndex] = null;
        continue;
      }

      const wrapped = isWrappedTrackSlot(slot);
      const rawChild = wrapped ? slot.child : slot;
      const justify = wrapped ? slot.justify : undefined;
      if (rawChild === null) {
        slots[slotIndex] = justify === undefined ? null : { child: null, justify };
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

      if (normalized.providerDependencies.roots.length > 0) roots.push(...normalized.providerDependencies.roots);
      if (normalized.providerDependencies.providers.length > 0)
        providers.push(...normalized.providerDependencies.providers);
      if (normalized.authoringSites.length > 0) authoringSites.push(...normalized.authoringSites);

      if (normalized.runtimeInputs !== undefined && normalized.runtimeInputs.length > 0) {
        const prefix = wrapped
          ? (['children', itemIndex, 'slots', slotIndex, 'child'] as const)
          : (['children', itemIndex, 'slots', slotIndex] as const);
        for (const binding of normalized.runtimeInputs) {
          runtimeInputs.push({ ...binding, path: [...prefix, ...binding.path.slice(1)] });
        }
      }

      slots[slotIndex] = wrapped
        ? { child: normalized.children[0], ...(justify === undefined ? {} : { justify }) }
        : normalized.children[0];
    }

    items[itemIndex] = { ...entry, slots };
  }

  return {
    node: createNode(items),
    runtimeInputs: runtimeInputs.length === 0 ? EMPTY_RUNTIME_INPUTS : Object.freeze(runtimeInputs),
    providerDependencies: { roots, providers },
    ...(authoringSites.length === 0 ? {} : { authoringSites: Object.freeze(authoringSites) }),
  };
};
