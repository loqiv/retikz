import type { IRChild, IRNode, IRPath, IRScope, IRNodeDefault, IRPathDefault } from '@retikz/core';
import { DEFAULT_CANONICAL_THEME } from '@retikz/core';
import { lowerPlotWithLineage } from '@retikz/plot';
import { LegendSchema } from '@retikz/standard/presentation';
import { describe, expect, it } from 'vitest';

import { resolveChartProviderRegistry } from '../../src/_chart/providers';
import { resolveChartContent } from '../../src/_chart/resolve';
import { connectedScatterChartDefinition } from '../../src/point/connected-scatter/recipe';
import { ConnectedScatterChartSchema } from '../../src/point/connected-scatter/schema';

const registries = resolveChartProviderRegistry([
  { family: 'point', recipe: connectedScatterChartDefinition, chartThemeDefinitions: [] },
]).registries;

const palette = ['#ff0000', '#00ff00', '#0000ff'] as const;

const rows = ['A', 'B', 'C', 'D'].flatMap(series => [
  { x: 0, y: 0, order: 0, series },
  { x: 1, y: 1, order: 1, series },
]);

const chartOf = (properties: Record<string, unknown> = {}, series = true, extras: Record<string, unknown> = {}) => {
  const source = ConnectedScatterChartSchema.parse({
    namespace: 'chart',
    type: 'point',
    data: { reference: 'rows' },
    recipe: {
      chartType: 'connected-scatter',
      encodings: {
        x: 'x',
        y: 'y',
        order: 'order',
        ...(series
          ? { series: { field: 'series', scale: { operation: { type: 'ordinal', name: 'series', range: palette } } } }
          : {}),
      },
      properties,
      ...extras,
    },
    plotExtension: { defaultPlot: { palette: { categorical: [...palette] } } },
  });

  expect(ConnectedScatterChartSchema.parse(JSON.parse(JSON.stringify(source)))).toEqual(source);

  return resolveChartContent(source, {
    theme: DEFAULT_CANONICAL_THEME,
    recipe: connectedScatterChartDefinition,
    chartThemeDefinitions: [],
    registries,
  }).plot;
};

const isScope = (child: IRChild): child is IRScope => child.type === 'scope';

const isNode = (child: IRChild): child is IRNode => child.type === 'node';

const isPath = (child: IRChild): child is IRPath => child.type === 'path';

const materialize = (children: Array<IRChild>, node: IRNodeDefault = {}, path: IRPathDefault = {}): Array<IRChild> =>
  children.map(child => {
    if (isScope(child))
      return {
        ...child,
        children: materialize(
          child.children,
          { ...node, ...child.defaults?.node, style: { ...node.style, ...child.defaults?.node?.style } },
          { ...path, ...child.defaults?.path, style: { ...path.style, ...child.defaults?.path?.style } },
        ),
      };

    if (isNode(child)) return { ...node, ...child, label: child.label, style: { ...node.style, ...child.style } };
    if (isPath(child)) return { ...path, ...child, label: child.label, style: { ...path.style, ...child.style } };

    return child;
  });

const descendants = (children: Array<IRChild>): Array<IRChild> =>
  children.flatMap(child => (isScope(child) ? [child, ...descendants(child.children)] : [child]));

const render = (properties: Record<string, unknown> = {}, series = true, extras: Record<string, unknown> = {}) => {
  const plot = chartOf(properties, series, extras);
  const all = descendants(
    materialize(
      lowerPlotWithLineage(plot, { rows }, { layout: { width: 480, height: 320 }, environment: {} }).children,
    ),
  );
  const legend = all.filter(isScope).filter(child => child.id?.includes('legend') === true);
  const symbols = legend.flatMap(scope => {
    const { content } = LegendSchema.parse(scope.children[0]);
    return content.kind === 'items' ? descendants(content.items.map(item => item.sample)).filter(isNode) : [];
  });
  const points = all.filter(isNode).filter(child => child.shape === 'circle' && !symbols.includes(child));
  const paths = all
    .filter(isPath)
    .filter(
      child =>
        child.style?.stroke !== undefined && (palette as ReadonlyArray<string>).includes(String(child.style.stroke)),
    );

  return { plot, points, paths, symbols };
};
describe('连接的分散调色板分配', () => {
  it('在奇怪的调色板上循环相邻点/路径颜色并匹配复合图例', () => {
    const result = render({ colorMode: 'mark' });

    expect(result.points.map(point => point.style?.fill).sort()).toEqual(
      [palette[0], palette[0], palette[2], palette[2], palette[1], palette[1], palette[0], palette[0]].sort(),
    );
    expect(result.paths.map(path => path.style?.stroke)).toEqual([palette[1], palette[0], palette[2], palette[1]]);
    expect(result.symbols.map(symbol => symbol.style?.fill)).toEqual([
      palette[1],
      palette[0],
      palette[0],
      palette[2],
      palette[2],
      palette[1],
      palette[1],
      palette[0],
    ]);
  });

  it('保留系列默认和显式系列等效性', () => {
    expect(chartOf()).toEqual(chartOf({ colorMode: 'series' }));

    const result = render();

    expect(result.points.map(point => point.style?.fill).sort()).toEqual(
      palette
        .concat(palette[0])
        .flatMap(color => [color, color])
        .sort(),
    );
    expect(result.paths.map(path => path.style?.stroke)).toEqual(palette.concat(palette[0]));
  });

  it.each([
    { point: { color: '#112233' }, path: { stroke: '#445566' } },
    { point: { color: '#ffffff', fill: '#112233' }, path: { stroke: '#445566' } },
  ])('保留标记和图例中的明确绘制：%j', properties => {
    const result = render({ colorMode: 'mark', ...properties });

    expect(result.points).toHaveLength(8);
    expect(result.points.every(point => point.style?.fill === '#112233')).toBe(true);
    expect(result.symbols.map(symbol => symbol.style?.fill)).toEqual(
      Array.from({ length: 4 }, () => ['#445566', '#112233']).flat(),
    );
  });

  it('使用无系列的前两种颜色，支持显式覆盖与编写标记，并向隐藏图例致敬', () => {
    const result = render({ colorMode: 'mark' }, false);

    expect(result.points.every(point => point.style?.fill === palette[0])).toBe(true);
    expect(result.paths.map(path => path.style?.stroke)).toEqual([palette[1]]);
    expect(result.symbols).toEqual([]);
    expect(render({ colorMode: 'mark' }, true, { guides: { legend: false } }).symbols).toEqual([]);

    const explicitPlot = chartOf({ colorMode: 'mark', point: { fill: '#112233' }, path: { stroke: '#445566' } }, false);
    expect(explicitPlot.marks[0]?.properties?.stroke).toBe('#445566');
    expect(explicitPlot.marks[1]?.properties?.fill).toBe('#112233');

    const authoredPlot = chartOf({ colorMode: 'mark' }, false, {
      marks: [{ kind: 'connected-scatter', override: true, properties: { point: { fill: '#112233' } } }],
    });
    expect(authoredPlot.marks[0]?.properties?.stroke).toBe(palette[1]);
    expect(authoredPlot.marks[1]?.properties?.fill).toBe('#112233');
  });

  it.each([true, false])('继承编写标记中的颜色模式，覆盖 = %s', override => {
    const result = render({ colorMode: 'mark' }, true, {
      marks: [{ kind: 'connected-scatter', override, properties: { point: { fill: '#112233' } } }],
    });

    expect(result.plot.marks).toHaveLength(override ? 2 : 4);
    expect(result.symbols.some(symbol => symbol.style?.fill === '#112233')).toBe(true);
  });
});

it('保持系列刻面中可用的标记颜色', () => {
  const result = render({ colorMode: 'mark' }, true, {
    encodings: { x: 'x', y: 'y', order: 'order', series: 'series', row: 'series' },
  });

  expect(result.points).toHaveLength(rows.length);
  expect(result.points.map(point => point.style?.fill)).toContain(palette[0]);
  expect(result.paths.length).toBeGreaterThan(0);
});

it.each([true, false])('series=%s 时 muted 保留点外观并降低路径不透明度', series => {
  const baseline = render({ point: { opacity: 0.8 } }, series);
  const muted = render({ colorMode: 'muted', point: { opacity: 0.8 } }, series);

  expect(muted.points).toEqual(baseline.points);
  expect(muted.paths.length).toBeGreaterThan(0);
  expect(muted.paths.map(path => path.style?.stroke)).toEqual(baseline.paths.map(path => path.style?.stroke));
  expect(
    muted.paths.every(
      path => (typeof path.style?.opacity === 'object' ? path.style.opacity.stroke : undefined) === 0.6,
    ),
  ).toBe(true);
});
it.each([0, 0.35, 1])('显式路径不透明度 %s 优先于 muted 默认值', strokeOpacity => {
  const result = render({ colorMode: 'muted', path: { opacity: { stroke: strokeOpacity } } });

  expect(result.paths).toHaveLength(4);
  expect(
    result.paths.every(
      path => (typeof path.style?.opacity === 'object' ? path.style.opacity.stroke : undefined) === strokeOpacity,
    ),
  ).toBe(true);
});
it('显式标记继承 muted 不透明度且可覆盖', () => {
  const inherited = render({ colorMode: 'muted' }, true, { marks: [{ kind: 'connected-scatter', override: true }] });

  expect(
    inherited.paths.every(
      path => (typeof path.style?.opacity === 'object' ? path.style.opacity.stroke : undefined) === 0.6,
    ),
  ).toBe(true);

  const explicit = render({ colorMode: 'muted' }, true, {
    marks: [{ kind: 'connected-scatter', override: true, properties: { path: { opacity: { stroke: 0.9 } } } }],
  });

  expect(
    explicit.paths.every(
      path => (typeof path.style?.opacity === 'object' ? path.style.opacity.stroke : undefined) === 0.9,
    ),
  ).toBe(true);
});

it('colorMode=mark 遇到外部同名比例尺时自动分配无冲突 scale 标识并保持图例一致', () => {
  const source = ConnectedScatterChartSchema.parse({
    namespace: 'chart',
    type: 'point',
    data: { reference: 'rows' },
    recipe: {
      chartType: 'connected-scatter',
      encodings: {
        x: 'x',
        y: 'y',
        order: 'order',
        series: { field: 'series', scale: { operation: { type: 'ordinal', name: 'series', range: palette } } },
      },
      properties: { colorMode: 'mark' },
    },
    plotExtension: {
      scales: [
        { type: 'linear', name: 'series.point' },
        { type: 'linear', name: 'series.path' },
      ],
    },
  });
  const plot = resolveChartContent(source, {
    theme: DEFAULT_CANONICAL_THEME,
    recipe: connectedScatterChartDefinition,
    chartThemeDefinitions: [],
    registries,
  }).plot;

  expect(plot.scales.map(scale => scale.name)).toEqual(
    expect.arrayContaining(['series.point', 'series.path', 'series.point:1', 'series.path:1']),
  );
  expect(plot.marks[0]).toMatchObject({
    type: 'path',
    encodings: { stroke: { field: 'series', scale: 'series.path:1' } },
  });
  expect(plot.marks[1]).toMatchObject({
    type: 'point',
    encodings: { color: { field: 'series', scale: 'series.point:1' } },
  });
});

it('colorMode=mark 遇到非 ordinal 序列比例尺时返回带精确路径的结构化错误', () => {
  const source = ConnectedScatterChartSchema.parse({
    namespace: 'chart',
    type: 'point',
    data: { reference: 'rows' },
    recipe: {
      chartType: 'connected-scatter',
      encodings: {
        x: 'x',
        y: 'y',
        order: 'order',
        series: 'series',
      },
      properties: { colorMode: 'mark' },
    },
    plotExtension: {
      scales: [{ type: 'linear', name: '__chart.connected-scatter.scale.series' }],
    },
  });

  expect(() =>
    resolveChartContent(source, {
      theme: DEFAULT_CANONICAL_THEME,
      recipe: connectedScatterChartDefinition,
      chartThemeDefinitions: [],
      registries,
    }),
  ).toThrowError(
    expect.objectContaining({
      details: expect.objectContaining({ path: ['recipe', 'encodings', 'series', 'scale'] }),
    }),
  );
});
