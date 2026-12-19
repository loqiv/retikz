import { readSourceIndices, tagSourceIndex } from '@retikz/data';
import { expect } from 'vitest';

import { rowCounts, dataBench, makeRows, prepareTransform } from '../_workloads';

for (const count of rowCounts) {
  for (const samples of [16, 64, 256]) {
    for (const kind of ['smooth', 'density'] as const) {
      for (const tagged of kind === 'smooth' && samples === 64 ? [false, true] : [false]) {
        dataBench(
          'transform',
          kind,
          `rows=${count},groups=10,samples=${samples},tagged=${tagged}`,
          () => {
            const input = makeRows(count);
            const rows = tagged ? tagSourceIndex(input) : input;
            const extent: [number, number] = [0, count - 1];
            const params = { extent, sampleCount: samples, groupBy: ['group'], xAs: 'position' };
            const apply = prepareTransform(
              kind === 'smooth'
                ? { kind, params: { ...params, x: 'x', y: 'y', yAs: 'estimate' } }
                : {
                    kind,
                    params: { ...params, field: 'x', densityAs: 'estimate', bandwidth: { kind: 'value', value: 10 } },
                  },
            );
            const members = input.filter(row => row.group === 'g0');
            const densityAtZero =
              members.reduce((sum, row) => sum + Math.exp(-0.5 * (row.x / 10) ** 2), 0) /
              (10 * Math.sqrt(2 * Math.PI) * members.length);
            return {
              run: () => apply(rows),
              verify: result => {
                expect(result).toHaveLength(10 * samples);
                expect(result[0]).toMatchObject({ group: 'g0', position: 0 });
                expect(result[0].estimate).toBeCloseTo(kind === 'smooth' ? 1 : densityAtZero, 8);
                expect(result[samples - 1].position).toBe(count - 1);
                if (kind === 'smooth') expect(result[samples - 1].estimate).toBeCloseTo(2 * count - 1, 6);
                expect(readSourceIndices(result[0])).toEqual(tagged ? members.map((_, i) => i * 10) : undefined);
              },
            };
          },
          { reference: kind === 'density' && count === 100_000 },
        );
      }
    }
  }

  dataBench(
    'transform',
    'smooth/auto',
    `rows=${count},groups=10,samples=64`,
    () => {
      // 保持 x、y 严格大于 0，使默认 5 个候选（含 logarithmic/exponential/power）全部参与拟合与评分
      const rows = makeRows(count).map(row => ({
        group: row.group,
        x: row.x + 1,
        y: 2 * (row.x + 1) + 1,
      }));
      const apply = prepareTransform({
        kind: 'smooth',
        params: {
          x: 'x',
          y: 'y',
          groupBy: ['group'],
          method: { kind: 'auto' },
          extent: [1, count],
          sampleCount: 64,
          xAs: 'position',
          yAs: 'estimate',
        },
      });
      return {
        run: () => apply(rows),
        verify: result => {
          expect(result).toHaveLength(10 * 64);
          expect(result[0]).toMatchObject({ group: 'g0', position: 1 });
          expect(result[0].estimate).toBeCloseTo(3, 6);
          expect(result[63].position).toBe(count);
          expect(result[63].estimate).toBeCloseTo(2 * count + 1, 6);
        },
      };
    },
    { reference: count === 100_000 },
  );

  dataBench(
    'transform',
    'density/silverman',
    `rows=${count},groups=10,samples=64,bandwidth=silverman`,
    () => {
      const rows = makeRows(count);
      const apply = prepareTransform({
        kind: 'density',
        params: {
          field: 'x',
          groupBy: ['group'],
          sampleCount: 64,
          xAs: 'position',
          densityAs: 'estimate',
        },
      });
      return {
        run: () => apply(rows),
        verify: result => {
          expect(result).toHaveLength(10 * 64);
          expect(result[0].group).toBe('g0');
          expect(Number(result[63].position)).toBeGreaterThan(Number(result[0].position));
          expect(result.every(row => Number.isFinite(row.estimate) && Number(row.estimate) > 0)).toBe(true);
        },
      };
    },
    { reference: count === 100_000 },
  );
}
