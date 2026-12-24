import type { IRNode, IRScope, IRShapeValue } from '@retikz/core';
import { describe, expect, it } from 'vitest';

import { getChannelField, defineChannel } from '../../src/contract';
import type { AnyChannelDefinition } from '../../src/contract';
import type { PlotsLoweringOptions } from '../../src/pipeline/expand';
import { lowerPlotWithDataArtifact } from '../../src/pipeline/expand/lower';
import type { IRPlot, IRPlotChannel } from '../../src/schemas';
import { PlotSchema } from '../../src/schemas';
import { swatchNodesOf } from '../helpers/legend';
import { measureLabel } from '../helpers/text-measurement';

const intensityChannel = defineChannel<number>({
  channel: 'intensity',
  legend: 'ramp',
  resolve: (ctx, binding) => {
    const field = getChannelField(binding);
    const valueOf = (row: Record<string, unknown>): number => Number(row[field]);
    const nums = ctx.rows.map(row => valueOf(row)).filter(Number.isFinite);
    const lo = Math.min(...nums);
    const hi = Math.max(...nums);
    const map = (v: number): number => 0.3 + (hi === lo ? 0.5 : (v - lo) / (hi - lo)) * (1 - 0.3);

    return {
      resolver: row => {
        const v = valueOf(row);
        return Number.isFinite(v) ? map(v) : undefined;
      },
      descriptor: {
        channel: 'intensity',
        mapping: {
          domain: [lo, hi],
          range: [0.3, 1],
          map: value => (typeof value === 'number' ? map(value) : undefined),
        },
        scaleType: 'linear',
        domain: [lo, hi],
        range: [0.3, 1],
        field,
        fieldType: ctx.model.find(definition => definition.name === field)?.type,
      },
    };
  },
  deliver: {
    node: (node, value) => {
      node.style = { ...node.style, opacity: value };
    },
  },
});

const categoryColorChannel = defineChannel<string>({
  channel: 'categoryColor',
  legend: 'swatch',
  resolve: (ctx, binding) => {
    const field = getChannelField(binding);
    const domain = [...new Set(ctx.rows.map(row => String(row[field])))];
    const range = ['#dc2626', '#2563eb'];
    const colorByCategory = new Map(domain.map((category, index) => [category, range[index]] as const));

    return {
      resolver: row => colorByCategory.get(String(row[field])),
      descriptor: {
        channel: 'categoryColor',
        scaleType: 'ordinal',
        domain,
        range,
        field,
        fieldType: ctx.model.find(definition => definition.name === field)?.type,
      },
    };
  },
  deliver: {
    node: (node, value) => {
      node.style = { ...node.style, fill: value };
    },
  },
});

const symbolLegendChannel = defineChannel<IRShapeValue>({
  channel: 'symbolCode',
  legend: 'symbol',
  resolve: (ctx, binding) => {
    const field = getChannelField(binding);
    const domain = [...new Set(ctx.rows.map(row => String(row[field])))];
    const shapes: Array<IRShapeValue> = ['circle', 'diamond'];
    const shapeByCategory = new Map(
      domain.map((category, index) => [category, shapes[index % shapes.length]] as const),
    );

    return {
      resolver: row => shapeByCategory.get(String(row[field])),
      descriptor: {
        channel: 'symbolCode',
        scaleType: 'ordinal',
        domain,
        range: shapes,
        field,
        fieldType: ctx.model.find(definition => definition.name === field)?.type,
      },
    };
  },
  deliver: {
    node: (node, value) => {
      node.shape = value;
    },
  },
});

const opts = (defs?: Array<AnyChannelDefinition>): PlotsLoweringOptions => ({
  layout: { width: 480, height: 300 },
  definitions: { channels: defs },
});

const scatterSpec = (channels?: Record<string, IRPlotChannel>): IRPlot =>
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
        encodings: {
          position: { x: { field: 'x' }, y: { field: 'y' } },
          ...(channels === undefined ? {} : { channels }),
        },
      },
    ],
  });

const nodesOf = (scope: IRScope): Array<IRNode> => {
  const out: Array<IRNode> = [];

  const walk = (children: ReadonlyArray<unknown>): void => {
    for (const child of children) {
      const node = child as { type?: string; children?: ReadonlyArray<unknown> };
      if (node.type === 'node') out.push(child as IRNode);
      else if (node.type === 'scope' && node.children) walk(node.children);
    }
  };

  walk(scope.children);

  return out;
};

const scopesOf = (scope: IRScope): Array<IRScope> => {
  const out: Array<IRScope> = [];

  const walk = (node: IRScope): void => {
    out.push(node);

    for (const child of node.children) {
      if ((child as { type?: string }).type === 'scope') walk(child as IRScope);
    }
  };

  walk(scope);

  return out;
};

const firstLayer = (
  spec: IRPlot,
  datasets: Record<string, Array<Record<string, unknown>>>,
  options: PlotsLoweringOptions,
): IRScope =>
  (lowerPlotWithDataArtifact(spec, datasets, { ...options, textMeasurer: measureLabel }).child as IRScope)
    .children[0] as IRScope;

const expandOf = (
  spec: IRPlot,
  datasets: Record<string, Array<Record<string, unknown>>>,
  options: PlotsLoweringOptions,
): IRScope => lowerPlotWithDataArtifact(spec, datasets, { ...options, textMeasurer: measureLabel }).child as IRScope;

describe('自定义节点通道与图例扩展', () => {
  const rows = [
    { x: 0, y: 0, score: 0 },
    { x: 1, y: 1, score: 5 },
    { x: 2, y: 2, score: 10 },
  ];

  it('自定义强度传递给节点不透明度', () => {
    const spec = scatterSpec({ intensity: 'score' });
    const nodes = nodesOf(firstLayer(spec, { d: rows }, opts([intensityChannel])));
    const opacities = nodes.map(n => n.style?.opacity ?? NaN);

    expect(opacities[0]).toBeCloseTo(0.3, 6);
    expect(opacities[1]).toBeCloseTo(0.65, 6);
    expect(opacities[2]).toBeCloseTo(1, 6);
  });

  it('未应用未绑定的自定义通道', () => {
    const spec = scatterSpec();
    const nodes = nodesOf(firstLayer(spec, { d: rows }, opts([intensityChannel])));

    expect(nodes.every(n => n.style?.opacity === undefined)).toBe(true);
  });

  it('通道绑定缺少已注册定义时明确报错', () => {
    const spec = scatterSpec({ intensity: 'score' });

    expect(() => firstLayer(spec, { d: rows }, opts())).toThrow(/channel "intensity" is not registered/);
  });

  it('自定义通道与内置大小共存', () => {
    const spec = PlotSchema.parse({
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
          encodings: {
            size: 'score',
            channels: { intensity: 'score' },
            position: { x: { field: 'x' }, y: { field: 'y' } },
          },
        },
      ],
    });
    const nodes = nodesOf(firstLayer(spec, { d: rows }, opts([intensityChannel])));

    expect(nodes.every(n => n.style?.opacity !== undefined)).toBe(true);
    expect(nodes.some(n => n.layout?.minimumSize !== undefined)).toBe(true);
  });

  it('自定义通道图例从注册表描述符中下沉', () => {
    const spec = PlotSchema.parse({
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
          encodings: { channels: { intensity: 'score' }, position: { x: { field: 'x' }, y: { field: 'y' } } },
        },
      ],
      guides: [{ type: 'legend', channel: 'intensity' }],
    });
    const root = expandOf(spec, { d: rows }, opts([intensityChannel]));
    const legend = scopesOf(root).find(scope => scope.id === 'legend.intensity');

    expect(legend).toBeDefined();

    const ramp = legend
      ? swatchNodesOf(legend).find(
          node =>
            typeof node.style?.fill === 'object' &&
            'kind' in node.style.fill &&
            node.style.fill.kind === 'linearGradient',
        )
      : undefined;

    expect(ramp).toBeDefined();
  });

  it('自定义颜色通道样本使用描述符颜色', () => {
    const colorRows = [
      { x: 0, y: 0, tone: 'warm' },
      { x: 1, y: 1, tone: 'cool' },
    ];
    const spec = PlotSchema.parse({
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
          encodings: { channels: { categoryColor: 'tone' }, position: { x: { field: 'x' }, y: { field: 'y' } } },
        },
      ],
      guides: [{ type: 'legend', channel: 'categoryColor' }],
    });
    const root = expandOf(spec, { d: colorRows }, opts([categoryColorChannel]));
    const legend = scopesOf(root).find(scope => scope.id === 'legend.categoryColor');

    expect(legend).toBeDefined();

    const fills = legend
      ? swatchNodesOf(legend)
          .filter(node => node.text === undefined)
          .map(node => node.style?.fill)
      : [];

    expect(fills).toEqual(['#dc2626', '#2563eb']);
  });

  it('没有默认颜色的符号图例使用第一个系列颜色', () => {
    const symbolRows = [
      { x: 0, y: 0, kind: 'A' },
      { x: 1, y: 1, kind: 'B' },
    ];
    const spec = PlotSchema.parse({
      ...scatterSpec({ symbolCode: 'kind' }),
      guides: [{ type: 'legend', channel: 'symbolCode' }],
    });
    const root = expandOf(spec, { d: symbolRows }, opts([symbolLegendChannel]));
    const legend = scopesOf(root).find(scope => scope.id === 'legend.symbolCode');
    const mark = scopesOf(root).find(scope => scope.defaults?.node?.shape === 'circle');
    const fills = legend
      ? swatchNodesOf(legend)
          .filter(node => node.text === undefined)
          .map(node => node.style?.fill)
      : [];

    expect(mark?.defaults?.node?.style?.fill).toBeDefined();
    expect(fills).toEqual([mark?.defaults?.node?.style?.fill, mark?.defaults?.node?.style?.fill]);
  });

  it('自定义通道图例拒绝不兼容输出类型', () => {
    const invalidChannel = defineChannel<number>({
      channel: 'invalidSymbol',
      legend: 'symbol',
      resolve: (ctx, binding) => {
        const field = getChannelField(binding);

        return {
          resolver: row => Number(row[field]),
          descriptor: {
            channel: 'invalidSymbol',
            scaleType: 'linear',
            domain: [0, 1],
            range: [1, 2],
            field,
            fieldType: ctx.model.find(definition => definition.name === field)?.type,
          },
        };
      },
      deliver: {
        node: (node, value) => {
          node.layout = { ...node.layout, minimumSize: value };
        },
      },
    });
    const spec = PlotSchema.parse({
      ...scatterSpec({ invalidSymbol: 'score' }),
      guides: [{ type: 'legend', channel: 'invalidSymbol' }],
    });

    expect(() => expandOf(spec, { d: rows }, opts([invalidChannel]))).toThrow(
      /legend form "symbol" requires shape range values/,
    );
  });
});
