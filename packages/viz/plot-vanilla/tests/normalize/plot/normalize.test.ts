import type { JsonValue } from '@retikz/foundation';
import { PlotCoordinateSchema, PlotSchema } from '@retikz/plot';
import { describe, expect, it } from 'vitest';

import { normalizePlot, normalizePlotAuthoring, normalizePlotDeclarations, renderPlot } from '../../../src';
import { buildPositionScale } from '../../../src/normalize/plot/scale-coordinate';

describe('字段模型和简写', () => {
  const position = { x: { field: 'category' }, y: { field: 'value' } };
  const model = [
    { name: 'category', type: 'categorical' as const },
    { name: 'value', type: 'continuous' as const },
  ];
  const data = { reference: 'rows', model };
  const datasets = {
    rows: [
      { category: 'A', value: 1 },
      { category: 'B', value: 3 },
    ],
  };
  it('百分比堆叠简写和显式归一化都拒绝额外偏移', () => {
    for (const [key, value] of [
      ['percent', true],
      ['arrangement', 'normalize-stack'],
    ] as const) {
      expect(() =>
        normalizePlotDeclarations(
          {
            declarations: [
              {
                kind: 'interval-mark',
                path: [0],
                props: { encodings: { position }, group: 'region', stackOffset: 'diverging', [key]: value },
              },
            ],
            runtimeSources: [],
          },
          { mode: 'plot-root', data, model },
        ),
      ).toThrow(/stackOffset/);
    }
  });
  it('只绑定 y 轴时仍由字段模型推断 x', () => {
    const { fragment } = normalizePlotDeclarations(
      {
        declarations: [
          { kind: 'axis', props: { id: 'right', dimension: 'y' }, path: [0] },
          { kind: 'point-mark', props: { yAxisId: 'right', encodings: { position } }, path: [1] },
        ],
        runtimeSources: [],
      },
      { mode: 'plot-root', data, model },
    );
    expect(renderPlot(PlotSchema.parse({ namespace: 'plot', type: 'plot', data, ...fragment }), datasets)).toContain(
      '<ellipse',
    );
  });
  it.each(['chart-extension', 'plot-root'] as const)('颜色简写不会引入悬空或不兼容的比例尺 %s', mode => {
    const fields = mode === 'plot-root' ? ['category', 'value'] : ['category'];
    const { fragment } = normalizePlotDeclarations(
      {
        declarations: fields.map((color, i) => ({
          kind: 'point-mark' as const,
          props: { encodings: { position, color } },
          path: [i],
        })),
        runtimeSources: [],
      },
      { mode, data, model },
    );
    const spec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      coordinate: { type: 'cartesian2D' },
      scales: [],
      data,
      ...fragment,
    });
    expect(renderPlot(spec, datasets)).toContain('<ellipse');
  });
});

describe('normalizePlot', () => {
  it('普通输入没有坐标、组合或空间简写时不会产生无效 Source', () => {
    expect(() => normalizePlot({ data: { reference: 'rows' }, scales: [], facets: [], marks: [] })).toThrow(
      /coordinate.*view/,
    );
  });
  it('保留独立的 root 与 marks 数据执行配置', () => {
    const spec = normalizePlot({
      data: { reference: 'rows' },
      coordinate: { type: 'cartesian2D' },
      dataExecution: { root: { mode: 'hybrid', external: 'sql' }, marks: { mode: 'builtin' } },
      scales: [],
      marks: [{ type: 'point', encodings: { position: { x: { field: 'x' }, y: { field: 'y' } } } }],
    });
    expect(spec.dataExecution).toEqual({ root: { mode: 'hybrid', external: 'sql' }, marks: { mode: 'builtin' } });
    expect(PlotSchema.parse(spec).dataExecution).toEqual(spec.dataExecution);
  });
  it('cartesian1D 在 normalizePlot 与 normalizePlotDeclarations 中等价透传 direction（含 0）及轴文本方向', () => {
    for (const direction of ['horizontal', 'vertical', 0, 30] as const) {
      const fromPlain = normalizePlot({
        data: { reference: 'rows' },
        scales: [],
        coordinate: { type: 'cartesian1D', direction },
        marks: [{ type: 'point', encodings: { position: { x: { field: 'value' } } } }],
        guides: [
          {
            type: 'axis',
            dimension: 'x',
            tickLabels: { orientation: 'vertical' },
            title: { text: 'T', orientation: 'vertical' },
          },
        ],
      });
      const { fragment } = normalizePlotDeclarations(
        {
          declarations: [
            { kind: 'point-mark', path: [0], props: { encodings: { position: { x: { field: 'value' } } } } },
            {
              kind: 'axis',
              path: [1],
              props: {
                dimension: 'x',
                tickLabels: { orientation: 'vertical' },
                title: { text: 'T', orientation: 'vertical' },
              },
            },
          ],
          runtimeSources: [],
        },
        {
          mode: 'plot-root',
          data: { reference: 'rows' },
          coordinate: { value: { type: 'cartesian1D', direction }, path: ['coordinate'] },
        },
      );

      expect(fromPlain.coordinate).toEqual({ type: 'cartesian1D', direction });
      expect(fragment.coordinate).toEqual({ type: 'cartesian1D', direction });
      expect(fromPlain.guides).toEqual(fragment.guides);
      const parsed = PlotSchema.parse(fromPlain);
      expect('coordinate' in parsed ? parsed.coordinate : undefined).toEqual({ type: 'cartesian1D', direction });
    }
  });
  it('保持 Polar Source 稀疏并保留显式零值', () => {
    const source = normalizePlot({
      data: { reference: 'polar' },
      scales: [
        { type: 'point', name: 'angle' },
        { type: 'linear', name: 'radius' },
      ],
      coordinate: { type: 'polar2D', x: 'angle', y: 'radius' },
      marks: [],
    });

    expect(source.coordinate).toEqual({ type: 'polar2D', x: 'angle', y: 'radius' });
    expect(PlotCoordinateSchema.parse(JSON.parse(JSON.stringify(source.coordinate)))).toEqual({
      ...source.coordinate,
      startAngle: 0,
      endAngle: 360,
      innerRadius: 0,
    });

    const explicit = normalizePlot({
      data: { reference: 'polar' },
      scales: [
        { type: 'point', name: 'angle' },
        { type: 'linear', name: 'radius' },
      ],
      coordinate: { type: 'polar2D', x: 'angle', y: 'radius', startAngle: 0, endAngle: 0, innerRadius: 0 },
      marks: [],
    });

    expect(explicit.coordinate).toMatchObject({ startAngle: 0, endAngle: 0, innerRadius: 0 });
  });

  it('保留显式 ratio domain padding', () => {
    const spec = normalizePlot({
      data: { reference: 'sales' },
      coordinate: { type: 'cartesian2D' },
      scales: [
        {
          type: 'linear',
          name: 'x',
          domainPadding: { kind: 'ratio', lower: 0.1, upper: 0.2 },
        },
      ],
      marks: [],
    });

    expect(spec.scales).toContainEqual({
      type: 'linear',
      name: 'x',
      domainPadding: { kind: 'ratio', lower: 0.1, upper: 0.2 },
    });
  });

  it('透明保留 Polar coordinate 与插值敏感 mark override', () => {
    const spec = normalizePlot({
      data: { reference: 'polar' },
      scales: [
        { type: 'point', name: 'angle' },
        { type: 'linear', name: 'radius' },
      ],
      coordinate: {
        type: 'polar2D',
        x: 'angle',
        y: 'radius',
        interpolation: 'chord',
      },
      marks: [],
    });
    const declaration = normalizePlotDeclarations(
      {
        declarations: [
          {
            kind: 'path-mark',
            props: {
              encodings: { position: { x: { field: 'angle' }, y: { field: 'radius' } } },
              properties: { projectionOptions: { interpolation: 'polar' } },
            },
            path: [0],
          },
          {
            kind: 'interval-mark',
            props: {
              encodings: { position: { x: { field: 'angle' }, y: { field: 'radius' } } },
              properties: { projectionOptions: { interpolation: 'chord' } },
            },
            path: [1],
          },
          {
            kind: 'link-mark',
            props: {
              encodings: {
                from: { x: 'sourceAngle', y: 'sourceRadius' },
                to: { x: 'targetAngle', y: 'targetRadius' },
              },
              properties: { projectionOptions: { interpolation: 'chord' } },
            },
            path: [3],
          },
        ],
        runtimeSources: [],
      },
      { data: { reference: 'polar' }, mode: 'plot-root' },
    );

    expect(spec.coordinate).toMatchObject({ interpolation: 'chord' });
    expect(declaration.fragment.marks).toMatchObject([
      { type: 'path', properties: { projectionOptions: { interpolation: 'polar' } } },
      { type: 'interval', properties: { projectionOptions: { interpolation: 'chord' } } },
      { type: 'link', properties: { projectionOptions: { interpolation: 'chord' } } },
    ]);

    const polar1DSpec = normalizePlot({
      data: { reference: 'polar1d' },
      scales: [{ type: 'point', name: 'day' }],
      coordinate: {
        type: 'polar1D',
        x: 'day',
        radius: 0.8,
        startAngle: -90,
        endAngle: 270,
        interpolation: 'polar',
      },
      marks: [],
    });
    expect(polar1DSpec.coordinate).toMatchObject({
      type: 'polar1D',
      x: 'day',
      radius: 0.8,
      startAngle: -90,
      endAngle: 270,
      interpolation: 'polar',
    });

    const polar1DRoot = normalizePlotDeclarations(
      { declarations: [], runtimeSources: [] },
      {
        data: { reference: 'polar1d' },
        mode: 'plot-root',
        coordinate: {
          path: [],
          value: {
            type: 'polar1D',
            radius: 0.8,
            startAngle: -90,
            endAngle: 270,
            interpolation: 'polar',
          },
        },
      },
    );
    expect(polar1DRoot.fragment.coordinate).toMatchObject({
      type: 'polar1D',
      radius: 0.8,
      startAngle: -90,
      endAngle: 270,
      interpolation: 'polar',
    });
  });

  it('保留 Point placement 并让 plain 与 declaration authoring 形成同形 IR', () => {
    const placement = {
      adjustments: [
        { kind: 'jitter' as const, params: { role: 'x', span: { kind: 'ratio' as const, value: 0.6 }, seed: 7 } },
      ],
    };
    const plain = normalizePlot({
      data: { reference: 'points' },
      scales: [
        { type: 'point', name: 'x' },
        { type: 'linear', name: 'y' },
      ],
      coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
      marks: [
        {
          type: 'point',
          properties: { placement },
          encodings: { position: { x: { field: 'category' }, y: { field: 'value' } } },
        },
      ],
    });
    const declaration = normalizePlotDeclarations(
      {
        declarations: [
          {
            kind: 'point-mark',
            props: {
              encodings: { position: { x: { field: 'category' }, y: { field: 'value' } } },
              properties: { placement },
            },
            path: [0],
          },
        ],
        runtimeSources: [],
      },
      { data: { reference: 'points' }, mode: 'plot-root' },
    );

    expect(declaration.fragment.marks?.[0]).toEqual(plain.marks[0]);
    expect(plain.marks[0]).toMatchObject({ properties: { placement } });
  });

  it('从 plain authoring input 创建 schema-valid IRPlot 并保留显式 identity', () => {
    const input = {
      id: 'sales',
      data: { reference: 'sales' },
      scales: [
        { type: 'linear' as const, name: 'x' },
        { type: 'linear' as const, name: 'y' },
      ],
      coordinate: { type: 'cartesian2D' as const, x: 'x', y: 'y' },
      marks: [
        {
          type: 'point' as const,
          id: 'points',
          encodings: { position: { x: { field: 'month' }, y: { field: 'revenue' } } },
        },
      ],
      guides: [{ type: 'axis' as const, id: 'revenue-axis', dimension: 'y' as const }],
    };
    const snapshot = structuredClone(input);

    const spec = normalizePlot(input);

    expect(spec).toMatchObject({
      namespace: 'plot',
      type: 'plot',
      id: 'sales',
      marks: [{ id: 'points' }],
      guides: [{ id: 'revenue-axis' }],
    });
    expect(() => PlotSchema.parse(spec)).not.toThrow();
    expect(input).toEqual(snapshot);
  });

  it('展开 facet sugar 且不修改嵌套输入', () => {
    const input = {
      data: { reference: 'sales' },
      scales: [],
      facets: [{ id: 'sales', row: 'channel', column: { field: 'region', order: ['north', 'south'] } }],
      marks: [
        {
          type: 'path' as const,
          facetId: 'sales',
          encodings: { position: { x: { field: 'month' }, y: { field: 'revenue' } } },
        },
      ],
      guides: [{ type: 'axis' as const, facetId: 'sales', dimension: 'y' as const, grid: true }],
    };
    const snapshot = structuredClone(input);

    const spec = normalizePlot(input);

    expect(spec.view).toEqual({
      defaultView: 'sales',
      arrangements: [
        {
          kind: 'facet',
          id: 'sales',
          coordinate: { type: 'cartesian2D' },
          row: { field: 'channel' },
          column: { field: 'region', order: ['north', 'south'] },
        },
      ],
    });
    expect(spec.marks[0]).toMatchObject({ type: 'path', viewId: 'sales' });
    expect(spec.guides?.[0]).toMatchObject({ type: 'axis', viewId: 'sales' });
    expect(JSON.stringify(spec)).not.toContain('facetId');
    expect(input).toEqual(snapshot);
  });

  it('保留 Plot-only facet template、panel coordinate 与 view id template', () => {
    const scales = [
      { type: 'point' as const, name: 'xScale' },
      { type: 'linear' as const, name: 'yScale', domain: [0, 10] },
    ];
    const spec = normalizePlot({
      data: { reference: 'sales' },
      scales,
      coordinate: { type: 'cartesian2D', x: 'xScale', y: 'yScale' },
      facets: [
        {
          id: 'region',
          row: 'region',
          view: 'regionTemplate',
          coordinate: {
            type: 'polar2D',
            x: 'xScale',
            y: 'yScale',
            startAngle: 0,
            endAngle: 360,
            innerRadius: 0,
          },
          viewIdTemplate: '{arrangement}.panel.{row}.{column}',
          empty: 'show',
          header: { row: false },
          policy: { scale: { x: 'shared' } },
          gap: 8,
        },
      ],
      marks: [
        {
          type: 'point',
          facetId: 'region',
          encodings: { position: { x: { field: 'x' }, y: { field: 'y' } } },
        },
      ],
    });

    expect(spec.scales).toEqual(scales);
    expect(spec.view).toEqual({
      defaultView: 'regionTemplate',
      arrangements: [
        {
          kind: 'facet',
          id: 'region',
          view: 'regionTemplate',
          row: { field: 'region' },
          empty: 'show',
          header: { row: false },
          policy: { scale: { x: 'shared' } },
          gap: 8,
          coordinate: {
            type: 'polar2D',
            x: 'xScale',
            y: 'yScale',
            startAngle: 0,
            endAngle: 360,
            innerRadius: 0,
          },
          viewIdTemplate: '{arrangement}.panel.{row}.{column}',
        },
      ],
    });
  });

  it('按 authored order 合并多个 facet composition 并使用首个分面视图', () => {
    const spec = normalizePlot({
      data: { reference: 'sales' },
      scales: [],
      coordinate: { type: 'cartesian2D', x: 'xScale', y: 'yScale' },
      facets: [
        { id: 'region', row: 'region', view: 'regionTemplate' },
        { id: 'channel', column: 'channel', view: 'channelTemplate' },
      ],
      marks: [
        {
          type: 'point',
          facetId: 'channel',
          encodings: { position: { x: { field: 'x' }, y: { field: 'y' } } },
        },
      ],
    });

    expect(spec.view).toMatchObject({
      defaultView: 'regionTemplate',
      arrangements: [
        {
          kind: 'facet',
          id: 'region',
          view: 'regionTemplate',
          coordinate: { type: 'cartesian2D', x: 'xScale', y: 'yScale' },
        },
        {
          kind: 'facet',
          id: 'channel',
          view: 'channelTemplate',
          coordinate: { type: 'cartesian2D', x: 'xScale', y: 'yScale' },
        },
      ],
    });
    expect(spec.marks[0]).toMatchObject({ viewId: 'channelTemplate' });
  });

  it('显式分面 view 自动补齐声明式位置尺度绑定', () => {
    const normalized = normalizePlotDeclarations(
      {
        declarations: [
          { kind: 'scale', props: { dimension: 'x', type: 'time' }, path: [0] },
          {
            kind: 'point-mark',
            props: { encodings: { position: { x: { field: 'x' }, y: { field: 'y' } } } },
            path: [1],
          },
        ],
        runtimeSources: [],
      },
      {
        data: { reference: 'sales' },
        mode: 'plot-root',
        view: {
          path: ['view'],
          value: {
            defaultView: 'sales',
            arrangements: [
              {
                kind: 'facet',
                id: 'sales',
                coordinate: { type: 'cartesian2D' },
                column: { field: 'region' },
              },
            ],
          },
        },
      },
    );

    expect(normalized.fragment.view).toMatchObject({
      defaultView: 'sales',
      arrangements: [
        {
          kind: 'facet',
          id: 'sales',
          coordinate: { type: 'cartesian2D', x: '__x' },
        },
      ],
    });
  });

  it.each([
    { xValues: [1, 2], label: '数值' },
    { xValues: ['low', 'high'], label: '类别' },
  ])('plain 与 declaration facet 共同推断 $label 位置尺度', ({ xValues }) => {
    const facet = {
      id: 'sales',
      row: 'channel',
      column: { field: 'region', order: ['north', 'south'] },
      view: 'salesTemplate',
      gap: 10,
    };
    const encodings = { position: { x: { field: 'x' }, y: { field: 'y' } } };
    const plain = normalizePlot({
      data: { reference: 'sales' },
      scales: [],
      facets: [facet],
      marks: [{ type: 'point', facetId: facet.id, encodings }],
    });
    const declaration = normalizePlotDeclarations(
      {
        declarations: [
          { kind: 'facet', props: facet, path: [0] },
          { kind: 'point-mark', props: { facetId: facet.id, encodings }, path: [1] },
        ],
        runtimeSources: [],
      },
      { data: { reference: 'sales' }, mode: 'plot-root' },
    );

    expect(declaration.fragment.view).toEqual(plain.view);
    expect(plain.scales).toEqual([]);
    expect(declaration.fragment.scales).toEqual([]);
    const data = { sales: xValues.map((x, y) => ({ channel: 'store', region: 'north', x, y })) };
    const svg = renderPlot(plain, data, { layout: { width: 480, height: 300 } });
    expect(svg.match(/<ellipse\b/g)).toHaveLength(2);
    if (plain.view === undefined || declaration.fragment.view === undefined)
      throw new Error('expected multi-view plot');
    const { coordinate: _coordinate, ...fragment } = declaration.fragment;
    void _coordinate;
    expect(renderPlot({ ...plain, ...fragment }, data, { layout: { width: 480, height: 300 } })).toEqual(svg);
  });

  it('重复展开 nested scaffold input 时保持输入不变且输出稳定', () => {
    const input = {
      data: { reference: 'ops' },
      scales: [],
      scaffolds: [
        {
          id: 'ops',
          sharedRoles: ['x' as const],
          coordinate: { type: 'cartesian2D' as const },
          tracks: [
            { id: 'incidents', band: { role: 'y' as const, start: 0, end: 0.42 } },
            { id: 'load', band: { role: 'y' as const, start: 0.58, end: 1 } },
          ],
        },
      ],
      marks: [
        {
          type: 'path' as const,
          trackId: 'load',
          encodings: { position: { x: { field: 'week' }, y: { field: 'load' } } },
        },
      ],
      guides: [{ type: 'axis' as const, scaffoldId: 'ops', dimension: 'x' as const }],
    };
    const snapshot = structuredClone(input);

    const first = normalizePlot(input);
    const second = normalizePlot(input);

    expect(first).toEqual(second);
    expect(first.view?.arrangements?.[0]).toMatchObject({ kind: 'track', id: 'ops' });
    expect(input).toEqual(snapshot);
  });

  it('拒绝显式 composition 与 topology sugar 混用', () => {
    expect(() =>
      normalizePlot({
        data: { reference: 'sales' },
        scales: [],
        view: {
          defaultView: 'main',
          views: [{ id: 'main', coordinate: { type: 'cartesian2D', x: 'x', y: 'y' } }],
        },
        facets: [{ id: 'sales', row: 'region' }],
        marks: [
          {
            type: 'point',
            facetId: 'sales',
            encodings: { position: { x: { field: 'month' }, y: { field: 'revenue' } } },
          },
        ],
      }),
    ).toThrow(/plot authoring:.*view.*facet.*scaffold/i);
  });

  it('P-14: InputPlotScale 在 continuous / band / point 上无损透传 reverse 布尔选项', () => {
    expect(buildPositionScale('__y', 'linear', { dimension: 'y', type: 'linear', reverse: true })).toEqual({
      type: 'linear',
      name: '__y',
      reverse: true,
    });
    expect(buildPositionScale('__x', 'band', { dimension: 'x', type: 'band', reverse: true })).toEqual({
      type: 'band',
      name: '__x',
      reverse: true,
    });
    expect(buildPositionScale('__x', 'point', { dimension: 'x', type: 'point', reverse: false })).toEqual({
      type: 'point',
      name: '__x',
      reverse: false,
    });

    const spec = normalizePlot({
      data: { reference: 'sales' },
      scales: [
        { type: 'band', name: 'x', reverse: true },
        { type: 'linear', name: 'y', reverse: true },
      ],
      coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
      marks: [{ type: 'interval', encodings: { position: { x: { field: 'cat' }, y: { field: 'val' } } } }],
    });
    expect(spec.scales).toEqual([
      { type: 'band', name: 'x', reverse: true },
      { type: 'linear', name: 'y', reverse: true },
    ]);
  });

  it('InputPlotScale 支持内置 pow（含 exponent）与自定义比例尺配置透传', () => {
    expect(
      buildPositionScale('__y', 'pow', {
        dimension: 'y',
        type: 'pow',
        exponent: 0.5,
        domain: [0, 100],
        reverse: true,
      }),
    ).toEqual({
      type: 'pow',
      name: '__y',
      exponent: 0.5,
      domain: [0, 100],
      reverse: true,
    });

    expect(
      buildPositionScale('__theta', 'custom-warp', {
        dimension: 'theta',
        type: 'custom-warp',
        domain: [0, 1],
        range: [0, 180],
        params: { gamma: 2 },
        reverse: true,
        domainPadding: 8,
      }),
    ).toEqual({
      type: 'custom-warp',
      name: '__theta',
      domain: [0, 1],
      range: [0, 180],
      params: { gamma: 2 },
      reverse: true,
      domainPadding: 8,
    });
  });

  it('自定义坐标系在 plot-root 与 chart-extension 模式下均绑定显式自定义角色比例尺', () => {
    const declarations: Array<{
      kind: 'scale' | 'point-mark';
      props: Record<string, JsonValue>;
      path: Array<number>;
    }> = [
      { kind: 'scale', props: { dimension: 'theta', type: 'pow', exponent: 2 }, path: [0] },
      {
        kind: 'scale',
        props: { dimension: 'radius', type: 'custom-radial', params: { kink: 3 } },
        path: [1],
      },
      {
        kind: 'point-mark',
        props: { encodings: { position: { x: { field: 'a' }, y: { field: 'r' } } } },
        path: [2],
      },
    ];

    const rootResult = normalizePlotDeclarations(
      { declarations, runtimeSources: [] },
      {
        data: { reference: 'rows' },
        mode: 'plot-root',
        coordinate: { value: { type: 'bridge', radius: 'explicitRadius', archHeight: 60 }, path: ['coordinate'] },
      },
    );

    expect(rootResult.fragment.coordinate).toEqual({
      type: 'bridge',
      theta: '__theta',
      radius: 'explicitRadius',
      archHeight: 60,
    });
    expect(rootResult.fragment.scales).toEqual([
      { type: 'pow', name: '__theta', exponent: 2 },
      { type: 'custom-radial', name: 'explicitRadius', params: { kink: 3 } },
    ]);

    const extResult = normalizePlotDeclarations(
      { declarations, runtimeSources: [] },
      {
        data: { reference: 'rows' },
        mode: 'chart-extension',
        coordinate: { value: { type: 'bridge', radius: 'explicitRadius', archHeight: 60 }, path: ['coordinate'] },
      },
    );

    expect(extResult.fragment.coordinate).toEqual(rootResult.fragment.coordinate);
    expect(extResult.fragment.scales).toEqual(rootResult.fragment.scales);
  });

  it('T14: 轴刻度标签避让策略链与 bounds 通过 normalizePlot 与 renderPlot 透明产出双轨错行 SVG', () => {
    const layout = {
      avoid: [{ kind: 'stagger' as const, rows: 2 }] as [{ kind: 'stagger'; rows: 2 }],
      bounds: { overflow: 'flush' as const },
    };
    const spec = normalizePlot({
      data: { reference: 'rows' },
      scales: [
        { type: 'band', name: 'x' },
        { type: 'linear', name: 'y', domain: [0, 10] },
      ],
      coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
      marks: [{ type: 'point', encodings: { position: { x: { field: 'cat' }, y: { field: 'v' } } } }],
      guides: [{ type: 'axis', dimension: 'x', tickLabels: { layout } }],
    });

    expect(() => PlotSchema.parse(spec)).not.toThrow();
    expect(spec.guides?.[0]).toMatchObject({ type: 'axis', dimension: 'x', tickLabels: { layout } });

    const svg = renderPlot(
      spec,
      {
        rows: [
          { cat: 'AlphaLong', v: 2 },
          { cat: 'BetaLong', v: 5 },
          { cat: 'GammaLong', v: 8 },
        ],
      },
      { layout: { width: 140, height: 140 } },
    );
    const labelYs = [
      ...svg.matchAll(/<text[^>]*\by="([\d.-]+)"[^>]*>(?:<tspan[^>]*>)?(AlphaLong|BetaLong|GammaLong)/g),
    ].map(match => Number(match[1]));
    expect(labelYs).toHaveLength(3);
    expect(new Set(labelYs.map(y => Math.round(y * 10))).size).toBe(2);
  });

  it('透传 Plot 根级 padding 与 axisGap（含显式 0）', () => {
    const direct = normalizePlot({
      data: { reference: 'rows' },
      padding: { x: 24, top: 0 },
      axisGap: 0,
      scales: [
        { type: 'linear', name: 'x' },
        { type: 'linear', name: 'y' },
      ],
      coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
      marks: [{ type: 'point', encodings: { position: { x: { field: 'x' }, y: { field: 'y' } } } }],
    });
    expect(direct.padding).toEqual({ x: 24, top: 0 });
    expect(direct.axisGap).toBe(0);
    expect(() => PlotSchema.parse(direct)).not.toThrow();

    const authored = normalizePlotAuthoring(
      {
        declarations: [
          {
            kind: 'point-mark',
            props: { encodings: { position: { x: { field: 'x' }, y: { field: 'y' } } } },
            path: [0],
          },
        ],
        runtimeSources: [],
      },
      'rows',
      { padding: 16, axisGap: 10 },
    );
    expect(authored.spec.padding).toBe(16);
    expect(authored.spec.axisGap).toBe(10);
    expect(() => PlotSchema.parse(authored.spec)).not.toThrow();
  });
});
