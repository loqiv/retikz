import { buildPlotIR, PointMark } from '@retikz/plot-react';
import { createElement } from 'react';
import { expect } from 'vitest';

import { defineBenchmark } from '../../../../scripts/benchmarks/scenario';

for (const count of [8, 64]) {
  defineBenchmark(
    { id: `authoring/layers/n=${count}`, dimensions: ['buildPlotIR', '独立字段的点图层', `${count} 层`] },
    () => {
      const marks = Array.from({ length: count }, (_, i) => ({
        type: 'point' as const,
        id: `layer-${i}`,
        encodings: { position: { x: { field: 'day' }, y: { field: `value${i}` } } },
      }));
      const children = marks.map(({ id, encodings }) => createElement(PointMark, { key: id, id, encodings }));
      return {
        run: () => buildPlotIR(children, 'orders'),
        verify: spec => {
          expect(spec.data.reference).toBe('orders');
          expect(spec.marks).toMatchObject(marks);
        },
      };
    },
    count === 64,
  );
}
