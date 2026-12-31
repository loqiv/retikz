import { describe, expect, it } from 'vitest';

import { PlotFacetConfigurationSchema, PlotSchema, TrackArrangementSchema } from '../../src/schemas';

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
  guides: [{ type: 'axis', dimension: 'y', viewId: 'main', grid: true }],
};

describe('PlotViewSchema 组合结构契约', () => {
  it('拒绝不存在的排列或命名槽位', () => {
    const view = {
      ...baseSpec.view.views[0],
      placement: { kind: 'slot', arrangement: 'lanes', slot: 'missing' },
    };

    expect(() => PlotSchema.parse({ ...baseSpec, view: { defaultView: 'main', views: [view] } })).toThrow(/slot/);
  });

  it('视图中允许自定义坐标系并透传往返', () => {
    const spec = {
      ...baseSpec,
      view: {
        defaultView: 'arch',
        views: [{ id: 'arch', coordinate: { type: 'arch', x: 'xMonth', archHeight: 30 } }],
      },
      marks: [{ contributeToDomain: true, type: 'point', encodings: { position: { x: { field: 'month' } } } }],
      guides: [],
    };

    expect(PlotSchema.parse(JSON.parse(JSON.stringify(spec)))).toEqual(spec);
  });

  it('拒绝坐标与组合共存、重复视图 ID、缺失 defaultView 与非法 viewId 引用', () => {
    expect(() =>
      PlotSchema.parse({ ...baseSpec, coordinate: { type: 'cartesian2D', x: 'xMonth', y: 'yRevenue' } }),
    ).toThrow(/view/);

    expect(() =>
      PlotSchema.parse({
        ...baseSpec,
        view: {
          defaultView: 'main',
          views: [
            { id: 'main', coordinate: { type: 'cartesian2D', x: 'xMonth', y: 'yRevenue' } },
            { id: 'main', coordinate: { type: 'cartesian2D', x: 'xMonth', y: 'yRevenue' } },
          ],
        },
      }),
    ).toThrow(/duplicate coordinate view/i);

    expect(() =>
      PlotSchema.parse({
        ...baseSpec,
        view: { ...baseSpec.view, defaultView: 'missing' },
      }),
    ).toThrow(/defaultView/);

    expect(() =>
      PlotSchema.parse({
        ...baseSpec,
        marks: [{ ...baseSpec.marks[0], viewId: 'missing' }],
      }),
    ).toThrow(/viewId/);

    expect(() =>
      PlotSchema.parse({
        ...baseSpec,
        guides: [{ type: 'axis', dimension: 'x', viewId: 'missing' }],
      }),
    ).toThrow(/viewId/);

    const shorthandSpec = {
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'sales' },
      scales: baseSpec.scales,
      coordinate: { type: 'cartesian2D', x: 'xMonth', y: 'yRevenue' },
      marks: baseSpec.marks,
      guides: [{ type: 'axis', dimension: 'x' }],
    };

    expect(() =>
      PlotSchema.parse({
        ...shorthandSpec,
        marks: [{ ...baseSpec.marks[0], viewId: 'missing' }],
      }),
    ).toThrow(/viewId/);

    expect(() =>
      PlotSchema.parse({
        ...shorthandSpec,
        guides: [{ type: 'axis', dimension: 'x', viewId: 'missing' }],
      }),
    ).toThrow(/viewId/);

    expect(() =>
      PlotSchema.parse({
        ...baseSpec,
        marks: [{ ...baseSpec.marks[0], coordinateView: 'main' }],
      }),
    ).toThrow(/coordinateView/);

    expect(() =>
      PlotSchema.parse({
        ...baseSpec,
        guides: [{ type: 'axis', dimension: 'x', coordinateView: 'main' }],
      }),
    ).toThrow(/coordinateView/);
  });

  it('拒绝缺失、自引用与环状的 overlay target', () => {
    expect(() =>
      PlotSchema.parse({
        ...baseSpec,
        view: {
          defaultView: 'main',
          views: [
            { id: 'main', coordinate: { type: 'cartesian2D', x: 'xMonth', y: 'yRevenue' } },
            {
              id: 'overlay',
              coordinate: { type: 'cartesian2D', x: 'xMonth', y: 'yRevenue' },
              placement: { kind: 'overlay', target: 'missing' },
            },
          ],
        },
      }),
    ).toThrow(/target/);

    expect(() =>
      PlotSchema.parse({
        ...baseSpec,
        view: {
          defaultView: 'main',
          views: [
            {
              id: 'main',
              coordinate: { type: 'cartesian2D', x: 'xMonth', y: 'yRevenue' },
              placement: { kind: 'overlay', target: 'main' },
            },
          ],
        },
      }),
    ).toThrow(/target/);

    expect(() =>
      PlotSchema.parse({
        ...baseSpec,
        view: {
          defaultView: 'a',
          views: [
            {
              id: 'a',
              coordinate: { type: 'cartesian2D', x: 'xMonth', y: 'yRevenue' },
              placement: { kind: 'overlay', target: 'b' },
            },
            {
              id: 'b',
              coordinate: { type: 'cartesian2D', x: 'xMonth', y: 'yRevenue' },
              placement: { kind: 'overlay', target: 'a' },
            },
          ],
        },
        marks: [{ ...baseSpec.marks[0], viewId: 'a' }],
        guides: [],
      }),
    ).toThrow(/cycle|overlay/i);
  });

  it('拒绝无行列分面、重复排列 ID、排列与视图 ID 冲突、重复轨道 ID 以及共享局部带角色', () => {
    expect(() =>
      PlotSchema.parse({
        ...baseSpec,
        view: {
          defaultView: 'main',
          arrangements: [
            {
              kind: 'facet',
              id: 'bad',
              coordinate: { type: 'cartesian2D', x: 'xMonth', y: 'yRevenue' },
              view: 'main',
            },
          ],
        },
        guides: [],
      }),
    ).toThrow(/row or column/);

    expect(() =>
      PlotSchema.parse({
        ...baseSpec,
        view: {
          defaultView: 'main',
          arrangements: [
            {
              kind: 'facet',
              id: 'region',
              coordinate: { type: 'cartesian2D', x: 'xMonth', y: 'yRevenue' },
              view: 'main',
              column: { field: 'region' },
            },
            {
              kind: 'facet',
              id: 'region',
              coordinate: { type: 'cartesian2D', x: 'xMonth', y: 'yRevenue' },
              view: 'main',
              column: { field: 'channel' },
            },
          ],
        },
        guides: [],
      }),
    ).toThrow(/duplicate arrangement/i);

    expect(() =>
      PlotSchema.parse({
        ...baseSpec,
        view: {
          defaultView: 'main',
          views: [{ id: 'main', coordinate: { type: 'cartesian2D', x: 'xMonth', y: 'yRevenue' } }],
          arrangements: [
            {
              kind: 'facet',
              id: 'main',
              coordinate: { type: 'cartesian2D', x: 'xMonth', y: 'yRevenue' },
              view: 'main',
              column: { field: 'region' },
            },
          ],
        },
        guides: [],
      }),
    ).toThrow(/arrangement/i);

    expect(() =>
      PlotSchema.parse({
        ...baseSpec,
        view: {
          defaultView: 'events',
          arrangements: [
            {
              kind: 'track',
              id: 'lanes',
              coordinate: { type: 'cartesian2D', x: 'xMonth', y: 'yRevenue' },
              sharedRoles: ['x'],
              tracks: [
                { id: 'events', band: { role: 'y', start: 0, end: 0.4 } },
                { id: 'events', band: { role: 'y', start: 0.6, end: 1 } },
              ],
            },
          ],
        },
        guides: [],
      }),
    ).toThrow(/duplicate track/i);

    expect(() =>
      PlotSchema.parse({
        ...baseSpec,
        view: {
          defaultView: 'events',
          arrangements: [
            {
              kind: 'track',
              id: 'lanes',
              coordinate: { type: 'cartesian2D', x: 'xMonth', y: 'yRevenue' },
              sharedRoles: ['x', 'y'],
              tracks: [
                { id: 'events', view: 'events', band: { role: 'y', start: 0, end: 0.45 } },
                { id: 'volume', view: 'volume', band: { role: 'y', start: 0.55, end: 1 } },
              ],
            },
          ],
        },
        guides: [],
      }),
    ).toThrow(/sharedRoles|band/i);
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
          viewId: 'salesByRegion',
          encodings: { position: { x: { field: 'month' }, y: { field: 'revenue' } } },
        },
      ],
      guides: [{ type: 'axis', dimension: 'y', viewId: 'salesByRegion' }],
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

    // 显式视图允许 overlay 到轨道排列派生的视图 ID
    const overlayTrackSpec = {
      ...baseSpec,
      view: {
        defaultView: 'lanes.track.price',
        views: [
          {
            id: 'overlayOnTrack',
            coordinate: { type: 'cartesian2D', x: 'xMonth', y: 'yRevenue' },
            placement: { kind: 'overlay', target: 'lanes.track.price' },
          },
        ],
        arrangements: [
          {
            kind: 'track',
            id: 'lanes',
            coordinate: { type: 'cartesian2D', x: 'xMonth', y: 'yRevenue' },
            sharedRoles: ['x'],
            tracks: [{ id: 'price', band: { role: 'y', start: 0, end: 1 } }],
          },
        ],
      },
      marks: [{ ...baseSpec.marks[0], viewId: 'overlayOnTrack' }],
      guides: [],
    };
    expect(PlotSchema.parse(overlayTrackSpec)).toEqual(overlayTrackSpec);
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

  it('拒绝多分面、分面图中未引用的非分面视图，以及 tracks 将 sharedRoles 标为 independent', () => {
    expect(() =>
      PlotSchema.parse({
        ...baseSpec,
        view: {
          defaultView: 'v1',
          arrangements: [
            {
              kind: 'facet',
              id: 'f1',
              coordinate: { type: 'cartesian2D', x: 'xMonth', y: 'yRevenue' },
              view: 'v1',
              column: { field: 'g1' },
            },
            {
              kind: 'facet',
              id: 'f2',
              coordinate: { type: 'cartesian2D', x: 'xMonth', y: 'yRevenue' },
              view: 'v2',
              column: { field: 'g2' },
            },
          ],
        },
        guides: [],
      }),
    ).toThrow(/at most one facet/i);

    expect(() =>
      PlotSchema.parse({
        ...baseSpec,
        view: {
          defaultView: 'v1',
          views: [{ id: 'orphan', coordinate: { type: 'cartesian2D', x: 'xMonth', y: 'yRevenue' } }],
          arrangements: [
            {
              kind: 'facet',
              id: 'f1',
              coordinate: { type: 'cartesian2D', x: 'xMonth', y: 'yRevenue' },
              view: 'v1',
              column: { field: 'g' },
            },
          ],
        },
        guides: [],
      }),
    ).toThrow(/non-facet/i);

    expect(() =>
      PlotSchema.parse({
        ...baseSpec,
        view: {
          defaultView: 't1',
          arrangements: [
            {
              kind: 'track',
              id: 'lanes',
              coordinate: { type: 'cartesian2D', x: 'xMonth', y: 'yRevenue' },
              sharedRoles: ['x'],
              policy: { scale: { x: 'independent' } },
              tracks: [
                { id: 't1', view: 't1', band: { role: 'y', start: 0, end: 0.45 } },
                { id: 't2', view: 't2', band: { role: 'y', start: 0.55, end: 1 } },
              ],
            },
          ],
        },
        guides: [],
      }),
    ).toThrow(/independent/i);
  });

  it('独立 TrackArrangementSchema 拒绝逆序轨道、重叠轨道与派生视图 ID 冲突', () => {
    for (const invalid of [
      {
        kind: 'track',
        id: 't',
        coordinate: { type: 'cartesian2D' },
        sharedRoles: ['x'],
        tracks: [{ id: 'a', band: { role: 'y', start: 0.7, end: 0.2 } }],
      },
      {
        kind: 'track',
        id: 't',
        coordinate: { type: 'cartesian2D' },
        sharedRoles: ['x'],
        tracks: [
          { id: 'a', band: { role: 'y', start: 0, end: 0.6 } },
          { id: 'b', band: { role: 'y', start: 0.5, end: 1 } },
        ],
      },
      {
        kind: 'track',
        id: 't',
        coordinate: { type: 'cartesian2D', x: 'x' },
        sharedRoles: ['x'],
        tracks: [
          { id: 'a', view: 'same', band: { role: 'y', start: 0, end: 0.45 } },
          { id: 'b', view: 'same', band: { role: 'y', start: 0.55, end: 1 } },
        ],
      },
      {
        kind: 'track',
        id: 't',
        coordinate: { type: 'cartesian2D', x: 'x' },
        sharedRoles: ['x'],
        viewIdTemplate: 'fixed-view',
        tracks: [
          { id: 'a', band: { role: 'y', start: 0, end: 0.45 } },
          { id: 'b', band: { role: 'y', start: 0.55, end: 1 } },
        ],
      },
    ]) {
      expect(TrackArrangementSchema.safeParse(invalid).success).toBe(false);
    }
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
