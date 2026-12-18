import type { CompositeLayout, CompositeLayoutResult, LayoutChildHandle } from '@retikz/core';
import type {
  CompileWarning,
  GroupPrimitive,
  IRChild,
  IRScene,
  LayoutProposal,
  ScenePrimitive,
  TranslateTransform,
} from '@retikz/core';
import {
  BuiltinCompileWarningCode,
  ChildSchema,
  CompositeBaseSchema,
  defineComposite,
  LayoutAxisProposalKind,
} from '@retikz/core';
import { trackLayoutDefinition, LayoutAlignment, TrackLayoutArtifactSchema } from '@retikz/layout';
import { SceneReconciler } from '@retikz/reconciler';
import { describe, expect, it } from 'vitest';
import { boolean, literal, number, strictObject, string } from 'zod';

import type { LegendCompileArtifact } from '../../src/presentation/legend/composite';
import { createLegend, legendDefinition } from '../../src/presentation/legend/composite';
import type { InputLegendConfig } from '../../src/presentation/legend/composite';
import {
  LegendContentKind,
  LegendDirection,
  LegendSampleAlignment,
  LegendWrap,
} from '../../src/presentation/legend/constants';
import type { LegendItemsArtifact } from '../../src/presentation/legend/schema';
import { fullScopeProps } from '../composites/presentation/scope-props';
import { compileTestResult, compileTestResultWithArtifacts } from '../helpers/compilation';

const LeafSchema = CompositeBaseSchema.extend({
  namespace: literal('legend-test'),
  type: literal('leaf'),
  id: string(),
  width: number().nonnegative(),
  height: number().nonnegative(),
  minimumWidth: number().nonnegative().optional(),
  minimumHeight: number().nonnegative().optional(),
  originX: number().default(0),
  originY: number().default(0),
  exactAllocationWidth: number().nonnegative().optional(),
  exactAllocationHeight: number().nonnegative().optional(),
  failOnExact: boolean().default(false),
});

type ProbeLog = Readonly<{ id: string; proposal: LayoutProposal }>;

const createLeafDefinition = (logs: Array<ProbeLog>) =>
  defineComposite({
    namespace: 'legend-test',
    type: 'leaf',
    schema: LeafSchema,
    prepare: node => node,
    layout: (node, context) => {
      logs.push({ id: node.id, proposal: context.proposal });
      if (
        node.failOnExact &&
        (context.proposal.x.kind === LayoutAxisProposalKind.Exact ||
          context.proposal.y.kind === LayoutAxisProposalKind.Exact)
      ) {
        throw new Error(`Leaf '${node.id}' rejected an exact proposal`);
      }

      const width =
        context.proposal.x.kind === LayoutAxisProposalKind.Intrinsic && context.proposal.x.mode === 'minimum'
          ? (node.minimumWidth ?? node.width)
          : context.proposal.x.kind === LayoutAxisProposalKind.Exact && node.exactAllocationWidth !== undefined
            ? node.exactAllocationWidth
            : node.width;
      const height =
        context.proposal.y.kind === LayoutAxisProposalKind.Intrinsic && context.proposal.y.mode === 'minimum'
          ? (node.minimumHeight ?? node.height)
          : context.proposal.y.kind === LayoutAxisProposalKind.Exact && node.exactAllocationHeight !== undefined
            ? node.exactAllocationHeight
            : node.height;

      const geometry = { allocationBounds: { x: node.originX, y: node.originY, width, height } };
      if (context.kind === 'contribution') {
        const { axis } = context;
        const size = geometry.allocationBounds;
        return {
          kind: 'contribution',
          contribution:
            axis === 'x'
              ? { axis, width: size.width }
              : axis === 'y'
                ? { axis, height: size.height }
                : { axis, width: size.width, height: size.height },
        };
      }
      return { kind: 'layout', layout: { ...geometry, outputInput: undefined } };
    },
    compose: (node, _, context) => ({ children: [context.createScope({ id: node.id }, [])] }),
  });

const leaf = (
  id: string,
  width: number,
  height: number,
  options: Partial<{
    minimumWidth: number;
    minimumHeight: number;
    originX: number;
    originY: number;
    exactAllocationWidth: number;
    exactAllocationHeight: number;
    failOnExact: boolean;
  }> = {},
): IRChild => ({ namespace: 'legend-test', type: 'leaf', id, width, height, ...options });

const naturalProposal = (): LayoutProposal => ({
  x: { kind: LayoutAxisProposalKind.Intrinsic, mode: 'natural' },
  y: { kind: LayoutAxisProposalKind.Intrinsic, mode: 'natural' },
});

const minimumProposal = (): LayoutProposal => ({
  x: { kind: LayoutAxisProposalKind.Intrinsic, mode: 'minimum' },
  y: { kind: LayoutAxisProposalKind.Intrinsic, mode: 'minimum' },
});

const exactProposal = (width: number, height: number): LayoutProposal => ({
  x: { kind: LayoutAxisProposalKind.Exact, value: width },
  y: { kind: LayoutAxisProposalKind.Exact, value: height },
});

const rangeProposal = (maxWidth?: number, maxHeight?: number): LayoutProposal => ({
  x: { kind: LayoutAxisProposalKind.Range, min: 0, ...(maxWidth === undefined ? {} : { max: maxWidth }) },
  y: { kind: LayoutAxisProposalKind.Range, min: 0, ...(maxHeight === undefined ? {} : { max: maxHeight }) },
});

const compileLegend = (child: IRChild, proposal: LayoutProposal = naturalProposal()) => {
  const logs: Array<ProbeLog> = [];
  let observed:
    | (Pick<CompositeLayout<undefined>, 'allocationBounds' | 'alignmentGuides'> & {
        slotSize: { width: number; height: number };
      })
    | undefined;
  const harness = defineComposite({
    namespace: 'legend-test',
    type: 'harness',
    schema: CompositeBaseSchema.extend({
      namespace: literal('legend-test'),
      type: literal('harness'),
      child: ChildSchema,
    }),
    prepare: (_, ctx) => ctx.getOrCreateChild('subject', () => ctx.selectSourceChild(['child'])),
    layout: (handle, _, ctx): CompositeLayoutResult<LayoutChildHandle> => {
      const probe = ctx.tryLayoutChild(handle, proposal);
      if (probe.kind === 'failed') return ctx.raise(probe.failure);
      const selected = probe.result;
      const allocationBounds = ctx.getAllocationBounds(selected);
      observed = {
        allocationBounds,
        slotSize: ctx.getSlotSize(selected),
        alignmentGuides: ctx.getAlignmentGuides(selected),
      };
      return {
        kind: 'layout',
        layout: { allocationBounds, placements: [{ layout: selected }], outputInput: selected },
      };
    },
    compose: (_, { outputInput }: CompositeLayout<LayoutChildHandle>, ctx) => ({
      children: [ctx.placeChild(outputInput)],
    }),
  });
  const output = compileTestResultWithArtifacts(
    {
      version: 1,
      type: 'scene',
      children: [{ namespace: 'legend-test', type: 'harness', child }],
    },
    { composites: [trackLayoutDefinition, legendDefinition, createLeafDefinition(logs), harness], padding: 0 },
  );
  if (observed === undefined) throw new Error('Expected Legend probe to resolve');

  return { logs, observed, output };
};

const legendArtifactOf = (output: ReturnType<typeof compileTestResultWithArtifacts>): LegendItemsArtifact => {
  const artifact = output.artifacts.find(value => value.type === 'legend');
  if (artifact === undefined) throw new Error('Expected Legend compile artifact');

  const value = (artifact as LegendCompileArtifact).value;
  if (value.kind !== LegendContentKind.Items) throw new Error('Expected Legend items artifact');

  return value;
};

const trackItemsOf = (output: ReturnType<typeof compileTestResultWithArtifacts>) => {
  const tracks = output.artifacts.filter(value => value.namespace === 'layout' && value.type === 'track');
  expect(tracks).toHaveLength(1);
  return TrackLayoutArtifactSchema.parse(tracks[0].value).items;
};

const translationOf = (primitives: ReadonlyArray<ScenePrimitive>, id: string): Readonly<{ x: number; y: number }> => {
  const visit = (
    children: ReadonlyArray<ScenePrimitive>,
    x: number,
    y: number,
  ): Readonly<{ x: number; y: number }> | undefined => {
    for (const primitive of children) {
      if (primitive.type !== 'group') continue;

      const translations = (primitive.transforms ?? []).filter(
        (transform): transform is TranslateTransform => transform.kind === 'translate',
      );
      const nextX = x + translations.reduce((sum, transform) => sum + transform.x, 0);
      const nextY = y + translations.reduce((sum, transform) => sum + transform.y, 0);
      if (primitive.id === id) return { x: nextX, y: nextY };

      const nested = visit(primitive.children, nextX, nextY);
      if (nested !== undefined) return nested;
    }

    return undefined;
  };

  const result = visit(primitives, 0, 0);
  if (result === undefined) throw new Error(`Expected Scene group '${id}'`);

  return result;
};

/** Scene primitive tree 中的 Path primitive */
type ScenePathPrimitive = Extract<ScenePrimitive, { type: 'path' }>;

/** 收集 Scene primitive tree 中的全部 Path */
const pathsOf = (primitives: ReadonlyArray<ScenePrimitive>): Array<ScenePathPrimitive> =>
  primitives.flatMap(primitive =>
    primitive.type === 'path' ? [primitive] : primitive.type === 'group' ? pathsOf(primitive.children) : [],
  );

const groupsOf = (primitives: ReadonlyArray<ScenePrimitive>): Array<GroupPrimitive> =>
  primitives.flatMap(primitive => (primitive.type === 'group' ? [primitive, ...groupsOf(primitive.children)] : []));

describe('Legend 项目编译契约', () => {
  it('将编写的 Scope props 保留在一个根上，并将分配裁剪保留在匿名嵌套的 Scope 上', () => {
    const { output } = compileLegend(
      createLegend({
        ...fullScopeProps,
        id: 'legend-root',
        overflow: 'clip',
        size: { x: { kind: 'fixed', value: 100 }, y: { kind: 'fixed', value: 40 } },
        content: {
          kind: LegendContentKind.Items,
          items: [{ key: 'active', sample: leaf('sample', 80, 12), label: leaf('label', 20, 8) }],
        },
      }),
    );
    const root = groupsOf(output.scene.primitives).find(group => group.id === 'legend-root');

    expect(root).toBeDefined();

    if (root === undefined) throw new Error('Expected authored Legend root Scope');

    expect(root).toMatchObject({
      id: 'legend-root',
      meta: { source: 'scope-props-test' },
    });
    expect(root.transforms).toEqual(expect.arrayContaining([{ kind: 'translate', x: 4, y: 5 }]));
    expect(root.clipRef).toBeDefined();

    const allocation = root.children.find(child => child.type === 'group' && child.id === undefined);

    expect(allocation).toMatchObject({ type: 'group', clipRef: expect.any(String) });
    expect(allocation).not.toHaveProperty('meta');
    expect(allocation).not.toHaveProperty('zIndex');
    expect(groupsOf(output.scene.primitives).filter(group => group.clipRef !== undefined)).toHaveLength(2);
  });

  it('保留空的编写的 Legend 根而不创建占位符子项', () => {
    const { output } = compileLegend(
      createLegend({
        id: 'empty-legend',
        content: { kind: LegendContentKind.Items, items: [] },
      }),
    );
    const root = groupsOf(output.scene.primitives).find(group => group.id === 'empty-legend');

    expect(root).toBeDefined();
    expect(root?.children).not.toContainEqual(expect.objectContaining({ type: 'node', text: '' }));
  });

  it('订购完整的 Legend 组时，使用编写的根 zIndex', () => {
    const output = compileTestResult(
      {
        type: 'scene',
        version: 1,
        children: [
          createLegend({
            id: 'legend-order',
            zIndex: 2,
            content: {
              kind: LegendContentKind.Items,
              items: [{ key: 'item', sample: { type: 'node', position: [0, 0], text: 'item' } }],
            },
          }),
          { type: 'node', id: 'above-legend', position: [20, 0], text: 'above', zIndex: 5 },
        ],
      },
      { composites: [trackLayoutDefinition, legendDefinition], padding: 0 },
    );
    const groups = groupsOf(output.scene.primitives);
    const legendIndex = groups.findIndex(group => group.id === 'legend-order');
    const aboveIndex = groups.findIndex(group => group.id === 'above-legend');

    expect(legendIndex).toBeGreaterThanOrEqual(0);
    expect(aboveIndex).toBeGreaterThan(legendIndex);
  });

  it.each([
    [LayoutAlignment.Start, 0, 0],
    [LayoutAlignment.Center, 40, 30],
    [LayoutAlignment.End, 80, 60],
  ] as const)('contentAlign=%s 时标题和项目独立对齐，包括仅标题和仅项目', (contentAlign, titleX, bodyX) => {
    const both = legendArtifactOf(
      compileLegend(
        createLegend({
          title: leaf('title', 20, 10),
          contentAlign,
          size: { x: { kind: 'fixed', value: 100 } },
          content: {
            kind: LegendContentKind.Items,
            items: [{ key: 'item', sample: leaf('sample', 40, 10) }],
          },
        }),
      ).output,
    );
    const titleOnly = legendArtifactOf(
      compileLegend(
        createLegend({
          title: leaf('title-only', 20, 10),
          contentAlign,
          size: { x: { kind: 'fixed', value: 100 } },
          content: { kind: LegendContentKind.Items, items: [] },
        }),
      ).output,
    );
    const itemsOnly = legendArtifactOf(
      compileLegend(
        createLegend({
          contentAlign,
          size: { x: { kind: 'fixed', value: 100 } },
          content: {
            kind: LegendContentKind.Items,
            direction: LegendDirection.Horizontal,
            sampleGap: 5,
            items: [{ key: 'item', sample: leaf('sample-only', 10, 10), label: leaf('label-only', 20, 10) }],
          },
        }),
      ).output,
    );

    expect(both.title?.slotBounds.x).toBe(titleX);
    expect(both.bodyBounds?.x).toBe(bodyX);
    expect(titleOnly.title?.slotBounds.x).toBe(titleX);
    expect(itemsOnly.bodyBounds?.x).toBe(
      contentAlign === LayoutAlignment.Start ? 0 : contentAlign === LayoutAlignment.Center ? 32.5 : 65,
    );
    expect(itemsOnly.bodyBounds?.width).toBe(35);
  });

  it.each([LayoutAlignment.Start, LayoutAlignment.Center, LayoutAlignment.End])(
    'contentAlign=%s 时正文受限，过宽样本保留实际分配',
    contentAlign => {
      for (const overflow of ['clip', 'visible'] as const) {
        const { output } = compileLegend(
          createLegend({
            contentAlign,
            size: { x: { kind: 'fixed', value: 100 } },
            overflow,
            content: { kind: LegendContentKind.Items, items: [{ key: 'wide', sample: leaf('wide', 120, 10) }] },
          }),
        );
        expect(legendArtifactOf(output).bodyBounds).toMatchObject({ x: 0, width: 100 });
        expect(trackItemsOf(output)[0].slots[0]?.allocationBounds.width).toBe(120);
      }
    },
  );

  it('使用共享示例列和编写的绘制顺序布置默认垂直表单', () => {
    const { logs, observed, output } = compileLegend(
      createLegend({
        title: leaf('title', 40, 4),
        titleGap: 2,
        content: {
          kind: LegendContentKind.Items,
          gap: { row: 5, column: 8 },
          sampleGap: 3,
          items: [
            { key: 'a', sample: leaf('sample-a', 10, 10), label: leaf('label-a', 20, 8) },
            { key: 'b', sample: leaf('sample-b', 30, 6), label: leaf('label-b', 10, 12) },
          ],
        },
      }),
    );
    const artifact = legendArtifactOf(output);

    expect(observed.allocationBounds).toEqual({ x: 0, y: 0, width: 53, height: 33 });
    expect(artifact.kind).toBe('items');
    expect(artifact.items.map(item => item.key)).toEqual(['a', 'b']);
    expect(artifact.items.map(item => item.sourceIndex)).toEqual([0, 1]);
    expect(trackItemsOf(output)[0].slots[0]?.slotBounds).toEqual({ x: 0, y: 0, width: 30, height: 10 });
    expect(trackItemsOf(output)[0].slots[1]?.slotBounds).toEqual({ x: 33, y: 1, width: 20, height: 8 });
    expect(trackItemsOf(output)[1].slots[0]?.slotBounds).toEqual({ x: 0, y: 18, width: 30, height: 6 });
    expect(trackItemsOf(output)[1].slots[1]?.slotBounds).toEqual({ x: 33, y: 15, width: 10, height: 12 });
    expect(translationOf(output.scene.primitives, 'title')).toEqual({ x: 0, y: 0 });
    expect(translationOf(output.scene.primitives, 'sample-a')).toEqual({ x: 0, y: 6 });
    expect(translationOf(output.scene.primitives, 'label-a')).toEqual({ x: 33, y: 7 });
    expect(logs.some(log => log.id === 'label-a' && log.proposal.x.kind === LayoutAxisProposalKind.Range)).toBe(true);
  });

  it('更新一项宽度后，其余项不复用旧的共享样本列', () => {
    const legend = (width: number) =>
      createLegend({
        content: {
          kind: LegendContentKind.Items,
          items: [
            { key: 'a', sample: leaf('sample-a', 10, 10), label: leaf('label-a', 20, 8) },
            { key: 'b', sample: leaf('sample-b', width, 6), label: leaf('label-b', 10, 12) },
          ],
        },
      });
    const source = (width: number): IRScene => ({
      type: 'scene',
      version: 1,
      children: [{ type: 'scope', children: [legend(width)] }],
    });
    const options = { composites: [trackLayoutDefinition, legendDefinition, createLeafDefinition([])], padding: 0 };
    const session = new SceneReconciler(options, { mode: 'incremental', shouldCaptureArtifacts: true });
    try {
      const before = session.mount(source(30)).compilation.result;
      const after = session.update({
        patched: [
          { kind: 'update', target: { kind: 'child', scopeId: session.getScopeId([0]), index: 0 }, input: legend(55) },
        ],
      }).compilation.result;
      const cold = compileTestResultWithArtifacts(source(55), options);

      expect(translationOf(after.scene.primitives, 'label-a').x).toBe(
        translationOf(before.scene.primitives, 'label-a').x + 25,
      );
      expect(after.scene).toEqual(cold.scene);
      expect(after.artifacts?.map(artifact => artifact.value)).toEqual(cold.artifacts.map(artifact => artifact.value));
    } finally {
      session.dispose();
    }
  });

  it.each([
    [LegendSampleAlignment.Start, 0],
    [LegendSampleAlignment.Center, 5],
    [LegendSampleAlignment.End, 10],
  ] as const)('将 sampleAlign=%s 保留在水平内容的物理 y 轴上', (sampleAlign, labelY) => {
    const { output } = compileLegend(
      createLegend({
        content: {
          kind: LegendContentKind.Items,
          direction: LegendDirection.Horizontal,
          sampleAlign,
          sampleGap: 2,
          items: [{ key: 'a', sample: leaf('sample', 10, 20), label: leaf('label', 5, 10) }],
        },
      }),
    );
    expect(trackItemsOf(output)[0].slots[0]?.slotBounds.y).toBe(0);
    expect(trackItemsOf(output)[0].slots[1]?.slotBounds).toEqual({ x: 12, y: labelY, width: 5, height: 10 });
  });

  it('从初步范围预算形成行一次，然后将内容缩小到最宽的行', () => {
    const { observed, output } = compileLegend(
      createLegend({
        content: {
          kind: LegendContentKind.Items,
          direction: LegendDirection.Horizontal,
          wrap: LegendWrap.Wrap,
          gap: { row: 4, column: 10 },
          items: [
            { key: 'wide', sample: leaf('wide', 120, 10) },
            { key: 'narrow', sample: leaf('narrow', 80, 10) },
          ],
        },
      }),
      rangeProposal(150),
    );
    const artifact = legendArtifactOf(output);

    expect(observed.allocationBounds.width).toBe(120);
    expect(trackItemsOf(output)[0].slots[0]?.slotBounds.y).toBe(0);
    expect(trackItemsOf(output)[1].slots[0]?.slotBounds.y).toBe(14);
    expect(artifact.container.allocationBounds.width).toBe(120);
  });

  it('在换行后保持固定、填充和精确分配，而内容内在遵循其贡献', () => {
    const content = {
      kind: LegendContentKind.Items,
      direction: LegendDirection.Horizontal,
      wrap: LegendWrap.Wrap,
      gap: { row: 8, column: 10 },
      items: [
        { key: 'wide', sample: leaf('wide', 120, 10, { minimumWidth: 60 }) },
        { key: 'narrow', sample: leaf('narrow', 80, 10, { minimumWidth: 40 }) },
      ],
    } satisfies Extract<InputLegendConfig['content'], { kind: typeof LegendContentKind.Items }>;

    expect(compileLegend(createLegend({ content }), naturalProposal()).observed.allocationBounds.width).toBe(210);
    expect(compileLegend(createLegend({ content }), minimumProposal()).observed.allocationBounds).toMatchObject({
      width: 210,
      height: 10,
    });
    expect(
      compileLegend(createLegend({ size: { x: { kind: 'fixed', value: 150 } }, content }), naturalProposal()).observed
        .allocationBounds.width,
    ).toBe(150);
    expect(
      compileLegend(createLegend({ size: { x: { kind: 'fill' } }, content }), rangeProposal(150, 100)).observed
        .allocationBounds.width,
    ).toBe(150);
    expect(compileLegend(createLegend({ content }), exactProposal(150, 100)).observed.allocationBounds.width).toBe(150);
    expect(() => compileLegend(createLegend({ size: { x: { kind: 'fill' } }, content }), naturalProposal())).toThrow(
      /fill requires a finite parent allocation on x/i,
    );
    expect(() => compileLegend(createLegend({ size: { x: { kind: 'fill' } }, content }), rangeProposal())).toThrow(
      /fill requires a finite parent allocation on x/i,
    );
  });

  it('当编写的硬边界不与父提案相交时，保留它们', () => {
    const { observed } = compileLegend(
      createLegend({
        size: { x: { kind: 'content', min: 200 }, y: { kind: 'content' } },
        content: { kind: LegendContentKind.Items, items: [{ key: 'sample', sample: leaf('sample', 20, 10) }] },
      }),
      exactProposal(100, 20),
    );

    expect(observed.slotSize.width).toBe(100);
    expect(observed.allocationBounds.width).toBe(200);
  });

  it('纵向折列先扣除标题和间距，再分别居中标题与正文', () => {
    const { output } = compileLegend(
      createLegend({
        title: leaf('title', 20, 10),
        titleGap: 2,
        contentAlign: LayoutAlignment.Center,
        size: { x: { kind: 'fixed', value: 60 }, y: { kind: 'fixed', value: 32 } },
        content: {
          kind: LegendContentKind.Items,
          direction: LegendDirection.Vertical,
          wrap: LegendWrap.Wrap,
          gap: { row: 2, column: 4 },
          items: [
            { key: 'a', sample: leaf('a', 10, 12) },
            { key: 'b', sample: leaf('b', 16, 12) },
          ],
        },
      }),
    );

    const artifact = legendArtifactOf(output);
    expect(artifact.title?.slotBounds).toEqual({ x: 20, y: 0, width: 20, height: 10 });
    expect(artifact.bodyBounds).toMatchObject({ x: 15, y: 12 });
    expect(trackItemsOf(output).map(item => item.slots[0]?.slotBounds)).toEqual([
      { x: 0, y: 0, width: 10, height: 12 },
      { x: 14, y: 0, width: 16, height: 12 },
    ]);
  });

  it('当固定高度留下零主体预算时，不压缩 titleGap', () => {
    const { output } = compileLegend(
      createLegend({
        title: leaf('title', 20, 10),
        titleGap: 8,
        size: { x: { kind: 'content' }, y: { kind: 'fixed', value: 12 } },
        content: { kind: LegendContentKind.Items, items: [{ key: 'sample', sample: leaf('sample', 10, 10) }] },
      }),
    );
    const artifact = legendArtifactOf(output);

    expect(artifact.title?.slotBounds).toEqual({ x: 0, y: 0, width: 20, height: 10 });
    expect(artifact.bodyBounds?.y).toBe(18);
    expect(artifact.container.allocationBounds.height).toBe(12);
  });

  it('对于仅标题、空或未标记的内容不使用幻像间隙，并保持不对称的物理填充', () => {
    const titleOnly = legendArtifactOf(
      compileLegend(
        createLegend({
          title: leaf('title', 20, 10),
          titleGap: 50,
          padding: { top: 1, right: 2, bottom: 3, left: 4 },
          content: { kind: LegendContentKind.Items, items: [] },
        }),
      ).output,
    );
    const empty = legendArtifactOf(
      compileLegend(createLegend({ content: { kind: LegendContentKind.Items, items: [] } })).output,
    );
    const unlabeled = legendArtifactOf(
      compileLegend(
        createLegend({
          content: {
            kind: LegendContentKind.Items,
            sampleGap: 50,
            items: [{ key: 'sample', sample: leaf('sample', 10, 10) }],
          },
        }),
      ).output,
    );

    expect(titleOnly.container.allocationBounds).toEqual({ x: 0, y: 0, width: 26, height: 14 });
    expect(titleOnly.title?.slotBounds).toEqual({ x: 4, y: 1, width: 20, height: 10 });
    expect(titleOnly.bodyBounds).toBeNull();
    expect(empty.container.allocationBounds).toEqual({ x: 0, y: 0, width: 0, height: 0 });
    expect(empty.title).toBeNull();
    expect(empty.bodyBounds).toBeNull();
    expect(unlabeled.container.allocationBounds.width).toBe(10);
  });

  it('保持最终分配悬垂可观察，而不改变结构容器分配', () => {
    const { observed, output } = compileLegend(
      createLegend({
        content: {
          kind: LegendContentKind.Items,
          items: [
            {
              key: 'sample',
              sample: leaf('sample', 10, 10, { exactAllocationWidth: 30, originX: -5 }),
            },
          ],
        },
      }),
    );
    const artifact = legendArtifactOf(output);

    expect(observed.allocationBounds.width).toBe(10);
    expect(trackItemsOf(output)[0].slots[0]?.allocationBounds).toEqual({ x: 0, y: 0, width: 30, height: 10 });
    expect(artifact.bodyBounds).toEqual({ x: 0, y: 0, width: 10, height: 10 });
  });

  it('保留 Legend 示例中编写的 Core Path 描边和破折号语义', () => {
    const output = compileTestResult(
      {
        type: 'scene',
        version: 1,
        children: [
          createLegend({
            content: {
              kind: LegendContentKind.Items,
              items: [
                {
                  key: 'dependency',
                  sample: {
                    type: 'path',
                    children: [
                      { type: 'step', kind: 'move', to: [0, 0] },
                      { type: 'step', kind: 'line', to: [24, 0] },
                    ],
                    style: { stroke: '#0f766e', strokeWidth: 3, dashPattern: [4, 2] },
                  },
                },
              ],
            },
          }),
        ],
      },
      { composites: [trackLayoutDefinition, legendDefinition], padding: 0 },
    );
    const path = pathsOf(output.scene.primitives).find(primitive => primitive.stroke === '#0f766e');

    expect(path).toMatchObject({ stroke: '#0f766e', strokeWidth: 3, dashPattern: [4, 2] });
  });

  it('通过相同的探测和回放链接受 Core Scope 作为 Legend 样本', () => {
    const output = compileTestResultWithArtifacts(
      {
        type: 'scene',
        version: 1,
        children: [
          createLegend({
            content: {
              kind: LegendContentKind.Items,
              items: [
                {
                  key: 'scope',
                  sample: {
                    type: 'scope',
                    id: 'scope-sample',
                    children: [
                      {
                        type: 'node',
                        position: [0, 0],
                        text: '',
                        layout: { minimumSize: { width: 12, height: 8 }, padding: 0 },
                      },
                    ],
                  },
                },
              ],
            },
          }),
        ],
      },
      { composites: [trackLayoutDefinition, legendDefinition], padding: 0 },
    );
    const sample = trackItemsOf(output)[0].slots[0]!;

    expect(sample.slotBounds.width).toBeGreaterThan(0);
    expect(sample.slotBounds.height).toBeGreaterThan(0);
    expect(translationOf(output.scene.primitives, 'scope-sample')).toEqual(sample.translation);
  });

  it('解析来自祖先编译环境的 Legend Path 示例引用', () => {
    const warnings: Array<CompileWarning> = [];
    const output = compileTestResult(
      {
        type: 'scene',
        version: 1,
        children: [
          { type: 'coordinate', id: 'ancestor', position: [40, 0] },
          createLegend({
            content: {
              kind: LegendContentKind.Items,
              items: [
                {
                  key: 'ancestor-reference',
                  sample: {
                    type: 'path',
                    children: [
                      { type: 'step', kind: 'move', to: [0, 0] },
                      { type: 'step', kind: 'line', to: { id: 'ancestor' } },
                    ],
                  },
                },
              ],
            },
          }),
        ],
      },
      { composites: [trackLayoutDefinition, legendDefinition], padding: 0, onWarn: warning => warnings.push(warning) },
    );
    const line = pathsOf(output.scene.primitives)
      .flatMap(path => path.commands)
      .find(command => command.kind === 'line');

    expect(warnings).toEqual([]);
    expect(line).toMatchObject({ to: [40, 0] });
  });

  it('引发未解析的 Path 引用以及子提供者和探测实例', () => {
    let thrown: unknown;

    try {
      compileTestResult(
        {
          type: 'scene',
          version: 1,
          children: [
            createLegend({
              content: {
                kind: LegendContentKind.Items,
                items: [
                  {
                    key: 'missing-reference',
                    sample: {
                      type: 'path',
                      children: [
                        { type: 'step', kind: 'move', to: [0, 0] },
                        { type: 'step', kind: 'line', to: { id: 'missing' } },
                      ],
                    },
                  },
                ],
              },
            }),
          ],
        },
        { composites: [trackLayoutDefinition, legendDefinition], padding: 0 },
      );
    } catch (error) {
      thrown = error;
    }

    expect(thrown).toBeInstanceOf(Error);
    expect((thrown as Error).message).toMatch(/provider 'path'/i);
    expect((thrown as Error).message).toMatch(/children\[0\].*probe\[\d+\]/i);
    expect((thrown as Error).message).toMatch(/unresolved reference.*missing/i);
  });

  it('两个图例可以复用条目键，正文产物按源实例区分而非按全局顺序配对', () => {
    const source = [10, 30].map(width =>
      createLegend({
        title: leaf('title-' + width, 40, 10),
        content: { kind: 'items', items: [{ key: 'same', sample: leaf('sample-' + width, width, 8) }] },
      }),
    );
    const { artifacts } = compileTestResultWithArtifacts(
      { type: 'scene', version: 1, children: source },
      { composites: [legendDefinition, trackLayoutDefinition, createLeafDefinition([])] },
    );
    for (const [index, width] of [10, 30].entries()) {
      const local = artifacts.filter(a => a.occurrence.sourcePath[1] === index);
      const legend = local.find(a => a.namespace === 'standard');
      const body = local.find(a => a.namespace === 'layout');
      expect(legend?.value).toMatchObject({
        kind: 'items',
        items: [{ key: 'same', sourceIndex: 0 }],
        bodyBounds: { width },
      });
      expect(body?.value).toMatchObject({
        kind: 'track',
        items: [{ key: 'same', slots: [{ slotBounds: { width } }] }],
      });
    }
  });

  it('将已注册的复合样本产物保留在独立的 Core 信封中', () => {
    const typedSampleDefinition = defineComposite({
      namespace: 'legend-test',
      type: 'typed-sample',
      schema: CompositeBaseSchema.extend({
        namespace: literal('legend-test'),
        type: literal('typed-sample'),
      }),
      artifactSchema: strictObject({ role: literal('sample') }),
      prepare: () => undefined,
      layout: (_, context) => {
        const geometry = { allocationBounds: { x: 0, y: 0, width: 16, height: 10 } };
        if (context.kind === 'contribution') {
          const { axis } = context;
          const { width, height } = geometry.allocationBounds;
          return {
            kind: 'contribution',
            contribution: axis === 'x' ? { axis, width } : axis === 'y' ? { axis, height } : { axis, width, height },
          };
        }
        return { kind: 'layout', layout: { ...geometry, outputInput: undefined } };
      },
      compose: (_, __, context) => ({
        children: [context.createScope({ id: 'typed-sample' }, [])],
        artifact: { role: 'sample' },
      }),
    });
    const output = compileTestResultWithArtifacts(
      {
        type: 'scene',
        version: 1,
        children: [
          createLegend({
            content: {
              kind: LegendContentKind.Items,
              items: [{ key: 'typed', sample: { namespace: 'legend-test', type: 'typed-sample' } }],
            },
          }),
        ],
      },
      { composites: [trackLayoutDefinition, legendDefinition, typedSampleDefinition], padding: 0 },
    );
    const compositeArtifacts = output.artifacts;
    const samplePlacement = trackItemsOf(output)[0].slots[0]!;

    expect(compositeArtifacts).toMatchObject([
      { namespace: 'standard', type: 'legend' },
      { namespace: 'layout', type: 'track' },
      { namespace: 'legend-test', type: 'typed-sample', value: { role: 'sample' } },
    ]);
    expect(samplePlacement).not.toHaveProperty('role');
  });

  it('引发所需的最终子失败，而不是回放早期的贡献探测', () => {
    expect(() =>
      compileLegend(
        createLegend({
          content: {
            kind: LegendContentKind.Items,
            items: [{ key: 'broken', sample: leaf('broken', 10, 10, { failOnExact: true }) }],
          },
        }),
      ),
    ).toThrow(/legend-test\.leaf.*children\[0\].*broken|broken.*children\[0\]/i);
  });

  it('引发未注册的嵌套复合及其提供者和样本出现', () => {
    expect(() =>
      compileLegend(
        createLegend({
          content: {
            kind: LegendContentKind.Items,
            items: [{ key: 'missing', sample: { namespace: 'missing', type: 'sample' } }],
          },
        }),
      ),
    ).toThrow(/missing\.sample.*children\[0\]|children\[0\].*missing\.sample/i);
  });

  it('提交回放重复 ID，并带有一个 Core 警告和后写优先查找', () => {
    const warnings: Array<CompileWarning> = [];
    const output = compileTestResultWithArtifacts(
      {
        type: 'scene',
        version: 1,
        children: [
          createLegend({
            content: {
              kind: LegendContentKind.Items,
              items: [
                {
                  key: 'duplicate',
                  sample: { type: 'coordinate', id: 'same', position: [0, 0] },
                  label: { type: 'coordinate', id: 'same', position: [20, 0] },
                },
              ],
            },
          }),
          {
            type: 'path',
            children: [
              { type: 'step', kind: 'move', to: [0, -10] },
              { type: 'step', kind: 'line', to: { id: 'same' } },
            ],
          },
        ],
      },
      { composites: [trackLayoutDefinition, legendDefinition], padding: 0, onWarn: warning => warnings.push(warning) },
    );
    const label = trackItemsOf(output)[0].slots[1];
    if (label === null) throw new Error('Expected label artifact');

    expect(warnings.filter(warning => warning.code === BuiltinCompileWarningCode.DuplicateNodeId)).toHaveLength(1);

    const path = output.scene.primitives.find(primitive => primitive.type === 'path');

    expect(path?.commands.find(command => command.kind === 'line')).toMatchObject({
      to: [20 + label.translation.x, label.translation.y],
    });
  });

  it('裁剪内容而不擦除实际分配和视觉边界', () => {
    const { output } = compileLegend(
      createLegend({
        contentAlign: LayoutAlignment.Center,
        size: { x: { kind: 'fixed', value: 10 }, y: { kind: 'fixed', value: 10 } },
        overflow: 'clip',
        content: {
          kind: LegendContentKind.Items,
          items: [
            {
              key: 'wide',
              sample: {
                type: 'node',
                position: [0, 0],
                text: '',
                layout: { minimumSize: { width: 30, height: 10 }, padding: 0 },
              },
            },
          ],
        },
      }),
    );
    const sample = trackItemsOf(output)[0].slots[0]!;

    expect(sample.allocationBounds.width).toBe(30);
    expect(legendArtifactOf(output).bodyBounds).toMatchObject({ x: 0, width: 10 });
    expect(sample.visualBounds.width).toBeGreaterThanOrEqual(sample.allocationBounds.width);
  });
});
