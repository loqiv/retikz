import type {
  CompositeChildHandle,
  CompositeLayoutContext,
  CompositeStructureContext,
  CompositeOutputContext,
  CompositeLayoutRequest,
  CompositeOutput,
  CompositeCompileChild,
  LayoutAlignmentGuide,
  LayoutChildHandle,
  LayoutChildPlacement,
  LayoutProposal,
} from '@retikz/core';
import {
  categoricalColorAt,
  createContractViolationError,
  LayoutAxisProposalKind,
  LayoutIntrinsicMode,
  naturalLayoutProposal,
} from '@retikz/core';
import type { BoundsRect } from '@retikz/math';

import { selectLayoutChild } from '../_guides';
import type { MergedLayoutGuides } from '../_guides';
import type { LayoutArtifact } from '../schema';
import { LayoutOverflow } from './constants';
import type { ItemGeometry } from './group';

/** 附带直接子布局句柄的已选布局项几何 */
export type SelectedItem = ItemGeometry & { selected: LayoutChildHandle };

/** 单次布局求解运行时的上下文、已声明子项句柄与当前请求 */
export type LayoutRun = {
  context: CompositeLayoutContext;
  children: ReadonlyArray<CompositeChildHandle>;
  proposal: LayoutProposal;
  evaluation: CompositeLayoutRequest;
};

/** 在结构阶段按稳定键（冲突键退回位置键）声明容器的直接子项句柄 */
export const declareItems = (items: ReadonlyArray<{ key?: string }>, context: CompositeStructureContext) => {
  const keys = new Set<string>(),
    duplicates = new Set<string>();
  for (const { key } of items)
    if (key !== undefined) {
      if (keys.has(key)) duplicates.add(key);
      keys.add(key);
    }
  return items.map(({ key }, index) =>
    context.getOrCreateChild(key !== undefined && !duplicates.has(key) ? 'key:' + key : 'item:' + index, () =>
      selectLayoutChild(context, ['children', index, 'child']),
    ),
  );
};

/** 对直接子项执行局部布局并返回其占位边界、槽尺寸与对齐线，失败时立即提升 */
export const selectItem = (
  context: CompositeLayoutContext,
  handle: CompositeChildHandle,
  proposal: LayoutProposal,
): SelectedItem => {
  const probe = context.tryLayoutChild(handle, proposal);
  if (probe.kind === 'failed') return context.raise(probe.failure);
  const selected = probe.result;
  return {
    selected,
    allocationBounds: context.getAllocationBounds(selected),
    slotSize: context.getSlotSize(selected),
    alignmentGuides: context.getAlignmentGuides(selected),
  };
};

type PositionedItem = { result: SelectedItem; translation: { x: number; y: number } };

/** 将已定位子项列表转换为 `CompositeLayout.placements` 声明 */
export const itemPlacements = (items: ReadonlyArray<PositionedItem>): ReadonlyArray<LayoutChildPlacement> =>
  items.map(({ result, translation }) => ({
    layout: result.selected,
    environment: { transforms: [{ kind: 'translate', ...translation }] },
  }));

/** 在输出阶段按顺序调用 `placeChild` 放置全部已选子项 */
export const placeItems = (context: CompositeOutputContext, items: ReadonlyArray<PositionedItem>) =>
  items.map(({ result }) => context.placeChild(result.selected));

/** 在产物捕获或辅助线渲染时为已选子项按需补齐视觉包络 */
export const visualItems = <T extends PositionedItem>(context: CompositeOutputContext, items: ReadonlyArray<T>) =>
  items.map(item => ({
    ...item,
    result: {
      ...item.result,
      visualBounds: context.measureVisualBounds(item.result.selected) ?? { x: 0, y: 0, width: 0, height: 0 },
    },
  }));

/**
 * 统一收尾布局容器编译结果所需的输入参数
 * @template TArtifact 对应布局容器的只读领域产物类型
 */
type FinalizeLayoutResultInput<TArtifact extends LayoutArtifact> = Readonly<{
  /** 当前复合组件的编译上下文 */
  context: CompositeOutputContext;
  /** 已排布好的普通子项节点列表 */
  children: ReadonlyArray<CompositeCompileChild>;
  /** 容器自身的分配矩形 */
  allocation: BoundsRect;
  /** 容器的视觉溢出策略 */
  overflow: LayoutOverflow;
  /** 可选的容器对外对齐参考线列表 */
  alignmentGuides?: ReadonlyArray<LayoutAlignmentGuide>;
  /** 可选的已解析调试辅助线配置 */
  guides?: MergedLayoutGuides;
  /** 与辅助线或产物收集同源的布局编译产物 */
  artifact?: TArtifact;
}>;

/**
 * 根据槽位矩形的宽高构造水平与垂直双轴的精确尺寸提案
 * @param slot 提供目标宽高的槽位矩形
 * @returns 双轴均为精确尺寸模式的布局提案
 */
export const exactLayoutProposal = (slot: BoundsRect): LayoutProposal => ({
  x: { kind: LayoutAxisProposalKind.Exact, value: slot.width },
  y: { kind: LayoutAxisProposalKind.Exact, value: slot.height },
});

/**
 * 构造水平与垂直双轴一致的固有尺寸提案
 * @param mode 固有尺寸测量模式，指定请求最小尺寸或自然尺寸
 * @returns 双轴均为对应固有尺寸模式的布局提案
 */
export const intrinsicLayoutProposal = (mode: LayoutIntrinsicMode): LayoutProposal =>
  mode === LayoutIntrinsicMode.Minimum
    ? {
        x: { kind: LayoutAxisProposalKind.Intrinsic, mode: LayoutIntrinsicMode.Minimum },
        y: { kind: LayoutAxisProposalKind.Intrinsic, mode: LayoutIntrinsicMode.Minimum },
      }
    : naturalLayoutProposal;

/**
 * 为布局容器创建输出作用域，按需在常规内容下方放置调试辅助线并应用容器溢出裁剪
 * @description 当同时提供了布局编译产物与已解析的辅助线配置时，会将辅助线包裹为仅绘制、忽略指针事件的底层作用域（`zIndex: -1`），并将常规子项包裹在独立内容作用域（`zIndex: 0`）中置于其上方，两者共用同一容器裁剪
 * @param context 当前复合组件的编译上下文
 * @param children 已排布好的普通子项节点列表
 * @param allocation 容器自身的分配矩形，用于裁剪模式下确定裁剪范围
 * @param overflow 容器的视觉溢出策略
 * @param guideRender 可选的辅助线渲染输入，同时包含已解析辅助线配置与同源布局产物
 * @returns 包裹后的容器复合子节点
 */
export const createLayoutScope = (
  context: CompositeOutputContext,
  children: ReadonlyArray<CompositeCompileChild>,
  allocation: BoundsRect,
  overflow: LayoutOverflow,
  guideRender?: Readonly<{ guides: MergedLayoutGuides; artifact: LayoutArtifact }>,
): CompositeCompileChild => {
  let scopeChildren = children;
  if (guideRender !== undefined) {
    const guides = guideRender.guides.draw(guideRender.artifact, {
      color: categoricalColorAt(context.theme.colors.categorical, guideRender.guides.colorIndex),
    });
    if (!Array.isArray(guides))
      throw createContractViolationError('Layout guides must return an array of drawing elements.');
    if (guides.length)
      scopeChildren = [
        context.createScope({ paintOnly: true, pointerEvents: 'none', zIndex: -1 }, guides),
        ...(children.length ? [context.createScope({ zIndex: 0 }, children)] : []),
      ];
  }
  return context.createScope(
    overflow === LayoutOverflow.Clip
      ? { clip: { kind: 'rect', params: { x: 0, y: 0, width: allocation.width, height: allocation.height } } }
      : {},
    scopeChildren,
  );
};

/**
 * 统一收尾布局容器编译结果：装配容器作用域、按需叠加调试辅助线并仅在收集开启时附带对外产物
 * @template TArtifact 对应布局容器的只读领域产物类型
 * @param input 编译上下文、输出子项、容器分配矩形、溢出策略、可选对齐线、已解析辅助线及同源产物
 * @returns 符合 Core 协议的完整布局编译结果
 */
export const finalizeLayoutResult = <TArtifact extends LayoutArtifact>(
  input: FinalizeLayoutResultInput<TArtifact>,
): CompositeOutput<TArtifact> => {
  const scope = createLayoutScope(
    input.context,
    input.children,
    input.allocation,
    input.overflow,
    input.guides !== undefined && input.artifact !== undefined
      ? { guides: input.guides, artifact: input.artifact }
      : undefined,
  );
  return {
    children: [scope],
    ...(input.context.shouldCaptureArtifacts && input.artifact !== undefined ? { artifact: input.artifact } : {}),
  };
};
