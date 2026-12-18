import type {
  CompositeChildHandle,
  CompositeStructureContext,
  CompositeLayoutContext,
  CompositeOutputContext,
  CompositeLayoutRequest,
  CompositeLayoutResult,
  CompositeLayout,
  CompositeOutput,
  CompositeSlotTransfer,
  LayoutAlignmentGuide,
  LayoutChildHandle,
  LayoutProposal,
} from '@retikz/core';
import { LayoutAxisProposalKind, naturalLayoutProposal } from '@retikz/core';
import type { IRFlexLayoutItem, InputLayoutItem } from '@retikz/layout';
import {
  calculateFlexLayout,
  LayoutAlignment,
  LayoutAxisSizeKind,
  TrackLayoutTrackScope,
  contentRectOf,
  createTrackLayout,
  exactLayoutProposal,
  intrinsicLayoutProposal,
} from '@retikz/layout';
import type { BoundsRect } from '@retikz/math';
import { mergeBoundsRects } from '@retikz/math';

import { LegendContentKind } from './constants';
import { createLegendRampStructure, translateLegendRampStructure } from './layout';
import {
  alignedContentX,
  authoredScopePropsOf,
  paddingAxisSize,
  calculateLegendAxisSize,
  rootProfile,
} from './placement';
import type { CanonicalLegend, CanonicalLegendRampContent } from './resolve';
import { resolveLegend } from './resolve';
import type { IRLegend, LegendArtifact, LegendPlacedChildArtifact } from './schema';

type Placed = { selected: LayoutChildHandle; slotBounds: BoundsRect; translation: { x: number; y: number } };

type Tick = {
  key: string;
  sourceIndex: number;
  anchor: Extract<LegendArtifact, { kind: 'ramp' }>['ticks'][number]['anchor'];
  label: Placed | null;
};

/** Legend `layout` 选中后传给 `compose` 的布局求解结果 */
export type LegendLayoutOutput = {
  container: { allocationBounds: BoundsRect; contentBounds: BoundsRect };
  title: Placed | null;
  body: ReadonlyArray<Placed>;
  ticks?: Array<Tick>;
};

/** Legend `prepare` 阶段产出的容器结构与直接子项句柄 */
export type LegendStructure =
  | {
      node: CanonicalLegend;
      title: CompositeChildHandle | undefined;
      sample: CompositeChildHandle;
      labels: Array<CompositeChildHandle | undefined>;
      ramp: CanonicalLegendRampContent;
      track?: undefined;
    }
  | {
      node: CanonicalLegend;
      title: CompositeChildHandle | undefined;
      track: CompositeChildHandle | undefined;
      ramp?: undefined;
    };

type SelectedLegendChild = {
  selected: LayoutChildHandle;
  allocationBounds: Readonly<BoundsRect>;
  slotSize: Readonly<{ width: number; height: number }>;
  alignmentGuides: ReadonlyArray<LayoutAlignmentGuide> | undefined;
};

/** 规范化图例配置并准备标题、色带或条目轨道的子项结构句柄 */
export const prepareLegend = (source: IRLegend, base: CompositeStructureContext): LegendStructure => {
  const node = resolveLegend(source);
  const context = base.withScope(node);
  const title =
    node.title === undefined
      ? undefined
      : context.getOrCreateChild('title', () => context.selectSourceChild(['title']));
  if (node.content.kind === LegendContentKind.Ramp) {
    const sample = context.getOrCreateChild('sample', () => context.selectSourceChild(['content', 'sample']));
    const labels = node.content.ticks.map((tick, index) =>
      tick.label === undefined
        ? undefined
        : context.getOrCreateChild('label:' + tick.key, () =>
            context.selectSourceChild(['content', 'ticks', index, 'label']),
          ),
    );
    return { node, title, sample, labels, ramp: node.content };
  }
  const content = node.content;
  let track: CompositeChildHandle | undefined;
  if (content.items.length > 0) {
    const transfers: Array<CompositeSlotTransfer> = [];
    const body = createTrackLayout({
      direction: content.direction,
      wrap: content.wrap,
      trackScope: TrackLayoutTrackScope.PerLine,
      tracks: [
        { size: { kind: 'content', mode: 'natural' }, justify: LayoutAlignment.Stretch },
        { size: { kind: 'content', mode: 'natural' }, justify: LayoutAlignment.Start },
      ],
      gap: content.gap,
      slotGap: content.sampleGap,
      alignItems: content.sampleAlign,
      children: content.items.map(({ key, sample, label }, index) => {
        const slots = [sample];
        transfers.push({ from: ['content', 'items', index, 'sample'], to: ['children', index, 'slots', 0] });
        if (label !== undefined) {
          slots.push(label);
          transfers.push({ from: ['content', 'items', index, 'label'], to: ['children', index, 'slots', 1] });
        }
        return { kind: 'track', key, slots };
      }),
    });

    track = context.getOrCreateChild('body', () => context.transferChild(body, transfers));
  }
  return { node, title, track };
};

const select = (
  context: CompositeLayoutContext,
  child: CompositeChildHandle,
  proposal: LayoutProposal,
): SelectedLegendChild => {
  const probe = context.tryLayoutChild(child, proposal);
  if (probe.kind === 'failed') return context.raise(probe.failure);
  const selected = probe.result;
  return {
    selected,
    allocationBounds: context.getAllocationBounds(selected),
    slotSize: context.getSlotSize(selected),
    alignmentGuides: context.getAlignmentGuides(selected),
  };
};

const position = (result: SelectedLegendChild, slotBounds: BoundsRect): Placed => ({
  selected: result.selected,
  slotBounds,
  translation: { x: slotBounds.x - result.allocationBounds.x, y: slotBounds.y - result.allocationBounds.y },
});

const finish = (outputInput: LegendLayoutOutput): CompositeLayoutResult<LegendLayoutOutput> => {
  const { title, body, container } = outputInput;
  const placed = title ? [title, ...body] : body;
  return {
    kind: 'layout',
    layout: {
      allocationBounds: container.allocationBounds,
      placements: placed.map(({ selected, translation }) => ({
        layout: selected,
        environment: { transforms: [{ kind: 'translate', ...translation }] },
      })),
      outputInput,
    },
  };
};

/** 计算图例容器在条目或色带模式下的尺寸贡献与子项布局 */
export const layoutLegend = (
  input: LegendStructure,
  request: CompositeLayoutRequest,
  base: CompositeLayoutContext,
): CompositeLayoutResult<LegendLayoutOutput> => {
  const { node, title: titleHandle } = input;
  const context = base.withScope(node);
  if (!input.ramp) {
    const items: Array<InputLayoutItem<IRFlexLayoutItem, LayoutChildHandle>> = [];
    const append = (child: CompositeChildHandle, key: string) =>
      items.push({
        kind: 'flex',
        key,
        ...(key === 'title' ? { shrink: 0 } : {}),
        measure: (proposal, axis) => {
          const result = context.tryMeasureChild(child, proposal, axis);
          return result.kind === 'failed' ? context.raise(result.failure) : result.result;
        },
        layout: proposal => select(context, child, proposal),
      });
    if (titleHandle) append(titleHandle, 'title');
    if (input.track) append(input.track, 'body');
    const group = {
      groupKey: 'legend',
      inputs: [],
      getOrCreateLayoutFact: context.getOrCreateLayoutFact,
    };
    const box = {
      direction: 'column' as const,
      alignItems: node.contentAlign,
      size: node.size,
      padding: node.padding,
      overflow: node.overflow,
      gap: node.titleGap,
    };
    if (request.kind === 'contribution')
      return { kind: 'contribution', contribution: calculateFlexLayout(group, box, items, request) };
    const solved = calculateFlexLayout(group, box, items, request);
    const { allocationBounds, contentBounds } = solved;
    return finish({
      container: { allocationBounds, contentBounds },
      title: titleHandle ? solved.items[0] : null,
      body: titleHandle ? solved.items.slice(1) : solved.items,
    });
  }
  const { ramp, sample: sampleHandle, labels } = input;
  const natural = (child: CompositeChildHandle) => {
    const probe = context.tryMeasureChild(child, naturalLayoutProposal, 'both');
    if (probe.kind === 'failed') return context.raise(probe.failure);
    return { width: probe.result.width, height: probe.result.height };
  };
  const width = (child: CompositeChildHandle, mode: 'natural' | 'minimum') => {
    const probe = context.tryMeasureChild(child, intrinsicLayoutProposal(mode), 'x');
    return probe.kind === 'failed' ? context.raise(probe.failure) : probe.result.width;
  };
  const needsTitleWidth =
    titleHandle !== undefined &&
    node.size.x.kind !== LayoutAxisSizeKind.Fixed &&
    request.proposal.x.kind !== LayoutAxisProposalKind.Exact;

  const sampleNatural = natural(sampleHandle);
  const measuredTicks = ramp.ticks.map((tick, sourceIndex) => {
    const labelHandle = labels[sourceIndex];
    return {
      key: tick.key,
      sourceIndex,
      offset: tick.offset,
      ...(labelHandle === undefined ? {} : { labelHandle, label: natural(labelHandle) }),
    };
  });

  const localStructure = createLegendRampStructure(ramp, sampleNatural, measuredTicks);
  const padding = node.padding;
  const paddingX = paddingAxisSize(padding, 'x');
  const paddingY = paddingAxisSize(padding, 'y');

  const titleX = needsTitleWidth
    ? { minimum: width(titleHandle, 'minimum'), natural: width(titleHandle, 'natural') }
    : { minimum: 0, natural: 0 };
  const bodyX = { minimum: localStructure.bounds.width, natural: localStructure.bounds.width };
  const allocationWidth = calculateLegendAxisSize(node, request, 'x', rootProfile(titleX, bodyX, paddingX, 0, false));
  if (request.kind === 'contribution' && request.axis === 'x') {
    return { kind: 'contribution', contribution: { axis: 'x', width: allocationWidth } };
  }
  const contentWidth = Math.max(0, allocationWidth - paddingX);
  const titleResult = titleHandle
    ? select(context, titleHandle, { x: { kind: 'range', min: 0, max: contentWidth }, y: naturalLayoutProposal.y })
    : undefined;
  const titleHeight = titleResult?.slotSize.height ?? 0;
  const appliedTitleGap = titleResult === undefined ? 0 : node.titleGap;
  const bodyY = { minimum: localStructure.bounds.height, natural: localStructure.bounds.height };
  const allocationHeight = calculateLegendAxisSize(
    node,
    request,
    'y',
    rootProfile({ minimum: titleHeight, natural: titleHeight }, bodyY, paddingY, appliedTitleGap, true),
  );
  if (request.kind === 'contribution') {
    return {
      kind: 'contribution',
      contribution:
        request.axis === 'y'
          ? { axis: 'y', height: allocationHeight }
          : { axis: 'both', width: allocationWidth, height: allocationHeight },
    };
  }

  const allocation = Object.freeze({ x: 0, y: 0, width: allocationWidth, height: allocationHeight });
  const contentBounds = contentRectOf(allocation, padding);
  const structure = translateLegendRampStructure(localStructure, {
    x: alignedContentX(contentBounds, localStructure.bounds.width, node.contentAlign),
    y: contentBounds.y + titleHeight + appliedTitleGap,
  });
  const title = titleResult
    ? position(titleResult, {
        ...titleResult.slotSize,
        x: alignedContentX(contentBounds, titleResult.slotSize.width, node.contentAlign),
        y: contentBounds.y,
      })
    : null;
  const place = (handle: CompositeChildHandle, slot: BoundsRect) =>
    position(select(context, handle, exactLayoutProposal(slot)), slot);
  const body = [place(sampleHandle, structure.sampleSlot)];
  const ticks = structure.ticks.map(({ sourceIndex, key, anchor, labelSlot }) => {
    const handle = labels[sourceIndex];
    const label = labelSlot && handle ? place(handle, labelSlot) : null;
    if (label) body.push(label);
    return { sourceIndex, key, anchor, label };
  });
  return finish({ container: { allocationBounds: allocation, contentBounds }, title, body, ticks });
};

/** 按图例选定布局输出最终作用域树及可选几何产物 */
export const composeLegend = (
  { node }: LegendStructure,
  { outputInput }: CompositeLayout<LegendLayoutOutput>,
  context: CompositeOutputContext,
): CompositeOutput<LegendArtifact> => {
  const { container, title, body, ticks } = outputInput;
  const { width, height } = container.allocationBounds;
  const overflow =
    node.overflow === 'clip' ? { clip: { kind: 'rect' as const, params: { x: 0, y: 0, width, height } } } : {};
  const placed = title ? [title, ...body] : body;
  const children = [
    context.createScope(authoredScopePropsOf(node), [
      context.createScope(
        overflow,
        placed.map(item => context.placeChild(item.selected)),
      ),
    ]),
  ];
  if (!context.shouldCaptureArtifacts) return { children };
  const artifactOf = ({ selected, translation, slotBounds }: Placed): LegendPlacedChildArtifact => {
    const move = (rect: BoundsRect) => ({ ...rect, x: rect.x + translation.x, y: rect.y + translation.y });
    return {
      translation,
      slotBounds,
      allocationBounds: move(context.getAllocationBounds(selected)),
      visualBounds: move(context.measureVisualBounds(selected) ?? { x: 0, y: 0, width: 0, height: 0 }),
    };
  };
  const heading = title ? artifactOf(title) : null;
  if (node.content.kind === LegendContentKind.Items)
    return {
      children,
      artifact: {
        kind: LegendContentKind.Items,
        container,
        title: heading,
        bodyBounds: body.length ? artifactOf(body[0]).allocationBounds : null,
        items: node.content.items.map(({ key }, sourceIndex) => ({ key, sourceIndex })),
      },
    };
  const sample = artifactOf(body[0]);
  return {
    children,
    artifact: {
      kind: LegendContentKind.Ramp,
      container,
      title: heading,
      sample,
      bodyBounds: mergeBoundsRects(...body.map(item => artifactOf(item).allocationBounds)) ?? sample.allocationBounds,
      ticks: ticks!.map(({ key, anchor, sourceIndex, label }) => ({
        key,
        sourceIndex,
        anchor,
        label: label ? artifactOf(label) : null,
      })),
    },
  };
};
