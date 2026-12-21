import { normalizeScene } from '@retikz/vanilla';
import { expect } from 'vitest';

import { defineBenchmark } from '../../../../scripts/benchmarks/scenario';
import { trackFlatFixture } from './_fixture';

for (const count of [16, 128, 512]) {
  defineBenchmark(
    {
      id: 'track/flat/n=' + count,
      dimensions: ['多槽适配器', 'Track 扁平（空/裸/包装槽）', count + ' 行'],
    },
    () => {
      const ids = Array.from({ length: count }, (_, i) => 'row-' + i);
      const input = trackFlatFixture(ids);
      return {
        observations: { containers: 1, items: count, slots: count * 3 },
        run: () => normalizeScene(input),
        verify: result => {
          expect(result.ir.children).toMatchObject([
            {
              namespace: 'layout',
              type: 'track',
              children: ids.map(id => ({
                kind: 'track',
                key: id,
                slots: [null, { id }, { justify: 'end', child: { id: id + '-val' } }],
              })),
            },
          ]);
          expect(result.contributions.flatMap(c => c.roots)).toEqual([
            { capability: 'composite', namespace: 'layout', type: 'track' },
          ]);
          expect(result.runtimeInputs).toBeUndefined();
        },
      };
    },
  );
}
