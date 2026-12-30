import type { IRNode, IRScope, IRShapeValue } from '@retikz/core';
import { describe, expect, it } from 'vitest';

import { defineChannel } from '../../src/contract';
import type { PlotsLoweringOptions } from '../../src/pipeline';
import { createPlotCompositeDefinitions } from '../../src/pipeline';
import { defineMarkLower, lowerPlotCandidate } from '../../src/pipeline/lower';
import { PLOT_SHAPE_PALETTE } from '../../src/providers';
import type { IRPlot, IRPlotChannel } from '../../src/schemas';
import { PlotSchema } from '../../src/schemas';
import { compileTestResult } from '../helpers/compilation';
import { measureLabel } from '../helpers/text-measurement';

const cartOpts: PlotsLoweringOptions = { layout: { width: 480, height: 300 } };

const expandOf = (spec: IRPlot, datasets: Record<string, Array<Record<string, unknown>>>): IRScope =>
  lowerPlotCandidate(spec, datasets, { ...cartOpts, textMeasurer: measureLabel }).child as IRScope;

const firstLayer = (spec: IRPlot, datasets: Record<string, Array<Record<string, unknown>>>): IRScope =>
  expandOf(spec, datasets).children[0] as IRScope;

const collectNodes = (layer: IRScope): Array<IRNode> => {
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

const shapeOf = (node: IRNode): IRShapeValue | undefined => node.shape;

const pointSpec = (shape: IRPlotChannel | undefined, fixedShape?: IRShapeValue): IRPlot =>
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
        encodings: { position: { x: { field: 'x' }, y: { field: 'y' } }, ...(shape === undefined ? {} : { shape }) },
        ...(fixedShape === undefined ? {} : { properties: { shape: fixedShape } }),
      },
    ],
  });

describe('shape channel 类别映射', () => {
  it('形状字段将类别稳定映射到调色板并循环复用', () => {
    const uniqueCats = Array.from({ length: PLOT_SHAPE_PALETTE.length + 1 }, (_unused, index) => `C${index}`);
    const cats = [...uniqueCats, uniqueCats[0]];
    const data = cats.map((g, i) => ({ x: i, y: i, g }));
    const nodes = collectNodes(firstLayer(pointSpec('g'), { d: data }));

    expect(nodes.map(shapeOf)).toEqual([...PLOT_SHAPE_PALETTE, PLOT_SHAPE_PALETTE[0], PLOT_SHAPE_PALETTE[0]]);
  });

  it('内置形状调色板全量与核心形状提供者一起编译', () => {
    const data = PLOT_SHAPE_PALETTE.map((_shape, index) => ({ x: index, y: index, g: `C${index}` }));
    const spec = pointSpec('g');
    const [definition] = createPlotCompositeDefinitions({ d: data }, cartOpts);

    expect(
      () =>
        compileTestResult({ version: 1, type: 'scene', children: [spec] }, { composites: [definition], padding: 0 })
          .scene,
    ).not.toThrow();
  });

  it('defaultPlot 形状调色板保留结构化参考', () => {
    const custom = [{ type: 'polygon', params: { sides: 5, rotate: -90 } }, 'cross'] satisfies Array<IRShapeValue>;
    const spec = PlotSchema.parse({
      ...pointSpec('g'),
      defaultPlot: { palette: { shape: custom } },
    });
    const data = [
      { x: 0, y: 0, g: 'A' },
      { x: 1, y: 1, g: 'B' },
      { x: 2, y: 2, g: 'C' },
    ];
    const nodes = collectNodes(firstLayer(spec, { d: data }));

    expect(nodes.map(shapeOf)).toEqual([custom[0], custom[1], custom[0]]);
  });

  it('形状值常量', () => {
    const data = [
      { x: 0, y: 0 },
      { x: 1, y: 1 },
    ];
    const nodes = collectNodes(firstLayer(pointSpec(undefined, 'diamond'), { d: data }));

    expect(nodes.every(n => shapeOf(n) === 'diamond')).toBe(true);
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
      't',
      [
        { x: 0, y: 0, t: '2024-01-01' },
        { x: 1, y: 1, t: '2024-02-01' },
      ],
    ],
  ])('%s 类型的形状字段明确报错', (_kind, field, data) => {
    expect(() => expandOf(pointSpec(field), { d: data })).toThrow(/shape requires a categorical field/);
  });

  it('按 data.model 分类顺序解析 shape domain 且对象形调色板按数据项深隔离', () => {
    const baseSpec = (order: Array<string>) =>
      PlotSchema.parse({
        namespace: 'plot',
        type: 'plot',
        data: {
          reference: 'd',
          model: [
            { name: 'x', type: 'continuous' },
            { name: 'y', type: 'continuous' },
            { name: 'k', type: 'categorical', order },
          ],
        },
        scales: [
          { type: 'linear', name: 'x', domain: [0, 10], domainPadding: 0 },
          { type: 'linear', name: 'y', domain: [0, 10], domainPadding: 0 },
        ],
        coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
        marks: [{ type: 'point', encodings: { position: { x: { field: 'x' }, y: { field: 'y' } }, shape: 'k' } }],
      });
    const rows = [
      { x: 1, y: 1, k: 'A' },
      { x: 5, y: 5, k: 'B' },
      { x: 9, y: 9, k: 'C' },
    ];
    const descNodes = collectNodes(firstLayer(baseSpec(['C', 'B', 'A']), { d: rows }));
    const ascNodes = collectNodes(firstLayer(baseSpec(['A', 'B', 'C']), { d: rows }));
    expect(descNodes[2].shape).toEqual(ascNodes[0].shape);
    expect(descNodes[0].shape).toEqual(ascNodes[2].shape);

    const explicitScaleSpec = PlotSchema.parse({
      ...baseSpec(['C', 'B', 'A']),
      scales: [
        { type: 'linear', name: 'x', domain: [0, 10], domainPadding: 0 },
        { type: 'linear', name: 'y', domain: [0, 10], domainPadding: 0 },
        { type: 'ordinal', name: 'shapeScale', domain: ['A', 'B', 'C'], range: [...PLOT_SHAPE_PALETTE.slice(0, 3)] },
      ],
      marks: [
        {
          type: 'point',
          encodings: { position: { x: { field: 'x' }, y: { field: 'y' } }, shape: { field: 'k', scale: 'shapeScale' } },
        },
      ],
    });
    const explicitNodes = collectNodes(firstLayer(explicitScaleSpec, { d: rows }));
    expect(explicitNodes[0].shape).toEqual(ascNodes[0].shape);

    const customSidesChannel = defineChannel<number>({
      channel: 'customSides',
      bind: ctx => {
        if (ctx.scale !== undefined) return undefined;
        return {
          evaluate: row => {
            const value = ctx.read(row);
            return typeof value === 'number' ? value : undefined;
          },
        };
      },
    });
    const customSidesPatch = defineMarkLower({
      name: 'custom-sides-patch',
      mode: 'patch',
      marks: ['point'],
      patch: {
        node: (node, ctx) => {
          const value = ctx.channel('customSides');
          if (
            typeof value === 'number' &&
            typeof node.shape === 'object' &&
            'params' in node.shape &&
            node.shape.params
          ) {
            (node.shape.params as Record<string, unknown>).sides = value;
          }
        },
      },
    });
    const customShape = { type: 'polygon' as const, params: { sides: 5, rotate: 0 } };
    const isolatedPlot: IRPlot = {
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      defaultPlot: { palette: { shape: [customShape] } },
      coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
      scales: [
        { type: 'linear', name: 'x', domain: [0, 10] },
        { type: 'linear', name: 'y', domain: [0, 10] },
      ],
      marks: [
        {
          type: 'point',
          lower: 'custom-sides-patch',
          encodings: {
            position: { x: { field: 'x' }, y: { field: 'y' } },
            shape: 'cat',
            channels: { customSides: 'sides' },
          },
        },
      ],
    };
    const isolatedLowered = lowerPlotCandidate(
      isolatedPlot,
      {
        d: [
          { x: 1, y: 2, cat: 'a', sides: 3 },
          { x: 5, y: 6, cat: 'b', sides: 7 },
        ],
      },
      {
        layout: { width: 200, height: 120 },
        textMeasurer: measureLabel,
        definitions: { channels: [customSidesChannel], markLowers: [customSidesPatch] },
      },
    );
    const isolatedNodes = collectNodes(isolatedLowered.child as IRScope);
    expect(
      typeof isolatedNodes[0].shape === 'object' && isolatedNodes[0].shape.type === 'polygon'
        ? isolatedNodes[0].shape.params?.sides
        : undefined,
    ).toBe(3);
    expect(
      typeof isolatedNodes[1].shape === 'object' && isolatedNodes[1].shape.type === 'polygon'
        ? isolatedNodes[1].shape.params?.sides
        : undefined,
    ).toBe(7);
    expect(customShape.params.sides).toBe(5);
  });
});
