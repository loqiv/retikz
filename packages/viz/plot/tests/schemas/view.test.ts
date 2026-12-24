import { describe, expect, it } from 'vitest';

import { PlotFacetConfigurationSchema, PlotSchema } from '../../src/schemas';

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

describe('PlotViewSchema 组合结构契约', () => {
  it('拒绝不存在的排列或命名槽位', () => {
    const view = {
      ...baseSpec.view.views[0],
      placement: { kind: 'slot', arrangement: 'lanes', slot: 'missing' },
    };

    expect(() => PlotSchema.parse({ ...baseSpec, view: { defaultView: 'main', views: [view] } })).toThrow(/slot/);
  });

  it('分面排列可省略样板 views 并按 view 或 arrangement.id 解析视图', () => {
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

  it('轨道排列支持 viewIdTemplate 与显式 view 混用解析', () => {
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

  it('拒绝混合分面和轨道排列', () => {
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
});

describe('PlotFacetConfigurationSchema 契约', () => {
  it('拒绝缺少 row 与 column 的配置并定位到 row 路径', () => {
    const result = PlotFacetConfigurationSchema.safeParse({ id: 'species' });

    expect(result.success).toBe(false);

    if (!result.success) {
      expect(result.error.issues).toEqual(expect.arrayContaining([expect.objectContaining({ path: ['row'] })]));
    }
  });

  it.each(['view', 'coordinate', 'viewIdTemplate'])('拒绝仅 Plot 拥有的 %s 视图控制字段', field => {
    const result = PlotFacetConfigurationSchema.safeParse({
      id: 'species',
      column: { field: 'species' },
      [field]: field === 'coordinate' ? { type: 'cartesian2D' } : 'template',
    });

    expect(result.success).toBe(false);

    if (!result.success) {
      expect(result.error.issues).toEqual(
        expect.arrayContaining([expect.objectContaining({ code: 'unrecognized_keys', keys: [field], path: [] })]),
      );
    }
  });
});
