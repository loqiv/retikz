import type { IRChild, IRPath, IRScope } from '@retikz/core';
import {
  applyDataTransforms,
  collectDataTransformFields,
  DataTransformSchema,
  defineDataRegression,
  defineDataRegressionImplementation,
  defineDataTransform,
  defineDataTransformImplementation,
  resolveDataRegressionRegistry,
  resolveDataTransformRegistry,
} from '@retikz/data';
import { NonBlankStringSchema } from '@retikz/foundation';
import { describe, expect, it } from 'vitest';
import { literal, number, object, strictObject } from 'zod';

import { lowerPlotWithLineage } from '../../src';
import type { PlotsLoweringOptions } from '../../src/pipeline/expand';
import { createPlotCompositeDefinitions } from '../../src/pipeline/expand';
import { lowerPlotWithDataArtifact } from '../../src/pipeline/expand/lower';
import type { IRPlot } from '../../src/schemas';
import { PlotSchema } from '../../src/schemas';
import { compileTestResult } from '../helpers/compilation';
import { measureLabel } from '../helpers/text-measurement';

const opts: PlotsLoweringOptions = { layout: { width: 480, height: 300 } };

const expandOf = (
  spec: IRPlot,
  datasets: Record<string, Array<Record<string, unknown>>>,
  options?: PlotsLoweringOptions,
): IRScope => lowerPlotWithDataArtifact(spec, datasets, { ...options, textMeasurer: measureLabel }).child as IRScope;

const pathsOf = (node: IRChild): Array<IRPath> =>
  node.type === 'path'
    ? [node as IRPath]
    : 'children' in node
      ? (node.children as Array<IRChild>).flatMap(pathsOf)
      : [];

describe('密度与平滑统计变换组合下沉', () => {
  const densitySamples = [
    { group: 'A', value: 0 },
    { group: 'A', value: 4 },
    { group: 'B', value: 10 },
    { group: 'B', value: 14 },
  ];

  it('密度行可被 PathMark 基线区域消费，且图元局部密度变换仅影响声明它的路径层', () => {
    const areaSpec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'samples' },
      transform: [
        {
          operation: {
            kind: 'density',
            params: {
              field: 'value',
              groupBy: ['group'],
              bandwidth: { kind: 'value', value: 2 },
              sampleCount: 4,
              xAs: 'densityX',
              densityAs: 'density',
            },
          },
        },
      ],
      scales: [
        { type: 'linear', name: 'x' },
        { type: 'linear', name: 'y' },
        { type: 'ordinal', name: 'color' },
      ],
      coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
      marks: [
        {
          type: 'path',
          encodings: {
            series: 'group',
            order: 'densityX',
            color: { field: 'group', scale: 'color' },
            position: { x: { field: 'densityX' }, y: { field: 'density' } },
          },
          properties: { closure: { kind: 'baseline', baseline: 0 }, fill: '#60a5fa', opacity: { fill: 0.28 } },
        },
      ],
    });
    const areaLayer = expandOf(areaSpec, { samples: densitySamples }, opts).children[0] as IRScope;
    expect(areaLayer.children).toHaveLength(2);
    for (const seriesScope of areaLayer.children as Array<IRScope>) {
      expect((seriesScope.children[0] as IRPath).children.at(-1)).toEqual({ type: 'step', kind: 'cycle' });
    }

    const localSpec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'samples' },
      scales: [
        { type: 'linear', name: 'x' },
        { type: 'linear', name: 'y' },
      ],
      coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
      marks: [
        { type: 'point', encodings: { position: { y: { value: 0 }, x: { field: 'value' } } }, properties: {} },
        {
          type: 'path',
          transforms: [
            {
              operation: {
                kind: 'density',
                params: {
                  field: 'value',
                  bandwidth: { kind: 'value', value: 2 },
                  sampleCount: 5,
                  xAs: 'densityX',
                  densityAs: 'density',
                },
              },
            },
          ],
          encodings: { order: 'densityX', position: { x: { field: 'densityX' }, y: { field: 'density' } } },
        },
      ],
    });
    const outer = expandOf(localSpec, { samples: densitySamples.slice(0, 2) }, opts);
    expect((outer.children[0] as IRScope).children).toHaveLength(2);
    expect(((outer.children[1] as IRScope).children[0] as IRPath).children).toHaveLength(5);
  });

  it('平滑行可被 PathMark 开放消费、支持局部隔离、按分面独立拟合且在坐标系切换时保持数据空间不变', () => {
    const smoothSamples = [
      { group: 'A', time: 0, value: 1 },
      { group: 'A', time: 1, value: 3 },
      { group: 'A', time: 2, value: 5 },
      { group: 'B', time: 0, value: 10 },
      { group: 'B', time: 1, value: 8 },
      { group: 'B', time: 2, value: 6 },
    ];
    const openSpec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'samples' },
      transform: [
        {
          operation: {
            kind: 'smooth',
            params: { x: 'time', y: 'value', groupBy: ['group'], sampleCount: 4, xAs: 'trendX', yAs: 'trendY' },
          },
        },
      ],
      scales: [
        { type: 'linear', name: 'x' },
        { type: 'linear', name: 'y' },
        { type: 'ordinal', name: 'color' },
      ],
      coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
      marks: [
        {
          type: 'path',
          encodings: {
            series: 'group',
            order: 'trendX',
            color: { field: 'group', scale: 'color' },
            position: { x: { field: 'trendX' }, y: { field: 'trendY' } },
          },
        },
      ],
    });
    const openLayer = expandOf(openSpec, { samples: smoothSamples }, opts).children[0] as IRScope;
    expect(openLayer.children).toHaveLength(2);
    for (const seriesScope of openLayer.children as Array<IRScope>) {
      const path = seriesScope.children[0] as IRPath;
      expect(path.children).toHaveLength(4);
      expect(path.children.at(-1)).not.toEqual({ type: 'step', kind: 'cycle' });
    }

    const localSpec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'samples' },
      scales: [
        { type: 'linear', name: 'x' },
        { type: 'linear', name: 'y' },
      ],
      coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
      marks: [
        { type: 'point', encodings: { position: { x: { field: 'time' }, y: { field: 'value' } } } },
        {
          type: 'path',
          transforms: [
            {
              operation: {
                kind: 'smooth',
                params: { x: 'time', y: 'value', sampleCount: 5, xAs: 'trendX', yAs: 'trendY' },
              },
            },
          ],
          encodings: { order: 'trendX', position: { x: { field: 'trendX' }, y: { field: 'trendY' } } },
        },
      ],
    });
    const localOuter = expandOf(localSpec, { samples: smoothSamples.slice(0, 3) }, opts);
    expect((localOuter.children[0] as IRScope).children).toHaveLength(3);
    expect(((localOuter.children[1] as IRScope).children[0] as IRPath).children).toHaveLength(5);

    const facetSpec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'facetRows' },
      scales: [
        { type: 'linear', name: 'xScale' },
        { type: 'linear', name: 'yScale' },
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
          type: 'path',
          transforms: [
            { operation: { kind: 'smooth', params: { x: 'x', y: 'y', sampleCount: 2, xAs: 'trendX', yAs: 'trendY' } } },
          ],
          encodings: { order: 'trendX', position: { x: { field: 'trendX' }, y: { field: 'trendY' } } },
        },
      ],
    });
    const facetLineage = lowerPlotWithLineage(
      facetSpec,
      {
        facetRows: [
          { panel: 'A', x: 1, y: 2 },
          { panel: 'A', x: 2, y: 4 },
          { panel: 'B', x: 1, y: 10 },
          { panel: 'B', x: 2, y: 20 },
        ],
      },
      {
        layout: { width: 480, height: 300 },
        environment: {},
        lineage: { rowValues: { maxRows: 10, fields: ['trendX', 'trendY'] } },
      },
    );
    expect(facetLineage.lineage.marks[0]?.rowValues).toEqual([
      { trendX: 1, trendY: 2 },
      { trendX: 2, trendY: 4 },
      { trendX: 1, trendY: 10 },
      { trendX: 2, trendY: 20 },
    ]);

    const coordSpecOf = (coordinate: Readonly<Record<string, unknown>>): IRPlot =>
      PlotSchema.parse({
        namespace: 'plot',
        type: 'plot',
        data: { reference: 'coordinateRows' },
        scales: [
          { type: 'linear', name: 'xScale' },
          { type: 'linear', name: 'yScale' },
          { type: 'ordinal', name: 'colorScale' },
        ],
        coordinate,
        marks: [
          {
            type: 'path',
            transforms: [
              {
                operation: {
                  kind: 'smooth',
                  params: { x: 'x', y: 'y', groupBy: ['series'], sampleCount: 2, xAs: 'trendX', yAs: 'trendY' },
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
    const coordinateRows = [
      { series: 'A', x: 1, y: 2 },
      { series: 'A', x: 2, y: 4 },
      { series: 'B', x: 1, y: 3 },
      { series: 'B', x: 2, y: 5 },
    ];
    const lineageOpts = {
      width: 480,
      height: 300,
      environment: {},
      lineage: { rowValues: { maxRows: 10, fields: ['series', 'trendX', 'trendY'] } },
    };
    const cartesian = lowerPlotWithLineage(
      coordSpecOf({ type: 'cartesian2D', x: 'xScale', y: 'yScale' }),
      { coordinateRows },
      lineageOpts,
    );
    const polar = lowerPlotWithLineage(
      coordSpecOf({ type: 'polar2D', angle: 'xScale', radius: 'yScale' }),
      { coordinateRows },
      lineageOpts,
    );
    expect(polar.lineage.marks[0]?.rowValues).toEqual(cartesian.lineage.marks[0]?.rowValues);
    expect(polar.children).not.toEqual(cartesian.children);
  });

  it('箱线图与多统计图层通过 interval/link/point 组合共存，无需专用统计图元类型', () => {
    const boxRows = [
      { group: 'A', boxX: 1, boxX0: 0.74, boxX1: 1.26, value: 1 },
      { group: 'A', boxX: 1, boxX0: 0.74, boxX1: 1.26, value: 2 },
      { group: 'A', boxX: 1, boxX0: 0.74, boxX1: 1.26, value: 3 },
      { group: 'A', boxX: 1, boxX0: 0.74, boxX1: 1.26, value: 4 },
      { group: 'A', boxX: 1, boxX0: 0.74, boxX1: 1.26, value: 20 },
      { group: 'B', boxX: 2, boxX0: 1.74, boxX1: 2.26, value: 4 },
      { group: 'B', boxX: 2, boxX0: 1.74, boxX1: 2.26, value: 5 },
      { group: 'B', boxX: 2, boxX0: 1.74, boxX1: 2.26, value: 6 },
      { group: 'B', boxX: 2, boxX0: 1.74, boxX1: 2.26, value: 7 },
      { group: 'B', boxX: 2, boxX0: 1.74, boxX1: 2.26, value: 30 },
    ];
    const boxSummary = {
      kind: 'summarize',
      params: {
        groupBy: ['group', 'boxX', 'boxX0', 'boxX1'],
        metrics: [
          {
            kind: 'quantile-band',
            field: 'value',
            lowerP: 0.25,
            upperP: 0.75,
            outputs: {
              lower: 'boxLow',
              upper: 'boxHigh',
              points: [{ p: 0.5, as: 'median' }],
              whiskerMin: 'whiskerMin',
              whiskerMax: 'whiskerMax',
            },
            whisker: { kind: 'spread', factor: 1.5 },
          },
        ],
      },
    } as const;
    const boxOutside = {
      kind: 'select',
      params: {
        groupBy: ['group'],
        selector: {
          kind: 'outside-quantile-band',
          field: 'value',
          lowerP: 0.25,
          upperP: 0.75,
          boundary: { kind: 'spread', factor: 1.5 },
        },
      },
    } as const;

    const boxplotSpec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'boxRows' },
      scales: [
        { type: 'linear', name: 'x' },
        { type: 'linear', name: 'y' },
      ],
      coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
      marks: [
        {
          type: 'interval',
          transforms: [{ operation: boxSummary }],
          encodings: {
            bounds: {
              x: { from: { field: 'boxX0' }, to: { field: 'boxX1' } },
              y: { from: { field: 'boxLow' }, to: { field: 'boxHigh' } },
            },
          },
          properties: { opacity: { fill: 0.28 } },
        },
        {
          type: 'link',
          transforms: [{ operation: boxSummary }],
          encodings: {
            from: { x: { field: 'boxX0' }, y: { field: 'median' } },
            to: { x: { field: 'boxX1' }, y: { field: 'median' } },
          },
          properties: {},
        },
        {
          type: 'link',
          transforms: [{ operation: boxSummary }],
          encodings: {
            from: { x: { field: 'boxX' }, y: { field: 'whiskerMin' } },
            to: { x: { field: 'boxX' }, y: { field: 'whiskerMax' } },
          },
          properties: {},
        },
        {
          type: 'point',
          transforms: [{ operation: boxOutside }],
          encodings: { position: { x: { field: 'boxX' }, y: { field: 'value' } } },
        },
      ],
    });
    const boxOuter = expandOf(boxplotSpec, { boxRows }, opts);
    expect((boxOuter.children[0] as IRScope).children).toHaveLength(2);
    expect((boxOuter.children[1] as IRScope).children.filter(child => child.type === 'path')).toHaveLength(2);
    expect((boxOuter.children[2] as IRScope).children.filter(child => child.type === 'path')).toHaveLength(2);
    expect((boxOuter.children[3] as IRScope).children).toHaveLength(2);

    const mixedSamples = [
      { group: 'A', time: 0, value: 1 },
      { group: 'A', time: 1, value: 3 },
      { group: 'A', time: 2, value: 5 },
    ];
    const mixedSpec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'samples' },
      scales: [
        { type: 'linear', name: 'x' },
        { type: 'linear', name: 'y' },
      ],
      coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
      marks: [
        { type: 'point', encodings: { position: { x: { field: 'time' }, y: { field: 'value' } } } },
        {
          type: 'path',
          transforms: [
            {
              operation: {
                kind: 'smooth',
                params: { x: 'time', y: 'value', sampleCount: 5, xAs: 'trendX', yAs: 'trendY' },
              },
            },
          ],
          encodings: { order: 'trendX', position: { x: { field: 'trendX' }, y: { field: 'trendY' } } },
        },
        {
          type: 'path',
          transforms: [
            {
              operation: {
                kind: 'density',
                params: {
                  field: 'value',
                  bandwidth: { kind: 'value', value: 2 },
                  sampleCount: 4,
                  xAs: 'densityX',
                  densityAs: 'density',
                },
              },
            },
          ],
          encodings: { order: 'densityX', position: { x: { field: 'densityX' }, y: { field: 'density' } } },
          properties: { closure: { kind: 'baseline', baseline: 0 } },
        },
      ],
    });
    const mixedOuter = expandOf(mixedSpec, { samples: mixedSamples }, opts);
    expect((mixedOuter.children[0] as IRScope).children).toHaveLength(3);
    expect(((mixedOuter.children[1] as IRScope).children[0] as IRPath).children).toHaveLength(5);
    expect(((mixedOuter.children[2] as IRScope).children[0] as IRPath).children.at(-1)).toEqual({
      type: 'step',
      kind: 'cycle',
    });
  });
});

describe('自定义回归曲线几何与自定义变换注册接线', () => {
  const degreeDefinition = defineDataRegression({
    kind: 'degree-fit',
    schema: strictObject({ kind: literal('degree-fit'), degree: number().default(1) }),
  });
  const degreeImplementation = defineDataRegressionImplementation({
    definition: degreeDefinition,
    fit: (_pairs, operation) => ({ predict: x => x ** operation.degree }),
  });

  const drawRegression = (degree: number, scale = 'linear', clamp = false, curve = 'catmullRom', later = false) => {
    const plot = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'rows' },
      scales: [
        { type: scale, name: 'x', clamp },
        { type: 'linear', name: 'y' },
      ],
      coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
      marks: [
        {
          type: 'path',
          properties: { curve },
          transforms: [
            {
              operation: {
                kind: 'smooth',
                params: {
                  x: 'x',
                  y: 'y',
                  xAs: 'tx',
                  yAs: 'ty',
                  sampleCount: 8,
                  method: { kind: 'degree-fit', degree },
                },
              },
            },
            ...(later ? [{ operation: { kind: 'sort', params: { field: 'tx' } } }] : []),
          ],
          encodings: { order: 'tx', position: { x: { field: 'tx' }, y: { field: 'ty' } } },
        },
      ],
    });
    return pathsOf(
      lowerPlotWithDataArtifact(
        plot,
        {
          rows: [
            { x: 1, y: 1 },
            { x: 2, y: 2 },
            { x: 3, y: 3 },
          ],
        },
        {
          layout: { width: 480, height: 300 },
          definitions: { dataRegressions: [degreeDefinition] },
          implementations: { dataRegressions: [degreeImplementation] },
          textMeasurer: measureLabel,
        },
      ).child,
    )[0];
  };

  it('自定义回归曲线在 catmullRom/linear/step、非线性投影、clamp 及后续 sort 下保留预测采样几何', () => {
    expect(drawRegression(1).children[1]).toMatchObject({ kind: 'smooth' });
    expect(drawRegression(1).children[1]).toHaveProperty('points.length', 7);
    expect(drawRegression(1, 'linear', false, 'linear').children).toHaveLength(8);

    for (const path of [drawRegression(2), drawRegression(1, 'log'), drawRegression(1, 'linear', true)]) {
      expect(path.children[1]).toMatchObject({ kind: 'smooth' });
      expect(path.children[1]).toHaveProperty('points.length', 7);
    }

    expect(drawRegression(1, 'linear', false, 'linear', true).children).toHaveLength(8);
    expect(drawRegression(1, 'linear', false, 'step').children.length).toBeGreaterThan(2);
  });

  it('Plot 下沉对未知/非法自定义变换 fail-loud，并按注册输出字段校验严格模型', () => {
    const doubleDefinition = defineDataTransform({
      kind: 'double',
      paramsSchema: object({ field: NonBlankStringSchema, as: NonBlankStringSchema }),
      inputFields: operation => [operation.params.field],
      outputModel: operation => ({ kind: 'preserve', outputs: [{ field: operation.params.as }] }),
    });
    const doubleImplementation = defineDataTransformImplementation({
      definition: doubleDefinition,
      apply: (rows, operation) =>
        rows.map(row => ({ ...row, [operation.params.as]: Number(row[operation.params.field]) * 2 })),
    });
    const pointSpec = (transform: IRPlot['transform']): IRPlot =>
      PlotSchema.parse({
        namespace: 'plot',
        type: 'plot',
        data: {
          reference: 'd',
          model: [
            { name: 'x', type: 'continuous' },
            { name: 'y', type: 'continuous' },
          ],
        },
        transform,
        scales: [
          { type: 'linear', name: 'x' },
          { type: 'linear', name: 'y' },
        ],
        coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
        marks: [{ type: 'point', encodings: { position: { x: { field: 'x2' }, y: { field: 'y' } } } }],
      });
    const compileWith = (spec: IRPlot, definitions = [doubleDefinition]) =>
      compileTestResult(
        { version: 1, type: 'scene', children: [spec] },
        {
          composites: createPlotCompositeDefinitions(
            { d: [{ x: 2, y: 5 }] },
            {
              definitions: { dataTransforms: definitions },
              implementations: {
                dataTransforms: definitions.includes(doubleDefinition) ? [doubleImplementation] : [],
              },
            },
          ),
        },
      );

    expect(() => compileWith(pointSpec([{ operation: { kind: 'double', params: { field: 'x' } } }]))).toThrow();
    expect(() =>
      compileWith(pointSpec([{ operation: { kind: 'unknown-transform', params: { field: 'x', as: 'x2' } } }])),
    ).toThrow(/not registered/i);
    expect(() =>
      compileWith(pointSpec([{ operation: { kind: 'double', params: { field: 'x', as: 'x2' } } }])),
    ).not.toThrow();

    const missingOutputDef = defineDataTransform({
      kind: 'double',
      paramsSchema: doubleDefinition.schema.shape.params,
      inputFields: operation => [operation.params.field],
      outputModel: () => ({ kind: 'preserve', outputs: [] }),
    });
    expect(() =>
      compileWith(pointSpec([{ operation: { kind: 'double', params: { field: 'x', as: 'x2' } } }]), [missingOutputDef]),
    ).toThrow(/x2/);
  });
});

// TODO(@retikz/data): 以下底层变换边缘守卫暂未在 packages/viz/data/tests/transform/* 中覆盖，待迁至 data 包后移除
describe('待迁至 @retikz/data 的底层变换边缘守卫', () => {
  it('quantile-band 与 outside-quantile-band 拒绝逆序概率、重复输出字段与负价差因子', () => {
    for (const invalid of [
      {
        kind: 'summarize',
        params: {
          metrics: [
            {
              kind: 'quantile-band',
              field: 'value',
              lowerP: 0.8,
              upperP: 0.2,
              outputs: { lower: 'low', upper: 'high' },
            },
          ],
        },
      },
      {
        kind: 'select',
        params: { selector: { kind: 'outside-quantile-band', field: 'value', lowerP: 0.9, upperP: 0.9 } },
      },
      {
        kind: 'summarize',
        params: {
          metrics: [
            { kind: 'quantile-band', field: 'value', lowerP: 0.25, upperP: 0.75, outputs: { lower: 'b', upper: 'b' } },
          ],
        },
      },
      {
        kind: 'summarize',
        params: {
          metrics: [
            { kind: 'mean', field: 'value', as: 'boxLow' },
            {
              kind: 'quantile-band',
              field: 'value',
              lowerP: 0.25,
              upperP: 0.75,
              outputs: { lower: 'boxLow', upper: 'boxHigh' },
            },
          ],
        },
      },
      {
        kind: 'summarize',
        params: {
          metrics: [
            {
              kind: 'quantile-band',
              field: 'value',
              lowerP: 0.25,
              upperP: 0.75,
              outputs: { lower: 'boxLow', upper: 'boxHigh' },
              whisker: { kind: 'spread', factor: -1 },
            },
          ],
        },
      },
      {
        kind: 'select',
        params: {
          selector: {
            kind: 'outside-quantile-band',
            field: 'value',
            lowerP: 0.25,
            upperP: 0.75,
            boundary: { kind: 'spread', factor: -1 },
          },
        },
      },
    ]) {
      expect(DataTransformSchema.safeParse(invalid).success).toBe(false);
    }
  });

  it('collectDataTransformFields 对 density 报告输入输出字段，smooth 拒绝中间非有限预测与退化范围', () => {
    const { inputFields, derivedOutputs } = collectDataTransformFields(
      DataTransformSchema.parse({
        kind: 'density',
        params: { field: 'value', groupBy: ['species'], xAs: 'densityX', densityAs: 'density' },
      }),
      resolveDataTransformRegistry(),
    );
    expect([...inputFields].sort()).toEqual(['species', 'value']);
    expect([...derivedOutputs].sort()).toEqual(['density', 'densityX']);

    const brokenDef = defineDataRegression({
      kind: 'broken-line',
      schema: strictObject({ kind: literal('broken-line') }),
    });
    const brokenImpl = defineDataRegressionImplementation({
      definition: brokenDef,
      fit: () => ({ predict: x => (x === 2 ? Infinity : x) }),
    });
    expect(
      () =>
        applyDataTransforms(
          [
            { x: 1, y: 1 },
            { x: 3, y: 3 },
          ],
          [
            {
              kind: 'smooth',
              params: { x: 'x', y: 'y', xAs: 'tx', yAs: 'ty', sampleCount: 3, method: { kind: 'broken-line' } },
            },
          ],
          {
            registries: { regressions: resolveDataRegressionRegistry([brokenDef]) },
            dataRegressionImplementations: [brokenImpl],
          },
        ).rows,
    ).toThrow(/non-finite/);

    const flatDef = defineDataRegression({
      kind: 'flat-fit',
      schema: strictObject({ kind: literal('flat-fit') }),
    });
    const flatImpl = defineDataRegressionImplementation({
      definition: flatDef,
      fit: () => ({ predict: x => x }),
    });
    expect(
      () =>
        applyDataTransforms(
          [
            { x: 1, y: 1 },
            { x: 1, y: 2 },
          ],
          [{ kind: 'smooth', params: { x: 'x', y: 'y', xAs: 'tx', yAs: 'ty', method: { kind: 'flat-fit' } } }],
          {
            registries: { regressions: resolveDataRegressionRegistry([flatDef]) },
            dataRegressionImplementations: [flatImpl],
          },
        ).rows,
    ).toThrow(/extent/);
  });
});
