import type { IRChild, IRNode, IRPath, IRScope } from '@retikz/core';
import type { DataTransformImplementationProvider } from '@retikz/data';
import {
  createDataTransformExecutor,
  defineDataTransform,
  defineDataTransformImplementation,
  readSourceIndex,
} from '@retikz/data';
import { NonBlankStringSchema } from '@retikz/foundation';
import { describe, expect, it } from 'vitest';
import { literal, object } from 'zod';

import { createCoordinateFrame, defineChannel, defineCoordinate } from '../../src/contract';
import { createPlotLineageLocator, createPlotLocator, preparePlotData } from '../../src/pipeline';
import type { PlotsLoweringOptions } from '../../src/pipeline';
import { decodeFacetAddressValue, encodeFacetAddressValue } from '../../src/pipeline/locator';
import { defineMarkLower, lowerPlotCandidate } from '../../src/pipeline/lower';
import type { IRPlot } from '../../src/schemas';
import { PlotSchema } from '../../src/schemas';
import { measureLabel } from '../helpers/text-measurement';

type Datasets = Record<string, Array<Record<string, unknown>>>;

const opts: PlotsLoweringOptions = { layout: { width: 480, height: 300 } };

const doubleDefinition = defineDataTransform({
  kind: 'double',
  paramsSchema: object({ field: NonBlankStringSchema, as: NonBlankStringSchema }),
  inputFields: operation => [operation.params.field],
  outputModel: operation => ({ kind: 'preserve', outputs: [{ field: operation.params.as }] }),
});

const doubleDefinitionImplementation = defineDataTransformImplementation({
  definition: doubleDefinition,
  apply: (rows, operation) =>
    rows.map(row => ({
      ...row,
      [operation.params.as]: Number(row[operation.params.field]) * 2,
    })),
});

const groupSumDefinition = defineDataTransform({
  kind: 'group-sum',
  paramsSchema: object({ groupBy: NonBlankStringSchema, field: NonBlankStringSchema, as: NonBlankStringSchema }),
  inputFields: operation => [operation.params.groupBy, operation.params.field],
  outputModel: operation => ({
    kind: 'replace',
    fields: [
      { field: operation.params.groupBy, type: { from: operation.params.groupBy } },
      { field: operation.params.as, type: 'continuous' },
    ],
  }),
});

const groupSumDefinitionImplementation = defineDataTransformImplementation({
  definition: groupSumDefinition,
  apply: (rows, operation, context) => {
    const groups = new Map<string, Array<Record<string, unknown>>>();

    for (const row of rows) {
      const key = String(row[operation.params.groupBy]);
      groups.set(key, [...(groups.get(key) ?? []), row]);
    }

    return [...groups.entries()].map(([key, members]) =>
      context.groupProvenance(
        {
          [operation.params.groupBy]: key,
          [operation.params.as]: members.reduce((sum, row) => sum + Number(row[operation.params.field] ?? 0), 0),
        },
        members,
      ),
    );
  },
});

const SALES = [
  { month: 0, revenue: 10 },
  { month: 1, revenue: 14 },
  { month: 2, revenue: 9 },
];

const expandOf = (spec: IRPlot, datasets: Datasets, options?: PlotsLoweringOptions): IRScope =>
  lowerPlotCandidate(spec, datasets, { ...options, textMeasurer: measureLabel }).child as IRScope;

const firstLayer = (spec: IRPlot, datasets: Datasets, options?: PlotsLoweringOptions): IRScope =>
  expandOf(spec, datasets, options).children[0] as IRScope;

const datumNodes = (layer: IRScope): Array<IRNode> => {
  const out: Array<IRNode> = [];

  const walk = (children: ReadonlyArray<unknown>): void => {
    for (const child of children) {
      const node = child as { type?: string; children?: ReadonlyArray<unknown> };
      if (node.type === 'node') out.push(child as IRNode);
      else if (node.type === 'scope' && node.children) walk(node.children);
    }
  };

  walk(layer.children);

  return out;
};

const sectorParams = (
  node: IRNode,
): { innerRadius: number; outerRadius: number; startAngle: number; endAngle: number } => {
  const shape = node.shape as { type?: string; params?: Record<string, number> } | undefined;

  expect(shape?.type).toBe('sector');
  return shape!.params as { innerRadius: number; outerRadius: number; startAngle: number; endAngle: number };
};

const barSpec = (over: { id?: string } = {}): IRPlot =>
  PlotSchema.parse({
    namespace: 'plot',
    type: 'plot',
    ...(over.id ? { id: over.id } : {}),
    data: { reference: 'sales' },
    scales: [
      { type: 'band', name: 'xMonth' },
      { type: 'linear', name: 'yRevenue' },
    ],
    coordinate: { type: 'cartesian2D', x: 'xMonth', y: 'yRevenue' },
    marks: [{ type: 'interval', encodings: { position: { x: { field: 'month' }, y: { field: 'revenue' } } } }],
  });

const pointSpec = (over: { id?: string } = {}): IRPlot =>
  PlotSchema.parse({
    namespace: 'plot',
    type: 'plot',
    ...(over.id ? { id: over.id } : {}),
    data: { reference: 'sales' },
    scales: [
      { type: 'linear', name: 'xMonth' },
      { type: 'linear', name: 'yRevenue' },
    ],
    coordinate: { type: 'cartesian2D', x: 'xMonth', y: 'yRevenue' },
    marks: [{ type: 'point', encodings: { position: { x: { field: 'month' }, y: { field: 'revenue' } } } }],
  });

const pieSpec = (over: { id?: string } = {}): IRPlot =>
  PlotSchema.parse({
    namespace: 'plot',
    type: 'plot',
    ...(over.id ? { id: over.id } : {}),
    data: { reference: 'd' },
    transform: [{ operation: { kind: 'stack', params: { y: 'v' } } }],
    coordinate: { type: 'polar2D', x: 'a', y: 'r' },
    scales: [
      { type: 'linear', name: 'a' },
      { type: 'linear', name: 'r' },
    ],
    marks: [
      {
        type: 'interval',
        encodings: {
          bounds: {
            x: { from: { field: 'y0' }, to: { field: 'y1' } },
            y: { from: { edge: 'start' }, to: { edge: 'end' } },
          },
          color: 'k',
        },
      },
    ],
  });

const PIE_ROWS = [
  { k: 'A', v: 3 },
  { k: 'B', v: 7 },
];

const squareOpts: PlotsLoweringOptions = { layout: { width: 400, height: 400 } };

describe('基准定位器 - 快乐路径', () => {
  it.each([
    ['point', pointSpec],
    ['interval', barSpec],
  ])('基准位置与下沉 %s 节点严格一致', (_label, makeSpec) => {
    const spec = makeSpec({ id: 'sales' });
    const datasets: Datasets = { sales: SALES };
    const locator = createPlotLocator(spec, datasets, { ...opts, environment: {} });
    const nodes = datumNodes(firstLayer(spec, datasets, opts));

    expect(nodes).toHaveLength(SALES.length);

    for (let index = 0; index < nodes.length; index++) {
      const anchor = locator.datum(index);

      expect(anchor).not.toBeNull();
      expect(anchor!.position).toEqual(nodes[index].position);
    }
  });

  it('数据元合成', () => {
    const spec = barSpec({ id: 'sales' });
    const datasets: Datasets = { sales: SALES };
    const locator = createPlotLocator(spec, datasets, { ...opts, environment: {} });

    for (let index = 0; index < SALES.length; index++) {
      const meta = locator.datum(index)!.meta as {
        source?: string;
        dataReference?: string;
        mark?: string;
        markIndex?: number;
        transformedIndex?: number;
        sourceIndex?: number;
      };

      expect(meta.source).toBe('plot');
      expect(meta.dataReference).toBe('sales');
      expect(meta.mark).toBe('interval');
      expect(meta.markIndex).toBe(0);
      expect(meta.transformedIndex).toBe(index);
      expect(meta.sourceIndex).toBe(index);
    }
  });

  it('解析路径系列', () => {
    const TREND = [
      { t: 0, v: 4, city: 'X' },
      { t: 1, v: 8, city: 'X' },
      { t: 0, v: 2, city: 'Y' },
      { t: 1, v: 6, city: 'Y' },
    ];
    const spec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      id: 'trend',
      data: { reference: 't' },
      scales: [
        { type: 'linear', name: 'x' },
        { type: 'linear', name: 'y' },
      ],
      coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
      marks: [{ type: 'path', encodings: { series: 'city', position: { x: { field: 't' }, y: { field: 'v' } } } }],
    });
    const datasets: Datasets = { t: TREND };
    const locator = createPlotLocator(spec, datasets, { ...opts, environment: {} });
    const anchor = locator.resolve('trend.series.X');

    expect(anchor).not.toBeNull();
    expect((anchor!.meta as { series?: unknown }).series).toBe('X');
    expect(Array.isArray(anchor!.position)).toBe(true);
    expect(anchor!.position).toHaveLength(2);
    expect(Number.isFinite(anchor!.position[0])).toBe(true);
    expect(Number.isFinite(anchor!.position[1])).toBe(true);
    expect(locator.series('X')).toEqual(anchor);
  });

  it('解析每个面面板内的标记局部转换的 Path 系列', () => {
    const spec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      id: 'regression',
      data: { reference: 'rows' },
      scales: [
        { type: 'linear', name: 'xScale' },
        { type: 'linear', name: 'yScale' },
        { type: 'ordinal', name: 'colorScale' },
      ],
      view: {
        defaultView: 'root',
        arrangements: [
          {
            kind: 'facet',
            id: 'panel',
            coordinate: { type: 'cartesian2D', x: 'xScale', y: 'yScale' },
            view: 'root',
            column: { field: 'panel' },
          },
        ],
      },
      marks: [
        {
          id: 'trend',
          type: 'path',
          transforms: [
            {
              operation: {
                kind: 'smooth',
                params: {
                  x: 'x',
                  y: 'y',
                  groupBy: ['series'],
                  sampleCount: 2,
                  xAs: 'trendX',
                  yAs: 'trendY',
                },
              },
            },
          ],
          encodings: {
            series: 'series',
            order: 'trendX',
            color: { field: 'series', scale: 'colorScale' },
            position: { x: { field: 'trendX' }, y: { field: 'trendY' } },
          },
        },
      ],
    });
    const locator = createPlotLocator(
      spec,
      {
        rows: [
          { panel: 'left', series: 'A', x: 1, y: 2 },
          { panel: 'left', series: 'A', x: 2, y: 4 },
          { panel: 'right', series: 'A', x: 1, y: 10 },
          { panel: 'right', series: 'A', x: 2, y: 20 },
        ],
      },
      { ...opts, environment: {} },
    );

    const left = locator.series('A', { markIndex: 0, facet: { id: 'panel', column: 'left' } });
    const right = locator.series('A', { markIndex: 0, facet: { id: 'panel', column: 'right' } });

    expect(locator.series('A', { markIndex: 0, facet: { id: 'panel' } })).toBeNull();
    expect(left).not.toBeNull();
    expect(right).not.toBeNull();
    expect(left?.meta).toMatchObject({ markIndex: 0, series: 'A', facet: { id: 'panel', column: 'left' } });
    expect(right?.meta).toMatchObject({ markIndex: 0, series: 'A', facet: { id: 'panel', column: 'right' } });
    expect(left?.position).not.toEqual(right?.position);
    expect(left?.position[1]).toBeGreaterThanOrEqual(0);
    expect(left?.position[1]).toBeLessThanOrEqual(opts.layout?.height ?? 300);
    expect(right?.position[1]).toBeGreaterThanOrEqual(0);
    expect(right?.position[1]).toBeLessThanOrEqual(opts.layout?.height ?? 300);
  });
});

describe('基准定位器 — 边界与错误', () => {
  it('数据超出范围返回 null', () => {
    const spec = pointSpec({ id: 'sales' });
    const locator = createPlotLocator(spec, { sales: SALES }, { ...opts, environment: {} });

    expect(locator.datum(-1)).toBeNull();
    expect(locator.datum(SALES.length)).toBeNull();
    expect(locator.datum(999)).toBeNull();
  });

  it('未渲染的数据为空且不计入 series centroid', () => {
    const rows = [
      { month: 0, revenue: 10, city: 'X' },
      { month: 1, revenue: Number.NaN, city: 'X' },
      { month: 2, revenue: 9, city: 'X' },
    ];
    const spec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      id: 'sales',
      data: { reference: 'sales' },
      scales: [
        { type: 'linear', name: 'x' },
        { type: 'linear', name: 'y' },
      ],
      coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
      marks: [
        {
          type: 'path',
          encodings: { series: 'city', position: { x: { field: 'month' }, y: { field: 'revenue' } } },
          properties: { connectNulls: true },
        },
      ],
    });
    const locator = createPlotLocator(spec, { sales: rows }, { ...opts, environment: {} });

    expect(locator.datum(1)).toBeNull();
    expect(locator.datum(0)).not.toBeNull();
    expect(locator.datum(2)).not.toBeNull();

    const centroid = locator.series('X');

    expect(centroid).not.toBeNull();

    const a0 = locator.datum(0)!.position;
    const a2 = locator.datum(2)!.position;

    expect(centroid!.position[0]).toBeCloseTo((a0[0] + a2[0]) / 2, 6);
    expect(centroid!.position[1]).toBeCloseTo((a0[1] + a2[1]) / 2, 6);
  });

  it('缺失或全被跳过的系列返回 null', () => {
    const rows = [
      { month: 0, revenue: 10, city: 'X' },
      { month: 1, revenue: Number.NaN, city: 'Z' },
    ];
    const spec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      id: 'sales',
      data: { reference: 'sales' },
      scales: [
        { type: 'linear', name: 'x' },
        { type: 'linear', name: 'y' },
      ],
      coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
      marks: [
        { type: 'path', encodings: { series: 'city', position: { x: { field: 'month' }, y: { field: 'revenue' } } } },
      ],
    });
    const locator = createPlotLocator(spec, { sales: rows }, { ...opts, environment: {} });

    expect(locator.series('does-not-exist')).toBeNull();
    expect(locator.series('Z')).toBeNull();
  });

  it('无 plot id 时支持结构与无前缀地址寻址', () => {
    const spec = pointSpec();
    const locator = createPlotLocator(spec, { sales: SALES }, { ...opts, environment: {} });
    const nodes = datumNodes(firstLayer(spec, { sales: SALES }, opts));

    for (let index = 0; index < nodes.length; index++) {
      const anchor = locator.datum(index);

      expect(anchor).not.toBeNull();
      expect(anchor!.position).toEqual(nodes[index].position);
      expect(anchor!.id).toBeUndefined();
    }

    const viaAddress = locator.resolve('datum.0');

    expect(viaAddress).not.toBeNull();
    expect(viaAddress!.position).toEqual(nodes[0].position);
  });

  it('无效地址返回 null 而不抛错', () => {
    const spec = pointSpec({ id: 'sales' });
    const locator = createPlotLocator(spec, { sales: SALES }, { ...opts, environment: {} });

    expect(locator.series('undefined')).toBeNull();
    expect(locator.resolve('sales.datum.')).toBeNull();
    expect(locator.resolve('sales.datum.  ')).toBeNull();
    expect(locator.resolve('garbage')).toBeNull();
    expect(locator.resolve('')).toBeNull();
    expect(locator.resolve('wrongPlot.datum.0')).toBeNull();
    expect(locator.resolve('sales.bogus.0')).toBeNull();
    expect(locator.resolve('sales.datum.999')).toBeNull();
    expect(locator.resolve('sales.datum.notanumber')).toBeNull();
  });

  it('定位器纯无 IR 与输入数据集突变', () => {
    const rows = [
      { month: 0, revenue: 10 },
      { month: 1, revenue: 14 },
    ];
    const datasets: Datasets = { sales: rows };
    const specSnapshot = JSON.stringify(barSpec({ id: 'sales' }));
    const spec = barSpec({ id: 'sales' });
    const locator = createPlotLocator(spec, datasets, { ...opts, datumProvenance: true, environment: {} });

    const first = locator.datum(0);
    const second = locator.datum(0);

    expect(second).toEqual(first);

    locator.datum(1);
    locator.series('whatever');
    locator.resolve('sales.datum.1');

    for (const row of rows) {
      expect(readSourceIndex(row)).toBeUndefined();
      expect(Object.getOwnPropertySymbols(row)).toHaveLength(0);
    }

    expect(JSON.stringify(spec)).toBe(specSnapshot);
  });
});

describe('基准定位器——交互与变换等价性', () => {
  it('极坐标扇区数据项取扇片质心且落在渲染扇区内', () => {
    const spec = pieSpec({ id: 'pie' });
    const locator = createPlotLocator(spec, { d: PIE_ROWS }, { ...squareOpts, environment: {} });
    const nodes = datumNodes(firstLayer(spec, { d: PIE_ROWS }, squareOpts));

    expect(nodes.length).toBeGreaterThan(0);

    const center: [number, number] = [200, 200];

    for (let index = 0; index < nodes.length; index++) {
      const params = sectorParams(nodes[index]);
      const anchor = locator.datum(index);

      expect(anchor).not.toBeNull();
      expect(anchor!.position).not.toEqual(nodes[index].position);

      const [ax, ay] = anchor!.position;
      const dx = ax - center[0];
      const dy = ay - center[1];
      const r = Math.hypot(dx, dy);

      expect(r).toBeGreaterThanOrEqual(params.innerRadius - 1e-6);
      expect(r).toBeLessThanOrEqual(params.outerRadius + 1e-6);

      let angle = (Math.atan2(dy, dx) * 180) / Math.PI;
      if (angle < params.startAngle - 1e-6) angle += 360;

      expect(angle).toBeGreaterThanOrEqual(params.startAngle - 1e-6);
      expect(angle).toBeLessThanOrEqual(params.endAngle + 1e-6);

      const midAngle = ((params.startAngle + params.endAngle) / 2) * (Math.PI / 180);
      const midRadius = (params.innerRadius + params.outerRadius) / 2;

      expect(ax).toBeCloseTo(center[0] + midRadius * Math.cos(midAngle), 4);
      expect(ay).toBeCloseTo(center[1] + midRadius * Math.sin(midAngle), 4);
    }
  });

  it('datumIdField 上的 id 回填', () => {
    const rows = [
      { month: 0, revenue: 10, q: 'Q1' },
      { month: 1, revenue: 14, q: 'Q2' },
      { month: 2, revenue: 9, q: 'Q3' },
    ];
    const options: PlotsLoweringOptions = { ...opts, datumIdField: 'q' };
    const spec = barSpec({ id: 'sales' });
    const locator = createPlotLocator(spec, { sales: rows }, { ...options, environment: {} });
    const nodeIds = datumNodes(firstLayer(spec, { sales: rows }, options)).map(n => n.id);

    expect(nodeIds).toEqual(['sales.datum.Q1', 'sales.datum.Q2', 'sales.datum.Q3']);
    expect(locator.datum(0)!.id).toBe('sales.datum.Q1');
    expect(locator.datum(1)!.id).toBe('sales.datum.Q2');
    expect(locator.datum(2)!.id).toBe('sales.datum.Q3');

    const plain = createPlotLocator(spec, { sales: rows }, { ...opts, environment: {} });

    expect(plain.datum(0)!.id).toBeUndefined();
  });

  it('定位器匹配图级变换下的下沉序与 sourceIndex', () => {
    const spec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      id: 'sales',
      data: { reference: 'sales' },
      transform: [{ operation: { kind: 'sort', params: { field: 'revenue', order: 'descending' } } }],
      scales: [
        { type: 'band', name: 'xMonth' },
        { type: 'linear', name: 'yRevenue' },
      ],
      coordinate: { type: 'cartesian2D', x: 'xMonth', y: 'yRevenue' },
      marks: [{ type: 'interval', encodings: { position: { x: { field: 'month' }, y: { field: 'revenue' } } } }],
    });
    const datasets = { sales: SALES };
    const options: PlotsLoweringOptions = { ...opts, provenance: true, datumProvenance: true };
    const nodes = datumNodes(firstLayer(spec, datasets, options));
    const locator = createPlotLocator(spec, datasets, { ...options, environment: {} });

    expect(nodes).toHaveLength(3);

    for (let index = 0; index < nodes.length; index++) {
      const anchor = locator.datum(index);

      expect(anchor).not.toBeNull();
      expect(anchor!.position).toEqual(nodes[index].position);

      const nodeMeta = nodes[index].meta as { transformedIndex: number; sourceIndex?: number };
      const anchorMeta = anchor!.meta as { transformedIndex: number; sourceIndex?: number };

      expect(anchorMeta.transformedIndex).toBe(index);
      expect(anchorMeta.sourceIndex).toBe(nodeMeta.sourceIndex);
    }

    expect(nodes.map(n => (n.meta as { sourceIndex?: number }).sourceIndex)).toEqual([1, 0, 2]);
  });

  it('自定义变换定位器匹配下沉', () => {
    const spec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      id: 'custom',
      data: { reference: 'd' },
      transform: [{ operation: { kind: 'double', params: { field: 'x', as: 'x2' } } }],
      scales: [
        { type: 'linear', name: 'x' },
        { type: 'linear', name: 'y' },
      ],
      coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
      marks: [{ type: 'point', encodings: { position: { x: { field: 'x2' }, y: { field: 'y' } } } }],
    });
    const datasets = {
      d: [
        { x: 1, y: 2 },
        { x: 3, y: 4 },
      ],
    };
    const options: PlotsLoweringOptions = {
      definitions: { dataTransforms: [doubleDefinition] },
      implementations: { dataTransforms: [doubleDefinitionImplementation] },
      ...opts,
    };
    const nodes = datumNodes(firstLayer(spec, datasets, options));
    const locator = createPlotLocator(spec, datasets, { ...options, environment: {} });

    expect(nodes).toHaveLength(2);

    for (let index = 0; index < nodes.length; index++) {
      expect(locator.datum(index)!.position).toEqual(nodes[index].position);
    }
  });

  it('标记局部变换定位器匹配下沉', () => {
    const spec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      id: 'local',
      data: { reference: 'sales' },
      scales: [
        { type: 'linear', name: 'x' },
        { type: 'linear', name: 'y' },
      ],
      coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
      marks: [
        {
          type: 'point',
          transforms: [{ operation: { kind: 'sort', params: { field: 'revenue', order: 'descending' } } }],
          encodings: { position: { x: { field: 'month' }, y: { field: 'revenue' } } },
        },
      ],
    });
    const datasets = { sales: SALES };
    const options: PlotsLoweringOptions = { ...opts, provenance: true, datumProvenance: true };
    const nodes = datumNodes(firstLayer(spec, datasets, options));
    const locator = createPlotLocator(spec, datasets, { ...options, environment: {} });

    expect(nodes).toHaveLength(3);

    for (let index = 0; index < nodes.length; index++) {
      const anchor = locator.datum(index);

      expect(anchor).not.toBeNull();
      expect(anchor!.position).toEqual(nodes[index].position);
      expect((anchor!.meta as { sourceIndex?: number }).sourceIndex).toBe(
        (nodes[index].meta as { sourceIndex?: number }).sourceIndex,
      );
    }

    expect(nodes.map(node => (node.meta as { sourceIndex?: number }).sourceIndex)).toEqual([1, 0, 2]);
  });

  it('自定义组变换定位器元携带源索引', () => {
    const spec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      id: 'grouped',
      data: { reference: 'd' },
      transform: [{ operation: { kind: 'group-sum', params: { groupBy: 'group', field: 'value', as: 'total' } } }],
      scales: [
        { type: 'band', name: 'x' },
        { type: 'linear', name: 'y' },
      ],
      coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
      marks: [{ type: 'interval', encodings: { position: { x: { field: 'group' }, y: { field: 'total' } } } }],
    });
    const datasets = {
      d: [
        { group: 'A', value: 2 },
        { group: 'A', value: 3 },
        { group: 'B', value: 5 },
      ],
    };
    const locator = createPlotLocator(spec, datasets, {
      definitions: { dataTransforms: [groupSumDefinition] },
      implementations: { dataTransforms: [groupSumDefinitionImplementation] },
      environment: {},
      ...opts,
    });

    expect((locator.datum(0)!.meta as { sourceIndices?: Array<number> }).sourceIndices).toEqual([0, 1]);
    expect((locator.datum(1)!.meta as { sourceIndices?: Array<number> }).sourceIndices).toEqual([2]);
  });
});

describe('多视图定位器上下文消歧', () => {
  const weatherRows = [
    { region: 'north', day: 0, temperature: 10, rainfall: 100 },
    { region: 'south', day: 0, temperature: 20, rainfall: 50 },
    { region: 'north', day: 1, temperature: 15, rainfall: 80 },
    { region: 'south', day: 1, temperature: 25, rainfall: 70 },
  ];

  const overlaySpec = PlotSchema.parse({
    namespace: 'plot',
    type: 'plot',
    id: 'weather',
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
          placement: { kind: 'overlay', target: 'temp' },
        },
      ],
    },
    marks: [
      { type: 'point', encodings: { position: { x: { field: 'day' }, y: { field: 'temperature' } } } },
      {
        type: 'point',
        coordinateView: 'rain',
        encodings: { position: { x: { field: 'day' }, y: { field: 'rainfall' } } },
      },
    ],
    guides: [
      { type: 'axis', dimension: 'y', coordinateView: 'temp', placement: { kind: 'side', side: 'left' } },
      { type: 'axis', dimension: 'y', coordinateView: 'rain', placement: { kind: 'side', side: 'right' } },
    ],
  });

  const facetSpec = PlotSchema.parse({
    namespace: 'plot',
    type: 'plot',
    id: 'sales',
    data: { reference: 'weather' },
    scales: [
      { type: 'linear', name: 'xDay' },
      { type: 'linear', name: 'yTemp' },
    ],
    view: {
      defaultView: 'root',
      arrangements: [
        {
          kind: 'facet',
          id: 'region',
          coordinate: { type: 'cartesian2D', x: 'xDay', y: 'yTemp' },
          view: 'root',
          column: { field: 'region', order: ['north', 'south'] },
        },
      ],
    },
    marks: [{ type: 'point', encodings: { position: { x: { field: 'day' }, y: { field: 'temperature' } } } }],
  });

  const trackSpec = PlotSchema.parse({
    namespace: 'plot',
    type: 'plot',
    id: 'tracks',
    data: { reference: 'weather' },
    scales: [
      { type: 'linear', name: 'xDay' },
      { type: 'linear', name: 'yValue' },
    ],
    view: {
      defaultView: 'temp',
      arrangements: [
        {
          kind: 'track',
          id: 'lanes',
          coordinate: { type: 'cartesian2D', x: 'xDay', y: 'yValue' },
          sharedRoles: ['x'],
          tracks: [
            { id: 'temp', view: 'temp', band: { role: 'y', start: 0, end: 0.45 } },
            { id: 'rain', view: 'rain', band: { role: 'y', start: 0.55, end: 1 } },
          ],
        },
      ],
    },
    marks: [
      {
        type: 'point',
        coordinateView: 'temp',
        encodings: { position: { x: { field: 'day' }, y: { field: 'temperature' } } },
      },
      {
        type: 'point',
        coordinateView: 'rain',
        encodings: { position: { x: { field: 'day' }, y: { field: 'rainfall' } } },
      },
    ],
    guides: [{ type: 'axis', dimension: 'x', coordinateView: 'rain', grid: true }],
  });

  it('定位器按坐标视图区分相同索引并解析根地址与视图地址', () => {
    const locator = createPlotLocator(overlaySpec, { weather: weatherRows }, { ...opts, environment: {} });
    const temp = locator.datum(0, { coordinateView: 'temp' });
    const rain = locator.datum(0, { coordinateView: 'rain' });

    expect(temp?.meta.coordinateView).toBe('temp');
    expect(rain?.meta.coordinateView).toBe('rain');
    expect(rain?.position).not.toEqual(temp?.position);
    expect(locator.resolve('weather.datum.0')?.meta.transformedIndex).toBe(0);
    expect(locator.resolve('weather.view.rain.datum.0')?.meta.coordinateView).toBe('rain');
  });

  it('分面键消歧与未知视图或无效分面返回空', () => {
    const locator = createPlotLocator(facetSpec, { weather: weatherRows }, { ...opts, environment: {} });
    const north = locator.datum(0, { facet: { id: 'region', column: 'north' } });
    const south = locator.datum(0, { facet: { id: 'region', column: 'south' } });

    expect(north?.meta.facet).toEqual({ id: 'region', column: 'north' });
    expect(south?.meta.facet).toEqual({ id: 'region', column: 'south' });
    expect(south?.position[0]).toBeGreaterThan(north?.position[0] ?? 0);
    expect(locator.datum(0, { coordinateView: 'missing' })).toBeNull();
    expect(locator.datum(0, { facet: { id: 'region', column: 'west' } })).toBeNull();
  });

  it('轨道定位器返回轨道上下文', () => {
    const locator = createPlotLocator(trackSpec, { weather: weatherRows }, { ...opts, environment: {} });
    const rain = locator.datum(0, { track: 'rain' });

    expect(rain?.meta).toMatchObject({ coordinateView: 'rain', arrangement: 'lanes', track: 'rain' });
  });
});

describe('数据项定位器的锚点等价性及明确报错', () => {
  const dodgeSpec = (): IRPlot =>
    PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      id: 'dodge',
      data: { reference: 'd' },
      scales: [
        { type: 'band', name: 'x' },
        { type: 'linear', name: 'y' },
      ],
      coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
      marks: [
        {
          type: 'interval',
          encodings: {
            series: 'g',
            bounds: { x: { group: 'g' } },
            position: { x: { field: 'cat' }, y: { field: 'v' } },
          },
        },
      ],
    });
  const DODGE_ROWS = [
    { cat: 'A', g: 'p', v: 3 },
    { cat: 'A', g: 'q', v: 5 },
    { cat: 'B', g: 'p', v: 7 },
    { cat: 'B', g: 'q', v: 2 },
  ];

  const stackSpec = (): IRPlot =>
    PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      id: 'stk',
      data: { reference: 'd' },
      transform: [{ operation: { kind: 'stack', params: { x: 'cat', y: 'v', groupBy: 'g' } } }],
      scales: [
        { type: 'band', name: 'x' },
        { type: 'linear', name: 'y' },
      ],
      coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
      marks: [
        {
          type: 'interval',
          encodings: {
            series: 'g',
            bounds: { y: { from: { field: 'y0' }, to: { field: 'y1' } } },
            position: { x: { field: 'cat' } },
          },
        },
      ],
    });
  const STACK_ROWS = [
    { cat: 'A', g: 'p', v: 3 },
    { cat: 'A', g: 'q', v: 5 },
    { cat: 'B', g: 'p', v: 7 },
    { cat: 'B', g: 'q', v: 2 },
  ];

  const polarDodgeSpec = (): IRPlot =>
    PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      id: 'rose',
      data: { reference: 'd' },
      scales: [
        { type: 'band', name: 'a' },
        { type: 'linear', name: 'r', domain: [0, 10] },
      ],
      coordinate: { type: 'polar2D', x: 'a', y: 'r', interpolation: 'polar' },
      marks: [
        {
          type: 'interval',
          encodings: {
            series: 'g',
            bounds: { x: { group: 'g' } },
            position: { x: { field: 'cat' }, y: { field: 'v' } },
          },
        },
      ],
    });
  const POLAR_DODGE_ROWS = [
    { cat: 'A', g: 'p', v: 4 },
    { cat: 'A', g: 'q', v: 6 },
    { cat: 'B', g: 'p', v: 7 },
    { cat: 'B', g: 'q', v: 2 },
  ];

  it('锚奇偶笛卡尔闪避', () => {
    const spec = dodgeSpec();
    const datasets: Datasets = { d: DODGE_ROWS };
    const locator = createPlotLocator(spec, datasets, { ...opts, environment: {} });
    const nodes = datumNodes(firstLayer(spec, datasets, opts));

    expect(nodes).toHaveLength(DODGE_ROWS.length);

    for (let index = 0; index < nodes.length; index++) {
      const anchor = locator.datum(index);

      expect(anchor).not.toBeNull();
      expect(anchor!.position).toEqual(nodes[index].position);
    }
  });

  it('锚等价性笛卡尔堆叠', () => {
    const spec = stackSpec();
    const datasets: Datasets = { d: STACK_ROWS };
    const locator = createPlotLocator(spec, datasets, { ...opts, environment: {} });
    const nodes = datumNodes(firstLayer(spec, datasets, opts));

    expect(nodes).toHaveLength(STACK_ROWS.length);

    for (let index = 0; index < nodes.length; index++) {
      const anchor = locator.datum(index);

      expect(anchor).not.toBeNull();
      expect(anchor!.position).toEqual(nodes[index].position);
    }
  });

  it('锚定奇偶性极闪避', () => {
    const spec = polarDodgeSpec();
    const datasets: Datasets = { d: POLAR_DODGE_ROWS };
    const locator = createPlotLocator(spec, datasets, { ...squareOpts, environment: {} });
    const nodes = datumNodes(firstLayer(spec, datasets, squareOpts));

    expect(nodes.length).toBeGreaterThan(0);

    const center: [number, number] = [200, 200];

    for (let index = 0; index < nodes.length; index++) {
      const params = sectorParams(nodes[index]);
      const anchor = locator.datum(index);

      expect(anchor).not.toBeNull();

      const [ax, ay] = anchor!.position;
      const r = Math.hypot(ax - center[0], ay - center[1]);

      expect(r).toBeGreaterThanOrEqual(params.innerRadius - 1e-6);
      expect(r).toBeLessThanOrEqual(params.outerRadius + 1e-6);

      const midAngle = ((params.startAngle + params.endAngle) / 2) * (Math.PI / 180);
      const midRadius = (params.innerRadius + params.outerRadius) / 2;

      expect(ax).toBeCloseTo(center[0] + midRadius * Math.cos(midAngle), 4);
      expect(ay).toBeCloseTo(center[1] + midRadius * Math.sin(midAngle), 4);
    }
  });

  it('跨标记重复 datumId 与缺失 datumId 字段均明确报错', () => {
    const rows = [
      { month: 0, revenue: 10, q: 'Q1' },
      { month: 1, revenue: 14, q: 'Q2' },
    ];
    const spec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      id: 'multi',
      data: { reference: 'd' },
      scales: [
        { type: 'linear', name: 'x' },
        { type: 'linear', name: 'y' },
      ],
      coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
      marks: [
        { type: 'point', encodings: { position: { x: { field: 'month' }, y: { field: 'revenue' } } } },
        { type: 'interval', encodings: { position: { x: { field: 'month' }, y: { field: 'revenue' } } } },
      ],
    });
    const options: PlotsLoweringOptions = { ...opts, datumIdField: 'q' };

    expect(() => expandOf(spec, { d: rows }, options)).toThrow();
    expect(() => createPlotLocator(spec, { d: rows }, { ...options, environment: {} })).toThrow();

    const missingRows = [
      { month: 0, revenue: 10, q: 'Q1' },
      { month: 1, revenue: 14 },
      { month: 2, revenue: 9, q: 'Q3' },
    ];

    expect(() => expandOf(barSpec({ id: 'sales' }), { sales: missingRows }, options)).toThrow();
    expect(() =>
      createPlotLocator(barSpec({ id: 'sales' }), { sales: missingRows }, { ...options, environment: {} }),
    ).toThrow();
  });

  it('解析系列数字', () => {
    const TREND = [
      { t: 0, v: 4, g: 5 },
      { t: 1, v: 8, g: 5 },
      { t: 0, v: 2, g: 6 },
      { t: 1, v: 6, g: 6 },
    ];
    const spec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      id: 'p',
      data: { reference: 't' },
      scales: [
        { type: 'linear', name: 'x' },
        { type: 'linear', name: 'y' },
      ],
      coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
      marks: [{ type: 'path', encodings: { series: 'g', position: { x: { field: 't' }, y: { field: 'v' } } } }],
    });
    const locator = createPlotLocator(spec, { t: TREND }, { ...opts, environment: {} });
    const viaAddress = locator.resolve('p.series.5');

    expect(viaAddress).not.toBeNull();
    expect(Number.isFinite(viaAddress!.position[0])).toBe(true);
    expect(Number.isFinite(viaAddress!.position[1])).toBe(true);

    const structural = locator.series(5);

    expect(structural).not.toBeNull();
    expect(viaAddress!.position).toEqual(structural!.position);
  });

  it('spec.width/height 优先于非法 options.layout，且复用 preparedData 时不重复执行外部变换', async () => {
    const sizedSpec: IRPlot = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      width: 300,
      height: 200,
      data: { reference: 'd' },
      scales: [
        { type: 'linear', name: 'x', domain: [0, 10], domainPadding: 0 },
        { type: 'linear', name: 'y', domain: [0, 10], domainPadding: 0 },
      ],
      coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
      marks: [{ type: 'point', encodings: { position: { x: { field: 'x' }, y: { field: 'y' } } } }],
    });
    expect(
      createPlotLocator(
        sizedSpec,
        { d: [{ x: 5, y: 5 }] },
        { layout: { width: -1, height: -1 }, environment: {} },
      ).datum(0),
    ).not.toBeNull();

    let executions = 0;
    const provider: DataTransformImplementationProvider<never> = {
      resolve: stage => ({
        kind: 'supported',
        implementation: {
          definition: stage.definition,
          execute: input => {
            if (input.kind !== 'result') throw new Error('expected result input');
            executions += 1;
            return {
              rows: input.result.rows.map(row => ({ ...row, scaled: Number(row.v) * 10 })),
              model: stage.outputModel,
            };
          },
        },
      }),
    };
    const extSpec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      id: 'extPlot',
      data: {
        reference: 'ext',
        model: [
          { name: 'x', type: 'continuous' },
          { name: 'v', type: 'continuous' },
        ],
      },
      dataExecution: { mode: 'external', external: 'extProvider' },
      transform: [{ operation: { kind: 'normalize', params: { field: 'v', as: 'scaled' } } }],
      scales: [
        { type: 'linear', name: 'sx', domain: [0, 10], domainPadding: 0 },
        { type: 'linear', name: 'sy', domain: [0, 100], domainPadding: 0 },
      ],
      coordinate: { type: 'cartesian2D', x: 'sx', y: 'sy' },
      marks: [{ type: 'point', encodings: { position: { x: { field: 'x' }, y: { field: 'scaled' } } } }],
    });
    const prepared = await (
      await preparePlotData(
        extSpec,
        {
          dataBindings: {
            ext: {
              kind: 'rows',
              rows: [
                { x: 2, v: 3 },
                { x: 8, v: 7 },
              ],
            },
          },
          dataTransformExecutor: createDataTransformExecutor({
            externalProviders: [{ name: 'extProvider', provider }],
          }),
          lineage: {},
        },
        { provenance: true },
      )
    ).execute();
    expect(executions).toBe(1);

    const locator = createPlotLocator(extSpec, {}, { layout: { width: 400, height: 200 }, environment: {} }, prepared);
    const lineageLocator = createPlotLineageLocator(
      extSpec,
      {},
      { layout: { width: 400, height: 200 }, environment: {}, lineage: { locatorAnchors: true } },
      prepared,
    );
    expect(executions).toBe(1);
    const hit = locator.datum(1);
    const lineageHit = lineageLocator.datum(1);
    expect(hit).not.toBeNull();
    expect(lineageHit?.anchor.position).toEqual(hit!.position);
    expect(lineageHit?.lineage.queryKind === 'datum' ? lineageHit.lineage.sourceIdentity?.indices : undefined).toEqual([
      1,
    ]);
    expect(lineageHit?.lineage.locatorAnchor?.address).toBe('extPlot.datum.1');
    expect(
      createPlotLocator(extSpec, {}, { layout: { width: 400, height: 200 }, environment: {} }).datum(0),
    ).toBeNull();
    expect(
      createPlotLocator(extSpec, {}, { layout: { width: 0, height: 200 }, environment: {} }, prepared).datum(0),
    ).toBeNull();
  });

  it('path 支持 coordinateView/track/facet 上下文定位与歧义判空，未绘出的单点 path 不遮蔽同面板 point', () => {
    const collectPathVertices = (
      child: IRChild,
      offset: [number, number] = [0, 0],
    ): Array<{ points: Array<[number, number]> }> => {
      if (child.type === 'path') {
        const points = (child as IRPath).children.flatMap(step =>
          'to' in step && Array.isArray(step.to)
            ? [[step.to[0] + offset[0], step.to[1] + offset[1]] as [number, number]]
            : [],
        );
        return [{ points }];
      }
      if (child.type !== 'scope') return [];
      const scope = child as IRScope;
      let dx = 0;
      let dy = 0;
      for (const transform of scope.transforms ?? []) {
        if (transform.kind === 'translate') {
          dx += transform.x;
          dy += transform.y;
        }
      }
      return scope.children.flatMap(item => collectPathVertices(item, [offset[0] + dx, offset[1] + dy]));
    };

    const multiViewSpec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      id: 'mv',
      data: { reference: 'd' },
      scales: [
        { type: 'linear', name: 'x', domain: [0, 10], domainPadding: 0 },
        { type: 'linear', name: 'y1', domain: [0, 10], domainPadding: 0 },
        { type: 'linear', name: 'y2', domain: [0, 100], domainPadding: 0 },
      ],
      view: {
        defaultView: 'v1',
        views: [
          { id: 'v1', coordinate: { type: 'cartesian2D', x: 'x', y: 'y1' } },
          {
            id: 'v2',
            coordinate: { type: 'cartesian2D', x: 'x', y: 'y2' },
            placement: { kind: 'overlay', target: 'v1' },
          },
        ],
      },
      marks: [
        { type: 'path', coordinateView: 'v1', encodings: { position: { x: { field: 'x' }, y: { field: 'a' } } } },
        { type: 'path', coordinateView: 'v2', encodings: { position: { x: { field: 'x' }, y: { field: 'b' } } } },
        { type: 'point', coordinateView: 'v2', encodings: { position: { x: { field: 'x' }, y: { field: 'b' } } } },
      ],
    });
    const mvRows = [
      { x: 0, a: 2, b: 20 },
      { x: 10, a: 8, b: 80 },
    ];
    const mvLocator = createPlotLocator(
      multiViewSpec,
      { d: mvRows },
      { layout: { width: 300, height: 200 }, environment: {} },
    );
    const mvPaths = collectPathVertices(
      lowerPlotCandidate(
        multiViewSpec,
        { d: mvRows },
        { layout: { width: 300, height: 200 }, textMeasurer: measureLabel },
      ).child,
    );
    expect(mvLocator.datum(1, { coordinateView: 'v1' })?.position).toEqual(mvPaths[0].points[1]);
    expect(mvLocator.resolve('mv.view.v1.datum.1')?.position).toEqual(mvPaths[0].points[1]);
    expect(mvLocator.datum(1, { coordinateView: 'v2' })).toBeNull();
    expect(mvLocator.datum(1, { coordinateView: 'v2', markIndex: 1 })?.position).toEqual(mvPaths[1].points[1]);

    const trackSpec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      id: 'trk',
      data: { reference: 'd' },
      scales: [
        { type: 'linear', name: 'x', domain: [0, 10], domainPadding: 0 },
        { type: 'linear', name: 'y1', domain: [0, 10], domainPadding: 0 },
        { type: 'linear', name: 'y2', domain: [0, 10], domainPadding: 0 },
      ],
      view: {
        defaultView: 'top',
        arrangements: [
          {
            kind: 'track',
            id: 'stack',
            coordinate: { type: 'cartesian2D', x: 'x', y: 'y1' },
            sharedRoles: ['x'],
            tracks: [
              { id: 't1', view: 'top', band: { role: 'y', start: 0, end: 0.45 } },
              { id: 't2', view: 'bottom', band: { role: 'y', start: 0.55, end: 1 } },
            ],
          },
        ],
      },
      marks: [
        { type: 'path', coordinateView: 'top', encodings: { position: { x: { field: 'x' }, y: { field: 'a' } } } },
        { type: 'path', coordinateView: 'bottom', encodings: { position: { x: { field: 'x' }, y: { field: 'b' } } } },
      ],
    });
    const trackRows = [
      { x: 0, a: 2, b: 8 },
      { x: 10, a: 8, b: 2 },
    ];
    const trackLocator = createPlotLocator(
      trackSpec,
      { d: trackRows },
      { layout: { width: 320, height: 240 }, environment: {} },
    );
    const trackPaths = collectPathVertices(
      lowerPlotCandidate(
        trackSpec,
        { d: trackRows },
        { layout: { width: 320, height: 240 }, textMeasurer: measureLabel },
      ).child,
    );
    expect(trackLocator.datum(0, { track: 't2' })?.position).toEqual(trackPaths[1].points[0]);
    expect(trackLocator.resolve('trk.track.t2.datum.1')?.position).toEqual(trackPaths[1].points[1]);

    const facetSpec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      id: 'fc',
      data: { reference: 'd' },
      scales: [
        { type: 'linear', name: 'x', domain: [0, 10], domainPadding: 0 },
        { type: 'linear', name: 'y', domain: [0, 10], domainPadding: 0 },
      ],
      view: {
        defaultView: 'panel',
        arrangements: [
          {
            kind: 'facet',
            id: 'f',
            coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
            view: 'panel',
            column: { field: 'g' },
          },
        ],
      },
      marks: [{ type: 'path', encodings: { position: { x: { field: 'x' }, y: { field: 'y' } } } }],
    });
    const facetRows = [
      { g: 'A', x: 0, y: 2 },
      { g: 'A', x: 10, y: 8 },
      { g: 'B', x: 0, y: 4 },
      { g: 'B', x: 10, y: 6 },
    ];
    const facetLocator = createPlotLocator(
      facetSpec,
      { d: facetRows },
      { layout: { width: 400, height: 200 }, environment: {} },
    );
    const facetPaths = collectPathVertices(
      lowerPlotCandidate(
        facetSpec,
        { d: facetRows },
        { layout: { width: 400, height: 200 }, textMeasurer: measureLabel },
      ).child,
    );
    expect(facetLocator.datum(0)).toBeNull();
    const panelBHit = facetLocator.datum(1, { facet: { id: 'f', column: 'B' } });
    expect(panelBHit?.position).toEqual(facetPaths[1].points[1]);
    expect(panelBHit!.position[0]).toBeGreaterThan(facetPaths[0].points[1][0]);
    expect(facetLocator.resolve('fc.facet.f.column.B.datum.1')?.position).toEqual(facetPaths[1].points[1]);

    const mixedFacetSpec = PlotSchema.parse({
      ...facetSpec,
      id: 'mix',
      marks: [
        { type: 'path', encodings: { series: 's', position: { x: { field: 'x' }, y: { field: 'y' } } } },
        { type: 'point', encodings: { position: { x: { field: 'x' }, y: { field: 'y' } } } },
      ],
    });
    const mixedLocator = createPlotLocator(
      mixedFacetSpec,
      {
        d: [
          { g: 'A', s: 'S1', x: 1, y: 2 },
          { g: 'A', s: 'S1', x: 8, y: 8 },
          { g: 'B', s: 'S2', x: 5, y: 5 },
        ],
      },
      { layout: { width: 400, height: 200 }, environment: {} },
    );
    expect(mixedLocator.datum(0, { facet: { id: 'f', column: 'B' }, markIndex: 0 })).toBeNull();
    expect(mixedLocator.series('S2', { facet: { id: 'f', column: 'B' }, markIndex: 0 })).toBeNull();
    expect(mixedLocator.datum(0, { facet: { id: 'f', column: 'B' } })?.meta.mark).toBe('point');
  });

  it('分面地址段保持类型敏感与点号可逆编码，区分 1/"1"、true/"true"、null/"null" 并兼容孤立代理项', () => {
    const samples = [
      'North',
      '1',
      1,
      1.5,
      -2.25,
      true,
      false,
      'true',
      null,
      'null',
      'v1.2',
      '~n:1',
      '50%2E0',
      'a,b',
      '',
      ['A', 1, 'v1.2', true, null],
    ] as const;

    const encodedSet = new Set<string>();
    for (const sample of samples) {
      const encoded = encodeFacetAddressValue(sample);
      expect(encoded).toBeDefined();
      expect(encoded!.includes('.')).toBe(false);
      expect(encodedSet.has(encoded!)).toBe(false);
      encodedSet.add(encoded!);
      expect(decodeFacetAddressValue(encoded!)).toEqual(sample);
    }
    expect(decodeFacetAddressValue('~s:%ZZ')).toBeUndefined();
    expect(decodeFacetAddressValue('~n:NaN')).toBeUndefined();
    expect(decodeFacetAddressValue('~n:0x1')).toBeUndefined();
    expect(decodeFacetAddressValue('~unknown:x')).toBeUndefined();
    expect(decodeFacetAddressValue('~t:A,,B')).toBeUndefined();
    expect(decodeFacetAddressValue('~t:A,~s:,B')).toEqual(['A', '', 'B']);
    expect(encodeFacetAddressValue(Number.NaN)).toBeUndefined();

    const spec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      id: 'typed',
      data: { reference: 'd' },
      scales: [
        { type: 'linear', name: 'x', domain: [0, 10], domainPadding: 0 },
        { type: 'linear', name: 'y', domain: [0, 10], domainPadding: 0 },
      ],
      view: {
        defaultView: 'v',
        arrangements: [
          {
            kind: 'facet',
            id: 'f',
            coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
            view: 'v',
            row: { field: 'k' },
          },
        ],
      },
      marks: [{ type: 'point', encodings: { position: { x: { field: 'x' }, y: { field: 'y' } } } }],
    });
    const rows = [
      { k: 1, x: 2, y: 2 },
      { k: '1', x: 5, y: 5 },
      { k: 'v1.2', x: 8, y: 8 },
      { k: 1.5, x: 3, y: 7 },
      { k: true, x: 6, y: 3 },
      { k: null, x: 4, y: 6 },
    ];
    const lineageLocator = createPlotLineageLocator(
      spec,
      { d: rows },
      { layout: { width: 300, height: 600 }, environment: {}, lineage: { locatorAnchors: true } },
    );

    const numHit = lineageLocator.datum(0, { facet: { id: 'f', row: 1 } })!;
    const strHit = lineageLocator.datum(0, { facet: { id: 'f', row: '1' } })!;
    const dotHit = lineageLocator.datum(0, { facet: { id: 'f', row: 'v1.2' } })!;
    const floatHit = lineageLocator.datum(0, { facet: { id: 'f', row: 1.5 } })!;
    const boolHit = lineageLocator.datum(0, { facet: { id: 'f', row: true } })!;
    const nullHit = lineageLocator.datum(0, { facet: { id: 'f', row: null } })!;

    for (const hit of [numHit, strHit, dotHit, floatHit, boolHit, nullHit]) {
      const address = hit.lineage.locatorAnchor!.address;
      expect(lineageLocator.resolve(address)?.anchor).toEqual(hit.anchor);
    }
    expect(numHit.lineage.locatorAnchor?.address).toBe('typed.facet.f.row.~n:1.datum.0');
    expect(strHit.lineage.locatorAnchor?.address).toBe('typed.facet.f.row.1.datum.0');
    expect(numHit.anchor.position).not.toEqual(strHit.anchor.position);
    expect(dotHit.lineage.locatorAnchor?.address).toBe('typed.facet.f.row.~s:v1%2E2.datum.0');
    expect(floatHit.lineage.locatorAnchor?.address).toBe('typed.facet.f.row.~n:1%2E5.datum.0');
    expect(boolHit.lineage.locatorAnchor?.address).toBe('typed.facet.f.row.~b:true.datum.0');
    expect(nullHit.lineage.locatorAnchor?.address).toBe('typed.facet.f.row.~null.datum.0');
    expect(lineageLocator.resolve('typed.facet.f.row.~s:%ZZ.datum.0')).toBeNull();
    expect(lineageLocator.resolve('typed.facet.f.row.~n:0x1.datum.0')).toBeNull();

    const surrogateKey = '.\uD800';
    expect(encodeFacetAddressValue(surrogateKey)).toBe('~s:%2E%uD800');
    expect(decodeFacetAddressValue('~s:%2E%uD800')).toBe(surrogateKey);
    expect(decodeFacetAddressValue(encodeFacetAddressValue('%uD800')!)).toBe('%uD800');
    const surrogateLocator = createPlotLineageLocator(
      spec,
      { d: [{ k: surrogateKey, x: 2, y: 3 }] },
      { layout: { width: 300, height: 200 }, environment: {}, lineage: { locatorAnchors: true } },
    );
    const surrogateHit = surrogateLocator.datum(0, { facet: { id: 'f', row: surrogateKey } })!;
    expect(surrogateHit.lineage.locatorAnchor?.address).toBe('typed.facet.f.row.~s:%2E%uD800.datum.0');
    expect(surrogateLocator.resolve(surrogateHit.lineage.locatorAnchor!.address)?.anchor).toEqual(surrogateHit.anchor);
  });

  it('TC-11: locator 对自定义 CellGeometry.anchor 与分面 translate 偏移解耦求值', () => {
    const customAnchorCoord = defineCoordinate({
      type: 'custom-anchor',
      schema: object({ type: literal('custom-anchor') }),
      roles: ['x', 'y'],
      layout: (_op, ctx) => ({
        plotArea: { x: 0, y: 0, width: ctx.size.width, height: ctx.size.height },
        ranges: { x: [0, ctx.size.width], y: [ctx.size.height, 0] },
      }),
      createFrame: (_op, _layout, ctx) => {
        const xScale = ctx.scales.x!;
        const yScale = ctx.scales.y!;
        return createCoordinateFrame(
          'custom-anchor',
          { x: { scale: xScale }, y: { scale: yScale } },
          {
            mapRoles: values => [xScale.map(values[0]), yScale.map(values[1])],
            projectPoint: ([px, py]) => [px, py],
            projectCell: cell => {
              const x = cell.x ?? [0, 0];
              const y = cell.y ?? [0, 0];
              const midX = (x[0] + x[1]) / 2;
              const midY = (y[0] + y[1]) / 2;
              return {
                position: [0, 0],
                anchor: [midX + 7, midY - 5],
                shape: { type: 'polygon', params: { sides: 5 } },
                minimumSize: { width: 12, height: 12 },
              };
            },
          },
        );
      },
    });

    const facetCustomSpec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      id: 'ca',
      data: { reference: 'd' },
      scales: [
        { type: 'band', name: 'x' },
        { type: 'linear', name: 'y', domain: [0, 10], domainPadding: 0 },
      ],
      view: {
        defaultView: 'main',
        arrangements: [
          {
            kind: 'facet',
            id: 'f',
            view: 'main',
            coordinate: { type: 'custom-anchor' },
            column: { field: 'g', order: ['L', 'R'] },
          },
        ],
      },
      marks: [{ type: 'interval', encodings: { position: { x: { field: 'c' }, y: { field: 'v' } } } }],
    });
    const rows = [
      { g: 'L', c: 'A', v: 6 },
      { g: 'R', c: 'A', v: 6 },
    ];
    const locator = createPlotLocator(
      facetCustomSpec,
      { d: rows },
      {
        layout: { width: 400, height: 200 },
        definitions: { coordinates: [customAnchorCoord] },
        environment: {},
      },
    );
    const left = locator.datum(0, { facet: { id: 'f', column: 'L' } });
    const right = locator.datum(0, { facet: { id: 'f', column: 'R' } });
    expect(left).not.toBeNull();
    expect(right).not.toBeNull();
    // anchor != position ([0, 0])，且右侧分面应用了 translate 偏移
    expect(left!.position[0]).toBeGreaterThan(7);
    expect(right!.position[0]).toBeGreaterThan(left!.position[0] + 100);
    expect(right!.position[1]).toBeCloseTo(left!.position[1], 6);
  });

  it('T08: Interval 显式 projectCell 与默认轮廓在 writer 原地改写或替换 node.position 时定位语义精准且 projectCell 仅调用 1 次', () => {
    let projectCellCalls = 0;
    const customNoAnchorCoord = defineCoordinate({
      type: 'custom-cell-no-anchor',
      schema: object({ type: literal('custom-cell-no-anchor') }),
      roles: ['x', 'y'],
      layout: (_op, ctx) => ({
        plotArea: { x: 0, y: 0, width: ctx.size.width, height: ctx.size.height },
        ranges: {
          x: [0, ctx.size.width] as [number, number],
          y: [ctx.size.height, 0] as [number, number],
        },
      }),
      createFrame: (_op, _layout, ctx) =>
        createCoordinateFrame(
          'custom-cell-no-anchor',
          { x: { scale: ctx.scales.x }, y: { scale: ctx.scales.y } },
          {
            mapRoles: ([x, y]) => [Number(x), Number(y)],
            projectPoint: ([x, y]) => [x, y],
            projectCell: () => {
              projectCellCalls += 1;
              return { position: [50, 60], shape: 'rectangle', minimumSize: { width: 20, height: 30 } };
            },
          },
        ),
    });

    const inPlaceMutateChannel = defineChannel<number>({
      channel: 'inPlaceShift',
      bind: ctx => ({ evaluate: row => (typeof ctx.read(row) === 'number' ? (ctx.read(row) as number) : undefined) }),
    });
    const inPlaceShiftPatch = defineMarkLower({
      name: 'in-place-shift-patch',
      mode: 'patch',
      marks: ['interval'],
      patch: {
        node: (node, ctx) => {
          const value = ctx.channel('inPlaceShift');
          if (typeof value === 'number' && Array.isArray(node.position)) {
            node.position[0] += value;
          }
        },
      },
    });

    const explicitSpec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      id: 't08-explicit',
      data: { reference: 'd' },
      coordinate: { type: 'custom-cell-no-anchor' },
      scales: [
        { type: 'band', name: 'x' },
        { type: 'linear', name: 'y', domain: [0, 10], domainPadding: 0 },
      ],
      marks: [
        {
          type: 'interval',
          lower: 'in-place-shift-patch',
          encodings: {
            position: { x: { field: 'c' }, y: { field: 'v' } },
            series: 'c',
            channels: { inPlaceShift: 'dx' },
          },
        },
      ],
    });
    const explicitLocator = createPlotLocator(
      explicitSpec,
      { d: [{ c: 'A', v: 5, dx: 200 }] },
      {
        layout: { width: 200, height: 100 },
        definitions: {
          coordinates: [customNoAnchorCoord],
          channels: [inPlaceMutateChannel],
          markLowers: [inPlaceShiftPatch],
        },
        environment: {},
      },
    );
    // 显式 projectCell：即使无 anchor 且 writer 原地修改了 node.position[0]，locator 仍读未污染的编译期 [50, 60]
    expect(explicitLocator.datum(0)?.position).toEqual([50, 60]);
    expect(explicitLocator.series('A')?.position).toEqual([50, 60]);
    expect(explicitLocator.datum(0)?.position).toEqual([50, 60]);
    // projectCell 全程（含多次 datum/series 查询）仅调用 1 次
    expect(projectCellCalls).toBe(1);

    // 默认轮廓采样坐标（无 projectCell）：读取 post-writer 修改后的 node.position
    const defaultContourCoord = defineCoordinate({
      type: 'default-contour-cell',
      schema: object({ type: literal('default-contour-cell') }),
      roles: ['x', 'y'],
      layout: (_op, ctx) => ({
        plotArea: { x: 0, y: 0, width: ctx.size.width, height: ctx.size.height },
        ranges: {
          x: [0, ctx.size.width] as [number, number],
          y: [ctx.size.height, 0] as [number, number],
        },
      }),
      createFrame: (_op, _layout, ctx) =>
        createCoordinateFrame(
          'default-contour-cell',
          { x: { scale: ctx.scales.x }, y: { scale: ctx.scales.y } },
          {
            mapRoles: ([x, y]) => [Number(x), Number(y)],
            projectPoint: ([x, y]) => [x, y],
          },
        ),
    });
    const defaultSpec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      id: 't08-default',
      data: { reference: 'd' },
      coordinate: { type: 'default-contour-cell' },
      scales: [
        { type: 'band', name: 'x' },
        { type: 'linear', name: 'y', domain: [0, 10], domainPadding: 0 },
      ],
      marks: [
        {
          type: 'interval',
          lower: 'in-place-shift-patch',
          encodings: { position: { x: { field: 'c' }, y: { field: 'v' } }, channels: { inPlaceShift: 'dx' } },
        },
      ],
    });
    const baseLocator = createPlotLocator(
      defaultSpec,
      { d: [{ c: 'A', v: 5, dx: 0 }] },
      {
        layout: { width: 200, height: 100 },
        definitions: {
          coordinates: [defaultContourCoord],
          channels: [inPlaceMutateChannel],
          markLowers: [inPlaceShiftPatch],
        },
        environment: {},
      },
    );
    const shiftedLocator = createPlotLocator(
      defaultSpec,
      { d: [{ c: 'A', v: 5, dx: 75 }] },
      {
        layout: { width: 200, height: 100 },
        definitions: {
          coordinates: [defaultContourCoord],
          channels: [inPlaceMutateChannel],
          markLowers: [inPlaceShiftPatch],
        },
        environment: {},
      },
    );
    expect(shiftedLocator.datum(0)!.position[0]).toBeCloseTo(baseLocator.datum(0)!.position[0] + 75, 6);
  });

  it('T09: Interval 无 series 不生成系列，writer 写非数组符号 position 时 datum 返回 null 但显式 series 经编译期几何零重投影回退', () => {
    let projectCellCalls = 0;
    const countingCoord = defineCoordinate({
      type: 't09-counting-coord',
      schema: object({ type: literal('t09-counting-coord') }),
      roles: ['x', 'y'],
      layout: (_op, ctx) => ({
        plotArea: { x: 0, y: 0, width: ctx.size.width, height: ctx.size.height },
        ranges: { x: [0, ctx.size.width] as [number, number], y: [ctx.size.height, 0] as [number, number] },
      }),
      createFrame: (_op, _layout, ctx) =>
        createCoordinateFrame(
          't09-counting-coord',
          { x: { scale: ctx.scales.x }, y: { scale: ctx.scales.y } },
          {
            mapRoles: ([x, y]) => [Number(x), Number(y)],
            projectPoint: ([x, y]) => [x, y],
            projectCell: () => {
              projectCellCalls += 1;
              return {
                position: [40, 30],
                anchor: [45, 35],
                shape: 'rectangle',
                minimumSize: { width: 10, height: 10 },
              };
            },
          },
        ),
    });
    const symbolicPosChannel = defineChannel<string>({
      channel: 'symbolicPos',
      bind: ctx => ({ evaluate: row => (typeof ctx.read(row) === 'string' ? (ctx.read(row) as string) : undefined) }),
    });
    const symbolicPosPatch = defineMarkLower({
      name: 'symbolic-pos-patch',
      mode: 'patch',
      marks: ['interval'],
      patch: {
        node: (node, ctx) => {
          const value = ctx.channel('symbolicPos');
          if (typeof value === 'string') {
            node.position = { of: value, offset: [0, 0] };
          }
        },
      },
    });

    const withSeriesSpec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      id: 't09-series',
      data: { reference: 'd' },
      coordinate: { type: 't09-counting-coord' },
      scales: [
        { type: 'band', name: 'x' },
        { type: 'linear', name: 'y', domain: [0, 10], domainPadding: 0 },
      ],
      marks: [
        {
          type: 'interval',
          lower: 'symbolic-pos-patch',
          encodings: {
            position: { x: { field: 'c' }, y: { field: 'v' } },
            series: 's',
            channels: { symbolicPos: 'target' },
          },
        },
      ],
    });
    const withSeriesLocator = createPlotLocator(
      withSeriesSpec,
      { d: [{ c: 'A', v: 5, s: 'S1', target: 'anchor-1' }] },
      {
        layout: { width: 200, height: 100 },
        definitions: {
          coordinates: [countingCoord],
          channels: [symbolicPosChannel],
          markLowers: [symbolicPosPatch],
        },
        environment: {},
      },
    );
    expect(withSeriesLocator.datum(0)).toBeNull();
    expect(withSeriesLocator.series('S1')?.position).toEqual([45, 35]);
    expect(projectCellCalls).toBe(1);

    // 无显式 encodings.series 时不生成任何系列
    const withoutSeriesSpec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      id: 't09-no-series',
      data: { reference: 'd' },
      coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
      scales: [
        { type: 'band', name: 'x' },
        { type: 'linear', name: 'y', domain: [0, 10], domainPadding: 0 },
      ],
      marks: [
        {
          type: 'interval',
          encodings: {
            position: { x: { field: 'c' }, y: { field: 'v' } },
            bounds: { x: { group: 'g' } },
          },
        },
      ],
    });
    const noSeriesLocator = createPlotLocator(
      withoutSeriesSpec,
      { d: [{ c: 'A', g: 'G1', v: 5 }] },
      { layout: { width: 200, height: 100 }, environment: {} },
    );
    expect(noSeriesLocator.series('G1')).toBeNull();
  });

  it('T11: Path 仅按 color 分组不误触显式 renderedSeries 过滤，且数值型 series 支持数字与字符串地址匹配', () => {
    const colorOnlySpec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      id: 't11-color',
      data: { reference: 'd' },
      coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
      scales: [
        { type: 'linear', name: 'x', domain: [0, 10], domainPadding: 0 },
        { type: 'linear', name: 'y', domain: [0, 10], domainPadding: 0 },
      ],
      marks: [
        {
          type: 'path',
          encodings: {
            position: { x: { field: 'x' }, y: { field: 'y' } },
            color: 'grp',
          },
        },
      ],
    });
    const colorOnlyLocator = createPlotLocator(
      colorOnlySpec,
      {
        d: [
          { x: 1, y: 2, grp: 'valid' },
          { x: 5, y: 8, grp: 'valid' },
          { x: 8, y: 4, grp: 'single-point' },
        ],
      },
      { layout: { width: 200, height: 100 }, environment: {} },
    );
    // 仅 color 分组（无显式 series）下，非空路径图层对可投影行不套用 renderedSeries 过滤
    expect(colorOnlyLocator.datum(2)).not.toBeNull();

    const numericSeriesSpec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      id: 't11-num',
      data: { reference: 'd' },
      coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
      scales: [
        { type: 'linear', name: 'x', domain: [0, 10], domainPadding: 0 },
        { type: 'linear', name: 'y', domain: [0, 10], domainPadding: 0 },
      ],
      marks: [
        {
          type: 'path',
          encodings: {
            position: { x: { field: 'x' }, y: { field: 'y' } },
            series: 'year',
          },
        },
      ],
    });
    const numericLocator = createPlotLocator(
      numericSeriesSpec,
      {
        d: [
          { x: 0, y: 2, year: 2025 },
          { x: 10, y: 8, year: 2025 },
        ],
      },
      { layout: { width: 200, height: 100 }, environment: {} },
    );
    expect(numericLocator.series(2025)).not.toBeNull();
    expect(numericLocator.resolve('t11-num.series.2025')).toEqual(numericLocator.series(2025));
  });

  it('T13: Link 定位仅检查最终路径首条 move，首 move 为符号目标且后续有数组 move 或无 move 时均返回 null', () => {
    const symbolicFirstMoveSpec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      id: 't13-sym',
      data: { reference: 'd' },
      coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
      scales: [
        { type: 'linear', name: 'x', domain: [0, 10], domainPadding: 0 },
        { type: 'linear', name: 'y', domain: [0, 10], domainPadding: 0 },
      ],
      marks: [
        {
          type: 'point',
          id: 'pts',
          anchorId: { field: 'id' },
          encodings: { position: { x: { field: 'x' }, y: { field: 'y' } } },
          properties: { autoPadding: false },
        },
        {
          type: 'link',
          encodings: {
            steps: [
              { kind: 'move', to: { mark: 'pts', key: { field: 'id' } } },
              { kind: 'line', to: { x: { field: 'x2' }, y: { field: 'y2' } } },
              { kind: 'move', to: { x: { field: 'x2' }, y: { field: 'y2' } } },
              { kind: 'line', to: { x: { field: 'x' }, y: { field: 'y' } } },
            ],
          },
        },
      ],
    });
    const symLocator = createPlotLocator(
      symbolicFirstMoveSpec,
      { d: [{ id: 'p0', x: 1, y: 1, x2: 8, y2: 8 }] },
      { layout: { width: 200, height: 100 }, environment: {} },
    );
    // 首条 move 是符号目标，后续 move 是数组坐标 -> 绝不跳查后续 move，返回 null
    expect(symLocator.datum(0, { markIndex: 1 })).toBeNull();

    // patch 清空 move 后无 move -> 返回 null
    const stripMoveChannel = defineChannel<number>({
      channel: 'stripMove',
      bind: ctx => ({ evaluate: row => (typeof ctx.read(row) === 'number' ? (ctx.read(row) as number) : undefined) }),
    });
    const stripMovePatch = defineMarkLower({
      name: 'strip-move-patch',
      mode: 'patch',
      marks: ['link'],
      patch: {
        path: (path, ctx) => {
          if (ctx.channel('stripMove') !== undefined) {
            path.children = path.children.filter(step => step.kind !== 'move');
          }
        },
      },
    });
    const noMoveSpec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      id: 't13-nomove',
      data: { reference: 'd' },
      coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
      scales: [
        { type: 'linear', name: 'x', domain: [0, 10], domainPadding: 0 },
        { type: 'linear', name: 'y', domain: [0, 10], domainPadding: 0 },
      ],
      marks: [
        {
          type: 'link',
          lower: 'strip-move-patch',
          encodings: {
            from: { x: { field: 'x' }, y: { field: 'y' } },
            to: { x: { field: 'x2' }, y: { field: 'y2' } },
            channels: { stripMove: 'flag' },
          },
        },
      ],
    });
    const noMoveLocator = createPlotLocator(
      noMoveSpec,
      { d: [{ x: 1, y: 1, x2: 8, y2: 8, flag: 1 }] },
      {
        layout: { width: 200, height: 100 },
        definitions: { channels: [stripMoveChannel], markLowers: [stripMovePatch] },
        environment: {},
      },
    );
    expect(noMoveLocator.datum(0, { markIndex: 0 })).toBeNull();
  });

  it('Interval 按颜色分组后，locator.series 末项 meta 严格对齐最终颜色分组发射顺序', () => {
    const spec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      id: 'interval-color-order',
      data: { reference: 'd' },
      coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
      scales: [
        { type: 'band', name: 'x' },
        { type: 'linear', name: 'y', domain: [0, 10], domainPadding: 0 },
        { type: 'ordinal', name: 'c', domain: ['red', 'blue'], range: ['#ff0000', '#0000ff'] },
      ],
      marks: [
        {
          type: 'interval',
          encodings: {
            position: { x: { field: 'cat' }, y: { field: 'v' } },
            color: { field: 'tone', scale: 'c' },
            series: 's',
          },
        },
      ],
    });
    // 行序为 [0(red), 1(blue), 2(red)]，按颜色分组后最终发射顺序为 [0(red), 2(red), 1(blue)]，末项身份必为 1
    const rows = [
      { cat: 'A', v: 4, tone: 'red', s: 'S' },
      { cat: 'B', v: 6, tone: 'blue', s: 'S' },
      { cat: 'C', v: 8, tone: 'red', s: 'S' },
    ];
    const locator = createPlotLocator(spec, { d: rows }, { layout: { width: 300, height: 200 }, environment: {} });
    const d0 = locator.datum(0)!;
    const d1 = locator.datum(1)!;
    const d2 = locator.datum(2)!;
    const seriesHit = locator.series('S')!;

    expect(seriesHit.position[0]).toBeCloseTo((d0.position[0] + d1.position[0] + d2.position[0]) / 3, 9);
    expect(seriesHit.position[1]).toBeCloseTo((d0.position[1] + d1.position[1] + d2.position[1]) / 3, 9);
    expect(seriesHit.meta.transformedIndex).toBe(1);
    expect(seriesHit.meta.sourceIndex).toBe(1);
    expect(seriesHit.meta.series).toBe('S');
  });
});
