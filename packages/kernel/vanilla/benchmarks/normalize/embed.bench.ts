import { ChildSchema, CompositeBaseSchema, createCompositeInputBindings, defineComposite } from '@retikz/core';
import type { IRChild } from '@retikz/core';
import { compileToScene, embed, normalizeScene, scene, node } from '@retikz/vanilla';
import type { InputEmbedAdapter } from '@retikz/vanilla';
import { expect } from 'vitest';
import { array, literal } from 'zod';

import { defineBenchmark } from '../../../../../scripts/benchmarks/scenario';

const createSlotComposite = (receivedIndices: Array<number>) =>
  defineComposite({
    namespace: 'bench',
    type: 'slot',
    schema: CompositeBaseSchema.extend({
      namespace: literal('bench'),
      type: literal('slot'),
      children: array(ChildSchema),
    }),
    prepare: source => source,
    layout: () => ({
      kind: 'layout',
      layout: { allocationBounds: { x: 0, y: 0, width: 0, height: 0 }, outputInput: undefined },
    }),
    compose: (source, _chosen, context) => {
      const bound = context.runtimeInput as { index?: number } | undefined;
      if (typeof bound?.index === 'number') receivedIndices.push(bound.index);
      return { children: source.children };
    },
  });

const adapter: InputEmbedAdapter<number> = {
  kind: 'slot',
  lower(index, ctx) {
    const slot = ctx.normalizeChildren!([node({ id: 'n' + index, position: [0, 0], authoring: index })]);
    return {
      node: {
        namespace: 'bench',
        type: 'slot',
        children: [...slot.children],
      },
      providerDependencies: slot.providerDependencies,
      authoringSites: slot.authoringSites,
      runtimeInputs: [{ path: [], input: { index } }],
    };
  },
};
for (const count of [8, 64]) {
  const input = scene(Array.from({ length: count }, (_, i) => embed({ adapter, props: i, id: 's' + i })));
  defineBenchmark({ id: 'slot/' + count, dimensions: ['归一化', '嵌入 slot', count + ' 项'] }, () => ({
    run: () => normalizeScene(input),
    verify: r => {
      expect(r.contributions).toHaveLength(count);
      expect(r.authoringSites).toHaveLength(count);
      expect(r.runtimeInputs?.at(-1)).toEqual({ path: ['children', count - 1], input: { index: count - 1 } });
      expect(r.ir.children.at(-1)).toMatchObject({
        namespace: 'bench',
        type: 'slot',
        children: [{ id: 'n' + (count - 1) }],
      });
      // 在计时外消费归一化结果，确认 runtimeInputs 绑定可被真实 Composite 回调读取
      const receivedIndices: Array<number> = [];
      compileToScene(r.ir, {
        compile: {
          composites: [createSlotComposite(receivedIndices)],
          compositeInputs: createCompositeInputBindings(r.ir, r.runtimeInputs ?? []),
        },
      });
      expect(receivedIndices).toHaveLength(count);
      expect(receivedIndices[0]).toBe(0);
      expect(receivedIndices.at(-1)).toBe(count - 1);
    },
  }));
}
