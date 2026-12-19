import { resolveScale } from '@retikz/data';
import type { IRDataScaleOperation } from '@retikz/data';
import { expect } from 'vitest';

import { rowCounts, dataBench } from './_workloads';

const linear: IRDataScaleOperation = { type: 'linear', domain: [0, 100], range: [0, 1] };

dataBench('scale', 'linear/resolve', 'domain=2', () => ({
  run: () => resolveScale(linear),
  verify: scale => expect(scale.map(50)).toBe(0.5),
}));

dataBench('scale', 'linear/map', 'values=1', () => {
  const scale = resolveScale(linear);
  return { run: () => scale.map(25), verify: result => expect(result).toBe(0.25) };
});

for (const distinct of [10, 1000]) {
  for (const count of rowCounts) {
    dataBench('scale', 'ordinal/resolve', 'rows=' + count + ',distinct=' + distinct, () => {
      const values = Array.from({ length: count }, (_, i) => 'g' + (i % distinct));
      const context = { values };
      const operation: IRDataScaleOperation = { type: 'ordinal', range: [10, 20] };
      return {
        run: () => resolveScale(operation, context),
        verify: scale => {
          expect(scale.domain).toHaveLength(distinct);
          expect(scale.map('g1')).toBe(20);
          expect(scale.map('absent')).toBeUndefined();
        },
      };
    });
  }
}

for (const count of rowCounts) {
  dataBench('scale', 'quantile/resolve', 'rows=' + count, () => {
    const values = Array.from({ length: count }, (_, i) => (i * 7919) % count);
    const context = { values };
    const operation: IRDataScaleOperation = { type: 'quantile', range: [0, 1, 2, 3] };
    return {
      run: () => resolveScale(operation, context),
      verify: scale => {
        expect(scale.thresholds).toEqual([0.25, 0.5, 0.75].map(p => p * (count - 1)));
        expect(scale.map(count - 1)).toBe(3);
      },
    };
  });

  dataBench('scale', 'time/resolve/ISO字符串', 'rows=' + count, () => {
    const base = Date.UTC(2026, 0, 1);
    const values = Array.from({ length: count }, (_, i) =>
      new Date(base + ((i * 7919) % count) * 60_000).toISOString(),
    );
    const context = { values };
    const operation: IRDataScaleOperation = { type: 'time', range: [0, 100] };
    return {
      run: () => resolveScale(operation, context),
      verify: scale => {
        expect(scale.domain).toEqual([base, base + (count - 1) * 60_000]);
        expect(scale.map(values[0])).toBeCloseTo(0, 6);
        expect(scale.map(new Date(base + (count - 1) * 60_000).toISOString())).toBeCloseTo(100, 6);
      },
    };
  });
}
