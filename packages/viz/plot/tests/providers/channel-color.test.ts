import type { IRPath, IRScope } from '@retikz/core';
import { getDefaultCoreThemeTokens, ThemeMode } from '@retikz/core';
import { describe, expect, it } from 'vitest';

import type { PlotLowerOptions } from '../../src/pipeline';
import { lowerPlotCandidate } from '../../src/pipeline/lower';
import type { IRPlot } from '../../src/schemas';
import { PlotSchema } from '../../src/schemas';
import { measureLabel } from '../helpers/text-measurement';

const cartOpts: PlotLowerOptions = { layout: { width: 480, height: 300 } };

const sharedCategorical = getDefaultCoreThemeTokens(ThemeMode.Light).palette.categorical;

const expandOf = (spec: IRPlot, datasets: Record<string, Array<Record<string, unknown>>>): IRScope =>
  lowerPlotCandidate(spec, datasets, { ...cartOpts, textMeasurer: measureLabel }).child as IRScope;

const firstLayer = (spec: IRPlot, datasets: Record<string, Array<Record<string, unknown>>>): IRScope =>
  expandOf(spec, datasets).children[0] as IRScope;

const collectPaths = (layer: IRScope): Array<IRPath> => {
  const out: Array<IRPath> = [];

  const walk = (children: ReadonlyArray<unknown>): void => {
    for (const child of children) {
      const node = child as { type?: string; children?: ReadonlyArray<unknown> };
      if (node.type === 'path') out.push(child as IRPath);
      else if (node.type === 'scope' && node.children) walk(node.children);
    }
  };

  walk(layer.children);

  return out;
};

const specOf = (mark: Record<string, unknown>): IRPlot =>
  PlotSchema.parse({
    namespace: 'plot',
    type: 'plot',
    data: { reference: 'd' },
    scales: [
      { type: 'linear', name: 'x' },
      { type: 'linear', name: 'y' },
      { type: 'ordinal', name: 'col' },
    ],
    coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
    marks: [mark],
  });

const SERIES_DATA = [
  { t: 0, v: 1, city: 'X' },
  { t: 1, v: 3, city: 'X' },
  { t: 0, v: 2, city: 'Y' },
  { t: 1, v: 4, city: 'Y' },
];

describe('color × series 分组与着色', () => {
  it('单行分类颜色隐式分割与显式 series 等价并按系列着不同颜色', () => {
    const implicit = specOf({
      type: 'path',
      encodings: {
        order: 't',
        color: { field: 'city', scale: 'col' },
        position: { x: { field: 't' }, y: { field: 'v' } },
      },
    });
    const explicit = specOf({
      type: 'path',
      encodings: {
        series: 'city',
        order: 't',
        color: { field: 'city', scale: 'col' },
        position: { x: { field: 't' }, y: { field: 'v' } },
      },
    });
    const implicitLayer = firstLayer(implicit, { d: SERIES_DATA });
    const explicitLayer = firstLayer(explicit, { d: SERIES_DATA });
    const paths = collectPaths(implicitLayer);

    expect(implicitLayer).toEqual(explicitLayer);
    expect(paths).toHaveLength(2);
    expect(paths[0].style?.stroke).not.toEqual(paths[1].style?.stroke);
  });

  it('单个闭合路径分类颜色隐式分割', () => {
    const spec = specOf({
      type: 'path',
      encodings: {
        order: 't',
        color: { field: 'city', scale: 'col' },
        position: { x: { field: 't' }, y: { field: 'v' } },
      },
      properties: { closure: { kind: 'baseline' } },
    });

    expect(collectPaths(firstLayer(spec, { d: SERIES_DATA }))).toHaveLength(2);
  });

  it('同一系列内颜色不一致时明确报错', () => {
    const spec = specOf({
      type: 'path',
      encodings: {
        series: 'city',
        order: 't',
        color: { field: 'shade', scale: 'col' },
        position: { x: { field: 't' }, y: { field: 'v' } },
      },
    });
    const data = [
      { t: 0, v: 1, city: 'X', shade: 'a' },
      { t: 1, v: 3, city: 'X', shade: 'b' },
    ];

    expect(() => expandOf(spec, { d: data })).toThrow(/not constant within series/);
  });
});

describe('绘图主题默认调色板与颜色通道兼容性', () => {
  it('没有颜色的标记默认统一使用共享分类调色板首色', () => {
    const spec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      scales: [
        { type: 'band', name: 'x' },
        { type: 'linear', name: 'y' },
      ],
      coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
      marks: [
        { type: 'path', encodings: { order: 'x', position: { x: { field: 'x' }, y: { field: 'y' } } } },
        { type: 'interval', encodings: { position: { x: { field: 'x' }, y: { field: 'y' } } } },
      ],
    });
    const root = expandOf(spec, {
      d: [
        { x: 'A', y: 1 },
        { x: 'B', y: 2 },
      ],
    });
    const [lineLayer, barLayerNode] = root.children as Array<IRScope>;

    expect(lineLayer.defaults?.path?.style?.stroke).toBe(sharedCategorical[0]);
    expect(barLayerNode.defaults?.node?.style?.fill).toBe(sharedCategorical[0]);
  });

  it('无颜色标记统一使用自定义绘图调色板首色', () => {
    const spec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      defaultPlot: { palette: { categorical: ['#2563eb', '#f97316', 'currentColor'] } },
      scales: [
        { type: 'band', name: 'x' },
        { type: 'linear', name: 'y' },
      ],
      coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
      marks: [
        { type: 'path', encodings: { order: 'x', position: { x: { field: 'x' }, y: { field: 'y' } } } },
        { type: 'interval', encodings: { position: { x: { field: 'x' }, y: { field: 'y' } } } },
        { type: 'point', encodings: { position: { x: { field: 'x' }, y: { field: 'y' } } } },
        {
          type: 'link',
          encodings: {
            from: { x: { field: 'x' }, y: { value: 0 } },
            to: { x: { field: 'x' }, y: { field: 'y' } },
          },
        },
      ],
    });
    const root = expandOf(spec, {
      d: [
        { x: 'A', y: 1 },
        { x: 'B', y: 2 },
      ],
    });
    const [lineLayer, barLayerNode, pointLayer, linkLayer] = root.children as Array<IRScope>;

    expect(lineLayer.defaults?.path?.style?.stroke).toBe('#2563eb');
    expect(barLayerNode.defaults?.node?.style?.fill).toBe('#2563eb');
    expect(pointLayer.defaults?.node?.style?.fill).toBe('#2563eb');
    expect(linkLayer.children.length).toBe(2);
    expect(linkLayer.children.every(child => (child as IRPath).style?.stroke === '#2563eb')).toBe(true);
  });

  it('分类颜色使用绘图调色板作为序数范围并同步下沉节点 color 与 fill', () => {
    const spec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      defaultPlot: { palette: { categorical: ['#2563eb', '#f97316'] } },
      scales: [
        { type: 'linear', name: 'x' },
        { type: 'linear', name: 'y' },
        { type: 'ordinal', name: 'col' },
      ],
      coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
      marks: [
        {
          type: 'point',
          encodings: { color: { field: 'city', scale: 'col' }, position: { x: { field: 'x' }, y: { field: 'y' } } },
        },
      ],
    });
    const layer = firstLayer(spec, {
      d: [
        { x: 0, y: 1, city: 'A' },
        { x: 1, y: 2, city: 'B' },
        { x: 2, y: 3, city: 'C' },
      ],
    });
    const colorScopes = layer.children as Array<IRScope>;

    expect(colorScopes.map(scope => scope.defaults?.node?.style?.fill)).toEqual(['#2563eb', '#f97316']);
    expect(colorScopes.map(scope => scope.defaults?.node?.style?.color)).toEqual(['#2563eb', '#f97316']);
    expect(colorScopes.map(scope => scope.children.length)).toEqual([2, 1]);
  });

  it.each([
    [
      'continuous',
      'v',
      [
        { x: 0, y: 0, v: 1.5 },
        { x: 1, y: 1, v: 2.5 },
      ],
    ],
    [
      'temporal',
      'date',
      [
        { x: 0, y: 0, date: '2024-01-01' },
        { x: 1, y: 1, date: '2024-02-01' },
      ],
    ],
  ])('未绑定显式比例尺的 %s 颜色字段明确报错', (_kind, field, rows) => {
    const spec = specOf({
      type: 'point',
      encodings: { color: field, position: { x: { field: 'x' }, y: { field: 'y' } } },
    });

    expect(() => expandOf(spec, { d: rows })).toThrow(/continuous\/temporal color/);
  });
});
