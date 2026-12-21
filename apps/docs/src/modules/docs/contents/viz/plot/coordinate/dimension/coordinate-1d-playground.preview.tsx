import { Plot, PlotAxis, PlotScale, PointMark } from '@retikz/plot-react';

import { oneDimensionalEvents } from './coordinate-1d-playground.data';

/** 一维投影参数 */
export type Coordinate1DPlaygroundValues = { direction: 'horizontal' | 'vertical' | '-30' };

/** 投影事件时刻 */
export const renderCoordinate1DPlayground = (values: Coordinate1DPlaygroundValues) => (
  <Plot
    rows={oneDimensionalEvents}
    coordinate={{ type: 'cartesian1D', direction: values.direction === '-30' ? -30 : values.direction }}
    width={270}
    height={270}
  >
    <PlotScale dimension="x" type="linear" domain={[0, 24]} />
    <PointMark
      encodings={{ position: { x: { field: 'hour' } } }}
      properties={{ size: 11, fill: '#bfdbfe', stroke: '#1d4ed8', strokeWidth: 1.5 }}
    />
    <PlotAxis dimension="x" />
  </Plot>
);
