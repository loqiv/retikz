import { expect } from 'vitest';

import { rowCounts, dataBench, makeRows, prepareTransform } from '../_workloads';

for (const count of rowCounts) {
  dataBench('transform', 'relate/极值配对与差值', `rows=${count},groups=10`, () => {
    const rows = makeRows(count, 10);
    const apply = prepareTransform({
      kind: 'relate',
      params: {
        groupBy: ['group'],
        source: { selector: { kind: 'min', by: 'x' }, fields: { x: 'x', y: 'y' } },
        target: { selector: { kind: 'max', by: 'x' }, fields: { x: 'x', y: 'y' } },
        measures: [{ kind: 'difference', field: 'y', as: 'deltaY', labelAs: 'deltaLabel', labelPrefix: '+' }],
      },
    });
    return {
      run: () => apply(rows),
      verify: result => {
        expect(result).toHaveLength(10);
        for (const row of result) {
          const delta = Number(row.targetY) - Number(row.sourceY);
          expect(row.deltaY).toBe(delta);
          expect(delta).toBeGreaterThan(0);
          expect(row.deltaLabel).toBe('+' + delta);
        }
      },
    };
  });
}
