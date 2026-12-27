import { expect, it } from 'vitest';
import { literal } from 'zod';

import {
  CompositeBaseSchema,
  NodeSchema,
  createCompositeContextKey,
  defineComposite,
  definePath,
  PathBaseSchema,
  naturalLayoutProposal,
} from '../../../../core/src';
import type {
  CompositeChildHandle,
  CompositeLayoutContext,
  CompositeLayoutResult,
  LayoutChildHandle,
} from '../../../../core/src';
import { compileTestResult } from '../../helpers/compilation';

const schema = <const T extends string>(type: T) =>
  CompositeBaseSchema.extend({ namespace: literal('selection'), type: literal(type) });
const allocationBounds = { x: 0, y: 0, width: 12, height: 15 };
const metric = createCompositeContextKey<number>('selection.metric');
const scene = { version: 1, type: 'scene', children: [{ namespace: 'selection', type: 'parent' }] } as const;
it('同位置多提案只声明一次，未选候选不执行输出，正式放置不再求解', () => {
  const log: Array<string> = [];
  let expired: CompositeLayoutContext | undefined;
  let expiredChild: CompositeChildHandle | undefined;
  const leaf = defineComposite({
    namespace: 'selection',
    type: 'leaf',
    schema: schema('leaf'),
    prepare: () => {
      log.push('structure');
      return 7;
    },
    layout: (value, request, ctx): CompositeLayoutResult<number> => {
      log.push(request.kind);
      if (request.kind === 'contribution') return { kind: 'contribution', contribution: { axis: 'x', width: 12 } };
      return {
        kind: 'layout',
        layout: { allocationBounds, projection: ctx.createLayoutProjection(metric, value), outputInput: value },
      };
    },
    compose: (_, { outputInput }) => {
      log.push('emit:' + outputInput);
      return { children: [{ type: 'node', position: [0, 0], text: 'selected' }] };
    },
  });
  const parent = defineComposite({
    namespace: 'selection',
    type: 'parent',
    schema: schema('parent'),
    prepare: (_, ctx) => ctx.getOrCreateChild('content', () => ({ namespace: 'selection', type: 'leaf' })),
    layout: (handle, { proposal }, ctx): CompositeLayoutResult<LayoutChildHandle> => {
      expired = ctx;
      expiredChild = handle;
      expect(
        ctx.getOrCreateChild('content', () => {
          throw new Error('must not run');
        }),
      ).toBe(handle);
      const exact = { ...proposal, x: { kind: 'exact' as const, value: 30 } };
      expect(ctx.tryMeasureChild(handle, exact, 'x')).toEqual({
        kind: 'resolved',
        result: { axis: 'x', width: 30 },
      });
      const first = ctx.tryLayoutChild(handle, exact);
      if (first.kind === 'failed') return ctx.raise(first.failure);
      expect(ctx.getSlotSize(first.result).width).toBe(30);
      const second = ctx.tryLayoutChild(handle, proposal);
      if (second.kind === 'failed') return ctx.raise(second.failure);
      expect(ctx.getChildProjection(second.result, metric)).toBe(7);
      expect(ctx.getAllocationBounds(second.result)).toEqual(allocationBounds);
      expect(ctx.tryLayoutChild(handle, proposal)).toEqual(second);
      expect(log).toEqual(['structure', 'contribution', 'layout', 'layout']);
      return {
        kind: 'layout',
        layout: { allocationBounds, placements: [{ layout: second.result }], outputInput: second.result },
      };
    },
    compose: (_, { outputInput }, ctx) => ({ children: [ctx.placeChild(outputInput)] }),
  });
  const result = compileTestResult({ ...scene, children: [...scene.children] }, { composites: [parent, leaf] });
  expect(result.scene.primitives).not.toHaveLength(0);
  expect(log).toEqual(['structure', 'contribution', 'layout', 'layout', 'emit:7']);
  expect(() => expired!.tryLayoutChild(expiredChild!, naturalLayoutProposal)).toThrow(/expired/u);
  expect(() => expired!.tryMeasureChild(expiredChild!, naturalLayoutProposal, 'x')).toThrow(
    expect.objectContaining({ code: 'CORE_CONTRACT_VIOLATION' }),
  );
});

it.each([true, false])('完整槽成功不能覆盖同一提案的独立失败（先放置=%s）', layoutFirst => {
  const failure = new Error('independent measurement failed');
  const visits: Array<string> = [];
  const warnings: Array<string> = [];
  const leaf = defineComposite({
    namespace: 'selection',
    type: 'leaf',
    schema: schema('leaf'),
    prepare: source => source,
    layout: (_, request, ctx) => {
      visits.push(request.kind);
      if (request.kind === 'contribution') {
        ctx.warn('discarded', 'Only the independent measurement warned');
        throw failure;
      }
      ctx.warn('selected', 'The full layout succeeded');
      return { kind: 'layout', layout: { allocationBounds, outputInput: undefined } };
    },
    compose: () => ({ children: [{ type: 'node', text: 'placed' }] }),
  });
  const parent = defineComposite({
    namespace: 'selection',
    type: 'parent',
    schema: schema('parent'),
    prepare: (_, ctx) => ctx.getOrCreateChild('leaf', () => ({ namespace: 'selection', type: 'leaf' })),
    layout: (handle, { proposal }, ctx) => {
      const measure = () => {
        const value = ctx.tryMeasureChild(handle, proposal, 'x');
        if (value.kind !== 'failed') throw new Error('The independent measurement unexpectedly succeeded');
        expect(() => ctx.raise(value.failure)).toThrow(expect.objectContaining({ cause: failure }));
      };
      if (!layoutFirst) measure();
      const child = ctx.tryLayoutChild(handle, proposal);
      if (child.kind === 'failed') return ctx.raise(child.failure);
      if (layoutFirst) measure();
      expect(ctx.getSlotSize(child.result).width).toBe(12);
      return {
        kind: 'layout',
        layout: { allocationBounds, placements: [{ layout: child.result }], outputInput: child.result },
      };
    },
    compose: (_, { outputInput }, ctx) => ({ children: [ctx.placeChild(outputInput)] }),
  });
  const compilation = compileTestResult(
    { ...scene, children: [...scene.children] },
    { composites: [parent, leaf], onWarn: warning => warnings.push(warning.code) },
  );
  expect(visits).toEqual(layoutFirst ? ['layout', 'contribution'] : ['contribution', 'layout']);
  expect(warnings).toEqual(['selected']);
  expect(JSON.stringify(compilation.scene)).toContain('placed');
});

it('放置后仍真实执行依赖外部引用的独立尺寸测量', () => {
  const visits: Array<string> = [];
  const bounds = { ...allocationBounds, width: 55 };
  const leaf = defineComposite({
    namespace: 'selection',
    type: 'reference-leaf',
    schema: schema('reference-leaf'),
    prepare: (_, ctx) =>
      ctx.getOrCreateChild('line', () => ({
        type: 'path',
        children: [
          { type: 'step', kind: 'move', to: [0, 0] },
          { type: 'step', kind: 'line', to: { id: 'outside' } },
        ],
      })),
    layout: (line, request, ctx) => {
      visits.push(request.kind);
      if (request.kind === 'layout')
        return { kind: 'layout', layout: { allocationBounds: bounds, outputInput: undefined } };
      const result = ctx.tryMeasureChild(line, request.proposal, 'x');
      if (result.kind === 'failed') return ctx.raise(result.failure);
      return { kind: 'contribution', contribution: result.result };
    },
    compose: () => ({ children: [] }),
  });
  const parent = defineComposite({
    namespace: 'selection',
    type: 'parent',
    schema: schema('parent'),
    prepare: (_, ctx) => ctx.getOrCreateChild('leaf', () => ({ namespace: 'selection', type: 'reference-leaf' })),
    layout: (child, { proposal }, ctx) => {
      const placed = ctx.tryLayoutChild(child, proposal);
      if (placed.kind === 'failed') return ctx.raise(placed.failure);
      expect(ctx.getSlotSize(placed.result).width).toBe(55);
      expect(ctx.tryMeasureChild(child, proposal, 'x')).toStrictEqual({
        kind: 'resolved',
        result: { axis: 'x', width: 55 },
      });
      return {
        kind: 'layout',
        layout: { allocationBounds: bounds, placements: [{ layout: placed.result }], outputInput: placed.result },
      };
    },
    compose: (_, chosen, ctx) => ({ children: [ctx.placeChild(chosen.outputInput)] }),
  });
  compileTestResult(
    { ...scene, children: [{ type: 'coordinate', id: 'outside', position: [55, 0] }, ...scene.children] },
    { composites: [parent, leaf] },
  );
  expect(visits).toStrictEqual(['layout', 'contribution']);
});

it('候选结构和布局的警告仅随选中结果交付，查询与放置同一视觉只输出一次', () => {
  const nested = createCompositeContextKey<number>('selection.nested-warning');
  const visits: Array<string> = [];
  const warnings: Array<string> = [];
  const leaf = defineComposite({
    namespace: 'selection',
    type: 'leaf',
    schema: schema('leaf'),
    prepare: (_, ctx) => ctx.warn('structure', 'created'),
    layout: (_, request, ctx) => {
      const warnOnce = () => {
        ctx.warn('fact', 'shared');
        return 1;
      };
      ctx.getOrCreateLayoutFact(metric, [], warnOnce);
      ctx.getOrCreateLayoutFact(nested, [], () => ctx.getOrCreateLayoutFact(metric, [], warnOnce));
      ctx.warn('layout', request.proposal.x.kind);
      return { kind: 'layout', layout: { allocationBounds, outputInput: undefined } };
    },
    compose: () => {
      visits.push('emit');
      return { children: [] };
    },
  });
  const parent = defineComposite({
    namespace: 'selection',
    type: 'parent',
    schema: schema('parent'),
    prepare: (_, ctx) => ctx.getOrCreateChild('cell', () => ({ namespace: 'selection', type: 'leaf' })),
    layout: (handle, { proposal }, ctx) => {
      ctx.tryLayoutChild(handle, { ...proposal, x: { kind: 'exact', value: 70 } });
      const laid = ctx.tryLayoutChild(handle, proposal);
      if (laid.kind === 'failed') return ctx.raise(laid.failure);
      expect(ctx.tryMeasureVisualBounds(laid.result)).toStrictEqual({ kind: 'resolved', result: undefined });
      expect(ctx.tryMeasureVisualBounds(laid.result)).toStrictEqual({ kind: 'resolved', result: undefined });
      return {
        kind: 'layout',
        layout: { allocationBounds, placements: [{ layout: laid.result }], outputInput: laid.result },
      };
    },
    compose: (_, { outputInput }, ctx) => ({ children: [ctx.placeChild(outputInput)] }),
  });
  compileTestResult(
    { ...scene, children: [...scene.children] },
    { composites: [parent, leaf], onWarn: w => warnings.push(w.message) },
    { shouldCaptureArtifacts: false },
  );
  expect(visits).toEqual(['emit']);
  expect(warnings).toEqual(['created', 'shared', 'intrinsic']);
});
it.each([false, true])('外部目标按最终世界到局部映射求值，不能使用错误的选择：%s', stale => {
  const parent = defineComposite({
    namespace: 'selection',
    type: 'parent',
    schema: schema('parent'),
    prepare: (_, ctx) =>
      ctx.getOrCreateChild('path', () => ({
        type: 'path',
        children: [
          { type: 'step', kind: 'move', to: [0, 0] },
          { type: 'step', kind: 'line', to: { id: 'p' } },
        ],
      })),
    layout: (handle, { proposal }, ctx) => {
      const env = { transforms: [{ kind: 'translate' as const, x: 20, y: 0 }] };
      const initial = ctx.tryLayoutChild(handle, proposal);
      if (initial.kind === 'failed') return ctx.raise(initial.failure);
      expect(ctx.getAllocationBounds(initial.result).width).toBe(70);
      const moved = ctx.tryLayoutChild(handle, proposal, env);
      if (moved.kind === 'failed') return ctx.raise(moved.failure);
      expect(ctx.getAllocationBounds(moved.result).width).toBe(50);
      const selected = stale ? initial.result : moved.result;
      return {
        kind: 'layout',
        layout: { allocationBounds, placements: [{ layout: selected, environment: env }], outputInput: selected },
      };
    },
    compose: (_, { outputInput }, ctx) => ({ children: [ctx.placeChild(outputInput)] }),
  });
  const compile = () =>
    compileTestResult(
      { ...scene, children: [{ type: 'coordinate', id: 'p', position: [70, 0] }, ...scene.children] },
      { composites: [parent] },
    );
  if (stale) expect(compile).toThrow(/environment/);
  else expect(compile().scene.primitives).toHaveLength(1);
});
it('调用放置却丢掉输出句柄不是一次有效放置', () => {
  const parent = defineComposite({
    namespace: 'selection',
    type: 'parent',
    schema: schema('parent'),
    prepare: (_, ctx) => ctx.getOrCreateChild('cell', () => ({ type: 'node', text: 'hidden' })),
    layout: (handle, { proposal }, ctx) => {
      const laid = ctx.tryLayoutChild(handle, proposal);
      if (laid.kind === 'failed') return ctx.raise(laid.failure);
      return {
        kind: 'layout',
        layout: { allocationBounds, placements: [{ layout: laid.result }], outputInput: laid.result },
      };
    },
    compose: (_, { outputInput }, ctx) => {
      ctx.placeChild(outputInput);
      return { children: [] };
    },
  });
  expect(() => compileTestResult({ ...scene, children: [...scene.children] }, { composites: [parent] })).toThrow(
    /exactly once/,
  );
});

it.each(['expired', 'same-source'])('结构来源不能跨阶段作为输出句柄或在同一落点重复交付 %s', mode => {
  const parent = defineComposite({
    namespace: 'selection',
    type: 'parent',
    schema: schema('parent').extend({ child: NodeSchema }),
    prepare: (_, ctx) => {
      const source = ctx.selectSourceChild(['child']);
      return { handle: ctx.getOrCreateChild('cell', () => source), source };
    },
    layout: ({ handle }, { proposal }, ctx): CompositeLayoutResult<LayoutChildHandle | undefined> => {
      if (mode === 'expired') return { kind: 'layout', layout: { allocationBounds, outputInput: undefined } };
      const laid = ctx.tryLayoutChild(handle, proposal);
      if (laid.kind === 'failed') return ctx.raise(laid.failure);
      return {
        kind: 'layout',
        layout: { allocationBounds, placements: [{ layout: laid.result }], outputInput: laid.result },
      };
    },
    compose: ({ source }, { outputInput }, ctx) => ({
      children: outputInput ? [ctx.placeChild(outputInput), ctx.selectSourceChild(['child'])] : [source],
    }),
  });
  const compile = () =>
    compileTestResult(
      { ...scene, children: [{ ...scene.children[0], child: { type: 'node', text: 'twice' } }] },
      { composites: [parent] },
    );
  expect(compile).toThrow(/callback|same bound child|once/);
});

it.each([true, false])('只有视觉阶段读取祖先引用时也要核对最终放置，预读 %s', probe => {
  const leaf = defineComposite({
    namespace: 'selection',
    type: 'leaf',
    schema: schema('leaf'),
    prepare: () => undefined,
    layout: () => ({ kind: 'layout', layout: { allocationBounds, outputInput: undefined } }),
    compose: () => ({
      children: [
        {
          type: 'path',
          children: [
            { type: 'step', kind: 'move', to: [0, 0] },
            { type: 'step', kind: 'line', to: { id: 'p' } },
          ],
        },
      ],
    }),
  });
  const compile = (correct: boolean) => {
    const parent = defineComposite({
      namespace: 'selection',
      type: 'parent',
      schema: schema('parent'),
      prepare: (_, ctx) => ctx.getOrCreateChild('cell', () => ({ namespace: 'selection', type: 'leaf' })),
      layout: (handle, { proposal }, ctx) => {
        const env = { transforms: [{ kind: 'translate' as const, x: 20, y: 0 }] };
        const child = ctx.tryLayoutChild(handle, proposal, correct ? env : undefined);
        if (child.kind === 'failed') return ctx.raise(child.failure);
        if (probe) expect(ctx.tryMeasureVisualBounds(child.result).kind).toBe('resolved');
        return {
          kind: 'layout',
          layout: {
            allocationBounds,
            placements: [{ layout: child.result, environment: env }],
            outputInput: child.result,
          },
        };
      },
      compose: (_, { outputInput }, ctx) => ({ children: [ctx.placeChild(outputInput)] }),
    });
    return compileTestResult(
      { ...scene, children: [{ type: 'coordinate', id: 'p', position: [70, 0] }, ...scene.children] },
      { composites: [parent, leaf] },
      { shouldCaptureArtifacts: false },
    ).scene;
  };
  if (probe) expect(() => compile(false)).toThrow(/environment/);
  else expect(compile(false)).toEqual(compile(true));
});
it.each([true, false])('没有外部读取的坐标按实际位置发布，预读 %s', probe => {
  const compile = (correct: boolean) => {
    const parent = defineComposite({
      namespace: 'selection',
      type: 'parent',
      schema: schema('parent'),
      prepare: (_, ctx) => ctx.getOrCreateChild('point', () => ({ type: 'coordinate', id: 'p', position: [10, 0] })),
      layout: (handle, { proposal }, ctx) => {
        const env = { transforms: [{ kind: 'translate' as const, x: 20, y: 0 }] };
        const child = ctx.tryLayoutChild(handle, proposal, correct ? env : { transforms: [] });
        if (child.kind === 'failed') return ctx.raise(child.failure);
        if (probe) expect(ctx.tryMeasureVisualBounds(child.result).kind).toBe('resolved');
        return {
          kind: 'layout',
          layout: {
            allocationBounds,
            placements: [{ layout: child.result, environment: env }],
            outputInput: child.result,
          },
        };
      },
      compose: (_, { outputInput }, ctx) => ({ children: [ctx.placeChild(outputInput)] }),
    });
    return compileTestResult(
      {
        ...scene,
        children: [
          ...scene.children,
          {
            type: 'path',
            children: [
              { type: 'step', kind: 'move', to: [0, 0] },
              { type: 'step', kind: 'line', to: { id: 'p' } },
            ],
          },
        ],
      },
      { composites: [parent] },
      { shouldCaptureArtifacts: false },
    ).scene;
  };
  expect(compile(false)).toEqual(compile(true));
});

it('输出查询不授予正式产物权限，选中后才补建产物', () => {
  const flags: Array<boolean> = [];
  const leaf = defineComposite({
    namespace: 'selection',
    type: 'leaf',
    schema: schema('leaf'),
    prepare: () => undefined,
    layout: () => ({ kind: 'layout', layout: { allocationBounds, outputInput: undefined } }),
    compose: (_, __, ctx) => {
      flags.push(ctx.shouldCaptureArtifacts);
      return { children: [] };
    },
  });
  const parent = defineComposite({
    namespace: 'selection',
    type: 'parent',
    schema: schema('parent'),
    prepare: (_, ctx) => ctx.getOrCreateChild('box', () => ({ namespace: 'selection', type: 'leaf' })),
    layout: (handle, { proposal }, ctx) => {
      const child = ctx.tryLayoutChild(handle, proposal);
      if (child.kind === 'failed') return ctx.raise(child.failure);
      return {
        kind: 'layout',
        layout: { allocationBounds, placements: [{ layout: child.result }], outputInput: child.result },
      };
    },
    compose: (_, { outputInput }, ctx) => {
      ctx.measureVisualBounds(outputInput);
      return { children: [ctx.placeChild(outputInput)] };
    },
  });
  compileTestResult(
    { ...scene, children: [...scene.children] },
    { composites: [parent, leaf] },
    { shouldCaptureArtifacts: true },
  );
  expect(flags).toEqual([false, true]);
});

it('带名称读取的选中 Path 在同一坐标系只布局一次', () => {
  let runs = 0;
  const path = definePath({
    name: 'named',
    schema: PathBaseSchema.extend({ kind: literal('named') }),
    layout: ctx => {
      runs++;
      const part = ctx.layoutStroke();
      return part ? { boundsPoints: part.boundsPoints, outputInput: part } : null;
    },
    emit: (ctx, part) => ctx.emitPart(part),
  });
  const parent = defineComposite({
    namespace: 'selection',
    type: 'parent',
    schema: schema('parent'),
    prepare: (_, ctx) =>
      ctx.getOrCreateChild('line', () => ({
        type: 'path',
        kind: 'named',
        children: [
          { type: 'step', kind: 'move', to: [0, 0] },
          { type: 'step', kind: 'line', to: { id: 'p' } },
        ],
      })),
    layout: (handle, { proposal }, ctx) => {
      const child = ctx.tryLayoutChild(handle, proposal);
      if (child.kind === 'failed') return ctx.raise(child.failure);
      expect(ctx.getAllocationBounds(child.result).width).toBe(70);
      return {
        kind: 'layout',
        layout: { allocationBounds, placements: [{ layout: child.result }], outputInput: child.result },
      };
    },
    compose: (_, { outputInput }, ctx) => ({ children: [ctx.placeChild(outputInput)] }),
  });
  const result = compileTestResult(
    { ...scene, children: [{ type: 'coordinate', id: 'p', position: [70, 0] }, ...scene.children] },
    { composites: [parent], paths: [path] },
  );
  expect(result.scene.primitives).toHaveLength(1);
  expect(runs).toBe(1);
});

it.each([true, false])('局部名称可向外读取，但放置时同名遮蔽必须重核：%s', shadow => {
  const parent = defineComposite({
    namespace: 'selection',
    type: 'parent',
    schema: schema('parent'),
    prepare: (_, ctx) =>
      ctx.getOrCreateChild('line', () => ({
        type: 'path',
        children: [
          { type: 'step', kind: 'move', to: [0, 0] },
          { type: 'step', kind: 'line', to: { id: 'p' } },
        ],
      })),
    layout: (handle, { proposal }, ctx) => {
      const child = ctx.tryLayoutChild(handle, proposal, { scopes: [{ localNamespace: true }] });
      if (child.kind === 'failed') return ctx.raise(child.failure);
      expect(ctx.getAllocationBounds(child.result).width).toBe(70);
      expect(ctx.tryMeasureVisualBounds(child.result).kind).toBe('resolved');
      return {
        kind: 'layout',
        layout: { allocationBounds, placements: [{ layout: child.result }], outputInput: child.result },
      };
    },
    compose: (_, { outputInput }, ctx) => ({
      children: [
        ctx.createScope({ localNamespace: true }, [
          { type: 'coordinate', id: shadow ? 'p' : 'other', position: [30, 0] },
          ctx.placeChild(outputInput),
        ]),
      ],
    }),
  });
  const compile = () =>
    compileTestResult(
      { ...scene, children: [{ type: 'coordinate', id: 'p', position: [70, 0] }, ...scene.children] },
      { composites: [parent] },
      { shouldCaptureArtifacts: false },
    );
  if (shadow) expect(compile).toThrow(/environment/);
  else expect(compile().scene.primitives).toHaveLength(1);
});

it.each([false, true])(
  'CompositeContext.warn 的 onPublish 仅在布局最终采纳发布时触发一次，试算丢弃不泄漏：%s',
  accept => {
    const published: Array<string> = [];
    const coreWarnings: Array<string> = [];
    const leaf = defineComposite({
      namespace: 'selection',
      type: 'leaf',
      schema: schema('leaf'),
      prepare: () => undefined,
      layout: (_, request) =>
        request.kind === 'contribution'
          ? { kind: 'contribution', contribution: { axis: request.axis, width: 10, height: 10 } }
          : { kind: 'layout', layout: { allocationBounds, outputInput: undefined } },
      compose: (_, __, ctx) => {
        ctx.warn('leaf-warn', 'leaf emitted warning', undefined, { onPublish: () => published.push('leaf-warn') });
        return { children: [{ type: 'node', position: [5, 5], shape: 'circle', layout: { minimumSize: 4 } }] };
      },
    });
    const parent = defineComposite({
      namespace: 'selection',
      type: 'parent',
      schema: schema('parent'),
      prepare: (_, ctx) => ({
        probed: ctx.getOrCreateChild('probed', () => ({ namespace: 'selection', type: 'leaf' })),
        fallback: ctx.getOrCreateChild('fallback', () => ({ type: 'node', text: 'fallback' })),
      }),
      layout: ({ probed, fallback }, { proposal }, ctx) => {
        const laid = ctx.tryLayoutChild(probed, proposal);
        if (laid.kind === 'failed') return ctx.raise(laid.failure);
        // 触发沙箱 compose 的视觉包络探测
        expect(ctx.tryMeasureVisualBounds(laid.result).kind).toBe('resolved');
        if (accept) {
          return {
            kind: 'layout',
            layout: { allocationBounds, placements: [{ layout: laid.result }], outputInput: laid.result },
          };
        }
        const alt = ctx.tryLayoutChild(fallback, proposal);
        if (alt.kind === 'failed') return ctx.raise(alt.failure);
        return {
          kind: 'layout',
          layout: { allocationBounds, placements: [{ layout: alt.result }], outputInput: alt.result },
        };
      },
      compose: (_, { outputInput }, ctx) => ({ children: [ctx.placeChild(outputInput)] }),
    });

    compileTestResult(
      { ...scene, children: [...scene.children] },
      { composites: [parent, leaf], onWarn: w => coreWarnings.push(w.code) },
      { shouldCaptureArtifacts: false },
    );

    if (accept) {
      expect(published).toEqual(['leaf-warn']);
      expect(coreWarnings).toEqual(['leaf-warn']);
    } else {
      expect(published).toEqual([]);
      expect(coreWarnings).toEqual([]);
    }
  },
);
