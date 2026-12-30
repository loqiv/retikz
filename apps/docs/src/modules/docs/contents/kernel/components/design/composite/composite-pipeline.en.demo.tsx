import type { IRScene } from '@retikz/core';
import { CompositeBaseSchema, defineComposite } from '@retikz/core';
import { Layout } from '@retikz/react';
import type { FC } from 'react';
import { z } from 'zod';

const STAGE_GAP = 165;

const pipeline = defineComposite({
  namespace: 'demo',
  type: 'pipeline',
  schema: CompositeBaseSchema.extend({
    namespace: z.literal('demo'),
    type: z.literal('pipeline'),
    stages: z.array(z.string()).min(2),
    arrows: z.array(z.string()),
  }),
  prepare: (node, ctx) =>
    ctx.getOrCreateChild('stages', () => {
      const boxes = node.stages.map((label, i) => ({
        type: 'node' as const,
        id: `stage-${i}`,
        position: [i * STAGE_GAP, 0] as [number, number],
        shape: 'rectangle',
        text: label,
        style: { stroke: 'none' as const },
      }));
      const edges = node.stages.slice(1).map((_label, i) => ({
        type: 'path' as const,
        arrow: { end: {} },
        children: [
          { type: 'step' as const, kind: 'move' as const, to: { id: `stage-${i}` } },
          {
            type: 'step' as const,
            kind: 'line' as const,
            to: { id: `stage-${i + 1}` },
            label: { text: node.arrows[i] ?? '', textColor: 'gray' as const, font: { size: 'xs' as const } },
          },
        ],
      }));

      return { type: 'scope', children: [...boxes, ...edges] };
    }),
  layout: (child, request, context) => {
    if (request.kind === 'contribution') {
      const size = context.tryMeasureChild(child, request.proposal, request.axis);
      if (size.kind === 'failed') return context.raise(size.failure);
      return { kind: 'contribution', contribution: size.result };
    }
    const answer = context.tryLayoutChild(child, request.proposal);
    if (answer.kind === 'failed') return context.raise(answer.failure);
    const selected = answer.result;
    return {
      kind: 'layout',
      layout: {
        allocationBounds: context.getAllocationBounds(selected),
        alignmentGuides: context.getAlignmentGuides(selected),
        placements: [{ layout: selected }],
        outputInput: selected,
      },
    };
  },
  compose: (_, { outputInput }, context) => ({
    children: [context.placeChild(outputInput)],
  }),
});

const ir: IRScene = {
  version: 1,
  type: 'scene',
  children: [
    {
      namespace: 'demo',
      type: 'pipeline',
      stages: ['composite IR', 'Output children', 'Scene', 'SVG / Canvas'],
      arrows: ['prepare / layout / compose', 'traverse / place', 'render'],
    },
  ],
};

const Demo: FC = () => <Layout ir={ir} compile={{ composites: [pipeline] }} />;

export default Demo;
