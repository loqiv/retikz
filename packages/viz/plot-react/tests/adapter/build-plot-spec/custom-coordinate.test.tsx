import { PlotSchema } from '@retikz/plot';
import { describe, expect, it } from 'vitest';

import { buildPlotExtensionAuthoring, buildPlotIR } from '../../../src/adapter';
import { PointMark } from '../../../src/components/marks';
import { PlotScale } from '../../../src/components/PlotScale';

describe('buildPlotIR 自定义坐标系（alpha.12 ADR-05）', () => {
  it('custom_coordinate_input：对象形态 → IR {type:<customType>, ...config}', () => {
    const spec = buildPlotIR(
      <PointMark encodings={{ position: { x: { field: 'hx' }, y: { field: 'vy' } } }} />,
      '__plot',
      {
        coordinate: { type: 'bridge', archHeight: 70 },
      },
    );

    expect(spec.coordinate).toEqual({ type: 'bridge', archHeight: 70 });
    expect(spec.scales).toEqual([]); // 自定义坐标系自建几何，无 AUTO 位置 scale
    expect(spec.guides).toEqual([]); // 非 cartesian2D，无默认轴
  });

  it('custom_coordinate_no_config：仅 type 可用', () => {
    const spec = buildPlotIR(<PointMark encodings={{ position: { x: { field: 'v' } } }} />, '__plot', {
      coordinate: { type: 'sine' },
    });

    expect(spec.coordinate).toEqual({ type: 'sine' });
    expect(() => PlotSchema.parse(spec)).not.toThrow();
  });

  it('custom_coordinate_pass_schema：装配产物过 PlotSchema', () => {
    const spec = buildPlotIR(
      <PointMark encodings={{ position: { x: { field: 'sa' }, y: { field: 'si' }, z: { field: 'cl' } } }} />,
      '__plot',
      {
        coordinate: { type: 'tri' },
      },
    );

    expect(() => PlotSchema.parse(spec)).not.toThrow();
    expect(spec.marks[0]).toEqual({
      type: 'point',
      encodings: { position: { x: { field: 'sa' }, y: { field: 'si' }, z: { field: 'cl' } } },
    });
  });

  it('拒绝旧式自定义坐标配置', () => {
    expect(() =>
      buildPlotIR(<PointMark encodings={{ position: { x: { field: 'v' } } }} />, '__plot', {
        coordinate: { type: 'custom', name: 'sine', roles: ['x'] },
      }),
    ).toThrow(/custom coordinates must use a non-built-in type/i);
  });

  it('内置坐标系支持 PlotScale pow（含 exponent）与自定义比例尺类型', () => {
    const spec = buildPlotIR(
      <>
        <PlotScale dimension="x" type="pow" exponent={0.5} domain={[0, 100]} />
        <PlotScale dimension="y" type="my-scale" params={{ gain: 2 }} />
        <PointMark encodings={{ position: { x: { field: 'x' }, y: { field: 'y' } } }} />
      </>,
      '__plot',
    );

    expect(spec.scales).toEqual([
      { type: 'pow', name: '__x', exponent: 0.5, domain: [0, 100] },
      { type: 'my-scale', name: '__y', params: { gain: 2 } },
    ]);
    expect(() => PlotSchema.parse(spec)).not.toThrow();
  });

  it('自定义坐标系允许 PlotScale 绑定自定义角色并透传到 coordinate 与 scales', () => {
    const spec = buildPlotIR(
      <>
        <PlotScale dimension="theta" type="pow" exponent={2} />
        <PlotScale dimension="radius" type="my-radial" params={{ offset: 4 }} />
        <PointMark encodings={{ position: { x: { field: 'a' }, y: { field: 'r' }, z: { field: 'c' } } }} />
      </>,
      '__plot',
      {
        coordinate: { type: 'bridge', radius: 'customRadius', archHeight: 50 },
      },
    );

    expect(spec.coordinate).toEqual({
      type: 'bridge',
      theta: '__theta',
      radius: 'customRadius',
      archHeight: 50,
    });
    expect(spec.scales).toEqual([
      { type: 'pow', name: '__theta', exponent: 2 },
      { type: 'my-radial', name: 'customRadius', params: { offset: 4 } },
    ]);
    expect(() => PlotSchema.parse(spec)).not.toThrow();

    const extension = buildPlotExtensionAuthoring(<PlotScale dimension="theta" type="my-scale" params={{ k: 2 }} />, {
      data: { reference: 'rows' },
      coordinate: { value: { type: 'bridge', archHeight: 50 }, path: ['props', 'coordinate'] },
    });

    expect(extension.fragment.coordinate).toEqual({ type: 'bridge', archHeight: 50, theta: '__theta' });
    expect(extension.fragment.scales).toEqual([{ type: 'my-scale', name: '__theta', params: { k: 2 } }]);
  });
});
