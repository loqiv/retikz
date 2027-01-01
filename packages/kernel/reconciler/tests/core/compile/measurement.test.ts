import { describe, expect, it, onTestFinished, vi } from 'vitest';
import { literal } from 'zod';

import type { LayoutContribution, CompositeChildHandle, CompositeLayoutContext } from '../../../../core/src';
import {
  ChildSchema,
  CompositeBaseSchema,
  createCompositeInputBindings,
  createCompositeContextKey,
  defineComposite,
  naturalLayoutProposal,
} from '../../../../core/src';
import type { IRNode, IRPath } from '../../../../core/src';
import * as pathEmit from '../../../../core/src/compile/path/emit';
import * as pathGeometry from '../../../../core/src/compile/path/geometry/lower';
import { BUILTIN_SHAPES } from '../../../../core/src/providers/shape/shape';
import { compileTestResult, compileTestResultWithArtifacts } from '../../helpers/compilation';

const schema = <const TType extends string>(type: TType) =>
  CompositeBaseSchema.extend({ namespace: literal('measurement-test'), type: literal(type) });

describe('孤立的大小贡献', () => {
  it('将分配项目投影到提案上，并仍然执行最终的完整布局', () => {
    const results: Array<LayoutContribution> = [];
    let full = 0;
    const leaf = defineComposite({
      namespace: 'measurement-test',
      type: 'leaf',
      schema: schema('leaf'),
      prepare: source => source,
      layout: (_node, request, _context) => {
        if (request.kind === 'contribution') {
          const axis = request.axis;
          return {
            kind: 'contribution',
            contribution:
              axis === 'x'
                ? { axis, width: 100 }
                : axis === 'y'
                  ? { axis, height: 20 }
                  : { axis, width: 100, height: 20 },
          };
        }
        full++;
        return {
          kind: 'layout',
          layout: { allocationBounds: { x: 0, y: 0, width: 0, height: 0 }, outputInput: undefined },
        };
      },
      compose: (_node, _chosen, _context) => ({
        children: [
          {
            type: 'node',
            position: [0, 0],
            shape: 'rectangle',
            layout: { minimumSize: { width: 100, height: 20 }, padding: 0 },
          },
        ],
      }),
    });
    const parent = defineComposite({
      namespace: 'measurement-test',
      type: 'parent',
      schema: schema('parent'),
      prepare: source => source,
      layout: (_node, request, context) => {
        const child = { namespace: 'measurement-test', type: 'leaf' };
        for (const axis of ['x', 'y', 'both'] as const) {
          const probe = context.tryMeasureChild(
            context.getOrCreateChild('child:0', () => child),
            { x: { kind: 'exact', value: 60 }, y: naturalLayoutProposal.y },
            axis,
          );
          if (probe.kind === 'failed') context.raise(probe.failure);
          else results.push(probe.result);
        }
        const probe = context.tryLayoutChild(
          context.getOrCreateChild('child:0', () => child),
          naturalLayoutProposal,
        );
        if (probe.kind === 'failed') return context.raise(probe.failure);
        return {
          kind: 'layout',
          layout: {
            allocationBounds: context.getAllocationBounds(probe.result),
            placements: [{ layout: probe.result }],
            outputInput: undefined,
          },
        };
      },
      compose: (_node, chosen, context) => ({ children: [context.placeChild(chosen.placements![0].layout)] }),
    });
    const result = compileTestResult(
      { version: 1, type: 'scene', children: [{ namespace: 'measurement-test', type: 'parent' }] },
      { composites: [parent, leaf], padding: 0 },
    );
    const expected = compileTestResult(
      {
        version: 1,
        type: 'scene',
        children: [
          {
            type: 'node',
            position: [0, 0],
            shape: 'rectangle',
            layout: { minimumSize: { width: 100, height: 20 }, padding: 0 },
          },
        ],
      },
      { padding: 0 },
    );
    expect(results).toEqual([
      { axis: 'x', width: 60 },
      { axis: 'y', height: 20 },
      { axis: 'both', width: 60, height: 20 },
    ]);
    expect(result).toEqual(expected);
    expect(full).toBe(1);
  });

  it('拒绝完整布局请求中的贡献', () => {
    const leaf = defineComposite({
      namespace: 'measurement-test',
      type: 'invalid',
      schema: schema('invalid'),
      prepare: source => source,
      layout: (_source, _request, _ctx) => ({ kind: 'contribution', contribution: { axis: 'x', width: 10 } }),
      compose: () => ({ children: [] }),
    });
    expect(() =>
      compileTestResult(
        { version: 1, type: 'scene', children: [{ namespace: 'measurement-test', type: 'invalid' }] },
        { composites: [leaf] },
      ),
    ).toThrow();
  });
});

it.each(['source', 'generated', 'bound'])('跨提案复用同一位置贡献，只有选定布局才生成输出：%s', mode => {
  let queries = 0;
  let full = 0;
  const seen: Array<number> = [];
  const leaf = defineComposite({
    namespace: 'measurement-test',
    type: 'cached-leaf',
    schema: schema('cached-leaf'),
    prepare: source => source,
    layout: (_node, request, _context) => {
      if (request.kind === 'contribution') {
        queries++;
        return { kind: 'contribution', contribution: { axis: 'x', width: 37 } };
      }
      full++;
      return {
        kind: 'layout',
        layout: { allocationBounds: { x: 0, y: 0, width: 37, height: 9 }, outputInput: undefined },
      };
    },
    compose: (_node, _chosen, _context) => ({ children: [] }),
  });
  const inner = defineComposite({
    namespace: 'measurement-test',
    type: 'inner',
    schema: schema('inner').extend({ child: ChildSchema }),
    prepare: source => source,
    layout: (_node, request, context) => {
      const generated = { namespace: 'measurement-test', type: 'cached-leaf' };
      const candidate =
        mode === 'source'
          ? context.selectSourceChild(['child'])
          : mode === 'bound'
            ? context.bindChild(generated, [{ path: [], input: 'ready' }])
            : generated;
      const probe = context.tryMeasureChild(
        context.getOrCreateChild('child:0', () => candidate),
        naturalLayoutProposal,
        'x',
      );
      if (probe.kind === 'failed') return context.raise(probe.failure);
      seen.push(probe.result.width);
      return {
        kind: 'layout',
        layout: { allocationBounds: { x: 0, y: 0, width: 0, height: 0 }, outputInput: undefined },
      };
    },
    compose: (_node, chosen, context) => ({ children: [context.selectSourceChild(['child'])] }),
  });
  const outer = defineComposite({
    namespace: 'measurement-test',
    type: 'outer',
    schema: schema('outer').extend({ child: ChildSchema }),
    prepare: source => source,
    layout: (_node, request, context) => {
      const child = context.selectSourceChild(['child']);
      const first = context.tryLayoutChild(
        context.getOrCreateChild('child:0', () => child),
        naturalLayoutProposal,
      );
      if (first.kind === 'failed') return context.raise(first.failure);
      const second = context.tryLayoutChild(
        context.getOrCreateChild('child:0', () => child),
        { x: { kind: 'exact', value: 50 }, y: naturalLayoutProposal.y },
      );
      if (second.kind === 'failed') return context.raise(second.failure);
      expect(context.getSlotSize(second.result).width).toBe(50);
      return {
        kind: 'layout',
        layout: {
          allocationBounds: context.getAllocationBounds(second.result),
          placements: [{ layout: second.result }],
          outputInput: undefined,
        },
      };
    },
    compose: (_node, chosen, context) => ({ children: [context.placeChild(chosen.placements![0].layout)] }),
  });
  const ir = {
    version: 1 as const,
    type: 'scene' as const,
    children: [
      {
        namespace: 'measurement-test',
        type: 'outer',
        child: {
          namespace: 'measurement-test',
          type: 'inner',
          child: { namespace: 'measurement-test', type: 'cached-leaf' },
        },
      },
    ],
  };
  compileTestResult(ir, { composites: [leaf, inner, outer] });
  expect(seen).toEqual([37, 37]);
  expect(queries).toBe(1);
  expect(full).toBe(1);
  compileTestResult(ir, { composites: [leaf, inner, outer] });
  expect(queries).toBe(2);
  expect(full).toBe(2);
});

it('不缓存可恢复的故障或发布来自仅大小候选者的警告', () => {
  let attempts = 0;
  const warnings: Array<string> = [];
  const leaf = defineComposite({
    namespace: 'measurement-test',
    type: 'retry',
    schema: schema('retry'),
    prepare: source => source,
    layout: (_node, request, context) => {
      attempts++;
      if (attempts === 1) throw new Error('external measurement failure');
      context.warn('candidate-only', 'Discarded candidate');
      return { kind: 'contribution', contribution: { axis: 'x', width: 12 } };
    },
    compose: () => ({ children: [] }),
  });
  const parent = defineComposite({
    namespace: 'measurement-test',
    type: 'retry-parent',
    schema: schema('retry-parent'),
    prepare: source => source,
    layout: (_node, request, context) => {
      const child = { namespace: 'measurement-test', type: 'retry' };
      const failed = context.tryMeasureChild(
        context.getOrCreateChild('child:0', () => child),
        naturalLayoutProposal,
        'x',
      );
      expect(failed.kind).toBe('failed');
      expect(failed).not.toHaveProperty('intrinsicMinimum');
      const result = context.tryMeasureChild(
        context.getOrCreateChild('child:0', () => child),
        naturalLayoutProposal,
        'x',
      );
      expect(result).toStrictEqual({ kind: 'resolved', result: { axis: 'x', width: 12 } });
      expect(
        context.tryMeasureChild(
          context.getOrCreateChild('child:0', () => child),
          naturalLayoutProposal,
          'x',
        ),
      ).toStrictEqual(result);
      return {
        kind: 'layout',
        layout: { allocationBounds: { x: 0, y: 0, width: 0, height: 0 }, outputInput: undefined },
      };
    },
    compose: (_node, _chosen, _context) => ({ children: [] }),
  });
  compileTestResult(
    { version: 1, type: 'scene', children: [{ namespace: 'measurement-test', type: 'retry-parent' }] },
    { composites: [leaf, parent], onWarn: warning => warnings.push(warning.code) },
  );
  expect(attempts).toBe(2);
  expect(warnings).toEqual([]);
});

it('分隔作用域环境并接受非 JSON 运行时绑定', () => {
  const widths: Array<number> = [];
  const leaf = defineComposite({
    namespace: 'measurement-test',
    type: 'environment-leaf',
    schema: schema('environment-leaf'),
    prepare: source => source,
    layout: (_node, request, context) => {
      const measured = context.measureTextBlock({ text: 'ab' });
      const width = Number(context.runtimeInput) + (measured.height > 20 ? 10 : 0);
      return { kind: 'contribution', contribution: { axis: 'x', width } };
    },
    compose: () => ({ children: [] }),
  });
  const parent = defineComposite({
    namespace: 'measurement-test',
    type: 'environment-parent',
    schema: schema('environment-parent').extend({ child: ChildSchema }),
    prepare: source => source,
    layout: (_node, request, context) => {
      const bound = context.selectSourceChild(['child']);
      const tall = context.withScope({ defaults: { node: { layout: { lineHeight: 30 } } } });
      for (const [key, scoped] of [
        ['base', context],
        ['tall', tall],
        ['base-2', context],
      ] as const) {
        const result = scoped.tryMeasureChild(
          scoped.getOrCreateChild(key, () => bound),
          naturalLayoutProposal,
          'x',
        );
        if (result.kind === 'failed') return scoped.raise(result.failure);
        widths.push(result.result.width);
      }
      return {
        kind: 'layout',
        layout: { allocationBounds: { x: 0, y: 0, width: 0, height: 0 }, outputInput: undefined },
      };
    },
    compose: (_node, _chosen, _context) => ({ children: [] }),
  });
  const ir = {
    version: 1 as const,
    type: 'scene' as const,
    children: [
      {
        namespace: 'measurement-test',
        type: 'environment-parent',
        child: { namespace: 'measurement-test', type: 'environment-leaf' },
      },
    ],
  };
  compileTestResult(ir, {
    composites: [leaf, parent],
    compositeInputs: createCompositeInputBindings(ir, [{ path: ['children', 0, 'child'], input: 7n }]),
  });
  expect(widths).toEqual([7, 17, 7]);
});

it.each([
  { axis: 'y' as const, height: 10 },
  { axis: 'x' as const, width: Infinity },
  { axis: 'x' as const, width: -1 },
])('抛出无效的贡献而不是返回可恢复的失败：%j', contribution => {
  const leaf = defineComposite({
    namespace: 'measurement-test',
    type: 'fatal',
    schema: schema('fatal'),
    prepare: source => source,
    layout: (_source, _request, _ctx) => ({ kind: 'contribution', contribution }),
    compose: () => ({ children: [] }),
  });
  const host = defineComposite({
    namespace: 'measurement-test',
    type: 'fatal-host',
    schema: schema('fatal-host'),
    prepare: source => source,
    layout: (_node, request, context) => {
      context.tryMeasureChild(
        context.getOrCreateChild('child:0', () => ({ namespace: 'measurement-test', type: 'fatal' })),
        naturalLayoutProposal,
        'x',
      );
      return {
        kind: 'layout',
        layout: { allocationBounds: { x: 0, y: 0, width: 0, height: 0 }, outputInput: undefined },
      };
    },
    compose: (_node, _chosen, _context) => ({ children: [] }),
  });
  expect(() =>
    compileTestResult(
      { version: 1, type: 'scene', children: [{ namespace: 'measurement-test', type: 'fatal-host' }] },
      { composites: [host, leaf] },
    ),
  ).toThrow();
});

it.each([false, true])('保持不同源位置的相同编写对象独立：nested=%s', nested => {
  let calls = 0;
  const leaf = defineComposite({
    namespace: 'measurement-test',
    type: 'position-leaf',
    schema: schema('position-leaf'),
    prepare: source => source,
    layout: (_source, _request, _ctx) => {
      calls++;
      return { kind: 'contribution', contribution: { axis: 'x', width: 12 } };
    },
    compose: () => ({ children: [] }),
  });
  const wrapper = defineComposite({
    namespace: 'measurement-test',
    type: 'position-wrapper',
    schema: schema('position-wrapper').extend({ child: ChildSchema }),
    prepare: source => source,
    layout: (_node, request, context) => {
      const measured = context.tryMeasureChild(
        context.getOrCreateChild('child:0', () => context.selectSourceChild(['child'])),
        naturalLayoutProposal,
        'x',
      );
      if (measured.kind === 'failed') return context.raise(measured.failure);
      return { kind: 'contribution', contribution: measured.result };
    },
    compose: () => ({ children: [] }),
  });
  const host = defineComposite({
    namespace: 'measurement-test',
    type: 'position-host',
    schema: schema('position-host').extend({ first: ChildSchema, second: ChildSchema }),
    prepare: source => source,
    layout: (_node, request, context) => {
      for (const key of ['first', 'second']) {
        const child = context.selectSourceChild([key]);
        for (let i = 0; i < 2; i++) {
          expect(
            context.tryMeasureChild(
              context.getOrCreateChild(key, () => child),
              naturalLayoutProposal,
              'x',
            ),
          ).toEqual({
            kind: 'resolved',
            result: { axis: 'x', width: 12 },
          });
        }
      }
      return {
        kind: 'layout',
        layout: { allocationBounds: { x: 0, y: 0, width: 0, height: 0 }, outputInput: undefined },
      };
    },
    compose: (_node, _chosen, _context) => ({ children: [] }),
  });
  const leafSource = { namespace: 'measurement-test', type: 'position-leaf' };
  const child = nested ? { namespace: 'measurement-test', type: 'position-wrapper', child: leafSource } : leafSource;
  compileTestResult(
    {
      version: 1,
      type: 'scene',
      children: [{ namespace: 'measurement-test', type: 'position-host', first: child, second: child }],
    },
    { composites: [host, leaf, wrapper] },
  );
  expect(calls).toBe(2);
});

it('尺寸查询不构造输出，仅最终选择发布一次', () => {
  let calls = 0;
  const leaf = defineComposite({
    namespace: 'measurement-test',
    type: 'fallback',
    schema: schema('fallback'),
    prepare: source => source,
    layout: (_, request, ctx) => {
      const item = ctx.getOrCreateChild('text', () => ({ type: 'node', text: 'visible', position: [0, 0] }));
      if (request.kind === 'contribution') {
        const size = ctx.tryMeasureChild(item, request.proposal, request.axis);
        if (size.kind === 'failed') return ctx.raise(size.failure);
        return { kind: 'contribution', contribution: size.result };
      }
      const local = ctx.tryLayoutChild(item, request.proposal);
      if (local.kind === 'failed') return ctx.raise(local.failure);
      return {
        kind: 'layout',
        layout: { allocationBounds: ctx.getAllocationBounds(local.result), outputInput: undefined },
      };
    },
    compose: () => {
      calls++;
      return {
        children: [
          {
            type: 'node' as const,
            id: 'selected',
            position: [0, 0] as [number, number],
            text: 'visible',
            style: {
              fill: {
                kind: 'linearGradient' as const,
                stops: [
                  { offset: 0, color: '#f00' },
                  { offset: 1, color: '#00f' },
                ],
              },
            },
          },
        ],
      };
    },
  });
  const host = defineComposite({
    namespace: 'measurement-test',
    type: 'fallback-host',
    schema: schema('fallback-host').extend({ child: ChildSchema }),
    prepare: source => source,
    layout: (_node, request, context) => {
      const child = context.selectSourceChild(['child']);
      const first = context.tryMeasureChild(
        context.getOrCreateChild('child:0', () => child),
        naturalLayoutProposal,
        'x',
      );
      expect(first.kind).toBe('resolved');
      expect(first).not.toHaveProperty('intrinsicMinimum');
      expect(
        context.tryMeasureChild(
          context.getOrCreateChild('child:0', () => child),
          naturalLayoutProposal,
          'x',
        ),
      ).toStrictEqual(first);
      expect(calls).toBe(0);
      const final = context.tryLayoutChild(
        context.getOrCreateChild('child:0', () => child),
        naturalLayoutProposal,
      );
      if (final.kind === 'failed') return context.raise(final.failure);
      return {
        kind: 'layout',
        layout: {
          allocationBounds: context.getAllocationBounds(final.result),
          placements: [{ layout: final.result }],
          outputInput: undefined,
        },
      };
    },
    compose: (_node, chosen, context) => ({ children: [context.placeChild(chosen.placements![0].layout)] }),
  });
  const output = compileTestResultWithArtifacts(
    {
      version: 1,
      type: 'scene',
      children: [
        {
          namespace: 'measurement-test',
          type: 'fallback-host',
          child: { namespace: 'measurement-test', type: 'fallback' },
        },
      ],
    },
    { composites: [host, leaf] },
  );
  const expected = compileTestResultWithArtifacts(
    { version: 1, type: 'scene', children: [{ namespace: 'measurement-test', type: 'fallback' }] },
    { composites: [leaf] },
  );
  expect(output.scene).toEqual(expected.scene);
  expect(output.artifacts).toHaveLength(expected.artifacts.length);
  expect(calls).toBe(2);
});

it('在祖先命名空间更改后重新计算依赖于引用的大小', () => {
  const widths: Array<number> = [];
  const query = defineComposite({
    namespace: 'measurement-test',
    type: 'reference-query',
    schema: schema('reference-query').extend({ child: ChildSchema }),
    prepare: source => source,
    layout: (_node, request, context) => {
      const result = context.tryMeasureChild(
        context.getOrCreateChild('child:0', () => context.selectSourceChild(['child'])),
        naturalLayoutProposal,
        'x',
      );
      if (result.kind === 'failed') return context.raise(result.failure);
      widths.push(result.result.width);
      return {
        kind: 'layout',
        layout: { allocationBounds: { x: 0, y: 0, width: 0, height: 0 }, outputInput: undefined },
      };
    },
    compose: (_node, _chosen, _context) => ({ children: [] }),
  });
  const inner = defineComposite({
    namespace: 'measurement-test',
    type: 'reference-inner',
    schema: schema('reference-inner').extend({ child: ChildSchema }),
    prepare: source => source,
    layout: (_node, request, _context) => ({
      kind: 'layout',
      layout: { allocationBounds: { x: 0, y: 0, width: 0, height: 0 }, outputInput: request.proposal },
    }),
    compose: (_node, chosen, context) => ({
      children: [
        {
          type: 'node',
          id: 'target',
          position: [chosen.outputInput.x.kind === 'exact' ? chosen.outputInput.x.value : 0, 0],
        },
        context.selectSourceChild(['child']),
      ],
    }),
  });
  const outer = defineComposite({
    namespace: 'measurement-test',
    type: 'reference-outer',
    schema: schema('reference-outer').extend({ child: ChildSchema }),
    prepare: source => source,
    layout: (_node, request, context) => {
      for (const width of [20, 40]) {
        const probe = context.tryLayoutChild(
          context.getOrCreateChild('child:0', () => context.selectSourceChild(['child'])),
          {
            x: { kind: 'exact', value: width },
            y: naturalLayoutProposal.y,
          },
        );
        if (probe.kind === 'failed') return context.raise(probe.failure);
        const visual = context.tryMeasureVisualBounds(probe.result);
        if (visual.kind === 'failed') return context.raise(visual.failure);
      }
      return {
        kind: 'layout',
        layout: { allocationBounds: { x: 0, y: 0, width: 0, height: 0 }, outputInput: undefined },
      };
    },
    compose: (_node, _chosen, _context) => ({ children: [] }),
  });
  compileTestResult(
    {
      version: 1,
      type: 'scene',
      children: [
        {
          namespace: 'measurement-test',
          type: 'reference-outer',
          child: {
            namespace: 'measurement-test',
            type: 'reference-inner',
            child: {
              namespace: 'measurement-test',
              type: 'reference-query',
              child: {
                type: 'path',
                children: [
                  { type: 'step', kind: 'move', to: [0, 0] },
                  { type: 'step', kind: 'line', to: { id: 'target', anchor: 'center' } },
                ],
              },
            },
          },
        },
      ],
    },
    { composites: [outer, inner, query] },
  );
  expect(widths).toEqual([20, 40]);
});

it('同一绑定子图在不同局部 defaults 下独立测量且不修改父环境', () => {
  const parent = defineComposite({
    namespace: 'measurement-test',
    type: 'scoped',
    schema: schema('scoped'),
    prepare: source => source,
    layout: (_node, request, context) => {
      const child = context.bindChild({ type: 'node', text: 'X' }, []);
      const width = (view: typeof context, key = 'base') => {
        const measured = view.tryMeasureChild(
          view.getOrCreateChild(key, () => child),
          naturalLayoutProposal,
          'x',
        );
        if (measured.kind === 'failed') return view.raise(measured.failure);
        return measured.result.width;
      };
      const initial = width(context);
      for (const minimum of [180, 240, 180]) {
        const view = context.withScope({
          defaults: { node: { layout: { minimumSize: { width: minimum, height: 20 } } } },
        });
        expect(width(view, String(minimum))).toBe(minimum);
      }
      expect(width(context)).toBe(initial);
      return {
        kind: 'layout',
        layout: { allocationBounds: { x: 0, y: 0, width: 0, height: 0 }, outputInput: undefined },
      };
    },
    compose: (_node, _chosen, _context) => ({ children: [] }),
  });
  compileTestResult(
    { version: 1, type: 'scene', children: [{ namespace: 'measurement-test', type: 'scoped' }] },
    { composites: [parent] },
  );
});

it('按实例和 Object.is 参数复用事实，失败不提交，递归求值拒绝', () => {
  const key = createCompositeContextKey<number>('height');
  let attempts = 0;
  const parent = defineComposite({
    namespace: 'measurement-test',
    type: 'fact',
    schema: schema('fact'),
    prepare: source => source,
    layout: (_, request, ctx) => {
      const fact = ctx.getOrCreateLayoutFact;
      const compute = (x: number) => fact(key, [x], () => ++attempts);
      expect(() => fact(key, [0], () => compute(0))).toThrow(/recursive/i);
      expect(() =>
        fact(key, [0], () => {
          throw Error('aborted');
        }),
      ).toThrow('aborted');
      const first = compute(0);
      expect(compute(0)).toBe(first);
      expect(compute(-0)).toBe(first + 1);
      expect(compute(NaN)).toBe(compute(NaN));
      return {
        kind: 'layout',
        layout: { allocationBounds: { x: 0, y: 0, width: 0, height: 0 }, outputInput: undefined },
      };
    },
    compose: (_source, _chosen, _ctx) => ({ children: [] }),
  });
  const child = { namespace: 'measurement-test', type: 'fact' };
  compileTestResult({ version: 1, type: 'scene', children: [child, child] }, { composites: [parent] });
  expect(attempts).toBe(6);
});
it('自然值命中不会替代独立 minimum 请求，负零归零', () => {
  const modes: Array<string> = [];
  const leaf = defineComposite({
    namespace: 'measurement-test',
    type: 'minimum',
    schema: schema('minimum'),
    prepare: source => source,
    layout: (_ir, request, _ctx) => {
      const y = request.proposal.y;
      if (y.kind !== 'intrinsic') throw Error('unexpected proposal');
      modes.push(y.mode);
      return {
        kind: 'contribution',
        contribution: { axis: 'y', height: y.mode === 'minimum' ? -0 : 12 },
      };
    },
    compose: () => ({ children: [] }),
  });
  const parent = defineComposite({
    namespace: 'measurement-test',
    type: 'minimum-host',
    schema: schema('minimum-host'),
    prepare: source => source,
    layout: (_ir, request, ctx) => {
      const child = ctx.bindChild({ namespace: 'measurement-test', type: 'minimum' }, []);
      for (let i = 0; i < 2; i++)
        expect(
          ctx.tryMeasureChild(
            ctx.getOrCreateChild('child:0', () => child),
            naturalLayoutProposal,
            'y',
          ),
        ).toStrictEqual({
          kind: 'resolved',
          result: { axis: 'y', height: 12 },
        });
      expect(
        ctx.tryMeasureChild(
          ctx.getOrCreateChild('child:0', () => child),
          { ...naturalLayoutProposal, y: { kind: 'intrinsic', mode: 'minimum' } },
          'y',
        ),
      ).toStrictEqual({ kind: 'resolved', result: { axis: 'y', height: 0 } });
      return {
        kind: 'layout',
        layout: { allocationBounds: { x: 0, y: 0, width: 0, height: 0 }, outputInput: undefined },
      };
    },
    compose: (_ir, _chosen, _ctx) => ({ children: [] }),
  });
  compileTestResult(
    { version: 1, type: 'scene', children: [{ namespace: 'measurement-test', type: 'minimum-host' }] },
    { composites: [parent, leaf] },
  );
  expect(modes).toEqual(['natural', 'minimum']);
});

it.each([0, 37])('直接 Node 的 x/y 贡献复用同一正文与外框，只有选中后才发射（%i°）', rotate => {
  const rectangle = BUILTIN_SHAPES.get('rectangle')!;
  const shape = {
    ...rectangle,
    name: 'counted',
    computeCircumscribedGeometry: vi.fn(rectangle.computeCircumscribedGeometry),
    emit: vi.fn(rectangle.emit),
  };
  const child: IRNode = {
    type: 'node',
    position: [12, 24],
    rotate,
    shape: 'counted',
    layout: { margin: 3, padding: 2 },
    text: 'body',
    label: { text: 'outside', position: 'bottom' },
  };
  const snapshots: Array<[number, number]> = [];
  const parent = defineComposite({
    namespace: 'measurement-test',
    type: 'direct',
    schema: schema('direct'),
    prepare: source => source,
    layout: (_, request, context) => {
      const measured = context.tryMeasureChild(
        context.getOrCreateChild('child:0', () => child),
        naturalLayoutProposal,
        'both',
      );
      if (measured.kind === 'failed') return context.raise(measured.failure);
      const second = context.tryMeasureChild(
        context.getOrCreateChild('child:0', () => child),
        { ...naturalLayoutProposal, y: { kind: 'exact', value: 7 } },
        'y',
      );
      if (second.kind === 'failed') return context.raise(second.failure);
      snapshots.push([shape.computeCircumscribedGeometry.mock.calls.length, shape.emit.mock.calls.length]);
      const full = context.tryLayoutChild(
        context.getOrCreateChild('child:0', () => child),
        naturalLayoutProposal,
      );
      if (full.kind === 'failed') return context.raise(full.failure);
      expect(second.result).toEqual({ axis: 'y', height: 7 });
      expect(measured.result).toEqual({
        axis: 'both',
        width: context.getAllocationBounds(full.result).width,
        height: context.getAllocationBounds(full.result).height,
      });
      return {
        kind: 'layout',
        layout: {
          allocationBounds: context.getAllocationBounds(full.result),
          placements: [{ layout: full.result }],
          outputInput: undefined,
        },
      };
    },
    compose: (_, chosen, context) => ({ children: [context.placeChild(chosen.placements![0].layout)] }),
  });
  const options = { shapes: [shape], padding: 0 };
  const result = compileTestResult(
    { version: 1, type: 'scene', children: [{ namespace: 'measurement-test', type: 'direct' }] },
    { ...options, composites: [parent] },
  );
  expect(snapshots).toEqual([[1, 0]]);
  expect(shape.computeCircumscribedGeometry).toHaveBeenCalledTimes(1);
  expect(shape.emit).toHaveBeenCalledTimes(1);
  expect(result.scene).toEqual(compileTestResult({ version: 1, type: 'scene', children: [child] }, options).scene);
});

it('中心正文只在自然尺寸容纳得下时续用，窄槽重排且不污染后续宽槽', () => {
  const rectangle = BUILTIN_SHAPES.get('rectangle')!;
  const shape = {
    ...rectangle,
    name: 'wrap-count',
    computeCircumscribedGeometry: vi.fn(rectangle.computeCircumscribedGeometry),
    emit: vi.fn(rectangle.emit),
  };
  const child: IRNode = {
    type: 'node',
    position: [0, 0],
    shape: 'wrap-count',
    layout: { margin: 0, padding: 0 },
    text: 'hello hello hello',
  };
  const parent = defineComposite({
    namespace: 'measurement-test',
    type: 'fit',
    schema: schema('fit'),
    prepare: source => source,
    layout: (_, request, context) => {
      const height = (width?: number) => {
        const answer = context.tryMeasureChild(
          context.getOrCreateChild('child:0', () => child),
          width === undefined
            ? naturalLayoutProposal
            : { x: { kind: 'exact', value: width }, y: naturalLayoutProposal.y },
          'y',
        );
        if (answer.kind === 'failed') return context.raise(answer.failure);
        expect(answer.result.axis).toBe('y');
        return answer.result.height;
      };
      const natural = height();
      expect(height(800)).toBe(natural);
      expect(shape.computeCircumscribedGeometry).toHaveBeenCalledTimes(1);
      expect(height(50)).toBeGreaterThan(natural);
      const calls = shape.computeCircumscribedGeometry.mock.calls.length;
      expect(height(900)).toBe(natural);
      expect(shape.computeCircumscribedGeometry).toHaveBeenCalledTimes(calls);
      expect(shape.emit).not.toHaveBeenCalled();
      return {
        kind: 'layout',
        layout: { allocationBounds: { x: 0, y: 0, width: 0, height: 0 }, outputInput: undefined },
      };
    },
    compose: (_source, _chosen, _context) => ({ children: [child] }),
  });
  compileTestResult(
    { version: 1, type: 'scene', children: [{ namespace: 'measurement-test', type: 'fit' }] },
    { shapes: [shape], composites: [parent] },
  );
  expect(shape.emit).toHaveBeenCalledTimes(1);
});

it('即使投影到固定槽也不能掩盖主体占位溢出', () => {
  const parent = defineComposite({
    namespace: 'measurement-test',
    type: 'overflow',
    schema: schema('overflow'),
    prepare: source => source,
    layout: (_, request, context) => {
      const child: IRNode = {
        type: 'node',
        position: [0, 0],
        shape: 'rectangle',
        layout: { minimumSize: { width: Number.MAX_VALUE, height: 2 }, margin: Number.MAX_VALUE },
      };
      context.tryMeasureChild(
        context.getOrCreateChild('child:0', () => child),
        { x: { kind: 'exact', value: 12 }, y: { kind: 'exact', value: 12 } },
        'both',
      );
      return {
        kind: 'layout',
        layout: { allocationBounds: { x: 0, y: 0, width: 0, height: 0 }, outputInput: undefined },
      };
    },
    compose: (_source, _chosen, _context) => ({ children: [] }),
  });
  expect(() =>
    compileTestResult(
      { version: 1, type: 'scene', children: [{ namespace: 'measurement-test', type: 'overflow' }] },
      { composites: [parent] },
    ),
  ).toThrow(/allocationBounds/);
});

it('省略位置和最终提案时仍沿用自然正文', () => {
  const rect = BUILTIN_SHAPES.get('rectangle')!;
  const shape = {
    ...rect,
    name: 'default-center',
    computeCircumscribedGeometry: vi.fn(rect.computeCircumscribedGeometry),
    emit: vi.fn(rect.emit),
  };
  const child: IRNode = { type: 'node', shape: shape.name, text: 'hello' };
  const parent = defineComposite({
    namespace: 'measurement-test',
    type: 'default-center',
    schema: schema('default-center'),
    prepare: source => source,
    layout: (_, request, context) => {
      const answer = context.tryMeasureChild(
        context.getOrCreateChild('child:0', () => child),
        naturalLayoutProposal,
        'both',
      );
      if (answer.kind === 'failed') return context.raise(answer.failure);
      expect(shape.emit).not.toHaveBeenCalled();
      return {
        kind: 'layout',
        layout: { allocationBounds: { x: 0, y: 0, width: 0, height: 0 }, outputInput: undefined },
      };
    },
    compose: (_source, _chosen, _context) => ({ children: [child] }),
  });
  compileTestResult(
    { version: 1, type: 'scene', children: [{ namespace: 'measurement-test', type: 'default-center' }] },
    { shapes: [shape], composites: [parent] },
  );
  expect(shape.computeCircumscribedGeometry).toHaveBeenCalledTimes(1);
  expect(shape.emit).toHaveBeenCalledTimes(1);
});

it('纯贡献不取得产物权限；需要展开子项算占位时也只调用一次提供者', () => {
  const visits: Array<string> = [];
  const leaf = defineComposite({
    namespace: 'measurement-test',
    type: 'nested',
    schema: schema('nested'),
    prepare: source => source,
    compose: () => {
      throw new Error('Unexpected output');
    },
    layout: (_, request, context) => {
      visits.push('nested');
      expect(context).not.toHaveProperty('shouldCaptureArtifacts');
      context.warn('discarded', 'must not escape');
      const child = context.getOrCreateChild('computed', () => ({ type: 'node', text: 'computed once' }));
      const size = context.tryMeasureChild(child, request.proposal, 'x');
      if (size.kind === 'failed') return context.raise(size.failure);
      return { kind: 'contribution', contribution: size.result };
    },
  });
  const child = defineComposite({
    namespace: 'measurement-test',
    type: 'delegate',
    schema: schema('delegate'),
    prepare: source => source,
    layout: (_, request, context) => {
      visits.push('delegate');
      expect(context).not.toHaveProperty('shouldCaptureArtifacts');
      const probe = context.tryMeasureChild(
        context.getOrCreateChild('child:0', () => ({ namespace: 'measurement-test', type: 'nested' })),
        naturalLayoutProposal,
        'x',
      );
      if (probe.kind === 'failed') return context.raise(probe.failure);
      return { kind: 'contribution', contribution: probe.result };
    },
    compose: () => ({ children: [] }),
  });
  const parent = defineComposite({
    namespace: 'measurement-test',
    type: 'wrapper',
    schema: schema('wrapper'),
    prepare: source => source,
    layout: (_, request, context) => {
      expect(context).not.toHaveProperty('shouldCaptureArtifacts');
      const probe = context.tryMeasureChild(
        context.getOrCreateChild('child:0', () => ({ namespace: 'measurement-test', type: 'delegate' })),
        naturalLayoutProposal,
        'x',
      );
      if (probe.kind === 'failed') return context.raise(probe.failure);
      expect(probe.result.width).toBeGreaterThan(0);
      return {
        kind: 'layout',
        layout: { allocationBounds: { x: 0, y: 0, width: 0, height: 0 }, outputInput: undefined },
      };
    },
    compose: (_source, _chosen, _context) => ({ children: [] }),
  });
  const warnings: Array<string> = [];
  compileTestResultWithArtifacts(
    { version: 1, type: 'scene', children: [{ namespace: 'measurement-test', type: 'wrapper' }] },
    { composites: [parent, child, leaf], onWarn: w => warnings.push(w.code) },
  );
  expect(visits).toEqual(['delegate', 'nested']);
  expect(warnings).toEqual([]);
});

it.each([false, true])('Path 占位只调用布局，选中后沿用几何（Scope：%s）', scoped => {
  const layout = vi.spyOn(pathGeometry, 'lowerPathGeometry');
  const emit = vi.spyOn(pathEmit, 'emitPath');
  onTestFinished(() => {
    layout.mockRestore();
    emit.mockRestore();
  });
  const path: IRPath = {
    type: 'path',
    children: [
      { type: 'step', kind: 'move', to: [0, 0] },
      { type: 'step', kind: 'line', to: [20, 10] },
    ],
  };
  const child = scoped ? { type: 'scope' as const, children: [path] } : path;
  const parent = defineComposite({
    namespace: 'measurement-test',
    type: 'paths',
    schema: schema('paths'),
    prepare: source => source,
    layout: (_, request, context) => {
      for (const axis of ['x', 'y'] as const) {
        const result = context.tryMeasureChild(
          context.getOrCreateChild('child:0', () => child),
          naturalLayoutProposal,
          axis,
        );
        if (result.kind === 'failed') return context.raise(result.failure);
        expect(result.result).toEqual(axis === 'x' ? { axis, width: 20 } : { axis, height: 10 });
      }
      expect(layout).toHaveBeenCalledTimes(1);
      expect(emit).not.toHaveBeenCalled();
      const final = context.tryLayoutChild(
        context.getOrCreateChild('child:0', () => child),
        naturalLayoutProposal,
      );
      if (final.kind === 'failed') return context.raise(final.failure);
      return {
        kind: 'layout',
        layout: {
          allocationBounds: context.getAllocationBounds(final.result),
          placements: [{ layout: final.result }],
          outputInput: undefined,
        },
      };
    },
    compose: (_, chosen, context) => ({ children: [context.placeChild(chosen.placements![0].layout)] }),
  });
  compileTestResult(
    { type: 'scene', version: 1, children: [{ namespace: 'measurement-test', type: 'paths' }] },
    { composites: [parent] },
  );
  expect(layout).toHaveBeenCalledTimes(1);
  expect(emit).toHaveBeenCalledTimes(1);
});

const runAxes = (check: (ctx: CompositeLayoutContext, child: CompositeChildHandle) => void, failAxis = 'both') => {
  const calls: Array<string> = [];
  const leaf = defineComposite({
    namespace: 'measurement-test',
    type: 'axis',
    schema: schema('axis'),
    prepare: s => s,
    layout: (_, request) => {
      if (request.kind === 'layout')
        return {
          kind: 'layout',
          layout: { allocationBounds: { x: 0, y: 0, width: 10, height: 20 }, outputInput: undefined },
        };
      const { axis } = request;
      calls.push(axis);
      if (axis === failAxis) throw Error('independent failure');
      if (axis === 'x') {
        return {
          kind: 'contribution',
          contribution: { axis, width: 10 },
        };
      }
      return {
        kind: 'contribution',
        contribution: axis === 'both' ? { axis, width: 10, height: 20 } : { axis, height: 20 },
      };
    },
    compose: () => ({ children: [] }),
  });
  const host = defineComposite({
    namespace: 'measurement-test',
    type: 'axis-host',
    schema: schema('axis-host'),
    prepare: s => s,
    layout: (_, request, ctx) => {
      check(
        ctx,
        ctx.getOrCreateChild('axis', () => ({ namespace: 'measurement-test', type: 'axis' })),
      );
      return {
        kind: 'layout',
        layout: { allocationBounds: { x: 0, y: 0, width: 0, height: 0 }, outputInput: undefined },
      };
    },
    compose: () => ({ children: [] }),
  });
  compileTestResult(
    { version: 1, type: 'scene', children: [{ namespace: 'measurement-test', type: 'axis-host' }] },
    { composites: [host, leaf] },
  );
  return calls;
};
it('两个单轴成功仍可双轴失败，反向同样独立', () => {
  expect(
    runAxes((ctx, h) => {
      for (const axis of ['x', 'y', 'both'] as const)
        expect(ctx.tryMeasureChild(h, naturalLayoutProposal, axis).kind).toBe(axis === 'both' ? 'failed' : 'resolved');
    }),
  ).toEqual(['x', 'y', 'both']);
  expect(
    runAxes((ctx, h) => {
      ctx.tryMeasureChild(h, naturalLayoutProposal, 'both');
      expect(ctx.tryMeasureChild(h, naturalLayoutProposal, 'y').kind).toBe('failed');
    }, 'y'),
  ).toEqual(['both', 'y']);
});

it('独立缓存每个轴的成功值，同提案同轴只求一次', () => {
  expect(
    runAxes((ctx, h) => {
      for (const axis of ['both', 'x', 'y', 'x', 'both', 'y'] as const)
        expect(ctx.tryMeasureChild(h, naturalLayoutProposal, axis).kind).toBe('resolved');
    }, 'none'),
  ).toEqual(['both', 'x', 'y']);
});

it('纯绘制子项在独立测量时按所问轴返回零贡献', () => {
  runAxes(ctx => {
    const paint = ctx.getOrCreateChild('paint', () => ({
      type: 'node',
      text: 'label',
      position: [0, 0],
      paintOnly: true,
    }));
    expect(ctx.tryLayoutChild(paint, naturalLayoutProposal).kind).toBe('resolved');
    for (const result of [
      { axis: 'x', width: 0 },
      { axis: 'y', height: 0 },
      { axis: 'both', width: 0, height: 0 },
    ] as const)
      expect(ctx.tryMeasureChild(paint, naturalLayoutProposal, result.axis)).toEqual({ kind: 'resolved', result });
  });
});
