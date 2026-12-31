import type { IRChild, IRNode, IRPath, IRScope } from '@retikz/core';
import { describe, expect, it } from 'vitest';

import { lowerPlotCandidate } from '../../src/pipeline/lower';
import type { IRPlot } from '../../src/schemas';
import { AxisGridApplyTo, PlotSchema } from '../../src/schemas';
import { measureLabel } from '../helpers/text-measurement';

const salesRows = [
  { region: 'north', month: 0, revenue: 10 },
  { region: 'north', month: 1, revenue: 20 },
  { region: 'south', month: 0, revenue: 100 },
  { region: 'south', month: 1, revenue: 120 },
];

const salesByChannelRows = [
  { region: 'north', channel: 'a', month: 0, revenue: 10 },
  { region: 'north', channel: 'b', month: 1, revenue: 20 },
  { region: 'south', channel: 'a', month: 0, revenue: 100 },
  { region: 'south', channel: 'b', month: 1, revenue: 120 },
];

const weatherRows = [
  { day: 0, temperature: 10, rainfall: 100 },
  { day: 1, temperature: 20, rainfall: 50 },
  { day: 2, temperature: 15, rainfall: 80 },
];

const laneRows = [
  { eventX: 0, eventY: 1, volumeX: 0, volumeY: 100 },
  { eventX: 1, eventY: 2, volumeX: 1, volumeY: 200 },
];

const parsePlotIR = (spec: unknown): IRPlot => PlotSchema.parse(spec);

const facetSpec = {
  namespace: 'plot',
  type: 'plot',
  id: 'sales',
  axisGap: 8,
  data: { reference: 'sales' },
  scales: [
    { type: 'linear', name: 'xMonth' },
    { type: 'linear', name: 'yRevenue' },
  ],
  view: {
    defaultView: 'root',
    arrangements: [
      {
        kind: 'facet',
        id: 'region',
        coordinate: { type: 'cartesian2D', x: 'xMonth', y: 'yRevenue' },
        view: 'root',
        column: { field: 'region', order: ['north', 'south'] },
        policy: { scale: { y: 'shared' } },
      },
    ],
    gap: 24,
    policy: { axis: { x: 'outer', y: 'outer' }, grid: { x: 'local', y: 'local' } },
  },
  marks: [
    {
      contributeToDomain: true,
      type: 'point',
      encodings: { position: { x: { field: 'month' }, y: { field: 'revenue' } } },
    },
  ],
  guides: [
    { type: 'axis', dimension: 'x', placement: { kind: 'edge', edge: 'bottom' }, grid: true, title: 'Month' },
    { type: 'axis', dimension: 'y', placement: { kind: 'edge', edge: 'left' }, grid: true, title: 'Revenue' },
  ],
};

const overlaySpec = {
  namespace: 'plot',
  type: 'plot',
  id: 'weather',
  axisGap: 12,
  data: { reference: 'weather' },
  scales: [
    { type: 'linear', name: 'xDay' },
    { type: 'linear', name: 'yTemp' },
    { type: 'linear', name: 'yRain' },
  ],
  view: {
    defaultView: 'temp',
    views: [
      { id: 'temp', coordinate: { type: 'cartesian2D', x: 'xDay', y: 'yTemp' } },
      {
        id: 'rain',
        coordinate: { type: 'cartesian2D', x: 'xDay', y: 'yRain' },
      },
    ],
  },
  marks: [
    {
      contributeToDomain: true,
      type: 'path',
      encodings: { order: 'day', position: { x: { field: 'day' }, y: { field: 'temperature' } } },
    },
    {
      contributeToDomain: true,
      type: 'interval',
      viewId: 'rain',
      encodings: { position: { x: { field: 'day' }, y: { field: 'rainfall' } } },
    },
  ],
  guides: [
    {
      type: 'axis',
      dimension: 'y',
      viewId: 'temp',
      placement: { kind: 'edge', edge: 'left' },
      title: 'Temperature',
    },
    {
      type: 'axis',
      dimension: 'y',
      viewId: 'rain',
      placement: { kind: 'edge', edge: 'left' },
      title: 'Rainfall',
    },
  ],
};

const lanesSpec = {
  namespace: 'plot',
  type: 'plot',
  id: 'lanes',
  data: { reference: 'lanes' },
  scales: [
    { type: 'linear', name: 'xShared' },
    { type: 'linear', name: 'yLane' },
  ],
  view: {
    defaultView: 'events',
    arrangements: [
      {
        kind: 'track',
        id: 'tracks',
        coordinate: { type: 'cartesian2D', x: 'xShared', y: 'yLane' },
        sharedRoles: ['x'],
        tracks: [
          { id: 'events', view: 'events', band: { role: 'y', start: 0, end: 0.5 } },
          { id: 'volume', view: 'volume', band: { role: 'y', start: 0.5, end: 1 } },
        ],
      },
    ],
    gap: 20,
    policy: { grid: { x: 'all', y: 'all' } },
  },
  marks: [
    {
      contributeToDomain: true,
      type: 'point',
      viewId: 'events',
      encodings: { position: { x: { field: 'eventX' }, y: { field: 'eventY' } } },
    },
    {
      contributeToDomain: true,
      type: 'point',
      viewId: 'volume',
      encodings: { position: { x: { field: 'volumeX' }, y: { field: 'volumeY' } } },
    },
  ],
  guides: [{ type: 'axis', dimension: 'x', viewId: 'events', grid: true }],
};

const expandOf = (spec: IRPlot, datasets: Record<string, Array<Record<string, unknown>>>): IRScope =>
  lowerPlotCandidate(spec, datasets, {
    layout: { width: 480, height: 300 },
    textMeasurer: measureLabel,
    provenance: true,
  }).child as IRScope;

const isScope = (child: IRChild): child is IRScope => child.type === 'scope';

const isNode = (child: IRChild): child is IRNode => child.type === 'node';

const isPath = (child: IRChild): child is IRPath => child.type === 'path';

const allScopes = (child: IRChild): Array<IRScope> => {
  if (!isScope(child)) return [];
  return [child, ...child.children.flatMap(allScopes)];
};

const allNodes = (child: IRChild): Array<IRNode> => {
  if (isNode(child)) return [child];
  if (!isScope(child)) return [];
  return child.children.flatMap(allNodes);
};

const firstPathOf = (scope: IRScope): IRPath => scope.children.find(isPath) as IRPath;

const firstMoveX = (scope: IRScope): number => {
  const move = firstPathOf(scope).children.find(step => step.kind === 'move');
  return (move!.to as [number, number])[0];
};

const panelScopesOf = (scope: IRScope): Array<IRScope> =>
  allScopes(scope).filter(child => child.meta?.source === 'plot' && child.meta.layer === 'facetPanel');

const axisLayersOf = (scope: IRScope): Array<IRScope> =>
  allScopes(scope).filter(child => child.meta?.source === 'plot' && child.meta.layer === 'axis');

const gridLayersOf = (scope: IRScope): Array<IRScope> =>
  allScopes(scope).filter(child => child.meta?.source === 'plot' && child.meta.layer === 'grid');

const markLayersOf = (scope: IRScope): Array<IRScope> =>
  allScopes(scope).filter(child => child.meta?.source === 'plot' && child.meta.layer === 'mark');

const nodeYSpanOf = (scope: IRScope): number => {
  const ys = allNodes(scope).map(node => (node.position as [number, number])[1]);
  return Math.max(...ys) - Math.min(...ys);
};

describe('组合引导布局下沉', () => {
  it('小平面外共享轴仅保留外共享轴且可保留每个面板网格', () => {
    const outer = expandOf(parsePlotIR(facetSpec), { sales: salesRows });
    const panels = panelScopesOf(outer);
    const yAxes = axisLayersOf(outer).filter(axis => axis.meta?.dimension === 'y');

    expect(yAxes).toHaveLength(1);
    expect(panels.map(panel => gridLayersOf(panel).length)).toEqual([2, 2]);
  });

  it('外部共享 x 轴不收缩最后一行构面数据视口', () => {
    const rows = ['a', 'b', 'c'].flatMap(row => [
      { row, month: 0, revenue: 0 },
      { row, month: 1, revenue: 100 },
    ]);
    const spec = {
      ...facetSpec,
      view: {
        ...facetSpec.view,
        arrangements: [
          {
            kind: 'facet',
            id: 'rowFacet',
            coordinate: { type: 'cartesian2D', x: 'xMonth', y: 'yRevenue' },
            view: 'root',
            row: { field: 'row', order: ['a', 'b', 'c'] },
            policy: { scale: { x: 'shared', y: 'shared' }, axis: { x: 'outer', y: 'outer' }, grid: { y: 'local' } },
          },
        ],
        policy: undefined,
      },
      guides: [
        { type: 'axis', dimension: 'x', placement: { kind: 'edge', edge: 'bottom' }, title: 'Month' },
        { type: 'axis', dimension: 'y', placement: { kind: 'edge', edge: 'left' }, title: 'Revenue' },
      ],
    };

    const outer = expandOf(parsePlotIR(spec), { sales: rows });
    const panels = panelScopesOf(outer);
    const spans = panels.map(panel => nodeYSpanOf(markLayersOf(panel)[0]));
    const xAxes = axisLayersOf(outer).filter(axis => axis.meta?.dimension === 'x');

    expect(xAxes).toHaveLength(1);
    expect(spans).toHaveLength(3);
    expect(spans[1]).toBeCloseTo(spans[0], 6);
    expect(spans[2]).toBeCloseTo(spans[0], 6);
  });

  it('独立的缩放面将每个面板轴保持在外部共享策略下', () => {
    const spec = {
      ...facetSpec,
      view: {
        ...facetSpec.view,
        arrangements: [
          {
            kind: 'facet',
            id: 'region',
            coordinate: { type: 'cartesian2D', x: 'xMonth', y: 'yRevenue' },
            view: 'root',
            column: { field: 'region' },
            policy: { scale: { y: 'independent' } },
          },
        ],
      },
    };
    const outer = expandOf(parsePlotIR(spec), { sales: salesRows });
    const yAxes = axisLayersOf(outer).filter(axis => axis.meta?.dimension === 'y');

    expect(yAxes).toHaveLength(2);
  });

  it('面板间距改变平移量但不改变面板顺序', () => {
    const outer = expandOf(parsePlotIR(facetSpec), { sales: salesRows });
    const panels = panelScopesOf(outer);

    expect(panels.map(panel => String(panel.meta?.column))).toEqual(['north', 'south']);
    expect(panels[1].transforms).toEqual([{ kind: 'translate', x: 252, y: 0 }]);
  });

  it('叠加同侧轴间隙偏移轴', () => {
    const outer = expandOf(parsePlotIR(overlaySpec), { weather: weatherRows });
    const yAxes = axisLayersOf(outer).filter(axis => axis.meta?.dimension === 'y');

    expect(yAxes).toHaveLength(2);
    expect(firstMoveX(yAxes[0]) - firstMoveX(yAxes[1])).toBeCloseTo(12, 6);
  });

  it('坐标轴标题生成标签但不改变长标题布局', () => {
    const longTitle = 'Revenue '.repeat(20);
    const spec = {
      ...overlaySpec,
      guides: [
        {
          type: 'axis',
          dimension: 'y',
          viewId: 'temp',
          placement: { kind: 'edge', edge: 'left' },
          title: longTitle,
        },
      ],
    };
    const outer = expandOf(parsePlotIR(spec), { weather: weatherRows });
    const axis = axisLayersOf(outer)[0];

    expect(allNodes(axis).some(node => node.text === longTitle)).toBe(true);
  });

  it('省略的分面策略默认使用外部共享轴', () => {
    const spec = {
      ...facetSpec,
      view: {
        ...facetSpec.view,
        policy: undefined,
      },
    };
    const outer = expandOf(parsePlotIR(JSON.parse(JSON.stringify(spec))), { sales: salesRows });
    const yAxes = axisLayersOf(outer).filter(axis => axis.meta?.dimension === 'y');

    expect(yAxes).toHaveLength(1);
  });

  it('网格 false 覆盖共享角色默认值', () => {
    const spec = {
      ...facetSpec,
      guides: facetSpec.guides.map(guide => ({ ...guide, grid: false })),
    };
    const outer = expandOf(parsePlotIR(spec), { sales: salesRows });

    expect(gridLayersOf(outer)).toHaveLength(0);
  });

  it('主题默认网格在维度覆盖之前输入构面策略', () => {
    const spec = {
      ...facetSpec,
      guides: facetSpec.guides.map(guide => ({ ...guide, grid: undefined })),
      defaultPlot: {
        axis: { grid: false },
      },
      plotRules: [
        {
          select: { dimension: 'y' },
          axis: { grid: { stroke: '#ffffff', strokeWidth: 1, opacity: 0.15, includeDomain: true } },
        },
      ],
    };
    const outer = expandOf(parsePlotIR(spec), { sales: salesRows });
    const panels = panelScopesOf(outer);

    expect(panels.map(panel => gridLayersOf(panel).map(layer => layer.meta?.dimension))).toEqual([['y'], ['y']]);
    expect(panels.flatMap(gridLayersOf).every(layer => firstPathOf(layer).style?.stroke === '#ffffff')).toBe(true);
  });

  it('分面本地参考线使用面板本地 ID', () => {
    const spec = {
      ...facetSpec,
      view: {
        ...facetSpec.view,
        policy: { axis: { x: 'local', y: 'local' }, grid: { x: 'local', y: 'local' } },
      },
    };
    const outer = expandOf(parsePlotIR(spec), { sales: salesRows });
    const panels = panelScopesOf(outer);
    const ids = panels.flatMap(panel => [...gridLayersOf(panel), ...axisLayersOf(panel)].map(layer => layer.id));

    expect(ids).toEqual([
      'sales.view.region_panel___north.grid.x',
      'sales.view.region_panel___north.grid.y',
      'sales.view.region_panel___north.axis.x',
      'sales.view.region_panel___north.axis.y',
      'sales.view.region_panel___south.grid.x',
      'sales.view.region_panel___south.grid.y',
      'sales.view.region_panel___south.axis.x',
      'sales.view.region_panel___south.axis.y',
    ]);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('构面本地解析覆盖合成网格默认值', () => {
    const spec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      id: 'sales',
      data: { reference: 'sales' },
      scales: [
        { type: 'linear', name: 'xMonth' },
        { type: 'linear', name: 'yRevenue' },
      ],
      view: {
        defaultView: 'root',
        policy: { grid: { y: 'none' } },
        arrangements: [
          {
            kind: 'facet',
            id: 'region',
            coordinate: { type: 'cartesian2D', x: 'xMonth', y: 'yRevenue' },
            view: 'root',
            column: { field: 'region', order: ['north', 'south'] },
            policy: { grid: { y: 'all' } },
          },
        ],
      },
      marks: [
        {
          contributeToDomain: true,
          type: 'point',
          encodings: { position: { x: { field: 'month' }, y: { field: 'revenue' } } },
        },
      ],
      guides: [{ type: 'axis', dimension: 'y', grid: true }],
    });
    const outer = expandOf(spec, { sales: salesRows });
    const panels = panelScopesOf(outer);

    expect(panels.map(panel => gridLayersOf(panel).length)).toEqual([1, 1]);
  });

  it('小平面轴无抑制匹配轴角色', () => {
    const spec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      id: 'sales',
      data: { reference: 'sales' },
      scales: [
        { type: 'linear', name: 'xMonth' },
        { type: 'linear', name: 'yRevenue' },
      ],
      view: {
        defaultView: 'root',
        arrangements: [
          {
            kind: 'facet',
            id: 'region',
            coordinate: { type: 'cartesian2D', x: 'xMonth', y: 'yRevenue' },
            view: 'root',
            column: { field: 'region', order: ['north', 'south'] },
            policy: { axis: { y: 'none' } },
          },
        ],
      },
      marks: [
        {
          contributeToDomain: true,
          type: 'point',
          encodings: { position: { x: { field: 'month' }, y: { field: 'revenue' } } },
        },
      ],
      guides: [
        { type: 'axis', dimension: 'x' },
        { type: 'axis', dimension: 'y' },
      ],
    });
    const outer = expandOf(spec, { sales: salesRows });

    expect(axisLayersOf(outer).filter(axis => axis.meta?.dimension === 'y')).toHaveLength(0);
    expect(axisLayersOf(outer).filter(axis => axis.meta?.dimension === 'x').length).toBeGreaterThan(0);
  });

  it('选择网格的构面仅针对匹配的面板', () => {
    const spec = {
      ...facetSpec,
      view: {
        ...facetSpec.view,
        arrangements: [
          {
            kind: 'facet',
            id: 'regionChannel',
            coordinate: { type: 'cartesian2D', x: 'xMonth', y: 'yRevenue' },
            view: 'root',
            row: { field: 'channel', order: ['a', 'b'] },
            column: { field: 'region', order: ['north', 'south'] },
            policy: { scale: { y: 'shared' } },
          },
        ],
      },
      guides: [
        {
          type: 'axis',
          dimension: 'y',
          grid: {
            applyTo: AxisGridApplyTo.Selected,
            select: { facet: { arrangement: 'regionChannel', row: ['b'] } },
          },
        },
      ],
    };
    const outer = expandOf(parsePlotIR(spec), { sales: salesByChannelRows });
    const panels = panelScopesOf(outer);

    expect(panels.map(panel => [panel.meta?.row, gridLayersOf(panel).length])).toEqual([
      ['a', 0],
      ['a', 0],
      ['b', 1],
      ['b', 1],
    ]);
  });

  it.each(['view', 'arrangement'] as const)('轨道间距（%s 级）打开相邻轨道带之间的空间', level => {
    const buildSpec = (gap: number) =>
      level === 'view'
        ? {
            ...lanesSpec,
            view: { ...lanesSpec.view, gap },
          }
        : {
            ...lanesSpec,
            view: {
              ...lanesSpec.view,
              gap: undefined,
              policy: undefined,
              arrangements: [{ ...lanesSpec.view.arrangements[0], gap }],
            },
            guides: [],
          };
    const gapDistanceOf = (spec: unknown): number => {
      const layers = markLayersOf(expandOf(parsePlotIR(spec), { lanes: laneRows }));
      return (
        Math.min(...allNodes(layers[0]).map(node => (node.position as [number, number])[1])) -
        Math.max(...allNodes(layers[1]).map(node => (node.position as [number, number])[1]))
      );
    };

    expect(gapDistanceOf(buildSpec(18))).toBeGreaterThan(gapDistanceOf(buildSpec(0)));
  });

  it('单图根级 padding 生效并支持轴向简写与四边等价', () => {
    const singleSpec = (padding: IRPlot['padding']) =>
      parsePlotIR({
        namespace: 'plot',
        type: 'plot',
        id: 'single-padding',
        padding,
        data: { reference: 'weather' },
        scales: [
          { type: 'linear', name: 'xDay' },
          { type: 'linear', name: 'yTemp' },
        ],
        coordinate: { type: 'cartesian2D', x: 'xDay', y: 'yTemp' },
        marks: [
          {
            type: 'point',
            encodings: { position: { x: { field: 'day' }, y: { field: 'temperature' } } },
          },
        ],
        guides: [{ type: 'axis', dimension: 'y', placement: { kind: 'edge', edge: 'left' } }],
      });

    const tight = expandOf(singleSpec(0), { weather: weatherRows });
    const paddedNumber = expandOf(singleSpec(36), { weather: weatherRows });
    const paddedSides = expandOf(singleSpec({ top: 36, right: 36, bottom: 36, left: 36 }), { weather: weatherRows });

    expect(nodeYSpanOf(markLayersOf(paddedNumber)[0])).toBeLessThan(nodeYSpanOf(markLayersOf(tight)[0]));
    expect(paddedNumber).toEqual(paddedSides);
  });

  it.each([
    ['explicit policy', lanesSpec.view.policy],
    ['omitted policy', undefined],
  ])('轨道共享网格投影到所有共享轨道（%s）', (_label, policy) => {
    const outer = expandOf(parsePlotIR({ ...lanesSpec, view: { ...lanesSpec.view, policy } }), { lanes: laneRows });

    expect(gridLayersOf(outer).map(layer => layer.meta?.track)).toEqual(['events', 'volume']);
  });

  it('所选轨道网格仅命中指定轨道，且空命中选择器报错', () => {
    const selectedSpec = {
      ...lanesSpec,
      guides: [
        {
          type: 'axis',
          dimension: 'y',
          viewId: 'volume',
          grid: {
            applyTo: AxisGridApplyTo.Selected,
            select: { track: { arrangement: 'tracks', id: ['volume'] } },
          },
        },
      ],
    };
    const outer = expandOf(parsePlotIR(selectedSpec), { lanes: laneRows });

    expect(gridLayersOf(outer).map(layer => layer.meta?.track)).toEqual(['volume']);

    const missingSpec = {
      ...lanesSpec,
      guides: [
        {
          type: 'axis',
          dimension: 'x',
          viewId: 'events',
          grid: {
            applyTo: AxisGridApplyTo.Selected,
            select: { track: { arrangement: 'tracks', id: ['missing'] } },
          },
        },
      ],
    };

    expect(() => expandOf(parsePlotIR(missingSpec), { lanes: laneRows })).toThrow(/grid selector/i);
  });

  it('Plot.padding 支持数值与轴向简写并与显式四边等价', () => {
    const withAxisPadding = expandOf(
      parsePlotIR({
        ...lanesSpec,
        padding: { x: 40 },
      }),
      { lanes: laneRows },
    );
    const withSidePadding = expandOf(
      parsePlotIR({
        ...lanesSpec,
        padding: { left: 40, right: 40 },
      }),
      { lanes: laneRows },
    );
    const withNumberPadding = expandOf(
      parsePlotIR({
        ...lanesSpec,
        padding: 24,
      }),
      { lanes: laneRows },
    );
    const withUniformSidePadding = expandOf(
      parsePlotIR({
        ...lanesSpec,
        padding: { top: 24, right: 24, bottom: 24, left: 24 },
      }),
      { lanes: laneRows },
    );

    expect(withAxisPadding).toEqual(withSidePadding);
    expect(withNumberPadding).toEqual(withUniformSidePadding);
  });
});
