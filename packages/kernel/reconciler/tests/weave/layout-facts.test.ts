import { CompositeBaseSchema, createCompositeContextKey, defineComposite, naturalLayoutProposal } from '@retikz/core';
import { expect, it } from 'vitest';
import { literal, string, number } from 'zod';

import { WeaveManager } from '../../src/weave';
import { compileTestSnapshot } from '../helpers/compilation';

it.each([
  [true, 'size'],
  [false, 'size'],
  [false, 'slot'],
  [true, 'bounds'],
] as const)('空补丁 %s %s，子宽相同截止布局事实，但绘制消费本轮文字；被拒绝的尺寸不进入下一轮', (patch, kind) => {
  const key = createCompositeContextKey<number>('column');
  let runs = 0;
  const definition = defineComposite({
    namespace: 'test',
    type: 'projection',
    schema: CompositeBaseSchema.extend({
      namespace: literal('test'),
      type: literal('projection'),
      value: string(),
      width: number(),
    }),
    prepare: ({ value, width }, ctx) =>
      ctx.getOrCreateChild('text', () => ({ type: 'node', position: [0, 0], text: value, layout: { width } })),
    layout: (handle, { proposal }, ctx) => {
      const child = ctx.tryLayoutChild(handle, proposal);
      if (child.kind === 'failed') return ctx.raise(child.failure);
      const width = ctx.getOrCreateLayoutFact(key, [], () => {
        runs++;
        if (kind === 'slot') return ctx.getSlotSize(child.result).width;
        if (kind === 'bounds') return ctx.getAllocationBounds(child.result).width;
        const size = ctx.tryMeasureChild(handle, naturalLayoutProposal, 'x');
        if (size.kind === 'failed') return ctx.raise(size.failure);
        return size.result.width;
      });
      return {
        kind: 'layout',
        layout: {
          allocationBounds: { x: 0, y: 0, width, height: 40 },
          placements: [{ layout: child.result }],
          outputInput: child.result,
        },
      };
    },
    compose: (_handle, { outputInput }, ctx) =>
      patch && ctx.canPatch ? { patches: [] } : { children: [ctx.placeChild(outputInput)] },
  });
  const input = (value: string, width: number) => ({ namespace: 'test', type: 'projection', value, width });
  const scene = (value: string, width: number) => ({
    version: 1 as const,
    type: 'scene' as const,
    children: [input(value, width)],
  });
  const options = { composites: [definition] };
  const manager = new WeaveManager(scene('aa', 120), options);
  manager.mount();
  const update = (value: string, width: number) =>
    manager.prepareUpdate({
      patched: [
        {
          kind: 'update',
          target: { kind: 'child', scopeId: manager.root.scopeId, index: 0 },
          input: input(value, width),
        },
      ],
    });
  const same = update('bb', 120);
  expect(runs).toBe(1);
  expect(same.compilation).toEqual(compileTestSnapshot(scene('bb', 120), options));
  same.commit();
  same.finish();
  const before = runs;
  const rejected = update('cc', 180);
  expect(runs).toBe(before + 1);
  rejected.rollback();
  const retry = update('dd', 180);
  expect(runs).toBe(before + 2);
  expect(retry.compilation).toEqual(compileTestSnapshot(scene('dd', 180), options));
  retry.rollback();
});

it('闭合页空补丁不能吞掉新增的放置义务', () => {
  const def = defineComposite({
    namespace: 'test',
    type: 'closed',
    schema: CompositeBaseSchema.extend({ namespace: literal('test'), type: literal('closed'), count: number() }),
    prepare: ({ count }, ctx) =>
      count ? ctx.getOrCreateChild('item', () => ({ type: 'node', text: 'x', position: [0, 0] })) : undefined,
    layout: (child, { proposal }, ctx) => {
      const allocationBounds = { x: 0, y: 0, width: 200, height: 30 };
      if (!child) return { kind: 'layout', layout: { allocationBounds, outputInput: undefined } };
      const laid = ctx.tryLayoutChild(child, proposal);
      if (laid.kind === 'failed') return ctx.raise(laid.failure);
      return {
        kind: 'layout',
        layout: { allocationBounds, placements: [{ layout: laid.result }], outputInput: undefined },
      };
    },
    compose: (_, __, ctx) =>
      ctx.canPatch
        ? { patches: [] }
        : {
            children: Array.from({ length: 33 }, () => ({
              type: 'node' as const,
              text: 'a',
              position: [0, 0] as [number, number],
            })),
          },
  });
  const input = { namespace: 'test', type: 'closed', count: 0 };
  const manager = new WeaveManager({ type: 'scene', version: 1, children: [input] }, { composites: [def] });
  manager.mount();
  const update = () =>
    manager.prepareUpdate({
      patched: [
        {
          kind: 'update',
          target: { kind: 'child', scopeId: manager.root.scopeId, index: 0 },
          input: { ...input, count: 1 },
        },
      ],
    });
  expect(update).toThrow(/exactly once/);
  expect(update).toThrow(/exactly once/);
});

it.each(['guide', 'projection'])('只晋升选中分支：%s 同值截止，改值重算', mode => {
  const datum = createCompositeContextKey<number>('datum');
  const parentFact = createCompositeContextKey<number>('parent');
  const localFact = createCompositeContextKey<number>('private');
  let runs = 0;
  let speculative = 0;
  const allocationBounds = { x: 0, y: 0, width: 100, height: 40 };
  const leaf = defineComposite({
    namespace: 'test',
    type: 'datum',
    schema: CompositeBaseSchema.extend({
      namespace: literal('test'),
      type: literal('datum'),
      offset: number(),
      text: string(),
    }),
    prepare: ir => ir,
    layout: ({ offset, text }, request, ctx) => {
      if (request.proposal.x.kind === 'exact') ctx.getOrCreateLayoutFact(localFact, [], () => ++speculative);
      return {
        kind: 'layout',
        layout: {
          allocationBounds,
          alignmentGuides: [{ name: 'base', dimension: 'y' as const, position: offset }],
          projection: ctx.createLayoutProjection(datum, offset),
          outputInput: text,
        },
      };
    },
    compose: (_, { outputInput }) => ({ children: [{ type: 'node', text: outputInput }] }),
  });
  const parent = defineComposite({
    namespace: 'test',
    type: 'host',
    schema: CompositeBaseSchema.extend({
      namespace: literal('test'),
      type: literal('host'),
      offset: number(),
      text: string(),
    }),
    prepare: ({ offset, text }, ctx) =>
      ctx.getOrCreateChild('datum', () => ({ namespace: 'test', type: 'datum', offset, text })),
    layout: (handle, { proposal }, ctx) => {
      ctx.tryLayoutChild(handle, { ...proposal, x: { kind: 'exact', value: 86 } });
      const child = ctx.tryLayoutChild(handle, proposal);
      if (child.kind === 'failed') return ctx.raise(child.failure);
      const y = ctx.getOrCreateLayoutFact(parentFact, [], () => {
        runs++;
        return mode === 'guide'
          ? ctx.getAlignmentGuides(child.result)[0].position
          : ctx.getChildProjection(child.result, datum)!;
      });
      return {
        kind: 'layout',
        layout: {
          allocationBounds: { ...allocationBounds, y },
          placements: [
            {
              layout: child.result,
              clip: { kind: 'rect', params: { x: 0, y, width: 100, height: 40 } },
            },
          ],
          outputInput: child.result,
        },
      };
    },
    compose: (_, { outputInput }, ctx) => ({ children: [ctx.placeChild(outputInput)] }),
  });
  const input = (offset: number, text: string) => ({ namespace: 'test', type: 'host', offset, text });
  const scene = (offset: number, text: string) => ({
    type: 'scene' as const,
    version: 1 as const,
    children: [input(offset, text)],
  });
  const options = { composites: [parent, leaf] };
  const manager = new WeaveManager(scene(2, 'A'), options);
  const initial = manager.mount().compilation;
  const compiled: Array<{ offset: number; text: string; snapshot: typeof initial }> = [];
  for (const [offset, text, expected] of [
    [2, 'B', 1],
    [3, 'C', 2],
  ] as const) {
    const next = manager.prepareUpdate({
      patched: [
        {
          kind: 'update',
          target: { kind: 'child', scopeId: manager.root.scopeId, index: 0 },
          input: input(offset, text),
        },
      ],
    });
    expect(runs).toBe(expected);
    compiled.push({ offset, text, snapshot: next.compilation });
    next.commit();
    next.finish();
  }
  expect(speculative).toBe(3);
  for (const { offset, text, snapshot } of compiled) {
    expect(snapshot).toEqual(compileTestSnapshot(scene(offset, text), options));
    const clips = snapshot.result.scene.resources.clips;
    if (offset === 2) expect(clips).toEqual(initial.result.scene.resources.clips);
    else expect(clips).not.toEqual(initial.result.scene.resources.clips);
  }
});

it('相同结构和选择跨轮续用，放置仍使用本轮凭据', () => {
  const runs = { structure: 0, layout: 0, output: 0 };
  const child = defineComposite({
    namespace: 'test',
    type: 'stable',
    schema: CompositeBaseSchema.extend({ namespace: literal('test'), type: literal('stable') }),
    prepare: (_, ctx) => {
      runs.structure++;
      return ctx.getOrCreateChild('item', () => ({ type: 'node', text: 'fixed', position: [0, 0] }));
    },
    layout: (handle, { proposal }, ctx) => {
      runs.layout++;
      const result = ctx.tryLayoutChild(handle, proposal);
      if (result.kind === 'failed') return ctx.raise(result.failure);
      return {
        kind: 'layout',
        layout: {
          allocationBounds: ctx.getAllocationBounds(result.result),
          placements: [{ layout: result.result }],
          outputInput: result.result,
        },
      };
    },
    compose: (_, { outputInput }, ctx) => {
      runs.output++;
      return { children: [ctx.placeChild(outputInput)] };
    },
  });
  const host = defineComposite({
    namespace: 'test',
    type: 'outer',
    schema: CompositeBaseSchema.extend({ namespace: literal('test'), type: literal('outer'), label: string() }),
    prepare: ({ label }, ctx) => ({
      label,
      handle: ctx.getOrCreateChild('stable', () => ({ namespace: 'test', type: 'stable' })),
    }),
    layout: ({ handle }, { proposal }, ctx) => {
      const result = ctx.tryLayoutChild(handle, proposal);
      if (result.kind === 'failed') return ctx.raise(result.failure);
      return {
        kind: 'layout',
        layout: {
          allocationBounds: ctx.getAllocationBounds(result.result),
          placements: [{ layout: result.result }],
          outputInput: result.result,
        },
      };
    },
    compose: ({ label }, { outputInput }, ctx) => ({
      children: [ctx.placeChild(outputInput), { type: 'node', text: label }],
    }),
  });
  const input = (label: string) => ({ namespace: 'test', type: 'outer', label });
  const scene = (label: string) => ({ version: 1 as const, type: 'scene' as const, children: [input(label)] });
  const options = { composites: [host, child] };
  const manager = new WeaveManager(scene('before'), options);
  manager.mount();
  const next = manager.prepareUpdate({
    patched: [
      { kind: 'update', target: { kind: 'child', scopeId: manager.root.scopeId, index: 0 }, input: input('after') },
    ],
  });
  expect(runs).toEqual({ structure: 1, layout: 1, output: 2 });
  expect(next.compilation).toEqual(compileTestSnapshot(scene('after'), options));
  next.rollback();
});

it('先确认实际尺寸再重放依赖它的选择，外部宽度改动不执行旧提案', () => {
  const limit = createCompositeContextKey<number>('limit');
  const calls: Array<string> = [];
  let rowRuns = 0;
  const box = { x: 0, y: 0, width: 10, height: 5 };
  const head = defineComposite({
    namespace: 'test',
    type: 'head',
    schema: CompositeBaseSchema.extend({ namespace: literal('test'), type: literal('head') }),
    prepare: source => source,
    layout: (_, request, ctx) => {
      if (request.kind === 'layout') {
        calls.push('layout:head');
        return { kind: 'layout', layout: { allocationBounds: box, outputInput: undefined } };
      }
      const width = ctx.readContext(limit)!;
      calls.push('measure:' + width);
      return { kind: 'contribution', contribution: { axis: 'x', width } };
    },
    compose: () => ({ children: [] }),
  });
  const tail = defineComposite({
    namespace: 'test',
    type: 'tail',
    schema: CompositeBaseSchema.extend({ namespace: literal('test'), type: literal('tail') }),
    prepare: source => source,
    layout: (_, { proposal }, ctx) => {
      if (proposal.x.kind !== 'exact') throw new Error('The tail needs an assigned width');
      calls.push('layout:tail:' + proposal.x.value);
      if (proposal.x.value !== ctx.readContext(limit)) throw new Error('A stale proposal reached the tail');
      return { kind: 'layout', layout: { allocationBounds: box, outputInput: proposal.x.value } };
    },
    compose: (_, chosen) => ({ children: [{ type: 'node', text: String(chosen.outputInput) }] }),
  });
  const row = defineComposite({
    namespace: 'test',
    type: 'row',
    schema: CompositeBaseSchema.extend({ namespace: literal('test'), type: literal('row') }),
    prepare: (_, ctx) => ({
      head: ctx.getOrCreateChild('head', () => ({ namespace: 'test', type: 'head' })),
      tail: ctx.getOrCreateChild('tail', () => ({ namespace: 'test', type: 'tail' })),
    }),
    layout: (children, { proposal }, ctx) => {
      rowRuns++;
      const first = ctx.tryLayoutChild(children.head, proposal);
      if (first.kind === 'failed') return ctx.raise(first.failure);
      const measurement = ctx.tryMeasureChild(
        children.head,
        { ...naturalLayoutProposal, y: { kind: 'exact', value: 1 } },
        'x',
      );
      if (measurement.kind === 'failed') return ctx.raise(measurement.failure);
      const second = ctx.tryLayoutChild(children.tail, {
        ...proposal,
        x: { kind: 'exact', value: measurement.result.width },
      });
      if (second.kind === 'failed') return ctx.raise(second.failure);
      const selected = [first.result, second.result];
      return {
        kind: 'layout',
        layout: { allocationBounds: box, placements: selected.map(layout => ({ layout })), outputInput: selected },
      };
    },
    compose: (_, chosen, ctx) => ({ children: chosen.outputInput.map(ctx.placeChild) }),
  });
  const bridge = defineComposite({
    namespace: 'test',
    type: 'bridge',
    schema: CompositeBaseSchema.extend({
      namespace: literal('test'),
      type: literal('bridge'),
      width: number(),
      label: string(),
    }),
    prepare: ({ width, label }, ctx) => ({
      label,
      child: ctx.getOrCreateChild('row', () => ctx.provideContext({ namespace: 'test', type: 'row' }, limit, width)),
    }),
    layout: ({ child }, { proposal }, ctx) => {
      const answer = ctx.tryLayoutChild(child, proposal);
      if (answer.kind === 'failed') return ctx.raise(answer.failure);
      return {
        kind: 'layout',
        layout: {
          allocationBounds: ctx.getAllocationBounds(answer.result),
          placements: [{ layout: answer.result }],
          outputInput: answer.result,
        },
      };
    },
    compose: ({ label }, chosen, ctx) => ({
      children: [ctx.placeChild(chosen.outputInput), { type: 'node', text: label }],
    }),
  });
  const input = (width: number, label: string) => ({ namespace: 'test', type: 'bridge', width, label });
  const scene = (width: number, label: string) => ({
    type: 'scene' as const,
    version: 1 as const,
    children: [input(width, label)],
  });
  const options = { composites: [bridge, row, head, tail] };
  const manager = new WeaveManager(scene(120, 'initial'), options);
  manager.mount();
  expect(calls).toStrictEqual(['layout:head', 'measure:120', 'layout:tail:120']);
  calls.length = 0;

  const update = (width: number, label: string) =>
    manager.prepareUpdate({
      patched: [
        {
          kind: 'update',
          target: { kind: 'child', scopeId: manager.root.scopeId, index: 0 },
          input: input(width, label),
        },
      ],
    });
  const changed = update(90, 'changed');
  expect(calls).toStrictEqual(['measure:90', 'layout:tail:90']);
  expect(rowRuns).toBe(2);
  changed.commit();
  changed.finish();
  calls.length = 0;

  // 只改变外层绘制，保留同一绑定宽度，并让内部布局真正进入重证。
  const sameWidth = update(90, 'only paint changed');
  expect(calls).toStrictEqual(['measure:90']);
  expect(rowRuns).toBe(2);
  expect(changed.compilation).toEqual(compileTestSnapshot(scene(90, 'changed'), options));
  expect(sameWidth.compilation).toEqual(compileTestSnapshot(scene(90, 'only paint changed'), options));
  sameWidth.rollback();
});
