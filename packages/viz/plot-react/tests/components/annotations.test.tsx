import { MarkSchema } from '@retikz/plot';
import { normalizePlot } from '@retikz/plot-vanilla';
import type { InputPlotPointMark, InputPlotLinkMark, InputPlotIntervalMark } from '@retikz/plot-vanilla';
import { describe, expect, it } from 'vitest';

import { buildPlotIR, PointMark, LinkMark, IntervalMark } from '../../src';

describe('标记编写奇偶性', () => {
  it.each([false, true])('与 Vanilla 共享字段、常数和边缘位置（常数 = %s）', constant => {
    const point: InputPlotPointMark = {
      contributeToDomain: false,
      encodings: { position: { x: constant ? { value: 5 } : { field: 'x' }, y: { value: 2 } } },
      properties: { text: 'target', fill: 'red' },
      transforms: [],
    };
    const link: InputPlotLinkMark = {
      contributeToDomain: false,
      encodings: {
        from: { x: { edge: 'start' }, y: constant ? { value: 5 } : { field: 'y' } },
        to: { x: { value: 10 }, y: { value: 5 } },
      },
      properties: { stroke: 'blue', connection: 'straight' },
    };
    const interval: InputPlotIntervalMark = {
      contributeToDomain: false,
      encodings: {
        bounds: {
          x: { from: { value: 1 }, to: constant ? { value: 4 } : { field: 'x' } },
          y: { from: { value: 0 }, to: constant ? { value: 7 } : { field: 'y' } },
        },
      },
      properties: { fill: 'green', connection: 'coordinate' },
    };
    const source = buildPlotIR(
      <>
        <PointMark {...point} />
        <LinkMark {...link} />
        <IntervalMark {...interval} />
      </>,
      'data',
    );
    const vanilla = normalizePlot({
      coordinate: { type: 'cartesian2D' },
      scales: [],
      data: { reference: 'data' },
      marks: [
        { type: 'point', ...point },
        { type: 'link', ...link },
        { type: 'interval', ...interval },
      ],
    });
    expect(source.data.reference).toBe('data');
    expect(source.marks.map(mark => MarkSchema.parse(mark))).toEqual(vanilla.marks.map(mark => MarkSchema.parse(mark)));
    expect(source.marks[0]).toMatchObject({ transforms: [], encodings: point.encodings });
    expect(source.marks[1]).toMatchObject({ encodings: link.encodings });
    expect(source.marks[2]).toMatchObject({ encodings: interval.encodings });
  });
});
