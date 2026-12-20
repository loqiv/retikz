import { evaluateDataRegression, resolveDataRegression } from '@retikz/data';
import type { DataRegressionModel } from '@retikz/data';
import { expect } from 'vitest';

import { rowCounts, dataBench, makeRows } from '../_workloads';

for (const count of rowCounts) {
  dataBench('operators', 'regression/linear-fit', 'rows=' + count, () => {
    const pairs = makeRows(count).map(({ x, y }) => ({ x, y }));
    const regression = resolveDataRegression({ kind: 'linear' });
    return {
      run: () => regression.fit(pairs),
      verify: result => {
        expect(result.predict(0)).toBeCloseTo(1, 6);
        expect(result.predict(count)).toBeCloseTo(2 * count + 1, 6);
      },
    };
  });

  dataBench(
    'operators',
    'regression/polynomial-fit',
    'rows=' + count + ',order=3',
    () => {
      const pairs = makeRows(count).map(({ x }) => {
        const t = x / count;
        return { x, y: 0.5 * t ** 3 - 1.5 * t ** 2 + 2 * t + 1 };
      });
      const regression = resolveDataRegression({ kind: 'polynomial', order: 3 });
      return {
        run: () => regression.fit(pairs),
        verify: result => {
          expect(result.predict(0)).toBeCloseTo(1, 6);
          expect(result.predict(count / 2)).toBeCloseTo(1.6875, 6);
          expect(result.predict(count)).toBeCloseTo(2, 6);
        },
      };
    },
    { reference: count === 100_000 },
  );

  dataBench('operators', 'regression/evaluate', 'rows=' + count, () => {
    const pairs = makeRows(count).map(({ x }) => ({
      x,
      y: 2 * x + 1 + (x % 2 === 0 ? 1 : -1),
    }));
    const model: DataRegressionModel = { predict: x => 2 * x + 1 };
    return {
      run: () => evaluateDataRegression(pairs, model),
      verify: score => {
        expect(score.meanSquaredError).toBeCloseTo(1, 6);
        expect(score.rSquared).not.toBeNull();
        expect(score.rSquared!).toBeGreaterThan(0.99999);
      },
    };
  });
}
