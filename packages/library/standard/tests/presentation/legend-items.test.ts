import type {
  CompileWarning,
  IRChild,
  IRScene,
  LayoutProposal,
  ScenePrimitive,
  TranslateTransform,
} from '@retikz/core';
import {
  BuiltinCompileWarningCode,
  CompositeBaseSchema,
  createCompositeInputBindings,
  defineComposite,
  LayoutAxisProposalKind,
  naturalLayoutProposal,
  resolveCoreProviderDependencies,
} from '@retikz/core';
import { LayoutAlignment, TrackLayoutArtifactSchema, trackLayoutDefinition } from '@retikz/layout';
import { SceneReconciler } from '@retikz/reconciler';
import { describe, expect, it } from 'vitest';
import { boolean, literal, number, strictObject, string } from 'zod';

import { composeSingleChild, layoutSingleChild } from '../../src/_shared/child';
import { legendProviderContribution } from '../../src/presentation';
import type { InputLegendConfig } from '../../src/presentation/legend/composite';
import { createLegend, legendDefinition } from '../../src/presentation/legend/composite';
import {
  LegendContentKind,
  LegendDirection,
  LegendSampleAlignment,
  LegendWrap,
} from '../../src/presentation/legend/constants';
import { compileTestResult, compileTestResultWithArtifacts } from '../helpers/compilation';
import { compileWithLayoutHarnessArtifacts } from '../helpers/layout-harness';
import { groupsOf, leafPrimitives, pathsOf, textsOf } from '../helpers/scene-primitives';
import { fullScopeProps } from '../helpers/scope-props';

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

const compileLegend = (child: IRChild, proposal: LayoutProposal = naturalLayoutProposal) => {
  const logs: Array<ProbeLog> = [];
  const { observed, output } = compileWithLayoutHarnessArtifacts(
    child,
    { composites: [trackLayoutDefinition, legendDefinition, createLeafDefinition(logs)], padding: 0 },
    { proposal },
  );
  return { logs, observed, output };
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

describe('Legend 离散条目（items）编译契约', () => {
  it('legendProviderContribution 自动解析 standard.legend 与 layout.track 依赖', () => {
    const resolved = resolveCoreProviderDependencies({
      contributions: [legendProviderContribution],
    });
    expect(resolved.composites?.map(item => `${item.namespace}.${item.type}`)).toEqual(
      expect.arrayContaining(['standard.legend', 'layout.track']),
    );
  });

  it('保留完整根 Scope 属性与匿名分配裁剪层，空图例不生成占位子项且根 zIndex 控制排序', () => {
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
    expect(root).toMatchObject({ id: 'legend-root', meta: { source: 'scope-props-test' } });
    expect(root.transforms).toEqual(expect.arrayContaining([{ kind: 'translate', x: 4, y: 5 }]));
    expect(root.clipRef).toBeDefined();

    const allocation = root.children.find(child => child.type === 'group' && child.id === undefined);
    expect(allocation).toMatchObject({ type: 'group', clipRef: expect.any(String) });
    expect(allocation).not.toHaveProperty('meta');
    expect(allocation).not.toHaveProperty('zIndex');
    expect(groupsOf(output.scene.primitives).filter(group => group.clipRef !== undefined)).toHaveLength(2);

    const emptyRoot = groupsOf(
      compileLegend(createLegend({ id: 'empty-legend', content: { kind: LegendContentKind.Items, items: [] } })).output
        .scene.primitives,
    ).find(group => group.id === 'empty-legend');
    expect(emptyRoot).toBeDefined();
    expect(leafPrimitives(emptyRoot!.children)).toEqual([]);

    const ordered = compileTestResult(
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
    const groups = groupsOf(ordered.scene.primitives);
    expect(groups.findIndex(group => group.id === 'above-legend')).toBeGreaterThan(
      groups.findIndex(group => group.id === 'legend-order'),
    );
  });

  it('隔离图例自身的运行时输入，同一子图的两个槽位各自读取绑定', () => {
    const runtimeLeaf = defineComposite({
      namespace: 'fixture',
      type: 'leaf',
      schema: CompositeBaseSchema.extend({ namespace: literal('fixture'), type: literal('leaf') }),
      prepare: (_, ctx) => ctx.getOrCreateChild('content', () => ({ type: 'node', text: String(ctx.runtimeInput) })),
      layout: layoutSingleChild,
      compose: composeSingleChild,
    });
    const child = { namespace: 'fixture', type: 'leaf' };
    const source: IRScene = {
      type: 'scene',
      version: 1,
      children: [createLegend({ content: { kind: 'items', items: [{ key: 'entry', sample: child, label: child }] } })],
    };
    const result = compileTestResult(source, {
      composites: [runtimeLeaf, trackLayoutDefinition, legendDefinition],
      compositeInputs: createCompositeInputBindings(source, [
        { path: ['children', 0], input: { guides: 'legend-only' } },
        { path: ['children', 0, 'content', 'items', 0, 'sample'], input: 'prepared sample' },
        { path: ['children', 0, 'content', 'items', 0, 'label'], input: 'prepared label' },
      ]),
    });
    const rendered = textsOf(result.scene.primitives).flatMap(item => item.lines.map(line => line.text));
    expect(rendered).toContain('prepared sample');
    expect(rendered).toContain('prepared label');
  });

  it.each([
    [LayoutAlignment.Start, 0, 0],
    [LayoutAlignment.Center, 40, 30],
    [LayoutAlignment.End, 80, 60],
  ] as const)('contentAlign=%s 时标题和条目独立对齐，且过宽样本保留实际分配', (contentAlign, titleX, bodyX) => {
    const both = compileLegend(
      createLegend({
        title: leaf('title', 20, 10),
        contentAlign,
        size: { x: { kind: 'fixed', value: 100 } },
        content: { kind: LegendContentKind.Items, items: [{ key: 'item', sample: leaf('sample', 40, 10) }] },
      }),
    ).output;
    const titleOnly = compileLegend(
      createLegend({
        title: leaf('title-only', 20, 10),
        contentAlign,
        size: { x: { kind: 'fixed', value: 100 } },
        content: { kind: LegendContentKind.Items, items: [] },
      }),
    ).output;
    const itemsOnly = compileLegend(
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
    ).output;

    expect(translationOf(both.scene.primitives, 'title').x).toBe(titleX);
    expect(translationOf(both.scene.primitives, 'sample').x).toBe(bodyX);
    expect(translationOf(titleOnly.scene.primitives, 'title-only').x).toBe(titleX);
    const itemsOnlyX = contentAlign === LayoutAlignment.Start ? 0 : contentAlign === LayoutAlignment.Center ? 32.5 : 65;
    expect(translationOf(itemsOnly.scene.primitives, 'sample-only').x).toBe(itemsOnlyX);
    expect(translationOf(itemsOnly.scene.primitives, 'label-only').x).toBe(itemsOnlyX + 15);

    for (const overflow of ['clip', 'visible'] as const) {
      const { observed, output } = compileLegend(
        createLegend({
          contentAlign,
          size: { x: { kind: 'fixed', value: 100 } },
          overflow,
          content: { kind: LegendContentKind.Items, items: [{ key: 'wide', sample: leaf('wide', 120, 10) }] },
        }),
      );
      expect(observed.allocationBounds.width).toBe(100);
      expect(translationOf(output.scene.primitives, 'wide').x).toBe(0);
      expect(trackItemsOf(output)[0].slots[0]?.allocationBounds.width).toBe(120);
    }
  });

  it('垂直默认布局共享样本列宽并在增量更新单项宽度后重算所有条目位置', () => {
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
    expect(observed.allocationBounds).toEqual({ x: 0, y: 0, width: 53, height: 33 });
    expect(trackItemsOf(output).map(item => [item.key, item.sourceIndex])).toEqual([
      ['a', 0],
      ['b', 1],
    ]);
    expect(trackItemsOf(output)[0].slots[0]?.slotBounds).toEqual({ x: 0, y: 0, width: 30, height: 10 });
    expect(trackItemsOf(output)[0].slots[1]?.slotBounds).toEqual({ x: 33, y: 1, width: 20, height: 8 });
    expect(trackItemsOf(output)[1].slots[0]?.slotBounds).toEqual({ x: 0, y: 18, width: 30, height: 6 });
    expect(trackItemsOf(output)[1].slots[1]?.slotBounds).toEqual({ x: 33, y: 15, width: 10, height: 12 });
    expect(translationOf(output.scene.primitives, 'label-a')).toEqual({ x: 33, y: 7 });
    expect(logs.some(log => log.id === 'label-a' && log.proposal.x.kind === LayoutAxisProposalKind.Range)).toBe(true);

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
      expect(after.artifacts?.map(entry => entry.value)).toEqual(cold.artifacts.map(entry => entry.value));
    } finally {
      session.dispose();
    }
  });

  it.each([
    [LegendSampleAlignment.Start, 0],
    [LegendSampleAlignment.Center, 5],
    [LegendSampleAlignment.End, 10],
  ] as const)('水平布局中 sampleAlign=%s 保持在物理 y 轴上', (sampleAlign, labelY) => {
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

  it('水平折行按范围预算分行并收缩至最宽行，保持 fixed/fill/exact/hard-min 语义', () => {
    const content = {
      kind: LegendContentKind.Items,
      direction: LegendDirection.Horizontal,
      wrap: LegendWrap.Wrap,
      gap: { row: 4, column: 10 },
      items: [
        { key: 'wide', sample: leaf('wide', 120, 10, { minimumWidth: 60 }) },
        { key: 'narrow', sample: leaf('narrow', 80, 10, { minimumWidth: 40 }) },
      ],
    } satisfies Extract<InputLegendConfig['content'], { kind: typeof LegendContentKind.Items }>;

    const wrapped = compileLegend(createLegend({ content }), rangeProposal(150));
    expect(wrapped.observed.allocationBounds.width).toBe(120);
    expect(trackItemsOf(wrapped.output)[1].slots[0]?.slotBounds.y).toBe(14);

    expect(compileLegend(createLegend({ content }), naturalLayoutProposal).observed.allocationBounds.width).toBe(210);
    expect(compileLegend(createLegend({ content }), minimumProposal()).observed.allocationBounds).toMatchObject({
      width: 210,
      height: 10,
    });
    expect(
      compileLegend(createLegend({ size: { x: { kind: 'fixed', value: 150 } }, content }), naturalLayoutProposal)
        .observed.allocationBounds.width,
    ).toBe(150);
    expect(
      compileLegend(createLegend({ size: { x: { kind: 'fill' } }, content }), rangeProposal(150, 100)).observed
        .allocationBounds.width,
    ).toBe(150);
    expect(compileLegend(createLegend({ content }), exactProposal(150, 100)).observed.allocationBounds.width).toBe(150);
    expect(() =>
      compileLegend(createLegend({ size: { x: { kind: 'fill' } }, content }), naturalLayoutProposal),
    ).toThrow(/fill requires a finite parent allocation on x/i);
    expect(() => compileLegend(createLegend({ size: { x: { kind: 'fill' } }, content }), rangeProposal())).toThrow(
      /fill requires a finite parent allocation on x/i,
    );

    const hardMin = compileLegend(
      createLegend({
        size: { x: { kind: 'content', min: 200 }, y: { kind: 'content' } },
        content: { kind: LegendContentKind.Items, items: [{ key: 'sample', sample: leaf('sample', 20, 10) }] },
      }),
      exactProposal(100, 20),
    );
    expect(hardMin.observed.slotSize.width).toBe(100);
    expect(hardMin.observed.allocationBounds.width).toBe(200);
  });

  it('纵向折列先扣除标题与间距，固定高度留零主体预算时不压缩 titleGap，空/无标签不产生幻像间距', () => {
    const wrapped = compileLegend(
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
    ).output;
    expect(translationOf(wrapped.scene.primitives, 'title')).toEqual({ x: 20, y: 0 });
    expect(translationOf(wrapped.scene.primitives, 'a')).toEqual({ x: 15, y: 12 });
    expect(translationOf(wrapped.scene.primitives, 'b')).toEqual({ x: 29, y: 12 });
    expect(trackItemsOf(wrapped).map(item => item.slots[0]?.slotBounds)).toEqual([
      { x: 0, y: 0, width: 10, height: 12 },
      { x: 14, y: 0, width: 16, height: 12 },
    ]);

    const tight = compileLegend(
      createLegend({
        title: leaf('title', 20, 10),
        titleGap: 8,
        size: { x: { kind: 'content' }, y: { kind: 'fixed', value: 12 } },
        content: { kind: LegendContentKind.Items, items: [{ key: 'sample', sample: leaf('sample', 10, 10) }] },
      }),
    );
    expect(translationOf(tight.output.scene.primitives, 'sample').y).toBe(18);
    expect(tight.observed.allocationBounds.height).toBe(12);

    const titleOnly = compileLegend(
      createLegend({
        title: leaf('title', 20, 10),
        titleGap: 50,
        padding: { top: 1, right: 2, bottom: 3, left: 4 },
        content: { kind: LegendContentKind.Items, items: [] },
      }),
    );
    expect(titleOnly.observed.allocationBounds).toEqual({ x: 0, y: 0, width: 26, height: 14 });
    expect(titleOnly.output.artifacts).toEqual([]);

    const empty = compileLegend(createLegend({ content: { kind: LegendContentKind.Items, items: [] } }));
    expect(empty.observed.allocationBounds).toEqual({ x: 0, y: 0, width: 0, height: 0 });
    expect(empty.output.artifacts).toEqual([]);

    const unlabeled = compileLegend(
      createLegend({
        content: { kind: LegendContentKind.Items, sampleGap: 50, items: [{ key: 's', sample: leaf('s', 10, 10) }] },
      }),
    );
    expect(unlabeled.observed.allocationBounds.width).toBe(10);
  });

  it('支持 Core Path/Scope 样本、祖先引用解析、未解析引用诊断与最终分配悬垂/裁剪保留', () => {
    const pathOutput = compileTestResult(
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
                  key: 'dependency',
                  sample: {
                    type: 'path',
                    children: [
                      { type: 'step', kind: 'move', to: [0, 0] },
                      { type: 'step', kind: 'line', to: { id: 'ancestor' } },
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
    const path = pathsOf(pathOutput.scene.primitives).find(primitive => primitive.stroke === '#0f766e');
    expect(path).toMatchObject({ stroke: '#0f766e', strokeWidth: 3, dashPattern: [4, 2] });
    expect(path?.commands.find(command => command.kind === 'line')).toMatchObject({ to: [40, 0] });

    const scopeOutput = compileTestResultWithArtifacts(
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
    expect(translationOf(scopeOutput.scene.primitives, 'scope-sample')).toEqual(
      trackItemsOf(scopeOutput)[0].slots[0]!.translation,
    );

    expect(() =>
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
      ),
    ).toThrow(/unresolved reference.*missing/i);

    const overhang = compileLegend(
      createLegend({
        content: {
          kind: LegendContentKind.Items,
          items: [{ key: 'sample', sample: leaf('sample', 10, 10, { exactAllocationWidth: 30, originX: -5 }) }],
        },
      }),
    );
    expect(overhang.observed.allocationBounds.width).toBe(10);
    expect(trackItemsOf(overhang.output)[0].slots[0]?.allocationBounds).toEqual({ x: 0, y: 0, width: 30, height: 10 });

    const clipped = compileLegend(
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
    const clippedSample = trackItemsOf(clipped.output)[0].slots[0]!;
    expect(clippedSample.allocationBounds.width).toBe(30);
    expect(clipped.observed.allocationBounds).toEqual({ x: 0, y: 0, width: 10, height: 10 });
  });

  it('纯文本 title 与 label 简写与显式无框零边距文本 Node 编译结果等价', () => {
    const textNode = (text: string): IRChild => ({
      type: 'node',
      position: [0, 0],
      text,
      style: { fill: 'none', stroke: 'none' },
      layout: { padding: 0, margin: 0 },
    });
    const options = { composites: [trackLayoutDefinition, legendDefinition], padding: 0 };
    const sample: IRChild = { type: 'node', position: [0, 0], text: '●', style: { stroke: 'none' } };

    const shorthand = compileTestResult(
      {
        type: 'scene',
        version: 1,
        children: [
          createLegend({ title: 'Series', content: { kind: 'items', items: [{ sample, label: 'Series A' }] } }),
        ],
      },
      options,
    );
    const explicit = compileTestResult(
      {
        type: 'scene',
        version: 1,
        children: [
          createLegend({
            title: textNode('Series'),
            content: { kind: 'items', items: [{ sample, label: textNode('Series A') }] },
          }),
        ],
      },
      options,
    );
    expect(shorthand.scene).toEqual(explicit.scene);
  });

  it('多图例可复用条目键、保留嵌套复合样本独立产物信封、传播最终失败与重复 ID 警告', () => {
    const dual = compileTestResultWithArtifacts(
      {
        type: 'scene',
        version: 1,
        children: [10, 30].map(width =>
          createLegend({
            title: leaf('title-' + width, 40, 10),
            content: { kind: 'items', items: [{ key: 'same', sample: leaf('sample-' + width, width, 8) }] },
          }),
        ),
      },
      { composites: [legendDefinition, trackLayoutDefinition, createLeafDefinition([])] },
    );
    expect(dual.artifacts).toHaveLength(2);
    for (const [index, width] of [10, 30].entries()) {
      const track = dual.artifacts.find(a => a.occurrence.sourcePath[1] === index);
      expect(TrackLayoutArtifactSchema.parse(track?.value)).toMatchObject({
        container: { allocationBounds: { width } },
        items: [{ key: 'same', sourceIndex: 0 }],
      });
    }

    const typedSampleDefinition = defineComposite({
      namespace: 'legend-test',
      type: 'typed-sample',
      schema: CompositeBaseSchema.extend({ namespace: literal('legend-test'), type: literal('typed-sample') }),
      artifactSchema: strictObject({ role: literal('sample') }),
      prepare: () => undefined,
      layout: (_, context) => {
        const geometry = { allocationBounds: { x: 0, y: 0, width: 16, height: 10 } };
        if (context.kind === 'contribution') {
          const { axis } = context;
          return {
            kind: 'contribution',
            contribution:
              axis === 'x'
                ? { axis, width: 16 }
                : axis === 'y'
                  ? { axis, height: 10 }
                  : { axis, width: 16, height: 10 },
          };
        }
        return { kind: 'layout', layout: { ...geometry, outputInput: undefined } };
      },
      compose: (_, __, context) => ({
        children: [context.createScope({ id: 'typed-sample' }, [])],
        artifact: { role: 'sample' },
      }),
    });
    const typedOut = compileTestResultWithArtifacts(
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
    expect(typedOut.artifacts).toMatchObject([
      { namespace: 'layout', type: 'track' },
      { namespace: 'legend-test', type: 'typed-sample', value: { role: 'sample' } },
    ]);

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

    const warnings: Array<CompileWarning> = [];
    const dupOut = compileTestResultWithArtifacts(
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
    const labelSlot = trackItemsOf(dupOut)[0].slots[1]!;
    expect(warnings.filter(warning => warning.code === BuiltinCompileWarningCode.DuplicateNodeId)).toHaveLength(1);
    expect(
      dupOut.scene.primitives.find(primitive => primitive.type === 'path')?.commands.find(c => c.kind === 'line'),
    ).toMatchObject({ to: [20 + labelSlot.translation.x, labelSlot.translation.y] });
  });
});
