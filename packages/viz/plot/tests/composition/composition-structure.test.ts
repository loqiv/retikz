import { describe, expect, it } from 'vitest';

import { PlotSchema } from '../../src/schemas';

const baseSpec = {
  namespace: 'plot',
  type: 'plot',
  data: { reference: 'sales' },
  scales: [
    { type: 'linear', name: 'xMonth' },
    { type: 'linear', name: 'yRevenue' },
  ],
  view: {
    defaultView: 'main',
    views: [{ id: 'main', coordinate: { type: 'cartesian2D', x: 'xMonth', y: 'yRevenue' } }],
  },
  marks: [
    {
      contributeToDomain: true,
      type: 'point',
      encodings: { position: { x: { field: 'month' }, y: { field: 'revenue' } } },
    },
  ],
  guides: [{ type: 'axis', dimension: 'y', coordinateView: 'main', grid: true }],
};

describe('组合结构 schema', () => {
  it('拒绝不存在的排列或命名槽位', () => {
    const view = {
      ...baseSpec.view.views[0],
      placement: { kind: 'slot', arrangement: 'lanes', slot: 'missing' },
    };
    expect(() => PlotSchema.parse({ ...baseSpec, view: { defaultView: 'main', views: [view] } })).toThrow(/slot/);
  });
  it('组合将往返视为 json', () => {
    const parsed = PlotSchema.parse(JSON.parse(JSON.stringify(baseSpec)));

    expect(parsed).toEqual(baseSpec);
  });

  it('具有多级头部与策略的分面排列无需样板 views', () => {
    const spec = {
      ...baseSpec,
      view: {
        defaultView: 'main',
        arrangements: [
          {
            kind: 'facet',
            id: 'salesByRegion',
            coordinate: { type: 'cartesian2D', x: 'xMonth', y: 'yRevenue' },
            view: 'main',
            row: [{ field: 'market' }, { field: 'segment' }],
            column: { field: 'quarter' },
            header: { row: true, column: true },
            policy: {
              scale: { y: 'shared' },
              axis: { x: 'outer', y: 'outer' },
              grid: { y: 'all' },
            },
            spacing: { panelGap: 8, labelGap: 6 },
          },
        ],
      },
    };

    expect(PlotSchema.parse(spec)).toEqual(spec);

    const omittedViewSpec = {
      ...baseSpec,
      view: {
        defaultView: 'salesByRegion',
        arrangements: [
          {
            kind: 'facet',
            id: 'salesByRegion',
            coordinate: { type: 'cartesian2D', x: 'xMonth', y: 'yRevenue' },
            column: { field: 'quarter' },
          },
        ],
      },
      marks: [
        {
          contributeToDomain: true,
          type: 'point',
          coordinateView: 'salesByRegion',
          encodings: { position: { x: { field: 'month' }, y: { field: 'revenue' } } },
        },
      ],
      guides: [{ type: 'axis', dimension: 'y', coordinateView: 'salesByRegion' }],
    };

    expect(PlotSchema.parse(omittedViewSpec)).toEqual(omittedViewSpec);
  });

  it('使用生成的视图模板解析来跟踪排列', () => {
    const spec = {
      ...baseSpec,
      view: {
        ...baseSpec.view,
        arrangements: [
          {
            kind: 'track',
            id: 'lanes',
            coordinate: { type: 'cartesian2D', x: 'xMonth', y: 'yRevenue' },
            sharedRoles: ['x'],
            tracks: [
              { id: 'price', band: { role: 'y', start: 0, end: 0.4 } },
              { id: 'volume', view: 'volumeLane', band: { role: 'y', start: 0.5, end: 1 } },
            ],
            policy: { axis: { x: 'outer', y: 'local' }, grid: { x: 'all' } },
            spacing: { trackGap: 6, labelGap: 4 },
            viewIdTemplate: '{arrangement}.track.{track}',
          },
        ],
      },
    };

    expect(PlotSchema.parse(spec)).toEqual(spec);
  });

  it('拒绝混合面和轨道排列', () => {
    const spec = {
      ...baseSpec,
      view: {
        defaultView: 'main',
        arrangements: [
          {
            kind: 'facet',
            id: 'salesByRegion',
            coordinate: { type: 'cartesian2D', x: 'xMonth', y: 'yRevenue' },
            view: 'main',
            column: { field: 'region' },
          },
          {
            kind: 'track',
            id: 'lanes',
            coordinate: { type: 'cartesian2D', x: 'xMonth', y: 'yRevenue' },
            sharedRoles: ['x'],
            tracks: [{ id: 'price', band: { role: 'y', start: 0, end: 1 } }],
          },
        ],
      },
    };

    expect(() => PlotSchema.parse(spec)).toThrow(/cannot mix facet and track arrangements/i);
  });

  it('轴网格选择选择器使用新视图和排列名称进行解析', () => {
    const spec = {
      ...baseSpec,
      guides: [
        {
          type: 'axis',
          dimension: 'y',
          coordinateView: 'main',
          grid: {
            applyTo: 'selected',
            select: {
              view: ['main'],
              facet: { arrangement: 'salesByRegion', column: 'Q1' },
              track: { arrangement: 'lanes', id: 'price' },
            },
          },
        },
      ],
    };

    expect(PlotSchema.parse(spec)).toEqual(spec);
  });

  it('负间距被拒绝', () => {
    const spec = {
      ...baseSpec,
      view: {
        ...baseSpec.view,
        spacing: { panelGap: -1 },
      },
    };

    expect(() => PlotSchema.parse(spec)).toThrow();
  });
});
