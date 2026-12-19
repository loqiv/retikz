import { expect } from 'vitest';

import { rowCounts, dataBench, makeRows, prepareTransform } from '../_workloads';

for (const count of rowCounts) {
  dataBench('transform', 'stack/zero', `rows=${count},series=10`, () => {
    const rows = Array.from({ length: count }, (_, index) => {
      const seriesIndex = index % 10;
      return {
        bucket: 'b' + Math.floor(index / 10),
        series: 's' + seriesIndex,
        y: seriesIndex + 1,
      };
    });
    const apply = prepareTransform({
      kind: 'stack',
      params: { x: 'bucket', y: 'y', groupBy: 'series', offset: 'zero' },
    });
    return {
      run: () => apply(rows),
      verify: result => {
        expect(result).toHaveLength(count);
        expect(result[0]).toMatchObject({ bucket: 'b0', series: 's0', y0: 0, y1: 1 });
        expect(result[9]).toMatchObject({ bucket: 'b0', series: 's9', y0: 45, y1: 55 });
      },
    };
  });

  dataBench('transform', 'normalize/多级分组', `rows=${count},groups=50`, () => {
    const rows = Array.from({ length: count }, (_, index) => ({
      region: 'r' + (Math.floor(index / 10) % 5),
      group: 'g' + (index % 10),
      value: 10,
    }));
    const apply = prepareTransform({
      kind: 'normalize',
      params: {
        field: 'value',
        groupBy: ['region', 'group'],
        basis: 'percent',
        as: 'share',
      },
    });
    const expectedShare = 5000 / count;
    return {
      run: () => apply(rows),
      verify: result => {
        expect(result).toHaveLength(count);
        expect(result[0].share).toBeCloseTo(expectedShare, 8);
        expect(result[count - 1].share).toBeCloseTo(expectedShare, 8);
      },
    };
  });

  dataBench('transform', 'jitter/双轴', 'rows=' + count, () => {
    const rows = makeRows(count);
    const apply = prepareTransform({
      kind: 'jitter',
      params: { axis: 'both', amount: 0.5, seed: 42 },
    });
    return {
      run: () => apply(rows),
      verify: result => {
        expect(result).toHaveLength(count);
        expect(Math.abs(Number(result[0].x) - rows[0].x)).toBeLessThanOrEqual(0.5);
        expect(Math.abs(Number(result[0].y) - rows[0].y)).toBeLessThanOrEqual(0.5);
        expect(result[0].x).not.toBe(rows[0].x);
      },
    };
  });
}
