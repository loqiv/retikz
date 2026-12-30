import type {
  CompositeChildHandle,
  CompositeDefinition,
  CompositeLayoutResult,
  CompositeSlotTransfer,
  IRChild,
  IRNode,
  LayoutChildHandle,
} from '@retikz/core';
import type { IRFlexLayoutItem, InputLayoutItem } from '@retikz/layout';
import { calculateFlexLayout, LayoutAlignment, TrackLayoutTrackScope, createTrackLayout } from '@retikz/layout';
import type { BoundsRect } from '@retikz/math';

import { LegendContentKind } from './constants';
import { layoutLegendRamp } from './ramp';
import type { CanonicalLegend, CanonicalLegendRampContent } from './resolve';
import { resolveLegend } from './resolve';
import type { IRLegend } from './schema';

type Placed = { selected: LayoutChildHandle; translation: { x: number; y: number } };

/** Legend `layout` 选中后传给 `compose` 的布局求解结果 */
export type LegendLayoutOutput = {
  allocationBounds: BoundsRect;
  placed: ReadonlyArray<Placed>;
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

type LegendComposite = CompositeDefinition<IRLegend, LegendStructure, LegendLayoutOutput, string, string>;

/** 将图例纯文本简写展开为无边框、零边距的 Core 文本节点，字体与颜色继续继承图例根级默认值 */
const createLegendTextNode = (text: string): IRNode => ({
  type: 'node',
  position: [0, 0],
  text,
  style: { fill: 'none', stroke: 'none' },
  layout: { padding: 0, margin: 0 },
});

const finish = (
  allocationBounds: BoundsRect,
  placed: ReadonlyArray<Placed>,
): CompositeLayoutResult<LegendLayoutOutput> => ({
  kind: 'layout',
  layout: {
    allocationBounds,
    placements: placed.map(({ selected, translation }) => ({
      layout: selected,
      environment: { transforms: [{ kind: 'translate', ...translation }] },
    })),
    outputInput: { allocationBounds, placed },
  },
});

/** 规范化图例配置并准备标题、色带或条目轨道的子项结构句柄 */
export const prepareLegend: LegendComposite['prepare'] = (source, base) => {
  const node = resolveLegend(source, base.theme.tokens.spacing);
  const context = base.withScope(node);
  const title =
    node.title === undefined
      ? undefined
      : context.getOrCreateChild('title', () =>
          typeof node.title === 'string' ? createLegendTextNode(node.title) : context.selectSourceChild(['title']),
        );

  if (node.content.kind === LegendContentKind.Ramp) {
    const sample = context.getOrCreateChild('sample', () => context.selectSourceChild(['content', 'sample']));
    const labels = node.content.ticks.map((tick, index) =>
      tick.label === undefined
        ? undefined
        : context.getOrCreateChild('label:' + tick.key, () =>
            typeof tick.label === 'string'
              ? createLegendTextNode(tick.label)
              : context.selectSourceChild(['content', 'ticks', index, 'label']),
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
        const slots: Array<IRChild> = [sample];
        transfers.push({ from: ['content', 'items', index, 'sample'], to: ['children', index, 'slots', 0] });
        if (label !== undefined) {
          if (typeof label === 'string') {
            slots.push(createLegendTextNode(label));
          } else {
            slots.push(label);
            transfers.push({ from: ['content', 'items', index, 'label'], to: ['children', index, 'slots', 1] });
          }
        }
        return { kind: 'track', key, slots };
      }),
    });

    track = context.getOrCreateChild('body', () => context.transferChild(body, transfers));
  }

  return { node, title, track };
};

/** 计算图例容器在条目或色带模式下的尺寸贡献与子项布局 */
export const layoutLegend: LegendComposite['layout'] = (input, request, base) => {
  const { node, title: titleHandle } = input;
  const context = base.withScope(node);

  if (input.ramp) {
    const solved = layoutLegendRamp(input, request, context);
    return solved.kind === 'contribution' ? solved : finish(solved.allocationBounds, solved.placed);
  }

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
      layout: proposal => {
        const probe = context.tryLayoutChild(child, proposal);
        if (probe.kind === 'failed') return context.raise(probe.failure);
        const selected = probe.result;
        return {
          selected,
          allocationBounds: context.getAllocationBounds(selected),
          slotSize: context.getSlotSize(selected),
          alignmentGuides: context.getAlignmentGuides(selected),
        };
      },
    });
  if (titleHandle) append(titleHandle, 'title');
  if (input.track) append(input.track, 'body');

  const group = { groupKey: 'legend', inputs: [], getOrCreateLayoutFact: context.getOrCreateLayoutFact };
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
  return finish(solved.allocationBounds, solved.items);
};

/** 按图例选定布局输出最终作用域树 */
export const composeLegend: LegendComposite['compose'] = ({ node }, { outputInput }, context) => {
  const {
    namespace: _namespace,
    type: _type,
    title: _title,
    titleGap: _titleGap,
    contentAlign: _contentAlign,
    size: _size,
    padding: _padding,
    overflow: _overflow,
    content: _content,
    ...scopeProps
  } = node;
  void _namespace;
  void _type;
  void _title;
  void _titleGap;
  void _contentAlign;
  void _size;
  void _padding;
  void _overflow;
  void _content;

  const { allocationBounds, placed } = outputInput;
  const { width, height } = allocationBounds;
  const clipProps =
    node.overflow === 'clip' ? { clip: { kind: 'rect' as const, params: { x: 0, y: 0, width, height } } } : {};

  return {
    children: [
      context.createScope(scopeProps, [
        context.createScope(
          clipProps,
          placed.map(item => context.placeChild(item.selected)),
        ),
      ]),
    ],
  };
};
