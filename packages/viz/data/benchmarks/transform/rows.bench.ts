import { expect } from 'vitest';

import { rowCounts, dataBench, makeRows, prepareTransform } from '../_workloads';

for (const count of rowCounts) {
  dataBench('transform', 'derive-interval', 'rows=' + count, () => {
    const rows = makeRows(count);
    const apply = prepareTransform({ kind: 'derive-interval', params: { from: 'x' } });
    return {
      run: () => apply(rows),
      verify: result => {
        expect(result).toHaveLength(count);
        expect(result[count - 1]).toEqual({ ...rows[count - 1], y0: 0, y1: rows[count - 1].x });
      },
    };
  });

  dataBench('transform', 'sort/乱序', 'rows=' + count, () => {
    const rows = makeRows(count);
    const apply = prepareTransform({ kind: 'sort', params: { field: 'x' } });
    return {
      run: () => apply(rows),
      verify: result => {
        expect(result).toHaveLength(count);
        expect(result.every((row, index) => row.x === index)).toBe(true);
      },
    };
  });

  dataBench('transform', 'sort/字符串与缺失值', 'rows=' + count, () => {
    const rows = makeRows(count).map((row, index) => ({
      ...row,
      label: index % 20 === 0 ? null : 'k' + String(row.x).padStart(6, '0'),
    }));
    const apply = prepareTransform({ kind: 'sort', params: { field: 'label' } });
    const missingCount = count / 20;
    const validCount = count - missingCount;
    return {
      run: () => apply(rows),
      verify: result => {
        expect(result).toHaveLength(count);
        for (let i = 1; i < validCount; i++) {
          expect(String(result[i - 1].label) <= String(result[i].label)).toBe(true);
        }
        for (let i = validCount; i < count; i++) {
          expect(result[i].label).toBeNull();
        }
      },
    };
  });

  dataBench('transform', 'select/分组top-5', `rows=${count},groups=10`, () => {
    const rows = makeRows(count, 10);
    const apply = prepareTransform({
      kind: 'select',
      params: {
        groupBy: ['group'],
        selector: { kind: 'top', by: 'x', n: 5 },
        rankAs: 'rank',
      },
    });
    return {
      run: () => apply(rows),
      verify: result => {
        expect(result).toHaveLength(50);
        const firstGroup = result.slice(0, 5);
        expect(firstGroup.map(row => row.rank)).toEqual([1, 2, 3, 4, 5]);
        for (let i = 1; i < firstGroup.length; i++) {
          expect(Number(firstGroup[i - 1].x)).toBeGreaterThanOrEqual(Number(firstGroup[i].x));
        }
      },
    };
  });
}
