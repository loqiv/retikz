import type { CompositeChildHandle, LayoutProposal, CompositeLayoutContext, LayoutChildHandle } from '@retikz/core';

/** 仅验证正式输出的测试组件没有自己的占位。 */
export const emptyFixtureLayout = () => ({
  kind: 'layout' as const,
  layout: { allocationBounds: { x: 0, y: 0, width: 0, height: 0 }, outputInput: undefined },
});

export const fixtureVisual = (ctx: CompositeLayoutContext, handle: LayoutChildHandle) => {
  const probe = ctx.tryMeasureVisualBounds(handle);
  if (probe.kind === 'failed') return ctx.raise(probe.failure);
  return probe.result ?? { x: 0, y: 0, width: 0, height: 0 };
};

export const snapshotGeometry = (ctx: CompositeLayoutContext, handle: LayoutChildHandle) => ({
  allocationBounds: ctx.getAllocationBounds(handle),
  slotSize: ctx.getSlotSize(handle),
  alignmentGuides: ctx.getAlignmentGuides(handle),
  visualBounds: fixtureVisual(ctx, handle),
});

/** 显式请求视觉结果，覆盖只有构造输出时才会触发的诊断。 */
export const tryFixtureVisual = (
  context: CompositeLayoutContext,
  child: CompositeChildHandle,
  proposal: LayoutProposal,
) => {
  const probe = context.tryLayoutChild(child, proposal);
  return probe.kind === 'failed' ? probe : context.tryMeasureVisualBounds(probe.result);
};
