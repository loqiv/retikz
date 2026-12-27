import type { IRChild } from '@retikz/core';
import { lowerPlotWithLineage } from '@retikz/plot';
import type { IRPlot } from '@retikz/plot';
import { expect } from 'vitest';

import { defineBenchmark } from '../../../../scripts/benchmarks/scenario';

const countNodes = (children: ReadonlyArray<IRChild>): number => {
  let total = 0;
  for (const child of children) {
    if ('namespace' in child) continue;
    if (child.type === 'node') total++;
    if (child.type === 'scope') total += countNodes(child.children);
  }
  return total;
};

for (const count of [100, 1000]) {
  defineBenchmark(
    { id: `lower/points/n=${count}`, dimensions: ['lowerPlotWithLineage', '双线性轴散点与血缘', `${count} 行`] },
    () => {
      const spec: IRPlot = {
        namespace: 'plot',
        type: 'plot',
        data: { reference: 'orders' },
        scales: [
          { name: 'day', type: 'linear' },
          { name: 'value', type: 'linear' },
        ],
        coordinate: { type: 'cartesian2D', x: 'day', y: 'value' },
        marks: [
          { type: 'point', id: 'sales', encodings: { position: { x: { field: 'day' }, y: { field: 'value' } } } },
        ],
      };
      const datasets = { orders: Array.from({ length: count }, (_, day) => ({ day, value: (day * 37) % 101 })) };
      return {
        run: () => lowerPlotWithLineage(spec, datasets, { environment: {}, lineage: {} }),
        verify: ({ children, lineage }) => {
          expect(lineage.marks).toMatchObject([{ markId: 'sales', markType: 'point' }]);
          expect(countNodes(children)).toBe(count);
        },
      };
    },
    count === 1000,
  );
}
