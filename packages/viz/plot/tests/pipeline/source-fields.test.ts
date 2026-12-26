import { defineDataTransform, resolveDataTransformRegistry, resolveFieldTypes } from '@retikz/data';
import { NonBlankStringSchema } from '@retikz/foundation';
import { describe, expect, it } from 'vitest';
import { object, strictObject } from 'zod';

import { collectSourceFieldSets } from '../../src/pipeline/source-fields';
import type { IRPlot } from '../../src/schemas';
import { PlotSchema } from '../../src/schemas';

const collectSourceFields = (...args: Parameters<typeof collectSourceFieldSets>): Set<string> =>
  collectSourceFieldSets(...args).sourceFields;

const buildSpec = (overrides: Record<string, unknown>): IRPlot =>
  PlotSchema.parse({
    namespace: 'plot',
    type: 'plot',
    data: { reference: 'd' },
    scales: [
      { type: 'linear', name: 'x' },
      { type: 'linear', name: 'y' },
    ],
    coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
    marks: [{ type: 'path', encodings: { position: { x: { field: 'month' }, y: { field: 'revenue' } } } }],
    ...overrides,
  });

describe('collectSourceFieldSets — 用户源字段收集契约', () => {
  it('收集位置、颜色、顺序与系列编码字段并忽略常量属性', () => {
    const spec = buildSpec({
      marks: [
        {
          type: 'path',
          properties: { color: 'red' },
          encodings: {
            order: 'idx',
            series: 'cat',
            color: 'cat',
            position: { x: { field: 'month' }, y: { field: 'revenue' } },
          },
        },
      ],
    });
    const fields = collectSourceFields(spec);

    expect([...fields].sort()).toEqual(['cat', 'idx', 'month', 'revenue']);
  });

  it('收集标签、文本与区间端点字段而不收集常量基线，并参与严格模型校验', () => {
    const spec = buildSpec({
      marks: [
        {
          type: 'interval',
          encodings: {
            label: { text: 'lbl' },
            bounds: {
              x: { from: { field: 'a' }, to: { field: 'b' } },
              y: { from: { value: 90 }, to: { field: 'hi' } },
            },
          },
          properties: { label: {} },
        },
        { type: 'point', encodings: { text: 'note', position: { x: { field: 'month' }, y: { field: 'revenue' } } } },
      ],
    });
    const fields = collectSourceFields(spec);

    expect([...fields].sort()).toEqual(['a', 'b', 'hi', 'lbl', 'month', 'note', 'revenue']);
    expect(fields.has('90')).toBe(false);

    const textSpec = buildSpec({
      marks: [
        { type: 'point', encodings: { text: 'note', position: { x: { field: 'month' }, y: { field: 'revenue' } } } },
      ],
    });
    expect(() =>
      resolveFieldTypes(
        [{ name: 'month' }, { name: 'revenue' }],
        [{ month: 1, revenue: 2, note: 'x' }],
        collectSourceFields(textSpec),
      ),
    ).toThrow(/unknown field/i);
  });

  it('收集内置变换输入字段并排除派生输出字段（sort/stack/bin/summarize/normalize/derive-interval/jitter）', () => {
    const stackSpec = buildSpec({
      transform: [
        { operation: { kind: 'sort', params: { field: 'month' } } },
        {
          operation: {
            kind: 'stack',
            params: { x: 'month', y: 'revenue', groupBy: 'product', startField: 'lo', endField: 'hi' },
          },
        },
      ],
      marks: [
        {
          type: 'interval',
          encodings: {
            bounds: { y: { from: { field: 'lo' }, to: { field: 'hi' } } },
            position: { x: { field: 'month' } },
          },
        },
      ],
    });
    expect([...collectSourceFields(stackSpec)].sort()).toEqual(['month', 'product', 'revenue']);

    const binSpec = buildSpec({
      transform: [
        {
          operation: {
            kind: 'bin',
            params: {
              field: 'measurement',
              startField: 'lo',
              endField: 'hi',
              metrics: [{ kind: 'sum', field: 'weight', as: 'totalWeight' }],
            },
          },
        },
      ],
      marks: [
        {
          type: 'interval',
          encodings: {
            bounds: { x: { from: { field: 'lo' }, to: { field: 'hi' } } },
            position: { y: { field: 'totalWeight' } },
          },
        },
      ],
    });
    expect([...collectSourceFields(binSpec)].sort()).toEqual(['measurement', 'weight']);

    const summarizeSpec = buildSpec({
      transform: [
        {
          operation: {
            kind: 'summarize',
            params: {
              groupBy: ['region', 'product'],
              metrics: [
                { kind: 'sum', field: 'revenue', as: 'total' },
                { kind: 'count', as: 'count' },
              ],
            },
          },
        },
      ],
      marks: [
        {
          type: 'interval',
          encodings: { position: { x: { field: 'region' }, y: { field: 'total' } }, label: { text: 'count' } },
          properties: { label: {} },
        },
      ],
    });
    expect([...collectSourceFields(summarizeSpec)].sort()).toEqual(['product', 'region', 'revenue']);

    const intervalAndJitterSpec = buildSpec({
      transform: [
        {
          operation: {
            kind: 'derive-interval',
            params: { startFrom: 'start', endFrom: 'end', startField: 'lo', endField: 'hi' },
          },
        },
        { operation: { kind: 'jitter', params: { axis: 'x', xField: 'dose', amount: 0.3, seed: 1 } } },
      ],
      marks: [
        {
          type: 'interval',
          encodings: {
            bounds: { y: { from: { field: 'lo' }, to: { field: 'hi' } } },
            position: { x: { field: 'dose' } },
          },
        },
      ],
    });
    expect([...collectSourceFields(intervalAndJitterSpec)].sort()).toEqual(['dose', 'end', 'start']);
  });

  it('处理 normalize 原位覆盖、显式同名输出、链式变换与图元局部隔离', () => {
    const asDerived = buildSpec({
      transform: [
        {
          operation: {
            kind: 'normalize',
            params: { field: 'amount', groupBy: ['quarter'], basis: 'percent', as: 'share' },
          },
        },
      ],
      marks: [{ type: 'interval', encodings: { position: { x: { field: 'quarter' }, y: { field: 'share' } } } }],
    });
    expect([...collectSourceFields(asDerived)].sort()).toEqual(['amount', 'quarter']);

    const inPlace = buildSpec({
      transform: [{ operation: { kind: 'normalize', params: { field: 'amount', groupBy: ['quarter'] } } }],
      marks: [{ type: 'interval', encodings: { position: { x: { field: 'quarter' }, y: { field: 'amount' } } } }],
    });
    expect(collectSourceFields(inPlace).has('amount')).toBe(true);

    const sameNameAs = buildSpec({
      transform: [{ operation: { kind: 'normalize', params: { field: 'amount', as: 'amount' } } }],
      marks: [{ type: 'point', encodings: { position: { x: { field: 'amount' }, y: { field: 'amount' } } } }],
    });
    expect(collectSourceFields(sameNameAs).has('amount')).toBe(true);

    const chained = buildSpec({
      transform: [
        { operation: { kind: 'normalize', params: { field: 'amount', as: 'share' } } },
        { operation: { kind: 'normalize', params: { field: 'share', as: 'finalShare' } } },
      ],
      marks: [{ type: 'point', encodings: { position: { x: { field: 'finalShare' }, y: { field: 'finalShare' } } } }],
    });
    expect([...collectSourceFields(chained)]).toEqual(['amount']);

    const siblingIsolation = buildSpec({
      marks: [
        {
          type: 'point',
          transforms: [{ operation: { kind: 'normalize', params: { field: 'value', as: 'derived' } } }],
          encodings: { position: { x: { field: 'derived' }, y: { field: 'derived' } } },
        },
        { type: 'point', encodings: { position: { x: { field: 'derived' }, y: { field: 'derived' } } } },
      ],
    });
    expect([...collectSourceFields(siblingIsolation)].sort()).toEqual(['derived', 'value']);
  });

  it('统计变换（density / smooth / quantile-band / relate）与自定义变换正确排除派生输出', () => {
    const registry = resolveDataTransformRegistry();

    const densitySpec = buildSpec({
      transform: [
        {
          operation: {
            kind: 'density',
            params: { field: 'value', groupBy: ['species'], xAs: 'densityX', densityAs: 'density' },
          },
        },
      ],
      marks: [
        {
          type: 'path',
          encodings: {
            series: 'species',
            order: 'densityX',
            position: { x: { field: 'densityX' }, y: { field: 'density' } },
          },
        },
      ],
    });
    expect([...collectSourceFields(densitySpec, registry)].sort()).toEqual(['species', 'value']);

    const smoothSpec = buildSpec({
      transform: [
        {
          operation: {
            kind: 'smooth',
            params: { x: 'time', y: 'value', groupBy: ['series'], xAs: 'trendX', yAs: 'trendY' },
          },
        },
      ],
      marks: [
        {
          type: 'path',
          encodings: {
            series: 'series',
            order: 'trendX',
            position: { x: { field: 'trendX' }, y: { field: 'trendY' } },
          },
        },
      ],
    });
    expect([...collectSourceFields(smoothSpec, registry)].sort()).toEqual(['series', 'time', 'value']);

    const quantileSpec = buildSpec({
      transform: [
        {
          operation: {
            kind: 'summarize',
            params: {
              groupBy: ['group'],
              metrics: [
                {
                  kind: 'quantile-band',
                  field: 'value',
                  lowerP: 0.25,
                  upperP: 0.75,
                  outputs: { lower: 'boxLow', upper: 'boxHigh', points: [{ p: 0.5, as: 'median' }] },
                },
              ],
            },
          },
        },
      ],
      marks: [
        {
          type: 'interval',
          encodings: {
            bounds: { y: { from: { field: 'boxLow' }, to: { field: 'boxHigh' } } },
            position: { x: { field: 'group' } },
          },
        },
      ],
    });
    expect([...collectSourceFields(quantileSpec, registry)].sort()).toEqual(['group', 'value']);

    const relateSpec = buildSpec({
      marks: [
        {
          type: 'link',
          transforms: [
            {
              operation: {
                kind: 'relate',
                params: {
                  source: { selector: { kind: 'min', by: 'value' }, fields: { x: 'x', y: 'value', id: 'id' } },
                  target: { selector: { kind: 'max', by: 'value' }, fields: { x: 'x', y: 'value', id: 'id' } },
                  measures: [
                    { kind: 'difference', field: 'value', as: 'delta', labelAs: 'deltaLabel', labelPrefix: '+' },
                  ],
                },
              },
            },
          ],
          encodings: {
            label: { text: 'deltaLabel' },
            from: { x: { field: 'sourceX' }, y: { field: 'sourceY' } },
            to: { x: { field: 'targetX' }, y: { field: 'targetY' } },
          },
          properties: { label: {} },
        },
      ],
    });
    expect([...collectSourceFields(relateSpec, registry)].sort()).toEqual(['id', 'value', 'x']);

    const doubleDef = defineDataTransform({
      kind: 'double',
      paramsSchema: object({ field: NonBlankStringSchema, as: NonBlankStringSchema }),
      inputFields: operation => [operation.params.field],
      outputModel: operation => ({ kind: 'preserve', outputs: [{ field: operation.params.as }] }),
    });
    const customSpec = buildSpec({
      transform: [{ operation: { kind: 'double', params: { field: 'x', as: 'x2' } } }],
      marks: [{ type: 'point', encodings: { position: { x: { field: 'x2' }, y: { field: 'y' } } } }],
    });
    expect([...collectSourceFields(customSpec, resolveDataTransformRegistry([doubleDef]))].sort()).toEqual(['x', 'y']);
  });

  it('收集分面字段并排除根变换派生的分面字段', () => {
    const deriveFacetDef = defineDataTransform({
      kind: 'derive-facet',
      paramsSchema: strictObject({ field: NonBlankStringSchema }),
      inputFields: operation => [operation.params.field],
      outputModel: () => ({ kind: 'preserve', outputs: [{ field: 'derivedFacet' }] }),
    });
    const facetSpec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      transform: [{ operation: { kind: 'derive-facet', params: { field: 'rawG' } } }],
      scales: [
        { type: 'linear', name: 'x' },
        { type: 'linear', name: 'y' },
      ],
      view: {
        defaultView: 'v',
        arrangements: [
          {
            kind: 'facet',
            id: 'f',
            coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
            view: 'v',
            row: { field: 'region' },
            column: { field: 'derivedFacet' },
          },
        ],
      },
      marks: [{ type: 'point', encodings: { position: { x: { field: 'x' }, y: { field: 'y' } } } }],
    });
    const fieldSets = collectSourceFieldSets(facetSpec, resolveDataTransformRegistry([deriveFacetDef]));

    expect(fieldSets.sourceFields.has('region')).toBe(true);
    expect(fieldSets.sourceFields.has('derivedFacet')).toBe(false);
    expect(fieldSets.sourceFields.has('rawG')).toBe(true);
  });
});
