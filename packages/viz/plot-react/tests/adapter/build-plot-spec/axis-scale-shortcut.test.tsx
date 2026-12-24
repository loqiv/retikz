import { describe, expect, it } from 'vitest';

import { buildPlotIR } from '../../../src/adapter';
import { PlotAxis } from '../../../src/components/guides';
import { PathMark, PointMark } from '../../../src/components/marks';
import { PlotScale } from '../../../src/components/PlotScale';

describe('buildPlotIR PlotAxis 缩放快捷键', () => {
  it('构建与<PlotScale>相同的尺寸比例', () => {
    const spec = buildPlotIR(
      <>
        <PathMark encodings={{ position: { x: { field: 'm' }, y: { field: 'r' } } }} />
        <PlotAxis dimension="y" scale="log" />
      </>,
      '__plot',
    );

    expect(spec.scales).toEqual([{ type: 'log', name: '__y' }]);
    expect(spec.guides).toEqual([{ type: 'axis', dimension: 'y' }]);
  });

  it('P-14: <PlotScale reverse /> 在 continuous / band / point 上与 Vanilla IR 等价透传', () => {
    const spec = buildPlotIR(
      <>
        <PointMark encodings={{ position: { x: { field: 'c' }, y: { field: 'v' } } }} />
        <PlotScale dimension="x" type="band" reverse />
        <PlotScale dimension="y" type="linear" reverse />
      </>,
      '__plot',
    );
    expect(spec.scales).toEqual([
      { type: 'band', name: '__x', reverse: true },
      { type: 'linear', name: '__y', reverse: true },
    ]);

    const pointSpec = buildPlotIR(
      <>
        <PointMark encodings={{ position: { x: { field: 'c' }, y: { field: 'v' } } }} />
        <PlotScale dimension="x" type="point" reverse />
      </>,
      '__plot',
    );
    expect(pointSpec.scales).toEqual([{ type: 'point', name: '__x', reverse: true }]);
  });
});
