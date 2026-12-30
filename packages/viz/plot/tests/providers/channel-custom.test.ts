import type { IRNode, IRScope, IRShapeValue } from '@retikz/core';
import { describe, expect, it } from 'vitest';

import { defineChannel } from '../../src/contract';
import type { AnyChannelDefinition } from '../../src/contract';
import { RetikzPlotErrorCode } from '../../src/error';
import type { AnyMarkLowerDefinition, PlotsLoweringOptions } from '../../src/pipeline';
import { defineMarkLower, lowerPlotCandidate } from '../../src/pipeline/lower';
import type { IRPlot, IRPlotChannel } from '../../src/schemas';
import { PlotSchema } from '../../src/schemas';
import { LegendForm } from '../../src/shared';
import { swatchNodesOf } from '../helpers/legend';
import { measureLabel } from '../helpers/text-measurement';

const intensityChannel = defineChannel<number>({
  channel: 'intensity',
  bind: ctx => {
    const valueOf = (row: Record<string, unknown>): number => Number(ctx.read(row));
    const nums = ctx.dataView.rows.map(row => valueOf(row)).filter(Number.isFinite);
    const lo = Math.min(...nums);
    const hi = Math.max(...nums);
    const map = (v: number): number => 0.3 + (hi === lo ? 0.5 : (v - lo) / (hi - lo)) * (1 - 0.3);

    return {
      evaluate: row => {
        const v = valueOf(row);
        return Number.isFinite(v) ? map(v) : undefined;
      },
      descriptor: {
        channel: 'intensity',
        legendForm: LegendForm.Ramp,
        mapping: {
          domain: [lo, hi],
          range: [0.3, 1],
          map: value => (typeof value === 'number' ? map(value) : undefined),
        },
        scaleType: 'linear',
        domain: [lo, hi],
        range: [0.3, 1],
        field: ctx.field.name,
        fieldType: ctx.field.type,
      },
    };
  },
});

const intensityPatch = defineMarkLower({
  name: 'intensity-point',
  mode: 'patch',
  marks: ['point'],
  patch: {
    node: (node, ctx) => {
      const value = ctx.channel('intensity');
      if (typeof value === 'number') {
        node.style = { ...node.style, opacity: value };
      }
    },
  },
});

const categoryColorChannel = defineChannel<string>({
  channel: 'categoryColor',
  bind: ctx => {
    const domain = [...new Set(ctx.dataView.rows.map(row => String(ctx.read(row))))];
    const range: Array<`#${string}`> = ['#dc2626', '#2563eb'];
    const colorByCategory = new Map(domain.map((category, index) => [category, range[index]] as const));

    return {
      evaluate: row => colorByCategory.get(String(ctx.read(row))),
      descriptor: {
        channel: 'categoryColor',
        legendForm: LegendForm.Swatch,
        scaleType: 'ordinal',
        domain,
        range,
        field: ctx.field.name,
        fieldType: ctx.field.type,
      },
    };
  },
});

const categoryColorPatch = defineMarkLower({
  name: 'category-color-point',
  mode: 'patch',
  marks: ['point'],
  patch: {
    node: (node, ctx) => {
      const value = ctx.channel('categoryColor');
      if (typeof value === 'string') {
        node.style = { ...node.style, fill: value as `#${string}` };
      }
    },
  },
});

const symbolLegendChannel = defineChannel<IRShapeValue>({
  channel: 'symbolCode',
  bind: ctx => {
    const domain = [...new Set(ctx.dataView.rows.map(row => String(ctx.read(row))))];
    const shapes: Array<IRShapeValue> = ['circle', 'diamond'];
    const shapeByCategory = new Map(
      domain.map((category, index) => [category, shapes[index % shapes.length]] as const),
    );

    return {
      evaluate: row => shapeByCategory.get(String(ctx.read(row))),
      descriptor: {
        channel: 'symbolCode',
        legendForm: LegendForm.Symbol,
        scaleType: 'ordinal',
        domain,
        range: shapes,
        field: ctx.field.name,
        fieldType: ctx.field.type,
      },
    };
  },
});

const symbolLegendPatch = defineMarkLower({
  name: 'symbol-code-point',
  mode: 'patch',
  marks: ['point'],
  patch: {
    node: (node, ctx) => {
      const value = ctx.channel('symbolCode');
      if (typeof value === 'string') {
        node.shape = value as IRShapeValue;
      }
    },
  },
});

const opts = (
  channels?: Array<AnyChannelDefinition>,
  markLowers?: ReadonlyArray<AnyMarkLowerDefinition>,
): PlotsLoweringOptions => ({
  layout: { width: 480, height: 300 },
  definitions: {
    channels,
    ...(markLowers === undefined ? {} : { markLowers }),
  },
});

const scatterSpec = (channels?: Record<string, IRPlotChannel>, lower?: string): IRPlot =>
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
        ...(lower === undefined ? {} : { lower }),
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
  (lowerPlotCandidate(spec, datasets, { ...options, textMeasurer: measureLabel }).child as IRScope)
    .children[0] as IRScope;

const expandOf = (
  spec: IRPlot,
  datasets: Record<string, Array<Record<string, unknown>>>,
  options: PlotsLoweringOptions,
): IRScope => lowerPlotCandidate(spec, datasets, { ...options, textMeasurer: measureLabel }).child as IRScope;

describe('自定义节点通道与图例扩展', () => {
  const rows = [
    { x: 0, y: 0, score: 0 },
    { x: 1, y: 1, score: 5 },
    { x: 2, y: 2, score: 10 },
  ];

  it('自定义强度通过 MarkLowerDefinition.patch 传递给节点不透明度', () => {
    const spec = scatterSpec({ intensity: 'score' }, 'intensity-point');
    const nodes = nodesOf(firstLayer(spec, { d: rows }, opts([intensityChannel], [intensityPatch])));
    const opacities = nodes.map(n => n.style?.opacity ?? NaN);

    expect(opacities[0]).toBeCloseTo(0.3, 6);
    expect(opacities[1]).toBeCloseTo(0.65, 6);
    expect(opacities[2]).toBeCloseTo(1, 6);
  });

  it('未应用未绑定的自定义通道', () => {
    const spec = scatterSpec(undefined, 'intensity-point');
    const nodes = nodesOf(firstLayer(spec, { d: rows }, opts([intensityChannel], [intensityPatch])));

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
          lower: 'intensity-point',
          encodings: {
            size: 'score',
            channels: { intensity: 'score' },
            position: { x: { field: 'x' }, y: { field: 'y' } },
          },
        },
      ],
    });
    const nodes = nodesOf(firstLayer(spec, { d: rows }, opts([intensityChannel], [intensityPatch])));

    expect(nodes.every(n => n.style?.opacity !== undefined)).toBe(true);
    expect(nodes.some(n => n.layout?.minimumSize !== undefined)).toBe(true);
  });

  it('自定义通道图例从自包含 descriptor.legendForm 中下沉（含 numeric({ legendForm })）', () => {
    const numericRampChannel = defineChannel<number>({
      channel: 'numericRamp',
      bind: ctx => ctx.mapping.numeric({ range: [0.3, 1], clamp: true, legendForm: LegendForm.Ramp }),
    });
    const numericRampPatch = defineMarkLower({
      name: 'numeric-ramp-point',
      mode: 'patch',
      marks: ['point'],
      patch: {
        node: (node, ctx) => {
          const v = ctx.channel('numericRamp');
          if (typeof v === 'number') node.style = ctx.mergeGraphicStyle(node.style, { opacity: { overall: v } });
        },
      },
    });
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
          lower: 'numeric-ramp-point',
          encodings: { channels: { numericRamp: 'score' }, position: { x: { field: 'x' }, y: { field: 'y' } } },
        },
      ],
      guides: [{ type: 'legend', channel: 'numericRamp' }],
    });
    const root = expandOf(spec, { d: rows }, opts([numericRampChannel], [numericRampPatch]));
    const legend = scopesOf(root).find(scope => scope.id === 'legend.numericRamp');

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

  it('省略 descriptor.legendForm 的自定义通道显式请求图例时抛出 GuideInvalid（TC-02）', () => {
    const noLegendFormChannel = defineChannel<number>({
      channel: 'plainMetric',
      bind: ctx => ctx.mapping.numeric({ range: [0.2, 1], clamp: true }),
    });
    const spec = PlotSchema.parse({
      ...scatterSpec({ plainMetric: 'score' }),
      guides: [{ type: 'legend', channel: 'plainMetric' }],
    });

    expect(() => expandOf(spec, { d: rows }, opts([noLegendFormChannel]))).toThrow(
      expect.objectContaining({ code: RetikzPlotErrorCode.GuideInvalid }),
    );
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
          lower: 'category-color-point',
          encodings: { channels: { categoryColor: 'tone' }, position: { x: { field: 'x' }, y: { field: 'y' } } },
        },
      ],
      guides: [{ type: 'legend', channel: 'categoryColor' }],
    });
    const root = expandOf(spec, { d: colorRows }, opts([categoryColorChannel], [categoryColorPatch]));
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
      ...scatterSpec({ symbolCode: 'kind' }, 'symbol-code-point'),
      guides: [{ type: 'legend', channel: 'symbolCode' }],
    });
    const root = expandOf(spec, { d: symbolRows }, opts([symbolLegendChannel], [symbolLegendPatch]));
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
      bind: ctx => ({
        evaluate: row => Number(ctx.read(row)),
        descriptor: {
          channel: 'invalidSymbol',
          legendForm: LegendForm.Symbol,
          scaleType: 'linear',
          domain: [0, 1],
          range: [1, 2],
          field: ctx.field.name,
          fieldType: ctx.field.type,
        },
      }),
    });
    const spec = PlotSchema.parse({
      ...scatterSpec({ invalidSymbol: 'score' }),
      guides: [{ type: 'legend', channel: 'invalidSymbol' }],
    });

    expect(() => expandOf(spec, { d: rows }, opts([invalidChannel]))).toThrow(
      /legend form "symbol" requires shape range values/,
    );
  });

  it('自定义通道可直接复用 mapping.shape() 消费当前主题形状调色板并产出符号图例描述符', () => {
    const badgeShapeChannel = defineChannel<IRShapeValue>({
      channel: 'badgeShape',
      bind: ctx => ctx.mapping.shape(),
    });
    const badgeShapePatch = defineMarkLower({
      name: 'badge-shape-point',
      mode: 'patch',
      marks: ['point'],
      patch: {
        node: (node, ctx) => {
          const shape = ctx.channel('badgeShape');
          if (typeof shape === 'string') node.shape = shape as IRShapeValue;
        },
      },
    });
    const spec = PlotSchema.parse({
      ...scatterSpec({ badgeShape: 'group' }, 'badge-shape-point'),
      defaultPlot: { palette: { shape: ['diamond', 'star'] } },
      guides: [{ type: 'legend', channel: 'badgeShape' }],
    });
    const root = expandOf(
      spec,
      {
        d: [
          { x: 0, y: 0, group: 'A' },
          { x: 1, y: 1, group: 'B' },
        ],
      },
      opts([badgeShapeChannel], [badgeShapePatch]),
    );
    const mark = root.children[0] as IRScope;
    const shapes = mark.children.filter((child): child is IRNode => child.type === 'node').map(node => node.shape);

    expect(shapes).toEqual(['diamond', 'star']);
    expect(scopesOf(root).some(scope => scope.id === 'legend.badgeShape')).toBe(true);
  });
});
