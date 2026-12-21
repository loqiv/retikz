import { ChildSchema, CompositeBaseSchema, defineComposite, naturalLayoutProposal } from '@retikz/core';
import type {
  CompositeLayoutContext,
  CompositeChildHandle,
  CompositeLayout,
  LayoutChildHandle,
  CompositeLayoutResult,
  IRChild,
  LayoutProposal,
} from '@retikz/core';
import { expect, it } from 'vitest';
import { literal, number } from 'zod';

import type { IRLayoutTrackSize } from '../../src';
import {
  createTrackLayout,
  trackLayoutDefinition,
  createFlexLayout,
  createGridLayout,
  createOverlayLayout,
  flexLayoutDefinition,
  gridLayoutDefinition,
  overlayLayoutDefinition,
} from '../../src';
import { compileTestResult } from '../helpers/compilation';

it('匹配内容、固定和约束布局下请求的轴的完整布局槽', () => {
  const leaf: IRChild = { type: 'node', position: [0, 0], text: 'alpha beta gamma delta', layout: { padding: 0 } };
  const proposals: Array<LayoutProposal> = [
    naturalLayoutProposal,
    { x: { kind: 'range', min: 4, max: 42 }, y: naturalLayoutProposal.y },
    { x: naturalLayoutProposal.x, y: { kind: 'exact', value: 60 } },
    { x: { kind: 'intrinsic', mode: 'minimum' }, y: { kind: 'intrinsic', mode: 'natural' } },
    { x: { kind: 'intrinsic', mode: 'natural' }, y: { kind: 'intrinsic', mode: 'minimum' } },
    { x: { kind: 'range', min: 10, max: 60 }, y: { kind: 'range', min: 5, max: 80 } },
    { x: { kind: 'exact', value: 55 }, y: { kind: 'exact', value: 35 } },
  ];
  const custom = defineComposite({
    namespace: 'measure-spec',
    type: 'custom',
    schema: CompositeBaseSchema.extend({ namespace: literal('measure-spec'), type: literal('custom') }),
    prepare: node => node,
    compose: () => ({ children: [] }),
    layout: (_node, context): CompositeLayoutResult<undefined> => {
      if (context.kind === 'contribution') {
        const axis = context.axis;
        return {
          kind: 'contribution',
          contribution:
            axis === 'x' ? { axis, width: 90 } : axis === 'y' ? { axis, height: 25 } : { axis, width: 90, height: 25 },
        };
      }
      return {
        kind: 'layout',
        layout: {
          allocationBounds: { x: 0, y: 0, width: 90, height: 25 },
          alignmentGuides: [{ name: 'first-baseline', dimension: 'y', position: 18 }],
          outputInput: undefined,
        },
      };
    },
  });
  let checked = 0;
  for (const fixed of [false, true]) {
    const size = fixed
      ? { size: { x: { kind: 'fixed' as const, value: 120 }, y: { kind: 'fixed' as const, value: 40 } } }
      : {};
    const children = [
      createFlexLayout({ ...size, children: [{ kind: 'flex', key: 'text', child: leaf }] }),
      createGridLayout({
        ...size,
        columns: [{ kind: 'content', mode: 'natural' }],
        rows: [{ kind: 'content', mode: 'natural' }],
        children: [{ kind: 'grid', key: 'text', child: leaf }],
      }),
      createOverlayLayout({ ...size, children: [{ kind: 'overlay', key: 'text', child: leaf }] }),
    ];
    children.push(
      createFlexLayout({
        ...size,
        alignItems: 'first-baseline',
        children: [
          { kind: 'flex', key: 'a', child: leaf },
          {
            kind: 'flex',
            key: 'b',
            child: { type: 'node', position: [0, 0], text: 'tall', style: { font: { size: 32 } } },
          },
        ],
      }),
      createGridLayout({
        ...size,
        alignItems: 'first-baseline',
        columns: [
          { kind: 'fixed', value: 20 },
          { kind: 'content', mode: 'natural' },
        ],
        rows: [{ kind: 'content', mode: 'natural' }],
        overflow: 'clip',
        children: [
          { kind: 'grid', key: 'a', child: leaf, column: { start: 0 } },
          {
            kind: 'grid',
            key: 'b',
            child: { type: 'node', position: [0, 0], text: 'tall', style: { font: { size: 32 } } },
            column: { start: 1 },
          },
        ],
      }),
      createOverlayLayout({
        ...size,
        children: [
          { kind: 'overlay', key: 'a', child: leaf },
          {
            kind: 'overlay',
            key: 'b',
            child: leaf,
            sizeParticipation: 'exclude',
            placement: { kind: 'positioned', at: { x: 70, y: 80 }, width: 25 },
          },
        ],
      }),
    );
    const customChild = { namespace: 'measure-spec', type: 'custom' };
    children.push(
      createFlexLayout({ ...size, children: [{ kind: 'flex', child: customChild }] }),
      createGridLayout({
        ...size,
        columns: [{ kind: 'fixed', value: 15 }],
        rows: [{ kind: 'fixed', value: 10 }],
        children: [{ kind: 'grid', child: customChild }],
      }),
      createOverlayLayout({ ...size, children: [{ kind: 'overlay', child: customChild }] }),
    );
    if (!fixed)
      children.push(
        createFlexLayout({
          wrap: 'wrap',
          padding: 4,
          size: { x: { kind: 'content', min: 16, max: 70 } },
          children: [
            { kind: 'flex', child: leaf },
            { kind: 'flex', child: customChild },
          ],
        }),
      );
    for (const child of children)
      for (const proposal of proposals) {
        const host = defineComposite({
          namespace: 'measure-spec',
          type: 'host',
          schema: CompositeBaseSchema.extend({
            namespace: literal('measure-spec'),
            type: literal('host'),
            child: ChildSchema,
          }),
          prepare: (_, ctx) => ctx.getOrCreateChild('child', () => ctx.selectSourceChild(['child'])),
          layout: (bound, _, context): CompositeLayoutResult<LayoutChildHandle> => {
            const full = context.tryLayoutChild(bound, proposal);
            if (full.kind === 'failed') return context.raise(full.failure);
            for (const axis of ['x', 'y', 'both'] as const) {
              const measurement = context.tryMeasureChild(bound, proposal, axis);
              if (measurement.kind === 'failed') return context.raise(measurement.failure);
              expect(measurement).not.toHaveProperty('intrinsicMinimum');
              const result = measurement.result;
              if (result.axis !== 'y') expect(result.width).toBe(context.getSlotSize(full.result).width);
              if (result.axis !== 'x') expect(result.height).toBe(context.getSlotSize(full.result).height);
              checked++;
            }
            return {
              kind: 'layout',
              layout: {
                allocationBounds: context.getAllocationBounds(full.result),
                placements: [{ layout: full.result }],
                outputInput: full.result,
              },
            };
          },
          compose: (_, { outputInput }: CompositeLayout<LayoutChildHandle>, ctx) => ({
            children: [ctx.placeChild(outputInput)],
          }),
        });
        compileTestResult(
          { version: 1, type: 'scene', children: [{ namespace: 'measure-spec', type: 'host', child }] },
          {
            composites: [host, custom, flexLayoutDefinition, gridLayoutDefinition, overlayLayoutDefinition],
            measureText: (text, font) => ({ width: (text.length * font.size) / 2, height: font.size }),
          },
        );
      }
  }
  expect(checked).toBe(399);
});

const minimumWidth: LayoutProposal = {
  x: { kind: 'intrinsic', mode: 'minimum' },
  y: { kind: 'intrinsic', mode: 'natural' },
};
const measuringHost = (probe: (context: CompositeLayoutContext, bound: CompositeChildHandle) => void) =>
  defineComposite({
    namespace: 'measure-spec',
    type: 'query',
    schema: CompositeBaseSchema.extend({
      namespace: literal('measure-spec'),
      type: literal('query'),
      child: ChildSchema,
    }),
    prepare: (_, ctx) => ctx.getOrCreateChild('child', () => ctx.selectSourceChild(['child'])),
    compose: () => ({ children: [] }),
    layout: (bound, _, context) => {
      probe(context, bound);
      return {
        kind: 'layout',
        layout: { allocationBounds: { x: 0, y: 0, width: 0, height: 0 }, outputInput: undefined },
      };
    },
  });

it('有限宽度下 Track 横向折行的高度贡献与实际槽高一致', () => {
  const proposal: LayoutProposal = { x: { kind: 'exact', value: 42 }, y: naturalLayoutProposal.y };
  const child = createTrackLayout({
    direction: 'horizontal',
    wrap: 'wrap',
    gap: { column: 2, row: 5 },
    tracks: [{ kind: 'fixed', value: 20 }],
    children: Array.from({ length: 3 }, () => ({
      kind: 'track',
      slots: [createFlexLayout({ size: { x: { kind: 'fixed', value: 20 }, y: { kind: 'fixed', value: 10 } } })],
    })),
  });
  const host = measuringHost((ctx, bound) => {
    const height = ctx.tryMeasureChild(bound, proposal, 'y');
    if (height.kind === 'failed') return ctx.raise(height.failure);
    const full = ctx.tryLayoutChild(bound, proposal);
    if (full.kind === 'failed') return ctx.raise(full.failure);
    expect(height.result.height).toBe(25);
    expect(height.result.height).toBe(ctx.getSlotSize(full.result).height);
  });
  compileTestResult(
    { version: 1, type: 'scene', children: [{ namespace: 'measure-spec', type: 'query', child }] },
    { composites: [host, trackLayoutDefinition, flexLayoutDefinition] },
  );
});

it('只在轨道下限依赖自然宽度时查询它，实际求值的错误轴立即失败', () => {
  const modes: Array<string> = [];
  let wrongAxis = true;
  const leaf = defineComposite({
    namespace: 'measure-spec',
    type: 'width',
    schema: CompositeBaseSchema.extend({ namespace: literal('measure-spec'), type: literal('width') }),
    prepare: node => node,
    compose: () => ({ children: [] }),
    layout: (_node, context): CompositeLayoutResult<undefined> => {
      const x = context.proposal.x;
      if (x.kind !== 'intrinsic') throw Error('expected intrinsic');
      modes.push(x.mode);
      return {
        kind: 'contribution',
        contribution:
          x.mode === 'minimum'
            ? { axis: 'x', width: 40 }
            : wrongAxis
              ? { axis: 'y', height: 2 }
              : { axis: 'x', width: 90 },
      };
    },
  });
  const measure = (column: IRLayoutTrackSize) => {
    const child = createGridLayout({
      columns: [column],
      children: [{ kind: 'grid', child: { namespace: 'measure-spec', type: 'width' } }],
    });
    const host = measuringHost((ctx, bound) => {
      const probe = ctx.tryMeasureChild(bound, minimumWidth, 'x');
      if (probe.kind === 'failed') return ctx.raise(probe.failure);
      expect(probe.result).toEqual({ axis: 'x', width: column.kind === 'fraction' ? 40 : 90 });
      if (column.kind === 'fraction') {
        const both = ctx.tryMeasureChild(bound, { x: minimumWidth.x, y: { kind: 'exact', value: 60 } }, 'both');
        if (both.kind === 'failed') return ctx.raise(both.failure);
        expect(both.result).toEqual({ axis: 'both', width: 40, height: 60 });
      }
    });
    compileTestResult(
      { version: 1, type: 'scene', children: [{ namespace: 'measure-spec', type: 'query', child }] },
      { composites: [host, leaf, gridLayoutDefinition] },
    );
  };
  measure({ kind: 'fraction', factor: 1 });
  expect(modes).toEqual(['minimum', 'minimum']);
  const coupled = {
    kind: 'minmax',
    min: { kind: 'content', mode: 'natural' },
    max: { kind: 'fraction', factor: 1 },
  } as const;
  expect(() => measure(coupled)).toThrow(/different contribution axis/);
  wrongAxis = false;
  measure(coupled);
  expect(modes.slice(-2)).toEqual(['minimum', 'natural']);
});
it('固定宽度查询不放置子项，正式布局仍拒绝同格冲突', () => {
  let calls = 0;
  const leaf = defineComposite({
    namespace: 'measure-spec',
    type: 'unplaced',
    schema: CompositeBaseSchema.extend({ namespace: literal('measure-spec'), type: literal('unplaced') }),
    prepare: node => node,
    compose: () => ({ children: [] }),
    layout: () => {
      calls++;
      return {
        kind: 'layout',
        layout: { allocationBounds: { x: 0, y: 0, width: 0, height: 0 }, outputInput: undefined },
      };
    },
  });
  const child = createGridLayout({
    size: { x: { kind: 'fixed', value: 64 } },
    columns: [{ kind: 'fraction', factor: 1 }],
    children: ['a', 'b'].map(key => ({
      key,
      kind: 'grid',
      column: { start: 0 },
      row: { start: 0 },
      child: { namespace: 'measure-spec', type: 'unplaced' },
    })),
  });
  const host = measuringHost((ctx, bound) => {
    const probe = ctx.tryMeasureChild(bound, minimumWidth, 'x');
    if (probe.kind === 'failed') return ctx.raise(probe.failure);
    expect(probe.result).toEqual({ axis: 'x', width: 64 });
    expect(calls).toBe(0);
    const full = ctx.tryLayoutChild(bound, minimumWidth);
    if (full.kind === 'failed') return ctx.raise(full.failure);
  });
  expect(() =>
    compileTestResult(
      { version: 1, type: 'scene', children: [{ namespace: 'measure-spec', type: 'query', child }] },
      { composites: [host, leaf, gridLayoutDefinition] },
    ),
  ).toThrow(/overlap/i);
});

it('基线最低轮廓保留两项的升降部，不执行自然高度试算', () => {
  const seen: Array<string> = [];
  const leaf = defineComposite({
    namespace: 'measure-spec',
    type: 'line',
    schema: CompositeBaseSchema.extend({ namespace: literal('measure-spec'), type: literal('line'), offset: number() }),
    prepare: node => node,
    compose: () => ({ children: [] }),
    layout: (node, context) => {
      const y = context.proposal.y;
      if (y.kind !== 'intrinsic' || y.mode !== 'minimum') throw Error('irrelevant natural');
      seen.push(y.mode);
      return {
        kind: 'layout',
        layout: {
          allocationBounds: { x: 0, y: 0, width: 10, height: 10 },
          alignmentGuides: [{ name: 'first-baseline', dimension: 'y', position: node.offset }],
          outputInput: undefined,
        },
      };
    },
  });
  const child = createGridLayout({
    columns: [
      { kind: 'fixed', value: 10 },
      { kind: 'fixed', value: 10 },
    ],
    alignItems: 'first-baseline',
    children: [2, 8].map(offset => ({ kind: 'grid', child: { namespace: 'measure-spec', type: 'line', offset } })),
  });
  const host = measuringHost((ctx, bound) => {
    const probe = ctx.tryMeasureChild(
      bound,
      { x: { kind: 'exact', value: 20 }, y: { kind: 'intrinsic', mode: 'minimum' } },
      'y',
    );
    if (probe.kind === 'failed') return ctx.raise(probe.failure);
    expect(probe.result).toEqual({ axis: 'y', height: 16 });
  });
  compileTestResult(
    { version: 1, type: 'scene', children: [{ namespace: 'measure-spec', type: 'query', child }] },
    { composites: [host, leaf, gridLayoutDefinition] },
  );
  expect(seen).toEqual(['minimum', 'minimum']);
  const coupled = {
    ...child,
    rows: [{ kind: 'minmax', min: { kind: 'content', mode: 'natural' }, max: { kind: 'fraction', factor: 1 } }],
  } as const;
  expect(() =>
    compileTestResult(
      { version: 1, type: 'scene', children: [{ namespace: 'measure-spec', type: 'query', child: coupled }] },
      { composites: [host, leaf, gridLayoutDefinition] },
    ),
  ).toThrow(/irrelevant natural/);
});
it.each([
  [undefined, 40],
  [30, 40],
  [60, 60],
  [120, 120],
])('按实际轨道宽度求高：外宽 %s，槽宽 %i', (width, slot) => {
  const leaf = defineComposite({
    namespace: 'measure-spec',
    type: 'wrap',
    schema: CompositeBaseSchema.extend({ namespace: literal('measure-spec'), type: literal('wrap') }),
    prepare: node => node,
    compose: () => ({ children: [] }),
    layout: (_node, context): CompositeLayoutResult<undefined> => {
      const { x } = context.proposal;
      if (x.kind === 'intrinsic' && x.mode === 'natural' && width !== 120) throw Error('irrelevant natural width');
      if (x.kind === 'intrinsic')
        return { kind: 'contribution', contribution: { axis: 'x', width: x.mode === 'minimum' ? 40 : 90 } };
      if (x.kind !== 'exact') throw Error('expected exact');
      return { kind: 'contribution', contribution: { axis: 'y', height: x.value } };
    },
  });
  const child = createGridLayout({
    columns: [width === 120 ? { kind: 'content', mode: 'natural' } : { kind: 'fraction', factor: 1 }],
    justifyContent: 'stretch',
    justifyItems: 'stretch',
    children: [{ kind: 'grid', child: { namespace: 'measure-spec', type: 'wrap' } }],
  });
  const host = measuringHost((ctx, bound) => {
    const probe = ctx.tryMeasureChild(
      bound,
      width === undefined
        ? minimumWidth
        : { x: { kind: 'exact', value: width }, y: { kind: 'intrinsic', mode: 'natural' } },
      'y',
    );
    if (probe.kind === 'failed') return ctx.raise(probe.failure);
    expect(probe.result).toEqual({ axis: 'y', height: slot });
  });
  compileTestResult(
    { version: 1, type: 'scene', children: [{ namespace: 'measure-spec', type: 'query', child }] },
    { composites: [host, leaf, gridLayoutDefinition] },
  );
});

it('Flex 内容基准不小于有效自动下限', () => {
  const leaf = defineComposite({
    namespace: 'measure-spec',
    type: 'floor',
    schema: CompositeBaseSchema.extend({ namespace: literal('measure-spec'), type: literal('floor') }),
    prepare: node => node,
    compose: () => ({ children: [] }),
    layout: (_node, ctx): CompositeLayoutResult<undefined> => ({
      kind: 'contribution',
      contribution: {
        axis: 'x',
        width: ctx.proposal.x.kind === 'intrinsic' && ctx.proposal.x.mode === 'minimum' ? 40 : 20,
      },
    }),
  });
  const child = createFlexLayout({
    direction: 'row',
    children: [{ kind: 'flex', child: { namespace: 'measure-spec', type: 'floor' } }],
  });
  const host = measuringHost((ctx, bound) => {
    const probe = ctx.tryMeasureChild(bound, naturalLayoutProposal, 'x');
    if (probe.kind === 'failed') return ctx.raise(probe.failure);
    expect(probe.result).toEqual({ axis: 'x', width: 40 });
  });
  compileTestResult(
    { version: 1, type: 'scene', children: [{ namespace: 'measure-spec', type: 'query', child }] },
    { composites: [host, leaf, flexLayoutDefinition] },
  );
});

it.each(['none', 'both', 'minimum'])('Flex 按源顺序消费自然值和下限，并保留实际失败来源：%s', failure => {
  const seen: Array<string> = [];
  const leaf = defineComposite({
    namespace: 'measure-spec',
    type: 'item',
    schema: CompositeBaseSchema.extend({ namespace: literal('measure-spec'), type: literal('item'), index: number() }),
    prepare: node => node,
    compose: () => ({ children: [] }),
    layout: (node, ctx): CompositeLayoutResult<undefined> => {
      const x = ctx.proposal.x;
      if (x.kind !== 'intrinsic') throw Error('not intrinsic');
      seen.push(node.index + ':' + x.mode);
      if (node.index === 1 && (failure === 'both' || failure === x.mode)) throw Error('failed-' + x.mode);
      return {
        kind: 'contribution',
        contribution: { axis: 'x', width: x.mode === 'natural' ? 20 : 0 },
      };
    },
  });
  const child = createFlexLayout({
    direction: 'row',
    children: [0, 1].map(index => ({ kind: 'flex', child: { namespace: 'measure-spec', type: 'item', index } })),
  });
  const host = measuringHost((ctx, bound) => {
    const probe = ctx.tryMeasureChild(bound, naturalLayoutProposal, 'x');
    if (probe.kind === 'failed') return ctx.raise(probe.failure);
    expect(probe.result).toEqual({ axis: 'x', width: 40 });
    expect(probe).not.toHaveProperty('intrinsicMinimum');
  });
  const run = () =>
    compileTestResult(
      { version: 1, type: 'scene', children: [{ namespace: 'measure-spec', type: 'query', child }] },
      { composites: [host, leaf, flexLayoutDefinition] },
    );
  if (failure === 'none') run();
  else
    expect(run).toThrow(
      failure === 'both'
        ? /measure-spec.item.*probe\[1\].*failed-natural/
        : /measure-spec.item.*probe\[1\].*failed-minimum/,
    );
  expect(seen).toEqual(
    failure === 'both' ? ['0:natural', '0:minimum', '1:natural'] : ['0:natural', '0:minimum', '1:natural', '1:minimum'],
  );
});
