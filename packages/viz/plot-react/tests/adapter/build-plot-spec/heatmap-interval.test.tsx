import { PlotSchema } from '@retikz/plot';
import { describe, expect, it } from 'vitest';

import { buildPlotIR } from '../../../src/adapter';
import { IntervalMark } from '../../../src/components/marks';
import { PlotScale } from '../../../src/components/PlotScale';

describe('buildPlotIR heatmap interval mark（双 band 比例尺自动推导）', () => {
  it('heatmap-react-build-plot-spec：双 band 比例尺直接生成无冗余 properties.bounds 的 interval IR', () => {
    const spec = buildPlotIR(
      <>
        <IntervalMark encodings={{ color: 'value', position: { x: { field: 'rowKey' }, y: { field: 'colKey' } } }} />
        <PlotScale dimension="y" type="band" />
      </>,
      '__plot',
      { deferPositionScaleInference: false },
    );

    expect(spec.marks).toEqual([
      {
        type: 'interval',
        encodings: {
          color: { field: 'value', scale: '__color' },
          position: { x: { field: 'rowKey' }, y: { field: 'colKey' } },
        },
      },
    ]);

    expect(spec.scales).toContainEqual({ type: 'band', name: '__x' });
    expect(spec.scales).toContainEqual({ type: 'band', name: '__y' });
    expect(spec.coordinate).toEqual({ type: 'cartesian2D', x: '__x', y: '__y' });
  });

  it('heatmap 缺 color → 纯网格（无 color 编码），双 band 比例尺', () => {
    const spec = buildPlotIR(
      <>
        <IntervalMark encodings={{ position: { x: { field: 'day' }, y: { field: 'hour' } } }} />
        <PlotScale dimension="y" type="band" />
      </>,
      '__plot',
      { deferPositionScaleInference: false },
    );

    expect(spec.marks[0]).toEqual({
      type: 'interval',
      encodings: { position: { x: { field: 'day' }, y: { field: 'hour' } } },
    });
    expect(spec.scales).toContainEqual({ type: 'band', name: '__x' });
    expect(spec.scales).toContainEqual({ type: 'band', name: '__y' });
  });

  it('热图显式带比例在 y 轴上透传间隙选项', () => {
    const spec = buildPlotIR(
      <>
        <IntervalMark encodings={{ position: { x: { field: 'rowKey' }, y: { field: 'colKey' } } }} />
        <PlotScale dimension="y" type="band" paddingInner={0.2} paddingOuter={0} />
      </>,
      '__plot',
    );

    expect(spec.scales).toContainEqual({
      type: 'band',
      name: '__y',
      paddingInner: 0.2,
      paddingOuter: 0,
    });
  });

  it('热图声明双 categorical model 时延迟给领域层按字段类型推导双 band', () => {
    const spec = buildPlotIR(
      <IntervalMark encodings={{ color: 'value', position: { x: { field: 'rowKey' }, y: { field: 'colKey' } } }} />,
      '__plot',
      {
        model: [
          { name: 'rowKey', type: 'categorical' },
          { name: 'colKey', type: 'categorical' },
          { name: 'value', type: 'continuous' },
        ],
      },
    );

    expect(spec.marks[0]).toEqual({
      type: 'interval',
      encodings: {
        color: { field: 'value', scale: '__color' },
        position: { x: { field: 'rowKey' }, y: { field: 'colKey' } },
      },
    });
    expect(() => PlotSchema.parse(spec)).not.toThrow();
  });

  it('heatmap 装配产物过 PlotSchema', () => {
    const spec = buildPlotIR(
      <>
        <IntervalMark encodings={{ color: 'value', position: { x: { field: 'rowKey' }, y: { field: 'colKey' } } }} />
        <PlotScale dimension="y" type="band" />
      </>,
      '__plot',
    );

    expect(() => PlotSchema.parse(spec)).not.toThrow();
  });
});
