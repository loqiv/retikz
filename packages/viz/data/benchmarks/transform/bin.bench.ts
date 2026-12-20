import { expect } from 'vitest';

import { rowCounts, dataBench, makeRows, prepareTransform } from '../_workloads';

for (const count of rowCounts) {
  for (const kind of ['count', 'sum'] as const) {
    dataBench('transform', 'bin/' + kind, `rows=${count},groups=10,bins=20`, () => {
      const rows = makeRows(count, 10);
      const apply = prepareTransform({
        kind: 'bin',
        params: {
          groupBy: ['group'],
          field: 'x',
          count: 20,
          ...(kind === 'sum' ? { metrics: [{ kind: 'sum', field: 'x', as: 'total' }] } : {}),
        },
      });
      const expectedTotal = kind === 'count' ? count : (count * (count - 1)) / 2;
      const metricField = kind === 'count' ? 'binCount' : 'total';
      return {
        run: () => apply(rows),
        verify: result => {
          expect(result).toHaveLength(10 * 20);
          const sum = result.reduce((acc, row) => acc + Number(row[metricField]), 0);
          expect(sum).toBe(expectedTotal);
        },
      };
    });
  }
}
