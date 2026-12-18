import { naturalLayoutProposal, ChildSchema, CompositeBaseSchema, defineComposite } from '@retikz/core';
import type { CompositeLayout, CompositeLayoutResult, LayoutChildHandle, LayoutProposal, IRChild } from '@retikz/core';
import {
  createFlexLayout,
  createGridLayout,
  flexLayoutDefinition,
  gridLayoutDefinition,
  trackLayoutDefinition,
} from '@retikz/layout';
import { expect, it } from 'vitest';
import { literal } from 'zod';

import { createBlock, createBlockField, blockDefinitions, blockFieldShape } from '../../src/block';
import { createLegend, legendDefinition, createSurface, surfaceDefinition } from '../../src/presentation';
import { compileTestResultWithArtifacts } from '../helpers/compilation';

const namedField = createBlockField({ id: 'field', label: 'Key', value: 'Value', padding: 4 });
const grid = createGridLayout({
  columns: [{ kind: 'fraction', factor: 1 }],
  size: { y: { kind: 'content', min: 24 } },
  children: [{ kind: 'grid', child: { type: 'node', text: 'A', position: [0, 0], layout: { padding: 0 } } }],
});
const cases: Array<[string, IRChild, boolean]> = [
  ['Surface', createSurface({ namespace: 'standard', type: 'surface', padding: 4, child: grid }), false],
  ['单值字段', createBlockField({ value: 'Value' }), false],
  ['两列字段', namedField, true],
  ['指定尺寸字段', createBlockField({ value: 'Value', size: { x: { kind: 'fixed', value: 80 } } }), false],
  ['Block', createBlock({ children: [namedField, createBlockField({ value: 'More' })] }), true],
  [
    '离散图例',
    createLegend({
      content: { kind: 'items', items: [{ key: 'a', sample: { type: 'node', text: 'A', position: [0, 0] } }] },
    }),
    false,
  ],
];
it.each(cases)('纵向 Flex 消费 %s 的独立最小高度，重复读取不会改变交付', (name, source, anchored) => {
  const run = (repeat: boolean) => {
    const modes: Array<string> = [];
    const facts: Array<number> = [];
    const wrapper = defineComposite({
      namespace: 'measurement',
      type: 'wrapper',
      schema: CompositeBaseSchema.extend({
        namespace: literal('measurement'),
        type: literal('wrapper'),
        child: ChildSchema,
      }),
      prepare: (_, ctx) => ctx.getOrCreateChild('child', () => ctx.selectSourceChild(['child'])),
      compose: (_, { outputInput }: CompositeLayout<LayoutChildHandle>, ctx) => ({
        children: [ctx.placeChild(outputInput)],
      }),
      layout: (child, request, ctx): CompositeLayoutResult<LayoutChildHandle> => {
        if (request.kind === 'layout') {
          const full = ctx.tryLayoutChild(child, request.proposal);
          if (full.kind === 'failed') return ctx.raise(full.failure);
          return {
            kind: 'layout',
            layout: {
              placements: [{ layout: full.result }],
              outputInput: full.result,
              allocationBounds: ctx.getAllocationBounds(full.result),
            },
          };
        }
        const axis = request.axis;
        const probe = ctx.tryMeasureChild(child, request.proposal, axis);
        if (probe.kind === 'failed') return ctx.raise(probe.failure);
        if (axis === 'y' && request.proposal.y.kind === 'intrinsic') {
          modes.push(request.proposal.y.mode);
          if (repeat) expect(ctx.tryMeasureChild(child, request.proposal, axis)).toEqual(probe);
          if (request.proposal.y.mode === 'minimum' && probe.result.axis === 'y') facts.push(probe.result.height);
        }
        return {
          kind: 'contribution',
          contribution: probe.result,
        };
      },
    });
    const flex = createFlexLayout({
      direction: 'column',
      alignItems: 'stretch',
      size: { x: { kind: 'fixed', value: 120 } },
      children: [{ kind: 'flex', child: { namespace: 'measurement', type: 'wrapper', child: source } }],
    });
    const children: Array<IRChild> = [flex];
    if (anchored)
      children.push({
        type: 'path',
        children: [
          { type: 'step', kind: 'move', to: { id: 'field', anchor: 'in' } },
          { type: 'step', kind: 'line', to: { id: 'field', anchor: 'out' } },
        ],
      });
    const output = compileTestResultWithArtifacts(
      { type: 'scene', version: 1, children },
      {
        composites: [
          wrapper,
          flexLayoutDefinition,
          surfaceDefinition,
          gridLayoutDefinition,
          ...blockDefinitions,
          legendDefinition,
          trackLayoutDefinition,
        ],
        shapes: [blockFieldShape],
        onWarn: warning => {
          throw Error(warning.code);
        },
        measureText: () => ({ width: 12, height: 10 }),
      },
    );
    return { modes, facts, output };
  };
  const direct = run(true);
  const fallback = run(false);
  expect(direct.modes).toEqual(['natural', 'minimum']);
  expect(fallback.modes).toEqual(['natural', 'minimum']);
  expect(direct.facts).toHaveLength(1);
  const [height] = direct.facts;
  expect(height).toBeGreaterThan(0);
  if (name === 'Surface') expect(height).toBe(32);
  expect(fallback.facts).toEqual([height]);
  if (anchored)
    expect(direct.output.scene.primitives.at(-1)).toMatchObject({
      commands: [
        { kind: 'move', to: [expect.any(Number), expect.any(Number)] },
        { kind: 'line', to: [expect.any(Number), expect.any(Number)] },
      ],
    });
  expect(direct.output.scene).toEqual(fallback.output.scene);
  expect(direct.output.artifacts).toEqual(fallback.output.artifacts);
});

it('面板不向双轴请求透传单轴下限，变换溢出也不改变自然尺寸查询', () => {
  const leaf = defineComposite({
    namespace: 'measurement',
    type: 'large',
    schema: CompositeBaseSchema.extend({ namespace: literal('measurement'), type: literal('large') }),
    prepare: () => undefined,
    compose: () => ({ children: [] }),
    layout: (_, { proposal }) => {
      const y = proposal.y;
      if (y.kind === 'intrinsic' && y.mode === 'minimum')
        return { kind: 'contribution', contribution: { axis: 'y', height: Number.MAX_VALUE } };
      return { kind: 'contribution', contribution: { axis: 'y', height: 4 } };
    },
  });
  const host = defineComposite({
    namespace: 'measurement',
    type: 'parent',
    schema: CompositeBaseSchema.extend({ namespace: literal('measurement'), type: literal('parent') }),
    prepare: () => undefined,
    layout: (_node, _, ctx) => {
      const panel = (padding: number) =>
        createSurface({
          namespace: 'standard',
          type: 'surface',
          padding,
          child: { namespace: 'measurement', type: 'large' },
        });
      expect(
        ctx.tryMeasureChild(
          ctx.getOrCreateChild('panel:1', () => panel(1)),
          { ...naturalLayoutProposal, x: { kind: 'exact', value: 80 } },
          'both',
        ),
      ).toStrictEqual({ kind: 'resolved', result: { axis: 'both', width: 80, height: 6 } });
      const pad = Number.MAX_VALUE / 4;
      expect(
        ctx.tryMeasureChild(
          ctx.getOrCreateChild('panel:pad', () => panel(pad)),
          naturalLayoutProposal,
          'y',
        ),
      ).toStrictEqual({
        kind: 'resolved',
        result: { axis: 'y', height: pad * 2 },
      });
      return {
        kind: 'layout',
        layout: { allocationBounds: { x: 0, y: 0, width: 0, height: 0 }, outputInput: undefined },
      };
    },
    compose: () => ({ children: [] }),
  });
  compileTestResultWithArtifacts(
    { version: 1, type: 'scene', children: [{ namespace: 'measurement', type: 'parent' }] },
    { composites: [host, leaf, surfaceDefinition] },
  );
});

it('两列字段不把宽槽行高外推到产生换行的比例窄槽', () => {
  const field = createBlockField({
    id: 'entry',
    columnRatio: [3, 1],
    padding: 0,
    gap: 0,
    label: 'Key',
    value: {
      text: 'aa bb cc dd ee ff gg hh',
      layout: { textWrap: 'wrap', lineHeight: 12, padding: 0, margin: 0, minimumSize: 0 },
    },
  });
  const exactWidth = (value: number): LayoutProposal => ({
    ...naturalLayoutProposal,
    x: { kind: 'exact', value },
  });
  const run = (measureWide: boolean) => {
    let wideHeight: number | undefined;
    let narrowHeight: number | undefined;
    const harness = defineComposite({
      namespace: 'measurement',
      type: 'field-harness',
      schema: CompositeBaseSchema.extend({ namespace: literal('measurement'), type: literal('field-harness') }),
      prepare: (_, ctx) => ctx.getOrCreateChild('field', () => field),
      layout: (child, _, ctx): CompositeLayoutResult<LayoutChildHandle> => {
        if (measureWide) {
          const wide = ctx.tryMeasureChild(child, exactWidth(640), 'y');
          if (wide.kind === 'failed') return ctx.raise(wide.failure);
          wideHeight = wide.result.height;
        }
        const proposal = exactWidth(100);
        const narrow = ctx.tryMeasureChild(child, proposal, 'y');
        if (narrow.kind === 'failed') return ctx.raise(narrow.failure);
        narrowHeight = narrow.result.height;
        const full = ctx.tryLayoutChild(child, proposal);
        if (full.kind === 'failed') return ctx.raise(full.failure);
        expect(ctx.getSlotSize(full.result)).toEqual({ width: 100, height: narrowHeight });
        return {
          kind: 'layout',
          layout: {
            allocationBounds: ctx.getAllocationBounds(full.result),
            placements: [{ layout: full.result }],
            outputInput: full.result,
          },
        };
      },
      compose: (_, { outputInput }, ctx) => ({ children: [ctx.placeChild(outputInput)] }),
    });
    const result = compileTestResultWithArtifacts(
      { version: 1, type: 'scene', children: [{ namespace: 'measurement', type: 'field-harness' }] },
      {
        composites: [harness, surfaceDefinition, flexLayoutDefinition, gridLayoutDefinition, ...blockDefinitions],
        shapes: [blockFieldShape],
        measureText: text => ({ width: text.length * 6, height: 10 }),
      },
    );
    return { wideHeight, narrowHeight, result };
  };

  const warm = run(true);
  const cold = run(false);
  expect(warm.narrowHeight).toBeGreaterThan(warm.wideHeight!);
  expect(warm.narrowHeight).toBe(cold.narrowHeight);
  expect(warm.result.scene).toEqual(cold.result.scene);
  expect(warm.result.artifacts).toEqual(cold.result.artifacts);
});
