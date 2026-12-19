import { resolveDataReducerImplementationRegistry } from '@retikz/data';
import { expect } from 'vitest';

import { rowCounts, dataBench, makeRows } from '../_workloads';

for (const count of rowCounts) {
  for (const kind of ['sum', 'median']) {
    dataBench('operators', 'reducer/' + kind, 'rows=' + count, () => {
      const rows = makeRows(count);
      const reducer = resolveDataReducerImplementationRegistry().get(kind)!;
      const metric = reducer.definition.schema.parse({ kind, field: 'x', as: 'value' });
      const expected = kind === 'sum' ? (count * (count - 1)) / 2 : (count - 1) / 2;
      return {
        run: () => reducer.reduce(rows, metric as never),
        verify: result => expect(result).toEqual({ value: expected }),
      };
    });
  }

  dataBench('operators', 'reducer/quantile-band', 'rows=' + count, () => {
    const rows = makeRows(count);
    const reducer = resolveDataReducerImplementationRegistry().get('quantile-band')!;
    const metric = reducer.definition.schema.parse({
      kind: 'quantile-band',
      field: 'x',
      lowerP: 0.25,
      upperP: 0.75,
      whisker: { kind: 'spread', factor: 1.5 },
      outputs: {
        lower: 'q1',
        upper: 'q3',
        points: [{ p: 0.5, as: 'median' }],
        spread: 'iqr',
        lowerFence: 'lowerFence',
        upperFence: 'upperFence',
        whiskerMin: 'whiskerMin',
        whiskerMax: 'whiskerMax',
        min: 'min',
        max: 'max',
        count: 'count',
      },
    });
    const q1 = 0.25 * (count - 1);
    const q3 = 0.75 * (count - 1);
    const iqr = q3 - q1;
    return {
      run: () => reducer.reduce(rows, metric as never),
      verify: result => {
        expect(result.q1).toBeCloseTo(q1, 8);
        expect(result.q3).toBeCloseTo(q3, 8);
        expect(result.median).toBeCloseTo(0.5 * (count - 1), 8);
        expect(result.iqr).toBeCloseTo(iqr, 8);
        expect(result.lowerFence).toBeCloseTo(q1 - 1.5 * iqr, 8);
        expect(result.upperFence).toBeCloseTo(q3 + 1.5 * iqr, 8);
        expect(result.whiskerMin).toBe(0);
        expect(result.whiskerMax).toBe(count - 1);
        expect(result.min).toBe(0);
        expect(result.max).toBe(count - 1);
        expect(result.count).toBe(count);
      },
    };
  });
}
