import { layoutGuides } from '@retikz/layout';
import { normalizeScene } from '@retikz/vanilla';
import { expect } from 'vitest';

import { defineBenchmark } from '../../../../scripts/benchmarks/scenario';
import { nestedRuntimeInputsFixture } from './_fixture';

for (const count of [16, 128]) {
  const containers = count * 3 + 1;
  defineBenchmark(
    {
      id: 'nested/runtime-inputs/n=' + count,
      dimensions: ['嵌套与运行时绑定', 'Track→Flex/Grid(guides)→Overlay', `${count} 行（${containers} 容器）`],
    },
    () => {
      const ids = Array.from({ length: count }, (_, i) => 'card-' + i);
      const input = nestedRuntimeInputsFixture(ids);
      return {
        observations: { containers, items: count, runtimeInputs: count },
        run: () => normalizeScene(input),
        verify: result => {
          expect(result.ir.children).toMatchObject([
            {
              namespace: 'layout',
              type: 'track',
              children: ids.map(id => ({
                kind: 'track',
                key: id,
                slots: [
                  null,
                  { type: 'flex', children: [{ child: { id } }] },
                  {
                    justify: 'end',
                    child: {
                      type: 'grid',
                      children: [{ child: { type: 'overlay', children: [{ child: { id: id + '-mark' } }] } }],
                    },
                  },
                ],
              })),
            },
          ]);
          const roots = result.contributions.flatMap(c => c.roots);
          expect(roots).toEqual(
            expect.arrayContaining(
              ['track', 'flex', 'grid', 'overlay'].map(type => ({
                capability: 'composite',
                namespace: 'layout',
                type,
              })),
            ),
          );
          expect(result.runtimeInputs).toEqual(
            ids.map((_, index) => ({
              path: ['children', 0, 'children', index, 'slots', 2, 'child'],
              input: { guides: layoutGuides },
            })),
          );
        },
      };
    },
  );
}
