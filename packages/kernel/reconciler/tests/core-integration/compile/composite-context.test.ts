import type { CompositeOutputContext } from '@retikz/core';
import {
  naturalLayoutProposal,
  ChildSchema,
  CompositeBaseSchema,
  createCompositeContextKey,
  defineComposite,
} from '@retikz/core';
import type { CompositeBoundChild, CompositeLayoutContext, IRChild } from '@retikz/core';
import { expect, it } from 'vitest';
import { literal, string } from 'zod';

import { WeaveManager } from '../../../src/weave';
import { compileTestSnapshot, compileTestResult } from '../../helpers/compilation';
import { emptyFixtureLayout } from '../../helpers/layout-fixture';

const record = createCompositeContextKey<string>('record');
const child = { namespace: 'fixture', type: 'reader' };
const reader = defineComposite({
  ...child,
  schema: CompositeBaseSchema.extend({ namespace: literal('fixture'), type: literal('reader') }),
  prepare: source => source,
  layout: emptyFixtureLayout,
  compose: (_ir, _layout, ctx) => ({
    children: [{ type: 'node', position: [0, 0], text: ctx.readContext(record) ?? 'absent' }],
  }),
});

it('Scope 内的后代能读取绑定而兄弟不能', () => {
  const parent = defineComposite({
    namespace: 'fixture',
    type: 'parent',
    schema: CompositeBaseSchema.extend({ namespace: literal('fixture'), type: literal('parent') }),
    prepare: source => source,
    layout: emptyFixtureLayout,
    compose: (_ir, _layout, ctx) => ({
      children: [ctx.provideContext({ type: 'scope', children: [child] }, record, 'provided'), child],
    }),
  });
  const output = compileTestResult(
    { type: 'scene', version: 1, children: [{ namespace: 'fixture', type: 'parent' }] },
    { composites: [reader, parent] },
  );
  expect(JSON.stringify(output.scene)).toContain('provided');
  expect(JSON.stringify(output.scene)).toContain('absent');
});

const schema = <T extends string>(type: T) =>
  CompositeBaseSchema.extend({ namespace: literal('fixture'), type: literal(type) });
const scene = (root: IRChild) => ({ type: 'scene' as const, version: 1 as const, children: [root] });

it('动态子项借用已验证的开放字段，但仍执行自己的领域解析', () => {
  const data = Object.freeze({ text: 'source' });
  const leaf = { namespace: 'fixture', type: 'leaf', data };
  const middle = { namespace: 'fixture', type: 'middle', child: leaf };
  const received: Array<unknown> = [];
  const container = (type: string) =>
    defineComposite({
      namespace: 'fixture',
      type,
      schema: schema(type).extend({ child: ChildSchema }),
      prepare: source => {
        if ('namespace' in source.child && source.child.type === 'leaf') received.push(source.child.data);
        return source;
      },
      layout: emptyFixtureLayout,
      compose: source => ({ children: [source.child] }),
    });
  const label = defineComposite({
    namespace: 'fixture',
    type: 'leaf',
    schema: schema('leaf').extend({ data: string().transform(value => value.toUpperCase()) }),
    prepare: source => source,
    layout: emptyFixtureLayout,
    compose: source => ({ children: [{ type: 'node', text: source.data, position: [0, 0] }] }),
  });
  const options = { composites: [container('outer'), container('middle'), label] };
  const root = { namespace: 'fixture', type: 'outer', child: middle };
  expect(() => compileTestResult(scene(root), options)).toThrow(/fixture\.leaf/u);
  expect(received[0]).toBe(data);
  const valid = { ...root, child: { ...middle, child: { ...leaf, data: 'source' } } };
  expect(JSON.stringify(compileTestResult(scene(valid), options).scene)).toContain('SOURCE');
  expect(valid.child.child.data).toBe('source');
});

const probe = (ctx: CompositeLayoutContext, input: CompositeBoundChild) => {
  const measured = ctx.tryLayoutChild(
    ctx.getOrCreateChild('primary', () => input),
    naturalLayoutProposal,
  );
  if (measured.kind === 'failed') return ctx.raise(measured.failure);
  return measured.result;
};

it('测量缓存按实际读取比较，区分正负零并复用 NaN', () => {
  const size = createCompositeContextKey<number>('size');
  const ignored = createCompositeContextKey<number>('size');
  let calls = 0;
  const meter = defineComposite({
    namespace: 'fixture',
    type: 'meter',
    schema: schema('meter'),
    prepare: source => source,
    layout: (_ir, request, ctx) => {
      calls++;
      const value = ctx.readContext(size);
      return {
        kind: 'contribution',
        contribution: { axis: 'x', width: Object.is(value, -0) ? 2 : Number.isNaN(value) ? 3 : 1 },
      };
    },
    compose: () => ({ children: [] }),
  });
  const parent = defineComposite({
    namespace: 'fixture',
    type: 'measure',
    schema: schema('measure').extend({ child: ChildSchema }),
    prepare: source => source,
    layout: (_ir, request, ctx) => {
      const source = ctx.selectSourceChild(['child']);
      for (const [value, width] of [
        [0, 1],
        [0, 1],
        [-0, 2],
        [NaN, 3],
        [NaN, 3],
      ]) {
        const input = ctx.provideContext(ctx.provideContext(source, size, value), ignored, calls);
        expect(
          ctx.tryMeasureChild(
            ctx.getOrCreateChild(Object.is(value, -0) ? '-0' : String(value), () => input),
            naturalLayoutProposal,
            'x',
          ),
        ).toEqual({
          kind: 'resolved',
          result: { axis: 'x', width },
        });
      }
      return {
        kind: 'layout',
        layout: { allocationBounds: { x: 0, y: 0, width: 0, height: 0 }, outputInput: undefined },
      };
    },
    compose: (_ir, _chosen, _ctx) => ({ children: [] }),
  });
  compileTestResult(scene({ namespace: 'fixture', type: 'measure', child: { namespace: 'fixture', type: 'meter' } }), {
    composites: [meter, parent],
  });
  expect(calls).toBe(3);
});

it.each(['replays', 'base', 'direct', 'raw', 'single'] as const)('同源候选共享放置权：%s', mode => {
  const parent = defineComposite({
    namespace: 'fixture',
    type: 'placement',
    schema: schema('placement').extend({ child: ChildSchema }),
    prepare: source => source,
    layout: (_ir, request, ctx) => {
      const source = mode === 'raw' ? child : ctx.selectSourceChild(['child']);
      if (mode === 'direct') {
        return {
          kind: 'layout',
          layout: {
            allocationBounds: { x: 0, y: 0, width: 0, height: 0 },
            outputInput: { first: ctx.provideContext(source, record, 'candidate A'), second: source },
          },
        };
      }
      const a = ctx.provideContext(source, record, 'candidate A');
      const scoped = ctx.withScope({ defaults: { node: { style: { strokeWidth: 3 } } } });
      const b = scoped.provideContext(source, record, 'candidate B');
      const measured = probe(mode === 'single' ? scoped : ctx, a);
      const placements = [{ layout: measured }];
      if (mode !== 'single') {
        const secondary = ctx.tryLayoutChild(
          ctx.getOrCreateChild('secondary', () => (mode === 'base' ? source : b)),
          naturalLayoutProposal,
        );
        if (secondary.kind === 'failed') return ctx.raise(secondary.failure);
        placements.push({ layout: secondary.result });
      }
      return {
        kind: 'layout',
        layout: { allocationBounds: ctx.getAllocationBounds(measured), placements, outputInput: undefined },
      };
    },
    compose: (_ir, chosen, ctx) => {
      if (mode === 'direct') {
        const directOutput = chosen.outputInput as { first: CompositeBoundChild; second: CompositeBoundChild };
        return { children: [directOutput.first, directOutput.second] };
      }
      const children = chosen.placements!.map(p => ctx.placeChild(p.layout));
      return {
        children:
          mode === 'single'
            ? [ctx.keyed('body', ctx.createScope({ defaults: { node: { style: { strokeWidth: 3 } } } }, children))]
            : children,
      };
    },
  });
  const run = () =>
    compileTestResult(scene({ namespace: 'fixture', type: 'placement', child }), { composites: [reader, parent] });
  if (mode === 'single' || mode === 'raw') {
    const output = JSON.stringify(run().scene);
    expect(output).toContain('candidate A');
    expect(output.includes('candidate B')).toBe(mode === 'raw');
  } else expect(run).toThrow(expect.objectContaining({ code: 'CORE_CONTRACT_VIOLATION' }));
});

it('动态生成的纯绘制子项与显式 undefined 遮蔽', () => {
  const selection = createCompositeContextKey<string | undefined>('selection');
  const visited: Array<string | undefined> = [];
  const generated = defineComposite({
    namespace: 'fixture',
    type: 'generated',
    schema: schema('generated'),
    prepare: source => source,
    layout: emptyFixtureLayout,
    compose: (_ir, _layout, ctx) => {
      visited.push(ctx.readContext(selection));
      return { children: [] };
    },
  });
  const wrap = defineComposite({
    namespace: 'fixture',
    type: 'wrap',
    schema: schema('wrap'),
    prepare: source => source,
    layout: emptyFixtureLayout,
    compose: (_ir, _layout, ctx) => {
      const ir = { namespace: 'fixture', type: 'generated' };
      return { children: [ir, ctx.provideContext(ir, selection, undefined)] };
    },
  });
  const host = defineComposite({
    namespace: 'fixture',
    type: 'host',
    schema: schema('host'),
    prepare: source => source,
    layout: emptyFixtureLayout,
    compose: (_ir, _layout, ctx) => ({
      children: [ctx.provideContext({ namespace: 'fixture', type: 'wrap', paintOnly: true }, selection, 'outer')],
    }),
  });
  compileTestResult(scene({ namespace: 'fixture', type: 'host' }), { composites: [host, wrap, generated] });
  expect(visited).toEqual(['outer', undefined]);
});

it('非法键与输出句柄无法伪装为输入', () => {
  const host = defineComposite({
    namespace: 'fixture',
    type: 'host',
    schema: schema('host'),
    prepare: source => source,
    layout: emptyFixtureLayout,
    compose: (_ir, _layout, ctx) => {
      expect(() => ctx.readContext({} as typeof record)).toThrow(
        expect.objectContaining({ code: 'CORE_CONTRACT_VIOLATION' }),
      );
      expect(() => ctx.provideContext(child, {} as typeof record, 'v')).toThrow(
        expect.objectContaining({ code: 'CORE_CONTRACT_VIOLATION' }),
      );
      const output = ctx.createScope({}, []);
      expect(() => ctx.provideContext(output as unknown as IRChild, record, 'v')).toThrow(
        expect.objectContaining({ code: 'CORE_CONTRACT_VIOLATION' }),
      );
      return { children: [] };
    },
  });
  compileTestResult(scene({ namespace: 'fixture', type: 'host' }), { composites: [host] });
});

it('增量更新及回滚对照独立完整编译', () => {
  const body = (id: string, ctx: CompositeOutputContext) => {
    const raw = { type: 'scope' as const, children: [child] };
    const target = id === 'none' ? raw : ctx.provideContext(raw, record, id);
    return ctx.keyed('body', ctx.createScope({}, [target]));
  };
  const parent = defineComposite({
    namespace: 'fixture',
    type: 'list',
    schema: schema('list').extend({ idValue: string(), tick: string() }),
    prepare: source => source,
    layout: emptyFixtureLayout,
    compose: (ir, _layout, ctx, previous?: { idValue: string }) => {
      const memo = { idValue: ir.idValue };
      if (ctx.canPatch)
        return {
          memo,
          patches:
            previous?.idValue === ir.idValue
              ? []
              : [{ kind: 'replace', target: 'body', content: body(ir.idValue, ctx) }],
        };
      return {
        memo,
        children: [
          ...Array.from({ length: 65 }, (_, i) => ({ type: 'node' as const, position: [i, 0] as [number, number] })),
          body(ir.idValue, ctx),
        ],
      };
    },
  });
  const input = (idValue: string, tick: string) => ({ namespace: 'fixture', type: 'list', idValue, tick });
  const options = { composites: [parent, reader] };
  const manager = new WeaveManager(scene(input('none', 'start')), options);
  let committed = manager.mount().compilation;
  for (const [index, id] of ['A', 'A', 'B', 'none', 'B'].entries()) {
    const next = input(id, String(index));
    const update = manager.prepareUpdate({
      patched: [{ kind: 'update', target: { kind: 'child', scopeId: manager.root.scopeId, index: 0 }, input: next }],
    });
    expect(update.compilation).toEqual(compileTestSnapshot(scene(next), options));
    if (index === 2) {
      update.rollback();
      expect(JSON.stringify(committed.result.scene)).toContain('"A"');
    } else {
      update.commit();
      update.finish();
      committed = update.compilation;
    }
  }
});

it('为裸 Scope 提供上下文不改变后代 patch 地址', () => {
  const parent = defineComposite({
    namespace: 'fixture',
    type: 'transparent',
    schema: schema('transparent').extend({ message: string() }),
    prepare: source => source,
    layout: emptyFixtureLayout,
    compose: (ir, _layout, ctx) => {
      const label: IRChild = { type: 'node', id: 'title', key: 'label', text: ir.message };
      if (ctx.canPatch) return { patches: [{ kind: 'replace', id: 'title', content: label }] };
      return {
        children: [ctx.provideContext({ type: 'scope', key: 'body', children: [label, child] }, record, 'inside')],
      };
    },
  });
  const input = (message: string) => ({ namespace: 'fixture', type: 'transparent', message });
  const options = { composites: [reader, parent] };
  const manager = new WeaveManager(scene(input('before')), options);
  manager.mount();
  const updated = manager.prepareUpdate({
    patched: [
      { kind: 'update', target: { kind: 'child', scopeId: manager.root.scopeId, index: 0 }, input: input('after') },
    ],
  });
  expect(updated.compilation).toEqual(compileTestSnapshot(scene(input('after')), options));
  expect(JSON.stringify(updated.compilation.result.scene)).toContain('inside');
  updated.rollback();
});

it('完整与增量入口对上下文 Scope 使用相同的后代身份检查', () => {
  const parent = defineComposite({
    namespace: 'fixture',
    type: 'duplicate',
    schema: schema('duplicate'),
    prepare: source => source,
    layout: emptyFixtureLayout,
    compose: (_ir, _layout, ctx) => {
      const group = { type: 'scope' as const, key: 'duplicate', children: [] };
      return { children: [ctx.provideContext({ type: 'scope', children: [group, group] }, record, 'A')] };
    },
  });
  const source = scene({ namespace: 'fixture', type: 'duplicate' });
  const options = { composites: [parent] };
  expect(() => compileTestSnapshot(source, options)).toThrow(/duplicate/i);
  expect(() => new WeaveManager(source, options).mount()).toThrow(/duplicate/i);
});

it.each(['主尺寸', '独立最小值'])('未放置的内层测量仍决定外层缓存，包括未命中和命中缓存的读取：%s', field => {
  const width = createCompositeContextKey<number>('width');
  let innerCalls = 0;
  const innerIR = { namespace: 'fixture', type: 'inner' };
  const outerIR = { namespace: 'fixture', type: 'outer', child: innerIR };
  const inner = defineComposite({
    namespace: 'fixture',
    type: 'inner',
    schema: schema('inner'),
    prepare: source => source,
    layout: (_ir, request, ctx) => {
      innerCalls++;
      const value = ctx.readContext(width) ?? 2;
      return { kind: 'contribution', contribution: { axis: 'x', width: value } };
    },
    compose: () => ({ children: [] }),
  });
  let outerCalls = 0;
  const outer = defineComposite({
    namespace: 'fixture',
    type: 'outer',
    schema: schema('outer').extend({ child: ChildSchema }),
    prepare: source => source,
    layout: (_ir, request, ctx) => {
      outerCalls++;
      const input = ctx.selectSourceChild(['child']);
      const measured = ctx.tryMeasureChild(
        ctx.getOrCreateChild('child:0', () => input),
        { x: request.proposal.x, y: naturalLayoutProposal.y },
        'x',
      );
      if (measured.kind === 'failed') return ctx.raise(measured.failure);
      return { kind: 'contribution', contribution: measured.result };
    },
    compose: () => ({ children: [] }),
  });
  const parent = defineComposite({
    namespace: 'fixture',
    type: 'measure',
    schema: schema('measure').extend({ child: ChildSchema }),
    prepare: source => source,
    layout: (_ir, request, ctx) => {
      const source = ctx.selectSourceChild(['child']);
      // 换外层的交叉提案，保持内层提案不变。第二次外层求值只能从内层命中继承依赖。
      const x = field === '主尺寸' ? naturalLayoutProposal.x : { kind: 'intrinsic' as const, mode: 'minimum' as const };
      const warm = ctx.tryMeasureChild(
        ctx.getOrCreateChild('default', () => source),
        { x, y: { kind: 'exact', value: 10 } },
        'x',
      );
      if (warm.kind === 'failed') return ctx.raise(warm.failure);
      for (const value of [undefined, 7, 7, undefined]) {
        const candidate = value === undefined ? source : ctx.provideContext(source, width, value);
        const measured = ctx.tryMeasureChild(
          ctx.getOrCreateChild(value === undefined ? 'default' : 'provided', () => candidate),
          { ...naturalLayoutProposal, x },
          'x',
        );
        expect(measured).toEqual({ kind: 'resolved', result: { axis: 'x', width: value ?? 2 } });
      }
      return {
        kind: 'layout',
        layout: { allocationBounds: { x: 0, y: 0, width: 0, height: 0 }, outputInput: undefined },
      };
    },
    compose: (_ir, _chosen, _ctx) => ({ children: [] }),
  });
  compileTestResult(scene({ namespace: 'fixture', type: 'measure', child: outerIR }), {
    composites: [parent, outer, inner],
  });
  expect(outerCalls).toBe(3);
  expect(innerCalls).toBe(2);
});

it('跨回调提供旧句柄按契约失败，不提交失败输出', () => {
  let previous: CompositeBoundChild | undefined;
  const host = defineComposite({
    namespace: 'fixture',
    type: 'owner',
    schema: schema('owner'),
    prepare: source => source,
    layout: emptyFixtureLayout,
    compose: (_ir, _layout, ctx) => {
      if (previous) ctx.provideContext(previous, record, 'wrong owner');
      previous = ctx.provideContext(child, record, 'original');
      return { children: [previous] };
    },
  });
  const source = scene({ namespace: 'fixture', type: 'owner' });
  compileTestResult(source, { composites: [host, reader] });
  expect(() => compileTestResult(source, { composites: [host, reader] })).toThrow(
    expect.objectContaining({ code: 'CORE_CONTRACT_VIOLATION' }),
  );
});

it('同值换源、移动子树及停止读取后跟随新的祖先而非旧绑定', () => {
  const root = defineComposite({
    namespace: 'fixture',
    type: 'switch',
    schema: schema('switch').extend({ step: string() }),
    prepare: source => source,
    layout: emptyFixtureLayout,
    compose: (ir, _layout, ctx) => {
      const left = ir.step === 'initial' ? ctx.provideContext(child, record, 'A') : child;
      const row = { type: 'scope' as const, children: [child] };
      const children =
        ir.step === 'moved'
          ? [ctx.provideContext(row, record, 'C'), left]
          : [left, ctx.provideContext(row, record, 'C')];
      const local = ctx.createScope(
        {},
        children.map(item => (ir.step === 'stopped' ? { type: 'node' as const, text: 'inactive' } : item)),
      );
      // 外层祖先由桥组件创建；桥内部没有额外调度节点。
      return { children: [local] };
    },
  });
  const host = defineComposite({
    namespace: 'fixture',
    type: 'bridge',
    schema: schema('bridge').extend({ step: string(), outer: string() }),
    prepare: source => source,
    layout: emptyFixtureLayout,
    compose: (ir, _layout, ctx) => ({
      children: [ctx.provideContext({ namespace: 'fixture', type: 'switch', step: ir.step }, record, ir.outer)],
    }),
  });
  const options = { composites: [root, host, reader] };
  const input = (step: string, outer: string) => ({ namespace: 'fixture', type: 'bridge', step, outer });
  const manager = new WeaveManager(scene(input('initial', 'A')), options);
  manager.mount();
  for (const [step, outer] of [
    ['inherit', 'A'],
    ['change', 'B'],
    ['moved', 'D'],
    ['stopped', 'E'],
    ['inherit', 'F'],
  ]) {
    const next = input(step, outer);
    const update = manager.prepareUpdate({
      patched: [{ kind: 'update', target: { kind: 'child', scopeId: manager.root.scopeId, index: 0 }, input: next }],
    });
    expect(update.compilation).toEqual(compileTestSnapshot(scene(next), options));
    const output = JSON.stringify(update.compilation.result.scene);
    if (step === 'stopped') expect(output).toContain('inactive');
    else expect(output).toContain(JSON.stringify(outer));
    update.commit();
    update.finish();
  }
});
it('独立测量不借用其他变换环境，显式环境保持引用可达', () => {
  const host = defineComposite({
    namespace: 'fixture',
    type: 'environment-meter',
    schema: schema('environment-meter'),
    prepare: (_, ctx) =>
      ctx.getOrCreateChild('line', () => ({
        type: 'path',
        children: [
          { type: 'step', kind: 'move', to: [0, 0] },
          { type: 'step', kind: 'line', to: { id: 'target', anchor: 'center' } },
        ],
      })),
    layout: (handle, _, ctx) => {
      const translated = { transforms: [{ kind: 'translate', x: 20, y: 0 }] } as const;
      expect(ctx.tryMeasureChild(handle, naturalLayoutProposal, 'x')).toStrictEqual({
        kind: 'resolved',
        result: { axis: 'x', width: 70 },
      });
      expect(ctx.tryMeasureChild(handle, naturalLayoutProposal, 'x', translated)).toStrictEqual({
        kind: 'resolved',
        result: { axis: 'x', width: 50 },
      });
      return emptyFixtureLayout();
    },
    compose: () => ({ children: [] }),
  });
  compileTestResult(
    {
      type: 'scene',
      version: 1,
      children: [
        { type: 'coordinate', id: 'target', position: [70, 0] },
        { namespace: 'fixture', type: 'environment-meter' },
      ],
    },
    { composites: [host] },
  );
});

it('仍在有效回调中的祖先句柄不是当前定义的直接子位置', () => {
  let parentHandle: Parameters<CompositeLayoutContext['tryMeasureChild']>[0] | undefined;
  const leaf = defineComposite({
    namespace: 'fixture',
    type: 'foreign-handle',
    schema: schema('foreign-handle'),
    prepare: source => source,
    layout: (_, __, ctx) => {
      expect(() => ctx.tryMeasureChild(parentHandle!, naturalLayoutProposal, 'x')).toThrow(
        expect.objectContaining({ code: 'CORE_CONTRACT_VIOLATION' }),
      );
      return emptyFixtureLayout();
    },
    compose: () => ({ children: [] }),
  });
  const host = defineComposite({
    namespace: 'fixture',
    type: 'handle-owner',
    schema: schema('handle-owner'),
    prepare: (_, ctx) => ctx.getOrCreateChild('leaf', () => ({ namespace: 'fixture', type: 'foreign-handle' })),
    layout: (handle, { proposal }, ctx) => {
      parentHandle = handle;
      const value = ctx.tryLayoutChild(handle, proposal);
      if (value.kind === 'failed') return ctx.raise(value.failure);
      return emptyFixtureLayout();
    },
    compose: () => ({ children: [] }),
  });
  compileTestResult(scene({ namespace: 'fixture', type: 'handle-owner' }), { composites: [host, leaf] });
});
