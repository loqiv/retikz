import { normalizePlotLinkMark } from '@retikz/plot-vanilla';
import { DrawWay } from '@retikz/vanilla';
import { describe, expect, it } from 'vitest';

import { buildPlotIR, LinkMark, PlotLinkStep } from '../../src';

describe('Link 编写等价性', () => {
  it('Vanilla way 与 JSX 步骤保留相同的路径属性和编码', () => {
    const properties = { cornerRadius: 3 };
    const encodings = { strokeWidth: 'weight' };
    const plain = normalizePlotLinkMark({
      way: [
        [0, 0],
        [100, 50],
      ],
      properties,
      encodings,
    });
    const react = buildPlotIR(
      <LinkMark properties={properties} encodings={encodings}>
        <PlotLinkStep kind="move" to={[0, 0]} />
        <PlotLinkStep kind="line" to={[100, 50]} />
      </LinkMark>,
      'data',
    );
    expect(plain).toMatchObject({ properties, encodings });
    expect(react.marks[0]).toMatchObject({ type: 'link', ...plain });
  });

  it('保留现场目标并产生等效的 Vanilla、方式和 JSX 步骤', () => {
    const from = { mark: 'nodes', key: { field: 'source' } };
    const to = { mark: 'nodes', key: { field: 'target' } };
    const plain = normalizePlotLinkMark({ way: [from, DrawWay.Hvh, to], arrow: '->' });
    const viaWay = buildPlotIR(<LinkMark way={[from, DrawWay.Hvh, to]} arrow="->" />, 'data');
    const viaChildren = buildPlotIR(
      <LinkMark arrow="->">
        <PlotLinkStep kind="move" to={from} />
        <PlotLinkStep kind="fold" via="-|-" to={to} />
      </LinkMark>,
      'data',
    );
    expect(viaWay.marks[0].encodings).toEqual(plain.encodings);
    expect(viaChildren.marks[0]).toEqual(viaWay.marks[0]);
    expect(viaWay.marks[0]).toMatchObject({ properties: { arrow: { end: {} } } });
    expect(JSON.stringify(viaChildren)).not.toContain('children');
  });

  it('拒绝独立步骤和不相关的子路径', () => {
    expect(() => buildPlotIR(<PlotLinkStep kind="cycle" />, 'data')).toThrow(/inside LinkMark/);
    expect(() =>
      buildPlotIR(
        <LinkMark>
          <div />
        </LinkMark>,
        'data',
      ),
    ).toThrow(/PlotLinkStep/);
  });

  it('保持控制点字段完整', () => {
    const control = { x: { field: 'cx' }, y: { field: 'cy' } };
    const normalized = normalizePlotLinkMark({ way: [[0, 0], { curve: control }, [10, 20]] });
    expect('steps' in normalized.encodings ? normalized.encodings.steps[1] : undefined).toEqual({
      kind: 'curve',
      to: [10, 20],
      control,
    });
  });
});
