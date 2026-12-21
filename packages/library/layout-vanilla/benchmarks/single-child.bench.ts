import { normalizeScene } from '@retikz/vanilla';
import { expect } from 'vitest';

import { defineBenchmark } from '../../../../scripts/benchmarks/scenario';
import { singleChildFlatFixture } from './_fixture';

for (const count of [16, 128, 512]) {
  defineBenchmark(
    {
      id: 'single-child/flat/n=' + count,
      dimensions: ['单子项适配器', 'Flex 扁平单层', count + ' 项'],
    },
    () => {
      const ids = Array.from({ length: count }, (_, i) => 'cell-' + i);
      const input = singleChildFlatFixture(ids);
      return {
        observations: { containers: 1, items: count },
        run: () => normalizeScene(input),
        verify: result => {
          expect(result.ir.children).toMatchObject([
            {
              namespace: 'layout',
              type: 'flex',
              children: ids.map(id => ({ kind: 'flex', key: id, child: { id } })),
            },
          ]);
          expect(result.contributions.flatMap(c => c.roots)).toEqual([
            { capability: 'composite', namespace: 'layout', type: 'flex' },
          ]);
          expect(result.runtimeInputs).toBeUndefined();
        },
      };
    },
  );
}
