import { naturalLayoutProposal, ChildSchema, CompositeBaseSchema, defineComposite } from '@retikz/core';
import type { CompositeEvaluationResult, IRChild } from '@retikz/core';
import {
  createFlexLayout,
  createGridLayout,
  flexLayoutDefinition,
  gridLayoutDefinition,
  trackLayoutDefinition,
} from '@retikz/layout';
import { expect, it } from 'vitest';
import { literal } from 'zod';

import { block, blockField, blockDefinitions, blockFieldShape } from '../../src/block';
import { createLegend, legendDefinition, createSurface, surfaceDefinition } from '../../src/presentation';
import { compileTestResultWithArtifacts } from '../helpers/compilation';

const namedField = blockField({ id: 'field', label: 'Key', value: 'Value', padding: 4 });
const grid = createGridLayout({
  columns: [{ kind: 'fraction', factor: 1 }],
  size: { y: { kind: 'content', min: 24 } },
  children: [{ kind: 'grid', child: { type: 'node', text: 'A', position: [0, 0], layout: { padding: 0 } } }],
});
const cases: Array<[string, IRChild, boolean]> = [
  ['Surface', createSurface({ namespace: 'standard', type: 'surface', padding: 4, child: grid }), false],
  ['单值字段', blockField({ value: 'Value' }), false],
  ['两列字段', namedField, true],
  ['指定尺寸字段', blockField({ value: 'Value', size: { x: { kind: 'fixed', value: 80 } } }), false],
  ['Block', block({ children: [namedField, blockField({ value: 'More' })] }), true],
  [
    '离散图例',
    createLegend({
      content: { kind: 'items', items: [{ key: 'a', sample: { type: 'node', text: 'A', position: [0, 0] } }] },
    }),
    false,
  ],
];
it.each(cases)('纵向 Flex 消费 %s 的最小高度，缺省时补问且不改变交付', (name, source, anchored) => {
  const run = (forward: boolean) => {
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
      compile: (_node, ctx): CompositeEvaluationResult => {
        const child = ctx.selectSourceChild(['child']);
        if (ctx.evaluation.kind === 'layout') {
          const full = ctx.layoutChild(child, ctx.proposal);
          if (full.kind === 'failed') return ctx.raise(full.failure);
          return { children: [ctx.replay(full.result)], allocationBounds: full.result.allocationBounds };
        }
        const axis = ctx.evaluation.axis;
        const probe = ctx.measureChild(child, ctx.proposal, axis);
        if (probe.kind === 'failed') return ctx.raise(probe.failure);
        if (axis === 'y' && ctx.proposal.y.kind === 'intrinsic') {
          modes.push(ctx.proposal.y.mode);
          if (probe.intrinsicMinimum !== undefined) facts.push(probe.intrinsicMinimum);
          if (ctx.proposal.y.mode === 'minimum' && probe.result.axis === 'y') facts.push(probe.result.height);
        }
        return {
          kind: 'contribution',
          contribution: probe.result,
          ...(forward ? { intrinsicMinimum: probe.intrinsicMinimum } : {}),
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
  expect(direct.modes).toEqual(['natural']);
  expect(fallback.modes).toEqual(['natural', 'minimum']);
  expect(direct.facts).toHaveLength(1);
  const [height] = direct.facts;
  expect(height).toBeGreaterThan(0);
  if (name === 'Surface') expect(height).toBe(32);
  expect(fallback.facts).toEqual([height, height]);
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
    compile: (_node, ctx): CompositeEvaluationResult => {
      const y = ctx.proposal.y;
      if (y.kind === 'intrinsic' && y.mode === 'minimum')
        return { kind: 'contribution', contribution: { axis: 'y', height: Number.MAX_VALUE } };
      return { kind: 'contribution', contribution: { axis: 'y', height: 4 }, intrinsicMinimum: Number.MAX_VALUE };
    },
  });
  const host = defineComposite({
    namespace: 'measurement',
    type: 'parent',
    schema: CompositeBaseSchema.extend({ namespace: literal('measurement'), type: literal('parent') }),
    compile: (_node, ctx) => {
      const panel = (padding: number) =>
        createSurface({
          namespace: 'standard',
          type: 'surface',
          padding,
          child: { namespace: 'measurement', type: 'large' },
        });
      expect(
        ctx.measureChild(panel(1), { ...naturalLayoutProposal, x: { kind: 'exact', value: 80 } }, 'both'),
      ).toStrictEqual({ kind: 'resolved', result: { axis: 'both', width: 80, height: 6 } });
      const pad = Number.MAX_VALUE / 4;
      expect(ctx.measureChild(panel(pad), naturalLayoutProposal, 'y')).toStrictEqual({
        kind: 'resolved',
        result: { axis: 'y', height: pad * 2 },
      });
      return { children: [] };
    },
  });
  compileTestResultWithArtifacts(
    { version: 1, type: 'scene', children: [{ namespace: 'measurement', type: 'parent' }] },
    { composites: [host, leaf, surfaceDefinition] },
  );
});
