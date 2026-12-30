import type { CompositeLayout, LayoutChildHandle } from '@retikz/core';
import {
  CompositeBaseSchema,
  createCompositeInputBindings,
  defineComposite,
  defineTheme,
  naturalLayoutProposal,
  RetikzCoreError,
  RetikzCoreErrorCode,
} from '@retikz/core';
import type { IRScene } from '@retikz/core';
import { SceneReconciler } from '@retikz/reconciler';
import { describe, expect, it } from 'vitest';
import { literal } from 'zod';

import {
  calculateGridLayout,
  createFlexLayout,
  createGridLayout,
  createOverlayLayout,
  createTrackLayout,
  flexLayoutDefinition,
  gridLayoutDefinition,
  overlayLayoutDefinition,
  trackLayoutDefinition,
  LayoutItemKind,
  layoutGuides,
} from '../../src';
import type { LayoutGroupContext } from '../../src';
import { compileTestResult, compileTestResultWithArtifacts } from '../helpers/compilation';

const leaf = defineComposite({
  namespace: 'fixture',
  type: 'prepared',
  schema: CompositeBaseSchema.extend({ namespace: literal('fixture'), type: literal('prepared') }),
  prepare: (_, ctx) =>
    ctx.getOrCreateChild('label', () => ({ type: 'node', position: [0, 0], text: String(ctx.runtimeInput) })),
  layout: (child, request, ctx) => {
    if (request.kind === 'contribution') {
      const size = ctx.tryMeasureChild(child, request.proposal, request.axis);
      if (size.kind === 'failed') return ctx.raise(size.failure);
      return { kind: 'contribution', contribution: size.result };
    }
    const p = ctx.tryLayoutChild(child, request.proposal);
    if (p.kind === 'failed') return ctx.raise(p.failure);
    return {
      kind: 'layout',
      layout: {
        allocationBounds: ctx.getAllocationBounds(p.result),
        placements: [{ layout: p.result }],
        outputInput: p.result,
      },
    };
  },
  compose: (_, { outputInput }: CompositeLayout<LayoutChildHandle>, ctx) => ({
    children: [ctx.placeChild(outputInput)],
  }),
});

describe('Layout 准备子输入', () => {
  it('同一 Grid 源只切换运行时绑定，失败不改变已提交帧', () => {
    const grid = createGridLayout({
      columns: [{ kind: 'fixed', value: 20 }],
      rows: [{ kind: 'fixed', value: 10 }],
      children: [{ kind: 'grid', child: createOverlayLayout({}) }],
    });
    const source: IRScene = { type: 'scene', version: 1, children: [grid] };
    const options = { composites: [gridLayoutDefinition, overlayLayoutDefinition] };
    const inc = new SceneReconciler(options, { mode: 'incremental' });
    const update = (input: unknown) =>
      inc.update({
        patched: [
          {
            kind: 'update',
            target: { kind: 'child', scopeId: inc.getScopeId(), index: 0 },
            input: grid,
            bindings: [{ path: [], input }],
          },
        ],
      }).compilation.result;
    try {
      const baseline = inc.mount(source).compilation.result;
      const full = new SceneReconciler(
        {
          ...options,
          compositeInputs: createCompositeInputBindings(source, [
            { path: ['children', 0], input: { guides: layoutGuides } },
          ]),
        },
        { mode: 'full' },
      );
      try {
        expect(update({ guides: layoutGuides })).toEqual(full.mount(source).compilation.result);
      } finally {
        full.dispose();
      }
      const subtree = update({ guides: { draw: layoutGuides, scope: 'subtree' } });
      expect(JSON.stringify(subtree.scene.primitives).match(/"paintOnly":true/g)).toHaveLength(2);
      const marker = (tag: string) => () => [
        { type: 'node' as const, position: [0, 0] as const, layout: { textWrap: 'nowrap' as const }, text: tag },
      ];
      const subtreeA = JSON.stringify(
        update({ guides: { draw: marker('guide-a'), scope: 'subtree' } }).scene.primitives,
      );
      expect(subtreeA.match(/guide-a/g)).toHaveLength(2);
      const subtreeB = JSON.stringify(
        update({ guides: { draw: marker('guide-b'), scope: 'subtree' } }).scene.primitives,
      );
      expect(subtreeB.match(/guide-b/g)).toHaveLength(2);
      expect(subtreeB).not.toContain('guide-a');
      const local = update({ guides: layoutGuides });
      expect(JSON.stringify(local.scene.primitives).match(/"paintOnly":true/g)).toHaveLength(1);
      const committed = inc.read();
      expect(() => update({ guides: { draw: layoutGuides, scope: 'invalid' } })).toThrow();
      expect(() => update({ guides: { scope: 'subtree' } })).toThrow();
      expect(() =>
        update({
          guides: () => {
            throw Error('projection failed');
          },
        }),
      ).toThrow('projection failed');
      expect(() => update({ guides: true })).toThrowError(
        expect.objectContaining({
          name: RetikzCoreError.name,
          code: RetikzCoreErrorCode.ContractViolation,
        }),
      );
      expect(() => update({ guides: () => [null] })).toThrow();
      expect(() => update({ guides: () => ({}) })).toThrow();
      expect(inc.read()).toBe(committed);
      expect(update({})).toEqual(baseline);
    } finally {
      inc.dispose();
    }
  });

  it('固定列中的 fill 子布局不被未占用的 content 列改为 intrinsic 提案', () => {
    const child = createFlexLayout({ size: { x: { kind: 'fill' } }, children: [] });
    const fixed = { kind: 'fixed', value: 40 } as const;
    const render = (extra: boolean) =>
      compileTestResult(
        {
          type: 'scene',
          version: 1,
          children: [
            createGridLayout({
              columns: extra ? [fixed, { kind: 'content', mode: 'natural' }] : [fixed],
              rows: [fixed],
              children: [{ kind: LayoutItemKind.Grid, child, column: { start: 0 }, row: { start: 0 } }],
            }),
          ],
        },
        { composites: [gridLayoutDefinition, flexLayoutDefinition] },
      ).scene;
    expect(render(true)).toEqual(render(false));
  });

  it('注册的 Grid 与 Overlay 接受独立的 id 和 key', () => {
    for (const identity of [{}, { id: 'container' }, { key: 'stable' }, { id: 'container', key: 'stable' }]) {
      for (const child of [
        createGridLayout({ ...identity, columns: [{ kind: 'fixed', value: 40 }] }),
        createOverlayLayout(identity),
      ]) {
        const result = compileTestResultWithArtifacts(
          { type: 'scene', version: 1, children: [child] },
          { composites: [gridLayoutDefinition, overlayLayoutDefinition] },
        );
        expect(result.artifacts).toHaveLength(1);
      }
    }
  });

  it('保留每个 Layout 系列探测的实例输入', () => {
    const child = { namespace: 'fixture', type: 'prepared' };
    const singleContainers = [
      createFlexLayout({ children: [{ kind: LayoutItemKind.Flex, child }] }),
      createGridLayout({
        columns: [{ kind: 'content', mode: 'natural' }],
        children: [{ kind: LayoutItemKind.Grid, child }],
      }),
      createOverlayLayout({ children: [{ kind: LayoutItemKind.Overlay, child }] }),
    ];

    for (const container of singleContainers) {
      const source: IRScene = { type: 'scene', version: 1, children: [container] };
      const output = compileTestResult(source, {
        composites: [leaf, flexLayoutDefinition, gridLayoutDefinition, overlayLayoutDefinition],
        compositeInputs: createCompositeInputBindings(source, [
          { path: ['children', 0, 'children', 0, 'child'], input: 'prepared-layout-child' },
        ]),
      });

      expect(JSON.stringify(output.scene)).toContain('prepared-layout-child');
      expect(JSON.stringify(output.scene)).not.toContain('undefined');
    }

    const trackSource: IRScene = {
      type: 'scene',
      version: 1,
      children: [
        createTrackLayout({
          children: [
            {
              kind: LayoutItemKind.Track,
              key: 'row-mixed',
              slots: [child, null, { child, justify: 'end' }],
            },
          ],
        }),
      ],
    };
    const trackOutput = compileTestResult(trackSource, {
      composites: [leaf, trackLayoutDefinition],
      compositeInputs: createCompositeInputBindings(trackSource, [
        { path: ['children', 0, 'children', 0, 'slots', 0], input: 'prepared-track-bare' },
        { path: ['children', 0, 'children', 0, 'slots', 2, 'child'], input: 'prepared-track-wrapped' },
      ]),
    });
    const trackJson = JSON.stringify(trackOutput.scene);
    expect(trackJson).toContain('prepared-track-bare');
    expect(trackJson).toContain('prepared-track-wrapped');
    expect(trackJson).not.toContain('undefined');
  });

  it('TrackLayout 同一源切换运行时绑定（裸槽、包装槽与空槽），失败不改变已提交帧', () => {
    const track = createTrackLayout({
      children: [
        {
          kind: LayoutItemKind.Track,
          key: 'first',
          slots: [
            createOverlayLayout({ size: { x: { kind: 'fixed', value: 20 }, y: { kind: 'fixed', value: 10 } } }),
            null,
            {
              child: createFlexLayout({ size: { x: { kind: 'fixed', value: 16 }, y: { kind: 'fixed', value: 10 } } }),
              justify: 'end',
            },
          ],
        },
      ],
    });
    const source: IRScene = { type: 'scene', version: 1, children: [track] };
    const options = { composites: [trackLayoutDefinition, overlayLayoutDefinition, flexLayoutDefinition] };
    const inc = new SceneReconciler(options, { mode: 'incremental' });
    const update = (input: unknown) =>
      inc.update({
        patched: [
          {
            kind: 'update',
            target: { kind: 'child', scopeId: inc.getScopeId(), index: 0 },
            input: track,
            bindings: [{ path: [], input }],
          },
        ],
      }).compilation.result;

    try {
      const baseline = inc.mount(source).compilation.result;
      const local = update({ guides: layoutGuides });
      expect(JSON.stringify(local.scene.primitives).match(/"paintOnly":true/g)).toHaveLength(1);
      const subtree = update({ guides: { draw: layoutGuides, scope: 'subtree' } });
      expect(JSON.stringify(subtree.scene.primitives).match(/"paintOnly":true/g)).toHaveLength(3);
      expect(subtree).toEqual(
        compileTestResult(source, {
          ...options,
          compositeInputs: createCompositeInputBindings(source, [
            { path: ['children', 0], input: { guides: { draw: layoutGuides, scope: 'subtree' } } },
          ]),
        }),
      );

      const committed = inc.read();
      expect(() => update({ guides: { scope: 'invalid' } })).toThrow();
      expect(() => update({ guides: true })).toThrowError(
        expect.objectContaining({ code: RetikzCoreErrorCode.ContractViolation }),
      );
      expect(inc.read()).toBe(committed);
      expect(update({})).toEqual(baseline);
    } finally {
      inc.dispose();
    }
  });

  it('TrackLayout 带显式 key 重排与前插时按稳定键绑定子项句柄且与首帧等价', () => {
    const observedKeys: Array<string> = [];
    const spyingTrack = {
      ...trackLayoutDefinition,
      prepare: (
        source: Parameters<typeof trackLayoutDefinition.prepare>[0],
        ctx: Parameters<typeof trackLayoutDefinition.prepare>[1],
      ) =>
        trackLayoutDefinition.prepare(source, {
          ...ctx,
          get theme() {
            return ctx.theme;
          },
          get defaults() {
            return ctx.defaults;
          },
          get runtimeInput() {
            return ctx.runtimeInput;
          },
          getOrCreateChild: (childKey, factory) => {
            observedKeys.push(childKey);
            return ctx.getOrCreateChild(childKey, factory);
          },
        }),
    };
    const makeTrack = (order: ReadonlyArray<string>) =>
      createTrackLayout({
        children: order.map(key => ({
          kind: LayoutItemKind.Track,
          key,
          slots: [
            { type: 'node' as const, position: [0, 0] as const, text: key },
            { child: { type: 'node' as const, position: [0, 0] as const, text: key + ':v' }, justify: 'end' as const },
          ],
        })),
      });
    const makeScene = (order: ReadonlyArray<string>): IRScene => ({
      type: 'scene',
      version: 1,
      children: [makeTrack(order)],
    });
    const options = { composites: [spyingTrack] };
    const inc = new SceneReconciler(options, { mode: 'incremental' });
    try {
      inc.mount(makeScene(['alpha', 'beta']));
      expect(observedKeys).toEqual(['key:alpha:slot:0', 'key:alpha:slot:1', 'key:beta:slot:0', 'key:beta:slot:1']);

      observedKeys.length = 0;
      const reordered = inc.replace(makeScene(['beta', 'alpha'])).compilation.result;
      expect(observedKeys).toEqual(['key:beta:slot:0', 'key:beta:slot:1', 'key:alpha:slot:0', 'key:alpha:slot:1']);
      expect(reordered).toEqual(compileTestResult(makeScene(['beta', 'alpha']), options));

      observedKeys.length = 0;
      const prepended = inc.replace(makeScene(['gamma', 'beta', 'alpha'])).compilation.result;
      expect(observedKeys).toEqual([
        'key:gamma:slot:0',
        'key:gamma:slot:1',
        'key:beta:slot:0',
        'key:beta:slot:1',
        'key:alpha:slot:0',
        'key:alpha:slot:1',
      ]);
      expect(prepended).toEqual(compileTestResult(makeScene(['gamma', 'beta', 'alpha']), options));
    } finally {
      inc.dispose();
    }
  });

  it('普通输出不校验消费方自带的 runtimeInput.guides 字段', () => {
    const host = defineComposite({
      namespace: 'fixture',
      type: 'custom-replay',
      schema: CompositeBaseSchema.extend({ namespace: literal('fixture'), type: literal('custom-replay') }),
      prepare: () => undefined,
      layout: () => ({
        kind: 'layout',
        layout: { allocationBounds: { x: 0, y: 0, width: 20, height: 10 }, outputInput: undefined },
      }),
      compose: (_, __, ctx) => ({ children: [ctx.createScope({}, [])] }),
    });
    const source: IRScene = {
      type: 'scene',
      version: 1,
      children: [{ namespace: 'fixture', type: 'custom-replay' }],
    };
    expect(() =>
      compileTestResult(source, {
        composites: [host],
        compositeInputs: createCompositeInputBindings(source, [
          { path: ['children', 0], input: { guides: ['axis', 'legend'] } },
        ]),
      }),
    ).not.toThrow();
  });
});

it('手写绑定按序号从实例主题取色，用正反斜纹分别画 padding 和 gap', () => {
  const grid = createGridLayout({
    padding: 4,
    gap: 3,
    columns: [
      { kind: 'fixed', value: 12 },
      { kind: 'fixed', value: 12 },
    ],
    rows: [{ kind: 'fixed', value: 8 }],
  });
  const source = {
    type: 'scene' as const,
    version: 1 as const,
    theme: { name: 'guide-test' },
    children: [{ type: 'scope' as const, children: [grid] }],
  };
  const theme = defineTheme({
    name: 'guide-test',
    resolve: () => ({ tokens: { palette: { categorical: ['#123456', '#789abc'] } } }),
  });
  const compile = (colorIndex: number) =>
    compileTestResult(source, {
      composites: [gridLayoutDefinition],
      themeDefinitions: [theme],
      compositeInputs: createCompositeInputBindings(source, [
        { path: ['children', 0, 'children', 0], input: { guides: layoutGuides, colorIndex } },
      ]),
    });
  const scene = compile(1).scene;
  expect(scene.resources.paints).toHaveLength(2);
  expect(JSON.stringify(scene)).toContain('#789abc');
  expect(JSON.stringify(scene)).not.toContain('#123456');
  expect(JSON.stringify(compile(2).scene)).toContain('#123456');
});

it('数值组不能复用前一布局回调的私有计算上下文', () => {
  let retained: LayoutGroupContext | undefined;
  const host = defineComposite({
    namespace: 'fixture',
    type: 'expired-group',
    schema: CompositeBaseSchema.extend({ namespace: literal('fixture'), type: literal('expired-group') }),
    prepare: () => undefined,
    layout: (_, __, ctx) => {
      const context = {
        groupKey: 'grid',
        inputs: [],
        getOrCreateLayoutFact: ctx.getOrCreateLayoutFact,
      };
      calculateGridLayout(context, { columns: [{ kind: 'fixed', value: 10 }] }, [], {
        kind: 'contribution',
        axis: 'x',
        proposal: naturalLayoutProposal,
      });
      retained = context;
      return {
        kind: 'layout',
        layout: { allocationBounds: { x: 0, y: 0, width: 0, height: 0 }, outputInput: undefined },
      };
    },
    compose: () => {
      if (!retained) throw Error('missing layout context');
      calculateGridLayout(retained, { columns: [{ kind: 'fixed', value: 10 }] }, [], {
        kind: 'contribution',
        axis: 'x',
        proposal: naturalLayoutProposal,
      });
      return { children: [] };
    },
  });
  expect(() =>
    compileTestResult(
      { type: 'scene', version: 1, children: [{ namespace: 'fixture', type: 'expired-group' }] },
      { composites: [host] },
    ),
  ).toThrowError(expect.objectContaining({ code: RetikzCoreErrorCode.ContractViolation }));
});
