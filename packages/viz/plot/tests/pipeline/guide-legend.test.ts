import type { IRChild, IRNode, IRScope } from '@retikz/core';
import { ChildSchema } from '@retikz/core';
import { defineScale } from '@retikz/data';
import { TrackLayoutArtifactSchema } from '@retikz/layout';
import { DEFAULT_EPSILON } from '@retikz/math';
import { LegendSchema } from '@retikz/standard/presentation';
import { describe, expect, it } from 'vitest';
import { strictObject, string } from 'zod';

import { createPlotCompositeDefinitions, defineChannel, LegendForm, RetikzPlotErrorCode } from '../../src';
import type { PlotLowerOptions } from '../../src/pipeline';
import { lowerPlotCandidate } from '../../src/pipeline/lower';
import type { IRPlot } from '../../src/schemas';
import { PlotSchema } from '../../src/schemas';
import { compileTestResultWithArtifacts } from '../helpers/compilation';
import { labelsOf, swatchNodesOf } from '../helpers/legend';
import { frameByScopeOf } from '../helpers/plan';
import { measureLabel } from '../helpers/text-measurement';

type Datasets = Record<string, Array<Record<string, unknown>>>;

const opts: PlotLowerOptions = { layout: { width: 480, height: 300 } };

const expandOf = (spec: IRPlot, datasets: Datasets, options: PlotLowerOptions = opts): IRScope =>
  lowerPlotCandidate(spec, datasets, { ...options, textMeasurer: measureLabel }).child as IRScope;

const isScope = (child: IRChild): child is IRScope => child.type === 'scope';

const isNode = (child: IRChild): child is IRNode => child.type === 'node';

const allScopes = (root: IRScope): Array<IRScope> => {
  const out: Array<IRScope> = [];

  const walk = (scope: IRScope): void => {
    for (const child of scope.children) {
      if (isScope(child)) {
        out.push(child);
        walk(child);
      }
    }
  };

  walk(root);

  return out;
};

const legendScopes = (outer: IRScope): Array<IRScope> =>
  allScopes(outer).filter(scope => typeof scope.id === 'string' && scope.id.startsWith('legend'));

const collectNumbers = (value: unknown, out: Array<number>): void => {
  if (typeof value === 'number') {
    out.push(value);
    return;
  }

  if (Array.isArray(value)) {
    for (const item of value) collectNumbers(item, out);
    return;
  }

  if (value && typeof value === 'object') {
    for (const v of Object.values(value)) collectNumbers(v, out);
  }
};

const hasNonJsonValue = (value: unknown): boolean => {
  if (typeof value === 'function' || typeof value === 'symbol' || typeof value === 'bigint') return true;
  if (typeof value === 'number') return !Number.isFinite(value);
  if (Array.isArray(value)) return value.some(hasNonJsonValue);
  if (value && typeof value === 'object') return Object.values(value).some(hasNonJsonValue);

  return false;
};

const sizeSymbolNodesOf = (scope: IRScope): Array<IRNode> =>
  swatchNodesOf(scope).filter(node => node.shape === 'circle');

const legendArtifactsOf = (spec: IRPlot, datasets: Datasets) => {
  const result = compileTestResultWithArtifacts(
    { version: 1, type: 'scene', children: [spec] },
    { composites: createPlotCompositeDefinitions(datasets, opts) },
  );
  return result.artifacts;
};

const nodeMinimumSide = (node: IRNode): number => {
  const size = node.layout?.minimumSize;
  if (typeof size === 'number') return size;
  return Math.max(size?.width ?? 0, size?.height ?? 0, size?.default ?? 0);
};

const findLegendLayer = (outer: IRScope): IRScope | undefined =>
  allScopes(outer).find(scope => scope.meta?.source === 'plot' && scope.meta.layer === 'legend');

const findMarkLayer = (outer: IRScope): IRScope | undefined =>
  allScopes(outer).find(
    scope => scope.defaults?.node?.shape !== undefined || scope.defaults?.path?.style?.strokeWidth !== undefined,
  );

const axisLayersOf = (outer: IRScope): Array<IRScope> =>
  allScopes(outer).filter(scope => {
    const nodeDefault = scope.defaults?.node;
    return nodeDefault?.style?.stroke === 'none' && nodeDefault.shape === undefined;
  });

const ORDINAL_ROWS = [
  { lon: 0, lat: 0, kind: 'A' },
  { lon: 1, lat: 1, kind: 'B' },
  { lon: 2, lat: 0, kind: 'C' },
  { lon: 3, lat: 2, kind: 'A' },
];

const SINGLE_CATEGORY_ROWS = [
  { lon: 0, lat: 0, kind: 'A' },
  { lon: 1, lat: 1, kind: 'A' },
];

const CONTINUOUS_ROWS = [
  { lon: 0, lat: 0, temperature: 5, population: 100 },
  { lon: 1, lat: 1, temperature: 18, population: 4000 },
  { lon: 2, lat: 0, temperature: 30, population: 250 },
];

const QUANTILE_ROWS = [
  { lon: 0, lat: 0, density: 1 },
  { lon: 1, lat: 1, density: 4 },
  { lon: 2, lat: 0, density: 9 },
  { lon: 3, lat: 2, density: 16 },
];

const ordinalColorLegendSpec = (legend: Record<string, unknown> = {}): IRPlot =>
  PlotSchema.parse({
    namespace: 'plot',
    type: 'plot',
    data: { reference: 'd' },
    scales: [
      { type: 'linear', name: 'x' },
      { type: 'linear', name: 'y' },
      { type: 'ordinal', name: 'kindColor' },
    ],
    coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
    marks: [
      {
        type: 'point',
        encodings: {
          color: { field: 'kind', scale: 'kindColor' },
          position: { x: { field: 'lon' }, y: { field: 'lat' } },
        },
      },
    ],
    guides: [{ type: 'legend', channel: 'color', scale: 'kindColor', ...legend }],
  });

const sequentialColorLegendSpec = (): IRPlot =>
  PlotSchema.parse({
    namespace: 'plot',
    type: 'plot',
    data: {
      reference: 'd',
      model: [
        { name: 'lon', type: 'continuous' },
        { name: 'lat', type: 'continuous' },
        { name: 'temperature', type: 'continuous' },
      ],
    },
    scales: [
      { type: 'linear', name: 'x' },
      { type: 'linear', name: 'y' },
      { type: 'sequential', name: 'tempColor' },
    ],
    coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
    marks: [
      {
        type: 'point',
        encodings: {
          color: { field: 'temperature', scale: 'tempColor' },
          position: { x: { field: 'lon' }, y: { field: 'lat' } },
        },
      },
    ],
    guides: [{ type: 'legend', channel: 'color', scale: 'tempColor', ticks: { count: 4 } }],
  });

const sizeLegendSpec = (legend: Record<string, unknown> = {}, markProperties: Record<string, unknown> = {}): IRPlot =>
  PlotSchema.parse({
    namespace: 'plot',
    type: 'plot',
    data: { reference: 'd' },
    scales: [
      { type: 'linear', name: 'x' },
      { type: 'linear', name: 'y' },
    ],
    coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
    marks: [
      {
        type: 'point',
        properties: markProperties,
        encodings: { size: 'population', position: { x: { field: 'lon' }, y: { field: 'lat' } } },
      },
    ],
    guides: [{ type: 'legend', channel: 'size', ...legend }],
  });

const multiSizeLegendSpec = ({
  firstScale = 'sharedSize',
  secondScale = 'sharedSize',
  secondField = 'population',
  guideScale,
}: {
  firstScale?: string;
  secondScale?: string;
  secondField?: string;
  guideScale?: string;
} = {}): IRPlot => {
  const sizeScaleNames = [...new Set([firstScale, secondScale])];
  return PlotSchema.parse({
    namespace: 'plot',
    type: 'plot',
    data: { reference: 'd' },
    scales: [
      { type: 'linear', name: 'x' },
      { type: 'linear', name: 'y' },
      ...sizeScaleNames.map(name => ({ type: 'sqrt' as const, name })),
    ],
    coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
    marks: [
      {
        type: 'point',
        encodings: {
          size: { field: 'population', scale: firstScale },
          position: { x: { field: 'lon' }, y: { field: 'lat' } },
        },
      },
      {
        type: 'point',
        encodings: {
          size: { field: secondField, scale: secondScale },
          position: { x: { field: 'lon' }, y: { field: 'lat' } },
        },
      },
    ],
    guides: [{ type: 'legend', channel: 'size', ...(guideScale === undefined ? {} : { scale: guideScale }) }],
  });
};

const MULTI_SIZE_ROWS = CONTINUOUS_ROWS.map(row => ({ ...row, secondaryPopulation: row.population }));

const shapeLegendSpec = (legend: Record<string, unknown> = {}): IRPlot =>
  PlotSchema.parse({
    namespace: 'plot',
    type: 'plot',
    data: { reference: 'd' },
    scales: [
      { type: 'linear', name: 'x' },
      { type: 'linear', name: 'y' },
    ],
    coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
    marks: [{ type: 'point', encodings: { shape: 'kind', position: { x: { field: 'lon' }, y: { field: 'lat' } } } }],
    guides: [{ type: 'legend', channel: 'shape', ...legend }],
  });

const quantileColorLegendSpec = (): IRPlot =>
  PlotSchema.parse({
    namespace: 'plot',
    type: 'plot',
    data: {
      reference: 'd',
      model: [
        { name: 'lon', type: 'continuous' },
        { name: 'lat', type: 'continuous' },
        { name: 'density', type: 'continuous' },
      ],
    },
    scales: [
      { type: 'linear', name: 'x' },
      { type: 'linear', name: 'y' },
      { type: 'quantile', name: 'densColor' },
    ],
    coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
    marks: [
      {
        type: 'point',
        encodings: {
          color: { field: 'density', scale: 'densColor' },
          position: { x: { field: 'lon' }, y: { field: 'lat' } },
        },
      },
    ],
    guides: [{ type: 'legend', channel: 'color', scale: 'densColor' }],
  });

const SECTOR_SHARE = [
  { label: 'A', value: 3 },
  { label: 'B', value: 5 },
  { label: 'C', value: 2 },
];

const sectorColorLegendSpec = (): IRPlot =>
  PlotSchema.parse({
    namespace: 'plot',
    type: 'plot',
    data: { reference: 'd' },
    transform: [{ operation: { kind: 'stack', params: { y: 'value' } } }],
    coordinate: { type: 'polar2D', x: 'a', y: 'r' },
    scales: [
      { type: 'linear', name: 'a' },
      { type: 'linear', name: 'r' },
      { type: 'ordinal', name: 'sliceColor' },
    ],
    marks: [
      {
        type: 'interval',
        encodings: {
          bounds: {
            x: { from: { field: 'y0' }, to: { field: 'y1' } },
            y: { from: { fraction: 'start' }, to: { fraction: 'end' } },
          },
          color: { field: 'label', scale: 'sliceColor' },
        },
      },
    ],
    guides: [{ type: 'legend', channel: 'color', scale: 'sliceColor' }],
  });

describe('图例下沉核心形态（颜色、形状、尺寸）', () => {
  it('扇区颜色图例为每个切片提供一个色块', () => {
    const outer = expandOf(sectorColorLegendSpec(), { d: SECTOR_SHARE });
    const legend = findLegendLayer(outer);

    expect(legend).toBeDefined();
    expect(swatchNodesOf(legend as IRScope).length).toBe(3);
    expect(labelsOf(legend as IRScope).length).toBe(3);
  });

  it('形状图例样本使用无描边编码字形，并保留绘图默认值中的结构化形状参考与 symbolSize', () => {
    const defaultLegend = findLegendLayer(expandOf(shapeLegendSpec(), { d: ORDINAL_ROWS })) as IRScope;
    const defaultGlyphs = swatchNodesOf(defaultLegend);

    expect(defaultGlyphs).toHaveLength(3);
    expect(defaultGlyphs.some(node => node.shape !== 'rectangle')).toBe(true);
    expect(defaultGlyphs.every(node => node.style?.stroke === 'none' && node.style.strokeWidth === 0)).toBe(true);

    const pentagon = { type: 'polygon', params: { sides: 5, rotate: -90 } } as const;
    const structuredSpec = PlotSchema.parse({
      ...shapeLegendSpec(),
      defaultPlot: { palette: { shape: [pentagon, 'cross', 'circle'] } },
    });
    expect(
      swatchNodesOf(findLegendLayer(expandOf(structuredSpec, { d: ORDINAL_ROWS }))!).map(node => node.shape),
    ).toEqual([pentagon, 'cross', 'circle']);

    const sizedGlyphs = swatchNodesOf(
      findLegendLayer(expandOf(shapeLegendSpec({ style: { symbolSize: 18 } }), { d: ORDINAL_ROWS }))!,
    ).filter(node => node.shape !== 'rectangle');
    expect(sizedGlyphs.length).toBeGreaterThan(0);
    expect(sizedGlyphs.every(node => nodeMinimumSide(node) === 18)).toBe(true);
  });

  it.each([undefined, '#f97316'] as const)('形状图例字形与标记填充颜色 %s 保持一致', fill => {
    const spec = shapeLegendSpec();
    const outer = expandOf(
      {
        ...spec,
        marks: spec.marks.map(mark =>
          fill !== undefined && mark.type === 'point' ? { ...mark, properties: { ...mark.properties, fill } } : mark,
        ),
      },
      { d: ORDINAL_ROWS },
    );
    const legend = findLegendLayer(outer);
    const mark = findMarkLayer(outer);

    expect(legend).toBeDefined();
    expect(mark).toBeDefined();

    const glyphs = swatchNodesOf(legend as IRScope);
    const markFill = mark?.defaults?.node?.style?.fill;

    expect(markFill).toBeDefined();
    expect(glyphs.every(node => node.style?.fill === markFill)).toBe(true);
  });

  it('序数颜色图例按类别生成色块与无描边填充标签', () => {
    const outer = expandOf(ordinalColorLegendSpec({ title: 'Kind' }), { d: ORDINAL_ROWS });
    const legend = findLegendLayer(outer) as IRScope;
    const labels = labelsOf(legend);

    expect(legend).toBeDefined();
    expect(swatchNodesOf(legend).length).toBeGreaterThanOrEqual(3);
    expect(labels.map(node => node.text).sort()).toEqual(['A', 'B', 'C', 'Kind']);
    expect(labels.every(node => node.style?.stroke === 'none')).toBe(true);
    expect(labels.every(node => node.style?.fill === 'none')).toBe(true);
    expect(labels.every(node => node.layout?.padding === 0)).toBe(true);
  });

  it('顺序颜色图例生成连续斜坡与无描边填充刻度标签', () => {
    const outer = expandOf(sequentialColorLegendSpec(), { d: CONTINUOUS_ROWS });
    const legend = findLegendLayer(outer) as IRScope;
    const labels = labelsOf(legend);

    expect(legend).toBeDefined();
    expect(labels.length).toBeGreaterThan(1);
    expect(labels.every(node => typeof node.text === 'string')).toBe(true);
    expect(labels.every(node => node.style?.stroke === 'none')).toBe(true);
    expect(labels.every(node => node.style?.fill === 'none')).toBe(true);
    expect(labels.every(node => node.layout?.padding === 0)).toBe(true);
  });

  it('尺寸图例生成默认适配符号，并支持标记颜色、symbolSize、preserve 与主题本地覆盖', () => {
    const defaultOuter = expandOf(sizeLegendSpec(), { d: CONTINUOUS_ROWS });
    const defaultLegend = findLegendLayer(defaultOuter) as IRScope;
    const swatches = swatchNodesOf(defaultLegend);
    const symbols = sizeSymbolNodesOf(defaultLegend);

    expect(labelsOf(defaultLegend).length).toBeGreaterThanOrEqual(2);
    expect(symbols.length).toBeGreaterThanOrEqual(2);
    expect(swatches.every(node => node.shape === 'circle')).toBe(true);
    expect(Math.max(...symbols.map(nodeMinimumSide))).toBeLessThanOrEqual(14 + DEFAULT_EPSILON);
    expect(symbols.every(node => node.style?.stroke === 'none' && node.style.strokeWidth === 0)).toBe(true);

    const coloredSymbols = sizeSymbolNodesOf(
      findLegendLayer(expandOf(sizeLegendSpec({}, { color: '#d946ef' }), { d: CONTINUOUS_ROWS }))!,
    );
    expect(coloredSymbols.length).toBeGreaterThanOrEqual(2);
    expect(coloredSymbols.every(node => node.style?.fill === '#d946ef')).toBe(true);

    const sizedSymbols = sizeSymbolNodesOf(
      findLegendLayer(expandOf(sizeLegendSpec({ style: { symbolSize: 10 } }), { d: CONTINUOUS_ROWS }))!,
    );
    expect(Math.max(...sizedSymbols.map(nodeMinimumSide))).toBeLessThanOrEqual(10 + DEFAULT_EPSILON);

    const preserveSpec = sizeLegendSpec({ style: { symbolFit: 'preserve' } });
    const preservedSymbols = sizeSymbolNodesOf(findLegendLayer(expandOf(preserveSpec, { d: CONTINUOUS_ROWS }))!);
    expect(Math.max(...preservedSymbols.map(nodeMinimumSide))).toBeGreaterThan(14);
    const tracks = legendArtifactsOf(preserveSpec, { d: CONTINUOUS_ROWS });
    expect(tracks).toHaveLength(1);
    const [first, second] = TrackLayoutArtifactSchema.parse(tracks[0].value).items.map(
      item => item.slots[0]!.slotBounds,
    );
    expect(second.y - (first.y + first.height)).toBeGreaterThanOrEqual(6 - DEFAULT_EPSILON);

    const themedOverride = PlotSchema.parse({
      ...sizeLegendSpec({ style: { symbolSize: 10 } }),
      defaultPlot: { legend: { symbolSize: 18 } },
    });
    const themedSymbols = sizeSymbolNodesOf(findLegendLayer(expandOf(themedOverride, { d: CONTINUOUS_ROWS }))!);
    expect(Math.max(...themedSymbols.map(nodeMinimumSide))).toBeLessThanOrEqual(10 + DEFAULT_EPSILON);
  });
});

describe('图例边界、消歧与错误路径', () => {
  it('单类别图例、分位数图例与空数据不崩溃', () => {
    const single = findLegendLayer(expandOf(ordinalColorLegendSpec(), { d: SINGLE_CATEGORY_ROWS })) as IRScope;
    expect(labelsOf(single)).toHaveLength(1);
    expect(labelsOf(single)[0].text).toBe('A');

    const quantile = findLegendLayer(expandOf(quantileColorLegendSpec(), { d: QUANTILE_ROWS })) as IRScope;
    expect(swatchNodesOf(quantile).length).toBeGreaterThanOrEqual(1);
    expect(labelsOf(quantile).length).toBeGreaterThanOrEqual(1);

    expect(() => expandOf(ordinalColorLegendSpec(), { d: [] })).not.toThrow();
  });

  it('尺寸图例在多比例尺下消歧、合并等价描述符并拒绝冲突描述符', () => {
    expect(() =>
      expandOf(multiSizeLegendSpec({ firstScale: 'sizeA', secondScale: 'sizeB' }), { d: MULTI_SIZE_ROWS }),
    ).toThrow(/multiple scales/);

    expect(
      findLegendLayer(
        expandOf(multiSizeLegendSpec({ firstScale: 'sizeA', secondScale: 'sizeB', guideScale: 'sizeB' }), {
          d: MULTI_SIZE_ROWS,
        }),
      ),
    ).toBeDefined();

    for (const guideScale of [undefined, 'sharedSize'] as const) {
      expect(findLegendLayer(expandOf(multiSizeLegendSpec({ guideScale }), { d: MULTI_SIZE_ROWS }))).toBeDefined();
      expect(() =>
        expandOf(multiSizeLegendSpec({ secondField: 'secondaryPopulation', guideScale }), { d: MULTI_SIZE_ROWS }),
      ).toThrow(/conflicting size descriptors/);
    }
  });

  it('未绑定通道、拼错通道、非颜色比例尺、歧义多色尺与未知比例尺均 fail-loud', () => {
    const noColorPlot = (guide: Record<string, unknown>) =>
      PlotSchema.parse({
        namespace: 'plot',
        type: 'plot',
        data: { reference: 'd' },
        scales: [
          { type: 'linear', name: 'x' },
          { type: 'linear', name: 'y' },
        ],
        coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
        marks: [{ type: 'point', encodings: { position: { x: { field: 'lon' }, y: { field: 'lat' } } } }],
        guides: [guide],
      });

    expect(() => expandOf(noColorPlot({ type: 'legend', channel: 'colour' }), { d: ORDINAL_ROWS })).toThrow(
      /legend channel "colour" has no bound scale/,
    );
    expect(() => expandOf(noColorPlot({ type: 'legend', channel: 'size' }), { d: ORDINAL_ROWS })).toThrow(/size/);
    expect(() => expandOf(noColorPlot({ type: 'legend', channel: 'color' }), { d: ORDINAL_ROWS })).toThrow();

    expect(() => expandOf(ordinalColorLegendSpec({ scale: 'x' }), { d: ORDINAL_ROWS })).toThrow(/no bound scale/);
    expect(() => expandOf(ordinalColorLegendSpec({ scale: 'doesNotExist' }), { d: ORDINAL_ROWS })).toThrow();

    const ambiguous = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      scales: [
        { type: 'linear', name: 'x' },
        { type: 'linear', name: 'y' },
        { type: 'ordinal', name: 'colorA' },
        { type: 'ordinal', name: 'colorB' },
      ],
      coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
      marks: [
        {
          type: 'point',
          encodings: {
            color: { field: 'kind', scale: 'colorA' },
            position: { x: { field: 'lon' }, y: { field: 'lat' } },
          },
        },
        {
          type: 'point',
          encodings: {
            color: { field: 'kind', scale: 'colorB' },
            position: { x: { field: 'lon' }, y: { field: 'lat' } },
          },
        },
      ],
      guides: [{ type: 'legend', channel: 'color' }],
    });
    expect(() => expandOf(ambiguous, { d: ORDINAL_ROWS })).toThrow();
  });

  it('图例与轴共存且右侧图例收窄绘图区', () => {
    const withAxes = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      scales: [
        { type: 'linear', name: 'x' },
        { type: 'linear', name: 'y' },
        { type: 'ordinal', name: 'kindColor' },
      ],
      coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
      marks: [
        {
          type: 'point',
          encodings: {
            color: { field: 'kind', scale: 'kindColor' },
            position: { x: { field: 'lon' }, y: { field: 'lat' } },
          },
        },
      ],
      guides: [
        { type: 'axis', dimension: 'x', grid: true },
        { type: 'axis', dimension: 'y' },
        { type: 'legend', channel: 'color', scale: 'kindColor' },
      ],
    });
    const outerAxes = expandOf(withAxes, { d: ORDINAL_ROWS });
    expect(axisLayersOf(outerAxes).length).toBeGreaterThanOrEqual(2);
    expect(findLegendLayer(outerAxes)).toBeDefined();
    expect(findMarkLayer(outerAxes)).toBeDefined();

    const noLegend = expandOf(
      PlotSchema.parse({
        namespace: 'plot',
        type: 'plot',
        data: { reference: 'd' },
        scales: [
          { type: 'linear', name: 'x' },
          { type: 'linear', name: 'y' },
        ],
        coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
        marks: [{ type: 'point', encodings: { position: { x: { field: 'lon' }, y: { field: 'lat' } } } }],
      }),
      { d: ORDINAL_ROWS },
    );
    const withLegend = expandOf(ordinalColorLegendSpec({ position: 'right' }), { d: ORDINAL_ROWS });
    const markXMax = (outer: IRScope): number => {
      const mark = findMarkLayer(outer) as IRScope;
      const collectNodes = (scope: IRScope): Array<IRNode> =>
        scope.children.flatMap(child => (isScope(child) ? collectNodes(child) : isNode(child) ? [child] : []));
      const xs = collectNodes(mark)
        .map(n => n.position)
        .filter((p): p is [number, number] => Array.isArray(p))
        .map(p => p[0]);
      return xs.length > 0 ? Math.max(...xs) : 0;
    };
    expect(markXMax(withLegend)).toBeLessThan(markXMax(noLegend));
  });

  it.each([{ rows: [] }, { rows: [{ lon: 1, lat: 1, density: null }] }])(
    '没有有效分位样本时不生成分档图例或标题：%j',
    ({ rows }) => {
      const spec = quantileColorLegendSpec();
      spec.guides = [{ type: 'legend', channel: 'color', scale: 'densColor', title: 'Density' }];
      const outer = expandOf(spec, { d: rows });
      expect(allScopes(outer).some(scope => scope.id?.startsWith('legend'))).toBe(false);
    },
  );
});

describe('图例刻度域、ChildSchema 合法性与复合符号', () => {
  it('显式域斜坡刻度遵循配置 domain 而非数据范围，时间斜坡显式字符串刻度位置有限', () => {
    const explicitDomainSpec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: {
        reference: 'd',
        model: [
          { name: 'lon', type: 'continuous' },
          { name: 'lat', type: 'continuous' },
          { name: 'temperature', type: 'continuous' },
        ],
      },
      scales: [
        { type: 'linear', name: 'x' },
        { type: 'linear', name: 'y' },
        { type: 'sequential', name: 'tempColor', domain: [0, 100] },
      ],
      coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
      marks: [
        {
          type: 'point',
          encodings: {
            color: { field: 'temperature', scale: 'tempColor' },
            position: { x: { field: 'lon' }, y: { field: 'lat' } },
          },
        },
      ],
      guides: [{ type: 'legend', channel: 'color', scale: 'tempColor', ticks: { count: 4 } }],
    });
    const labelNumbers = labelsOf(findLegendLayer(expandOf(explicitDomainSpec, { d: CONTINUOUS_ROWS }))!)
      .map(node => (typeof node.text === 'string' ? node.text : ''))
      .map(text => Number(text.replace(/[^0-9.-]/g, '')))
      .filter(value => Number.isFinite(value));
    expect(Math.max(...labelNumbers)).toBeGreaterThan(30);

    const temporalSpec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: {
        reference: 'd',
        model: [
          { name: 'lon', type: 'continuous' },
          { name: 'lat', type: 'continuous' },
          { name: 'date', type: 'temporal' },
        ],
      },
      scales: [
        { type: 'linear', name: 'x' },
        { type: 'linear', name: 'y' },
        { type: 'sequential', name: 'dateColor', domain: [Date.UTC(2026, 0, 1), Date.UTC(2026, 0, 3)] },
      ],
      coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
      marks: [
        {
          type: 'point',
          encodings: {
            color: { field: 'date', scale: 'dateColor' },
            position: { x: { field: 'lon' }, y: { field: 'lat' } },
          },
        },
      ],
      guides: [
        {
          type: 'legend',
          channel: 'color',
          scale: 'dateColor',
          ticks: { values: ['2026-01-01T00:00:00.000Z', '2026-01-03T00:00:00.000Z'] },
          tickLabels: { format: '%Y-%m-%d' },
        },
      ],
    });
    const rows = [
      { lon: 0, lat: 0, date: '2026-01-01T00:00:00.000Z' },
      { lon: 1, lat: 1, date: '2026-01-03T00:00:00.000Z' },
    ];
    expect(labelsOf(findLegendLayer(expandOf(temporalSpec, { d: rows }))!).map(node => node.text)).toEqual([
      '2026-01-01',
      '2026-01-03',
    ]);
    const compiled = compileTestResultWithArtifacts(
      { version: 1, type: 'scene', children: [temporalSpec] },
      { composites: createPlotCompositeDefinitions({ d: rows }, opts) },
    );
    expect(Number.isFinite(compiled.scene.layout.width) && compiled.scene.layout.width > 0).toBe(true);
    expect(Number.isFinite(compiled.scene.layout.height) && compiled.scene.layout.height > 0).toBe(true);
  });

  it.each([
    ['ordinal', () => expandOf(ordinalColorLegendSpec(), { d: ORDINAL_ROWS })],
    ['single-category', () => expandOf(ordinalColorLegendSpec(), { d: SINGLE_CATEGORY_ROWS })],
    ['sequential-ramp', () => expandOf(sequentialColorLegendSpec(), { d: CONTINUOUS_ROWS })],
    ['quantile-binned', () => expandOf(quantileColorLegendSpec(), { d: QUANTILE_ROWS })],
    ['size-graduated', () => expandOf(sizeLegendSpec(), { d: CONTINUOUS_ROWS })],
  ])('各形态图例产物通过 ChildSchema 校验且无内部字段泄漏（%s）', (_name, buildOuter) => {
    const legend = findLegendLayer(buildOuter());

    expect(legend).toBeDefined();
    expect(ChildSchema.safeParse(legend).success).toBe(true);
    expect(JSON.stringify(legend)).not.toContain('descriptor');
    expect(JSON.stringify(legend)).not.toContain('scaleType');
  });

  it('复合分类图例符号支持多来源叠加，并拒绝未知比例尺、连续图例与不同顺序域', () => {
    const overlaid = findLegendLayer(
      expandOf(
        ordinalColorLegendSpec({
          symbols: [
            { kind: 'line', paint: '#112233' },
            { kind: 'point', scale: 'kindColor' },
          ],
        }),
        { d: ORDINAL_ROWS },
      ),
    )!;
    const symbols = swatchNodesOf(overlaid);
    expect(symbols).toHaveLength(6);
    expect(symbols.filter(node => node.shape === 'rectangle').map(node => node.style?.fill)).toEqual([
      '#112233',
      '#112233',
      '#112233',
    ]);
    expect(symbols.filter(node => node.shape === 'circle')).toHaveLength(3);

    expect(() =>
      expandOf(ordinalColorLegendSpec({ symbols: [{ kind: 'line', scale: 'missing' }] }), { d: ORDINAL_ROWS }),
    ).toThrow(/unknown scale/);

    const continuous = sequentialColorLegendSpec();
    continuous.guides = [
      { type: 'legend', channel: 'color', scale: 'tempColor', symbols: [{ kind: 'point', paint: '#112233' }] },
    ];
    expect(() => expandOf(continuous, { d: CONTINUOUS_ROWS })).toThrow(/categorical/);

    const mismatchedDomain = ordinalColorLegendSpec({ symbols: [{ kind: 'point', scale: 'otherColor' }] });
    mismatchedDomain.scales.push({ type: 'ordinal', name: 'otherColor', domain: ['C', 'B', 'A'] });
    mismatchedDomain.marks.push({
      type: 'point',
      encodings: {
        color: { field: 'kind', scale: 'otherColor' },
        position: { x: { field: 'lon' }, y: { field: 'lat' } },
      },
    });
    expect(() => expandOf(mismatchedDomain, { d: ORDINAL_ROWS })).toThrow(/same ordered categorical domain/);
  });

  it('将序数索引步进与偏移应用于有效主题调色板', () => {
    const spec = ordinalColorLegendSpec();
    spec.scales = spec.scales.map(scale =>
      scale.type === 'ordinal' ? { ...scale, rangeIndex: { step: 2, offset: 1 } } : scale,
    );
    spec.defaultPlot = { palette: { categorical: ['#111111', '#222222', '#333333'] } };
    const legend = findLegendLayer(expandOf(spec, { d: ORDINAL_ROWS }));

    expect(swatchNodesOf(legend!).map(node => node.style?.fill)).toEqual(['#222222', '#111111', '#333333']);
  });
});

describe('数值属性、透明度图例与排版接入', () => {
  const mappedSpec = (scale: Record<string, unknown>): IRPlot => {
    const base = sizeLegendSpec({ style: { symbolFit: 'preserve' } });
    return PlotSchema.parse({
      ...base,
      scales: [...base.scales, { name: 'mapped-size', ...scale }],
      marks: [
        {
          type: 'point',
          encodings: {
            size: { field: 'population', scale: 'mapped-size' },
            position: { x: { field: 'lon' }, y: { field: 'lat' } },
          },
        },
      ],
    });
  };

  it('分档、分类与空样本分位数尺寸图例与图元共享映射', () => {
    const thresholdLegend = findLegendLayer(
      expandOf(mappedSpec({ type: 'threshold', breakpoints: [30, 70], range: [4, 8, 12] }), {
        d: [
          { lon: 0, lat: 0, population: 30 },
          { lon: 1, lat: 1, population: 80 },
        ],
      }),
    )!;
    expect(sizeSymbolNodesOf(thresholdLegend).map(nodeMinimumSide)).toEqual(
      [4, 8, 12].map(radius => radius * Math.SQRT2),
    );
    expect(labelsOf(thresholdLegend).map(node => node.text)).toEqual(['< 30', '30 – < 70', '≥ 70']);
    expect(ChildSchema.safeParse(thresholdLegend).success).toBe(true);

    const ordinalLegend = findLegendLayer(
      expandOf(mappedSpec({ type: 'ordinal', domain: ['a', 'b'], range: [4, 8] }), {
        d: [
          { lon: 0, lat: 0, population: 'a' },
          { lon: 1, lat: 1, population: 'b' },
        ],
      }),
    )!;
    expect(sizeSymbolNodesOf(ordinalLegend).map(nodeMinimumSide)).toEqual([4, 8].map(radius => radius * Math.SQRT2));
    expect(labelsOf(ordinalLegend).map(node => node.text)).toEqual(['a', 'b']);

    const emptyQuantile = expandOf(mappedSpec({ type: 'quantile', range: [4, 8] }), { d: [] });
    expect(allScopes(emptyQuantile).some(scope => scope.id?.startsWith('legend'))).toBe(false);
  });

  const opacityCases = [
    { name: '默认主题色', properties: [{}] },
    {
      name: '忽略其它比例尺的 mark',
      properties: [{ color: '#4682b4' }, { color: '#cc6633' }],
      separateScale: true,
      expected: '#4682b4',
    },
    { name: '固定 color', properties: [{ color: '#4682b4' }], expected: '#4682b4' },
    { name: '固定 fill', properties: [{ fill: '#cc6633' }], expected: '#cc6633' },
    {
      name: '渐变填充使用中性色',
      properties: [
        {
          fill: {
            kind: 'linearGradient',
            stops: [
              { offset: 0, color: '#4682b4' },
              { offset: 1, color: '#cc6633' },
            ],
          },
        },
      ],
      expected: 'currentColor',
    },
    { name: '同色 mark 共用比例尺', properties: [{ color: '#4682b4' }, { color: '#4682b4' }], expected: '#4682b4' },
    {
      name: '异色 mark 共用比例尺',
      properties: [{ color: '#4682b4' }, { color: '#cc6633' }],
      expected: 'currentColor',
    },
    { name: '字段映射多色', properties: [{}], range: ['#4682b4', '#cc6633'], expected: 'currentColor' },
    { name: '字段映射同色', properties: [{}], range: ['#4682b4', '#4682b4'], expected: '#4682b4' },
  ];
  for (const scaleType of ['linear', 'ordinal']) {
    it.each(opacityCases)(
      `透明度图例继承共同 mark 颜色（${scaleType}: $name）`,
      ({ properties, range, expected, separateScale }) => {
        const spec = PlotSchema.parse({
          namespace: 'plot',
          type: 'plot',
          data: {
            reference: 'd',
            model: [
              { name: 'x', type: 'continuous' },
              { name: 'y', type: 'continuous' },
              { name: 'o', type: 'continuous' },
              { name: 'group', type: 'categorical' },
            ],
          },
          scales: [
            { type: 'linear', name: 'x' },
            { type: 'linear', name: 'y' },
            { type: scaleType, name: 'alpha', domain: [0, 1], range: [0.2, 1] },
            { type: scaleType, name: 'other', domain: [0, 1], range: [0.2, 1] },
            ...(range ? [{ type: 'ordinal', name: 'colors', domain: ['a', 'b'], range }] : []),
          ],
          coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
          marks: properties.map((property, index) => ({
            type: 'point',
            properties: property,
            encodings: {
              position: { x: { field: 'x' }, y: { field: 'y' } },
              opacity: { overall: { field: 'o', scale: separateScale && index === 1 ? 'other' : 'alpha' } },
              shape: 'group',
              ...(range ? { color: { field: 'group', scale: 'colors' } } : {}),
            },
          })),
          guides: [
            { type: 'legend', channel: 'opacity', scale: 'alpha' },
            { type: 'legend', channel: 'shape' },
          ],
        });
        const outer = expandOf(spec, {
          d: [
            { x: 0, y: 0, o: 0, group: 'a' },
            { x: 1, y: 1, o: 1, group: 'b' },
          ],
        });
        const legend = findLegendLayer(outer)!;
        const shapeLegend = allScopes(outer).find(scope => scope.id === 'legend.shape.1')!;
        const expectedColor = expected ?? swatchNodesOf(shapeLegend)[0].style?.fill;
        const swatches = swatchNodesOf(legend);
        expect(swatches.length).toBeGreaterThan(0);
        if (scaleType === 'linear') {
          const fill = swatches[0].style?.fill;
          expect(fill).toMatchObject({ kind: 'linearGradient' });
          if (typeof fill !== 'object' || fill.kind !== 'linearGradient') throw new Error('Expected opacity ramp');
          expect(new Set(fill.stops.map(stop => stop.color))).toEqual(new Set([expectedColor]));
          expect(fill.stops[0].opacity).toBe(0.2);
          expect(fill.stops.at(-1)?.opacity).toBe(1);
        } else {
          expect(swatches.map(swatch => swatch.style?.fill)).toEqual([expectedColor, expectedColor]);
          expect(swatches.map(swatch => swatch.style?.opacity)).toEqual([{ fill: 0.2 }, { fill: 1 }]);
        }
      },
    );
  }

  it('tickLabels:false 省略条目标签，direction/sampleGap/gap 透传 Standard Legend，polar2D 右侧图例收窄画布', () => {
    const noLabelLegend = findLegendLayer(
      expandOf(ordinalColorLegendSpec({ tickLabels: false }), { d: ORDINAL_ROWS }),
    )!;
    expect(labelsOf(noLabelLegend)).toEqual([]);
    expect(swatchNodesOf(noLabelLegend)).toHaveLength(3);

    const horizontalSpec = ordinalColorLegendSpec({
      position: 'bottom',
      direction: 'horizontal',
      style: { sampleGap: 14, gap: { row: 6, column: 28 } },
    });
    const horizontalLegend = findLegendLayer(expandOf(horizontalSpec, { d: ORDINAL_ROWS }))!;
    const standardLegend = LegendSchema.parse(horizontalLegend.children[0]);
    expect(standardLegend.content.kind).toBe('items');
    if (standardLegend.content.kind !== 'items') throw new Error('Expected items legend');
    expect(standardLegend.content.direction).toBe('horizontal');
    expect(standardLegend.content.sampleGap).toBe(14);
    expect(standardLegend.content.gap).toEqual({ row: 6, column: 28 });

    const narrowItems = TrackLayoutArtifactSchema.parse(
      legendArtifactsOf(
        ordinalColorLegendSpec({
          position: 'bottom',
          direction: 'horizontal',
          style: { sampleGap: 4, gap: { row: 6, column: 8 } },
        }),
        { d: ORDINAL_ROWS },
      )[0].value,
    ).items;
    const wideItems = TrackLayoutArtifactSchema.parse(
      legendArtifactsOf(horizontalSpec, { d: ORDINAL_ROWS })[0].value,
    ).items;
    expect(wideItems[1].itemBounds.x - wideItems[0].itemBounds.x).toBeGreaterThan(
      narrowItems[1].itemBounds.x - narrowItems[0].itemBounds.x,
    );

    const polarSpec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      scales: [
        { type: 'band', name: 'a' },
        { type: 'linear', name: 'r', domain: [0, 10] },
        { type: 'ordinal', name: 'c' },
      ],
      coordinate: { type: 'polar2D', x: 'a', y: 'r' },
      marks: [
        {
          type: 'interval',
          encodings: { position: { x: { field: 'cat' }, y: { field: 'val' } }, color: { field: 'cat', scale: 'c' } },
        },
      ],
      guides: [{ type: 'legend', channel: 'color', position: 'right' }],
    });
    const polarResult = lowerPlotCandidate(
      polarSpec,
      {
        d: [
          { cat: 'A', val: 4 },
          { cat: 'B', val: 8 },
        ],
      },
      { layout: { width: 400, height: 300 }, textMeasurer: measureLabel },
    );
    const polarLegend = (polarResult.child as IRScope).children.find(
      child => child.type === 'scope' && JSON.stringify(child).includes('"type":"legend"'),
    ) as IRScope | undefined;
    expect(polarLegend).toBeDefined();
    const translate = polarLegend?.transforms?.find(item => item.kind === 'translate');
    expect(translate && 'x' in translate ? translate.x : undefined).toBeLessThan(400);
    const frame = frameByScopeOf(polarResult.plan).get('default');
    expect(frame && 'center' in frame && Array.isArray(frame.center) ? frame.center[0] : undefined).toBeLessThan(200);
  });

  it('无 ticks 自定义连续色尺探测为 ramp、显式 range 优先于未知 scheme、缺样色带 fail-loud 且非 opacity 数值 ramp 不误报越界', () => {
    const noTicksColorScale = defineScale({
      kind: 'custom-ramp-no-ticks',
      paramsSchema: strictObject({ scheme: string().optional() }),
      isFieldCompatible: () => true,
      resolve: operation => {
        const range = (operation.range as ReadonlyArray<string> | undefined) ?? ['#000000', '#ffffff'];
        return {
          domain: [0, 100],
          range,
          map: (value: unknown) => {
            const n = Number(value);
            if (!Number.isFinite(n)) return undefined;
            const c = Math.round(Math.max(0, Math.min(1, n / 100)) * 255);
            return `rgb(${c}, ${c}, ${c})`;
          },
        };
      },
    });
    const colorSpec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      scales: [
        { type: 'linear', name: 'x', domain: [0, 10], domainPadding: 0 },
        { type: 'linear', name: 'y', domain: [0, 10], domainPadding: 0 },
        {
          type: 'custom-ramp-no-ticks',
          name: 'c',
          range: ['#112233', '#ddeeff'],
          params: { scheme: 'nonexistent-scheme-ignored-when-range-explicit' },
        },
      ],
      coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
      marks: [
        {
          type: 'point',
          encodings: { position: { x: { field: 'x' }, y: { field: 'y' } }, color: { field: 'v', scale: 'c' } },
        },
      ],
      guides: [{ type: 'legend', channel: 'color' }],
    });
    const colorLowered = lowerPlotCandidate(
      colorSpec,
      {
        d: [
          { x: 2, y: 5, v: 20 },
          { x: 8, y: 5, v: 80 },
        ],
      },
      { layout: { width: 320, height: 200 }, definitions: { scales: [noTicksColorScale] }, textMeasurer: measureLabel },
    );
    expect(JSON.stringify(colorLowered.child)).toContain('"kind":"ramp"');

    const gappedColorScale = defineScale({
      kind: 'gapped-color',
      paramsSchema: strictObject({}),
      isFieldCompatible: () => true,
      resolve: () => ({
        domain: [0, 100],
        range: ['#000000', '#ffffff'],
        map: (value: unknown) => {
          const n = Number(value);
          if (!Number.isFinite(n) || (n > 30 && n < 70)) return undefined;
          return n <= 30 ? '#000000' : '#ffffff';
        },
        ticks: () => [0, 50, 100],
      }),
    });
    const heatChannel = defineChannel<string>({
      channel: 'heat',
      bind: context => {
        if (context.scale === undefined) return undefined;
        const scale = context.mapping.attribute({ values: [0, 100] });
        return {
          evaluate: row => scale.map(Number(context.read(row))) as string | undefined,
          descriptor: {
            channel: 'heat',
            legendForm: LegendForm.Ramp,
            scaleName: context.scale.name,
            scaleType: context.scale.type,
            field: context.field.name,
            domain: [0, 100],
            range: ['#000000', '#ffffff'],
            mapping: scale,
          },
        };
      },
    });
    expect(() =>
      lowerPlotCandidate(
        PlotSchema.parse({
          namespace: 'plot',
          type: 'plot',
          data: { reference: 'd' },
          scales: [
            { type: 'linear', name: 'x', domain: [0, 10], domainPadding: 0 },
            { type: 'linear', name: 'y', domain: [0, 10], domainPadding: 0 },
            { type: 'gapped-color', name: 'g' },
          ],
          coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
          marks: [
            {
              type: 'point',
              encodings: {
                position: { x: { field: 'x' }, y: { field: 'y' } },
                channels: { heat: { field: 'v', scale: 'g' } },
              },
            },
          ],
          guides: [{ type: 'legend', channel: 'heat' }],
        }),
        {
          d: [
            { x: 1, y: 1, v: 0 },
            { x: 9, y: 9, v: 100 },
          ],
        },
        {
          layout: { width: 320, height: 200 },
          definitions: { scales: [gappedColorScale], channels: [heatChannel] },
          textMeasurer: measureLabel,
        },
      ),
    ).toThrow(/invalid ramp color/);

    const weightChannel = defineChannel<number>({
      channel: 'weight',
      bind: ctx => {
        if (ctx.scale !== undefined) return undefined;
        const mapping = ctx.mapping.attribute({
          operation: { type: 'linear', name: 'wScale', domain: [0, 100], range: [1, 10] },
          values: [0, 100],
        });
        return {
          evaluate: row => Number(mapping.map(ctx.read(row) as number)),
          descriptor: {
            channel: 'weight',
            legendForm: LegendForm.Ramp,
            scaleType: 'linear',
            domain: [0, 100],
            range: [1, 10],
            field: ctx.field.name,
            mapping,
          },
        };
      },
    });
    expect(() =>
      lowerPlotCandidate(
        PlotSchema.parse({
          namespace: 'plot',
          type: 'plot',
          data: { reference: 'd' },
          scales: [
            { type: 'linear', name: 'x', domain: [0, 10], domainPadding: 0 },
            { type: 'linear', name: 'y', domain: [0, 10], domainPadding: 0 },
          ],
          coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
          marks: [
            {
              type: 'point',
              encodings: { position: { x: { field: 'x' }, y: { field: 'y' } }, channels: { weight: 'w' } },
            },
          ],
          guides: [{ type: 'legend', channel: 'weight' }],
        }),
        {
          d: [
            { x: 1, y: 2, w: 0 },
            { x: 9, y: 8, w: 100 },
          ],
        },
        { layout: { width: 360, height: 220 }, definitions: { channels: [weightChannel] }, textMeasurer: measureLabel },
      ),
    ).not.toThrow();

    // TC-02: opacity.fill 不因共享常量意外获得 legendForm: Ramp
    expect(() =>
      lowerPlotCandidate(
        PlotSchema.parse({
          namespace: 'plot',
          type: 'plot',
          data: { reference: 'd' },
          scales: [
            { type: 'linear', name: 'x', domain: [0, 10] },
            { type: 'linear', name: 'y', domain: [0, 10] },
          ],
          coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
          marks: [
            {
              type: 'point',
              encodings: { position: { x: { field: 'x' }, y: { field: 'y' } }, opacity: { fill: 'w' } },
            },
          ],
          guides: [{ type: 'legend', channel: 'opacity.fill' }],
        }),
        {
          d: [
            { x: 1, y: 2, w: 0 },
            { x: 9, y: 8, w: 100 },
          ],
        },
        { layout: { width: 360, height: 220 }, textMeasurer: measureLabel },
      ),
    ).toThrow(expect.objectContaining({ code: RetikzPlotErrorCode.GuideInvalid }));

    // TC-03: 同一图例 (channel, scale) 下多绑定声明冲突 legendForm（含 ramp vs size、有值 vs 缺失及其交换顺序）均报 GuideInvalid，不同具名 scale 互不干扰
    const makeConflictChannel = (formsByField: Readonly<Record<string, LegendForm | undefined>>) =>
      defineChannel<number>({
        channel: 'conflictMetric',
        bind: ctx => {
          const form = formsByField[ctx.field.name];
          return ctx.mapping.numeric({
            range: [0.2, 1],
            clamp: true,
            ...(form === undefined ? {} : { legendForm: form }),
          });
        },
      });

    const conflictRows = [
      { x: 1, y: 2, v1: 1, v2: 1 },
      { x: 8, y: 9, v1: 10, v2: 10 },
    ];
    const runConflict = (formsByField: Readonly<Record<string, LegendForm | undefined>>) =>
      lowerPlotCandidate(
        PlotSchema.parse({
          namespace: 'plot',
          type: 'plot',
          data: { reference: 'd' },
          scales: [
            { type: 'linear', name: 'x', domain: [0, 10] },
            { type: 'linear', name: 'y', domain: [0, 10] },
            { type: 'linear', name: 'shared', domain: [0, 10], range: [0.2, 1] },
          ],
          coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
          marks: [
            {
              id: 'm1',
              type: 'point',
              encodings: {
                position: { x: { field: 'x' }, y: { field: 'y' } },
                channels: { conflictMetric: { field: 'v1', scale: 'shared' } },
              },
            },
            {
              id: 'm2',
              type: 'point',
              encodings: {
                position: { x: { field: 'x' }, y: { field: 'y' } },
                channels: { conflictMetric: { field: 'v2', scale: 'shared' } },
              },
            },
          ],
          guides: [{ type: 'legend', channel: 'conflictMetric', scale: 'shared' }],
        }),
        { d: conflictRows },
        {
          layout: { width: 360, height: 220 },
          definitions: { channels: [makeConflictChannel(formsByField)] },
          textMeasurer: measureLabel,
        },
      );

    expect(() => runConflict({ v1: LegendForm.Ramp, v2: LegendForm.Size })).toThrow(
      expect.objectContaining({ code: RetikzPlotErrorCode.GuideInvalid }),
    );
    expect(() => runConflict({ v1: LegendForm.Ramp, v2: undefined })).toThrow(
      expect.objectContaining({ code: RetikzPlotErrorCode.GuideInvalid }),
    );
    expect(() => runConflict({ v1: undefined, v2: LegendForm.Ramp })).toThrow(
      expect.objectContaining({ code: RetikzPlotErrorCode.GuideInvalid }),
    );

    // 不同具名 scale 显式限定后互不干扰
    expect(() =>
      lowerPlotCandidate(
        PlotSchema.parse({
          namespace: 'plot',
          type: 'plot',
          data: { reference: 'd' },
          scales: [
            { type: 'linear', name: 'x', domain: [0, 10] },
            { type: 'linear', name: 'y', domain: [0, 10] },
            { type: 'linear', name: 's1', domain: [0, 10], range: [0.2, 1] },
            { type: 'linear', name: 's2', domain: [0, 10], range: [2, 10] },
          ],
          coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
          marks: [
            {
              id: 'm1',
              type: 'point',
              encodings: {
                position: { x: { field: 'x' }, y: { field: 'y' } },
                channels: { conflictMetric: { field: 'v1', scale: 's1' } },
              },
            },
            {
              id: 'm2',
              type: 'point',
              encodings: {
                position: { x: { field: 'x' }, y: { field: 'y' } },
                channels: { conflictMetric: { field: 'v2', scale: 's2' } },
              },
            },
          ],
          guides: [
            { type: 'legend', channel: 'conflictMetric', scale: 's1' },
            { type: 'legend', channel: 'conflictMetric', scale: 's2' },
          ],
        }),
        { d: conflictRows },
        {
          layout: { width: 360, height: 220 },
          definitions: { channels: [makeConflictChannel({ v1: LegendForm.Ramp, v2: LegendForm.Size })] },
          textMeasurer: measureLabel,
        },
      ),
    ).not.toThrow();
  });
});

describe('图例退化域、多图例堆叠与数值稳定性', () => {
  it('多个图例同侧堆叠时保持有限坐标且位置错开不重叠', () => {
    const spec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      scales: [
        { type: 'linear', name: 'x' },
        { type: 'linear', name: 'y' },
        { type: 'ordinal', name: 'kc' },
      ],
      coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
      marks: [
        {
          type: 'point',
          encodings: {
            color: { field: 'kind', scale: 'kc' },
            size: 'lon',
            position: { x: { field: 'lon' }, y: { field: 'lat' } },
          },
        },
      ],
      guides: [
        { type: 'legend', channel: 'color', scale: 'kc', position: 'right' },
        { type: 'legend', channel: 'size', position: 'right' },
      ],
    });
    const outer = expandOf(spec, { d: ORDINAL_ROWS });
    const legends = legendScopes(outer);

    expect(legends).toHaveLength(2);
    const translateOf = (scope: IRScope): [number, number] => {
      const translate = scope.transforms?.find(item => item.kind === 'translate');
      return [translate?.x ?? 0, translate?.y ?? 0];
    };
    expect(translateOf(legends[0])).not.toEqual(translateOf(legends[1]));

    const nums: Array<number> = [];
    collectNumbers(outer, nums);
    expect(nums.every(Number.isFinite)).toBe(true);
  });

  it('退化单值域下 sequential ramp、quantize、size 与 opacity 图例均保持有限、可序列化且有效', () => {
    const rampSpec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: {
        reference: 'd',
        model: [
          { name: 'lon', type: 'continuous' },
          { name: 'lat', type: 'continuous' },
          { name: 't', type: 'continuous' },
        ],
      },
      scales: [
        { type: 'linear', name: 'x' },
        { type: 'linear', name: 'y' },
        { type: 'sequential', name: 'c' },
      ],
      coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
      marks: [
        {
          type: 'point',
          encodings: { color: { field: 't', scale: 'c' }, position: { x: { field: 'lon' }, y: { field: 'lat' } } },
        },
      ],
      guides: [{ type: 'legend', channel: 'color', scale: 'c' }],
    });
    const rampLegend = legendScopes(
      expandOf(rampSpec, {
        d: [
          { lon: 0, lat: 0, t: 7 },
          { lon: 1, lat: 1, t: 7 },
        ],
      }),
    )[0];
    expect(rampLegend).toBeDefined();
    expect(hasNonJsonValue(rampLegend)).toBe(false);
    expect(JSON.parse(JSON.stringify(rampLegend))).toEqual(rampLegend);

    const quantizeSpec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: {
        reference: 'd',
        model: [
          { name: 'lon', type: 'continuous' },
          { name: 'lat', type: 'continuous' },
          { name: 'v', type: 'continuous' },
        ],
      },
      scales: [
        { type: 'linear', name: 'x' },
        { type: 'linear', name: 'y' },
        { type: 'quantize', name: 'c' },
      ],
      coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
      marks: [
        {
          type: 'point',
          encodings: { color: { field: 'v', scale: 'c' }, position: { x: { field: 'lon' }, y: { field: 'lat' } } },
        },
      ],
      guides: [{ type: 'legend', channel: 'color', scale: 'c' }],
    });
    const quantizeLegend = legendScopes(
      expandOf(quantizeSpec, {
        d: [
          { lon: 0, lat: 0, v: 3 },
          { lon: 1, lat: 1, v: 3 },
          { lon: 2, lat: 0, v: 3 },
        ],
      }),
    )[0];
    expect(quantizeLegend).toBeDefined();
    expect(hasNonJsonValue(quantizeLegend)).toBe(false);
    expect(labelsOf(quantizeLegend).every(label => typeof label.text === 'string' && !label.text.includes('NaN'))).toBe(
      true,
    );

    const sizeSpec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      scales: [
        { type: 'linear', name: 'x' },
        { type: 'linear', name: 'y' },
      ],
      coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
      marks: [{ type: 'point', encodings: { size: 'p', position: { x: { field: 'lon' }, y: { field: 'lat' } } } }],
      guides: [{ type: 'legend', channel: 'size' }],
    });
    const sizeLegend = legendScopes(
      expandOf(sizeSpec, {
        d: [
          { lon: 0, lat: 0, p: 0 },
          { lon: 1, lat: 1, p: 0 },
        ],
      }),
    )[0];
    expect(sizeLegend).toBeDefined();
    expect(hasNonJsonValue(sizeLegend)).toBe(false);

    const opacitySpec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: {
        reference: 'd',
        model: [
          { name: 'lon', type: 'continuous' },
          { name: 'lat', type: 'continuous' },
          { name: 'o', type: 'continuous' },
        ],
      },
      scales: [
        { type: 'linear', name: 'x' },
        { type: 'linear', name: 'y' },
      ],
      coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
      marks: [
        {
          type: 'point',
          encodings: { position: { x: { field: 'lon' }, y: { field: 'lat' } }, opacity: { overall: 'o' } },
        },
      ],
      guides: [{ type: 'legend', channel: 'opacity' }],
    });
    const opacityLegend = legendScopes(
      expandOf(opacitySpec, {
        d: [
          { lon: 0, lat: 0, o: 5 },
          { lon: 1, lat: 1, o: 5 },
        ],
      }),
    )[0];
    expect(opacityLegend).toBeDefined();
    const opacityFill = swatchNodesOf(opacityLegend)[0]?.style?.fill;
    expect(opacityFill).toMatchObject({ kind: 'linearGradient' });
    if (typeof opacityFill !== 'object' || opacityFill.kind !== 'linearGradient') {
      throw new Error('Expected opacity ramp linearGradient');
    }
    expect(opacityFill.stops.length).toBeGreaterThanOrEqual(2);
    for (const stop of opacityFill.stops) {
      expect(Number.isFinite(stop.offset) && stop.offset >= 0 && stop.offset <= 1).toBe(true);
      expect(typeof stop.opacity === 'number' && Number.isFinite(stop.opacity)).toBe(true);
      expect(stop.opacity!).toBeGreaterThanOrEqual(0);
      expect(stop.opacity!).toBeLessThanOrEqual(1);
    }
  });

  it('无 range/scheme 的 threshold 图例与 ticks.count=1 的 sequential ramp 产出有效标签与 stops', () => {
    const thresholdSpec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: {
        reference: 'd',
        model: [
          { name: 'lon', type: 'continuous' },
          { name: 'lat', type: 'continuous' },
          { name: 'v', type: 'continuous' },
        ],
      },
      scales: [
        { type: 'linear', name: 'x' },
        { type: 'linear', name: 'y' },
        { type: 'threshold', name: 'c', breakpoints: [10, 20, 30] },
      ],
      coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
      marks: [
        {
          type: 'point',
          encodings: { color: { field: 'v', scale: 'c' }, position: { x: { field: 'lon' }, y: { field: 'lat' } } },
        },
      ],
      guides: [{ type: 'legend', channel: 'color', scale: 'c' }],
    });
    const thresholdLegend = legendScopes(
      expandOf(thresholdSpec, {
        d: [
          { lon: 0, lat: 0, v: 5 },
          { lon: 1, lat: 1, v: 25 },
          { lon: 2, lat: 0, v: 35 },
        ],
      }),
    )[0];
    expect(thresholdLegend).toBeDefined();
    expect(labelsOf(thresholdLegend)).toHaveLength(4);
    expect(labelsOf(thresholdLegend).every(label => typeof label.text === 'string' && label.text.length > 0)).toBe(
      true,
    );
    expect(hasNonJsonValue(thresholdLegend)).toBe(false);

    const oneTickSpec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: {
        reference: 'd',
        model: [
          { name: 'lon', type: 'continuous' },
          { name: 'lat', type: 'continuous' },
          { name: 't', type: 'continuous' },
        ],
      },
      scales: [
        { type: 'linear', name: 'x' },
        { type: 'linear', name: 'y' },
        { type: 'sequential', name: 'c' },
      ],
      coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
      marks: [
        {
          type: 'point',
          encodings: { color: { field: 't', scale: 'c' }, position: { x: { field: 'lon' }, y: { field: 'lat' } } },
        },
      ],
      guides: [{ type: 'legend', channel: 'color', scale: 'c', ticks: { count: 1 } }],
    });
    const oneTickLegend = legendScopes(
      expandOf(oneTickSpec, {
        d: [
          { lon: 0, lat: 0, t: 1 },
          { lon: 1, lat: 1, t: 100 },
        ],
      }),
    )[0];
    expect(oneTickLegend).toBeDefined();
    expect(hasNonJsonValue(oneTickLegend)).toBe(false);
    for (const swatch of swatchNodesOf(oneTickLegend)) {
      const fill = swatch.style?.fill;
      if (fill && typeof fill === 'object' && 'stops' in fill) {
        for (const stop of (fill as { stops: Array<{ offset: number }> }).stops) {
          expect(stop.offset).toBeGreaterThanOrEqual(0);
          expect(stop.offset).toBeLessThanOrEqual(1);
        }
      }
    }
  });
});
