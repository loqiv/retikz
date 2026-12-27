import { plot, renderPlot } from '@retikz/plot-vanilla';
import { expect } from 'vitest';

import { defineBenchmark } from '../../../../scripts/benchmarks/scenario';

for (const count of [100, 1000]) {
  defineBenchmark(
    { id: `svg/points/n=${count}`, dimensions: ['renderPlot', '散点编译与 SVG 序列化', `${count} 行`] },
    () => {
      const spec = plot({
        data: { reference: 'orders' },
        coordinate: { type: 'cartesian2D' },
        scales: [],
        marks: [{ type: 'point', encodings: { position: { x: { field: 'day' }, y: { field: 'value' } } } }],
      });
      const datasets = { orders: Array.from({ length: count }, (_, day) => ({ day, value: (day * 37) % 101 })) };
      return {
        run: () => renderPlot(spec, datasets),
        verify: svg => {
          expect(svg).toContain('<svg');
          expect(svg.match(/<ellipse\b/g)).toHaveLength(count);
        },
      };
    },
    count === 1000,
  );
}
