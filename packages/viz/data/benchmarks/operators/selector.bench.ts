import { resolveDataSelectorImplementationRegistry } from '@retikz/data';
import { expect } from 'vitest';

import { rowCounts, dataBench, makeRows } from '../_workloads';

for (const count of rowCounts) {
  dataBench('operators', 'selector/top-5', 'rows=' + count, () => {
    const rows = makeRows(count);
    const selector = resolveDataSelectorImplementationRegistry().get('top')!;
    const operation = selector.definition.schema.parse({ kind: 'top', by: 'x', n: 5 });
    return {
      run: () => selector.select(rows, operation as never),
      verify: result => {
        expect(result.map(({ rank, row }) => [rank, row.x])).toEqual(
          Array.from({ length: 5 }, (_, i) => [i + 1, count - i - 1]),
        );
      },
    };
  });

  dataBench('operators', 'selector/outside-quantile-band', 'rows=' + count, () => {
    const rows = makeRows(count);
    const selector = resolveDataSelectorImplementationRegistry().get('outside-quantile-band')!;
    const operation = selector.definition.schema.parse({
      kind: 'outside-quantile-band',
      field: 'x',
      lowerP: 0.25,
      upperP: 0.75,
      boundary: { kind: 'spread', factor: 0.25 },
    });
    const lowerBound = count / 8;
    const upperBound = count - lowerBound - 1;
    return {
      run: () => selector.select(rows, operation as never),
      verify: result => {
        expect(result).toHaveLength(count / 4);
        expect(result.every(({ row }) => Number(row.x) < lowerBound || Number(row.x) > upperBound)).toBe(true);
      },
    };
  });

  dataBench('operators', 'selector/nth/多字段排序', 'rows=' + count, () => {
    const rows = makeRows(count);
    const selector = resolveDataSelectorImplementationRegistry().get('nth')!;
    const operation = selector.definition.schema.parse({
      kind: 'nth',
      orderBy: [
        { field: 'group', order: 'ascending' },
        { field: 'x', order: 'descending' },
      ],
      index: 0,
    });
    let expectedMaxX = -Infinity;
    for (const row of rows) {
      if (row.group === 'g0' && row.x > expectedMaxX) expectedMaxX = row.x;
    }
    return {
      run: () => selector.select(rows, operation as never),
      verify: result => {
        expect(result).toHaveLength(1);
        expect(result[0].rank).toBe(1);
        expect(result[0].row.group).toBe('g0');
        expect(result[0].row.x).toBe(expectedMaxX);
      },
    };
  });
}
