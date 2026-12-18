import type {
  CompositeChildHandle,
  CompositeLayoutContext,
  CompositeLayoutRequest,
  CompositeLayoutResult,
  CompositeLayout,
  CompositeOutputContext,
  LayoutChildHandle,
} from '@retikz/core';

/** 单个实际子项向上传递局部占位，不隐式绘制，不透传放置权 */
export const layoutSingleChild = (
  child: CompositeChildHandle,
  request: CompositeLayoutRequest,
  context: CompositeLayoutContext,
): CompositeLayoutResult<LayoutChildHandle> => {
  if (request.kind === 'contribution') {
    const probe = context.tryMeasureChild(child, request.proposal, request.axis);
    if (probe.kind === 'failed') return context.raise(probe.failure);
    return { kind: 'contribution', contribution: probe.result };
  }
  const probe = context.tryLayoutChild(child, request.proposal);
  if (probe.kind === 'failed') return context.raise(probe.failure);
  const selected = probe.result;
  return {
    kind: 'layout',
    layout: {
      allocationBounds: context.getAllocationBounds(selected),
      alignmentGuides: context.getAlignmentGuides(selected),
      placements: [{ layout: selected }],
      outputInput: selected,
    },
  };
};

/** 在所属组件选定后原位放置唯一子项 */
export const composeSingleChild = (
  _: CompositeChildHandle,
  { outputInput }: CompositeLayout<LayoutChildHandle>,
  context: CompositeOutputContext,
) => ({ children: [context.placeChild(outputInput)] });
