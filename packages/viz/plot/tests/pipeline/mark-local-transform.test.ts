import type { IRNode, IRScope } from '@retikz/core';
import { defineDataTransform, defineDataTransformImplementation, resolveDataTransformRegistry } from '@retikz/data';
import { NonBlankStringSchema } from '@retikz/foundation';
import { describe, expect, it } from 'vitest';
import { object } from 'zod';

import type { PlotsLoweringOptions } from '../../src/pipeline/expand';
import { lowerPlotWithDataArtifact } from '../../src/pipeline/expand/lower';
import { collectSourceFieldSets } from '../../src/pipeline/source-fields';
import type { IRPlot } from '../../src/schemas';
import { PlotSchema } from '../../src/schemas';
import { measureLabel } from '../helpers/text-measurement';

const opts: PlotsLoweringOptions = { layout: { width: 480, height: 300 } };

const groupPointSpec = (): IRPlot =>
  PlotSchema.parse({
    namespace: 'plot',
    type: 'plot',
    data: { reference: 'sales' },
    scales: [
      { type: 'band', name: 'category' },
      { type: 'linear', name: 'value' },
    ],
    coordinate: { type: 'cartesian2D', x: 'category', y: 'value' },
    marks: [
      {
        type: 'point',
        transforms: [
          {
            operation: {
              kind: 'summarize',
              params: {
                groupBy: ['category'],
                metrics: [{ kind: 'sum', field: 'value', as: 'total' }],
              },
            },
          },
        ],
        encodings: { position: { x: { field: 'category' }, y: { field: 'total' } } },
      },
    ],
  });

const doubleTransform = defineDataTransform({
  kind: 'double-local',
  paramsSchema: object({ field: NonBlankStringSchema, as: NonBlankStringSchema }),
  inputFields: operation => [operation.params.field],
  outputModel: operation => ({ kind: 'preserve', outputs: [{ field: operation.params.as }] }),
});

const doubleTransformImplementation = defineDataTransformImplementation({
  definition: doubleTransform,
  apply: (rows, operation) =>
    rows.map(row => ({
      ...row,
      [operation.params.as]: Number(row[operation.params.field]) * 2,
    })),
});

describe('标记局部变换', () => {
  it('在空根和标记范围内保留未知的输出字段和类别顺序', () => {
    const spec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: {
        reference: 'rows',
        model: [
          { name: 'group', type: 'categorical', order: ['B', 'A'] },
          { name: 'value', type: 'continuous' },
        ],
      },
      transform: [
        {
          operation: {
            kind: 'double-local',
            params: { field: 'value', as: 'range' },
          },
        },
      ],
      scales: [
        { type: 'band', name: 'x' },
        { type: 'linear', name: 'y' },
      ],
      coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
      marks: [
        {
          type: 'point',
          transforms: [{ operation: { kind: 'sort', params: { field: 'range' } } }],
          encodings: { position: { x: { field: 'group' }, y: { field: 'range' } } },
        },
      ],
    });
    const { dataArtifact } = lowerPlotWithDataArtifact(
      spec,
      { rows: [] },
      {
        definitions: { dataTransforms: [doubleTransform] },
        implementations: { dataTransforms: [doubleTransformImplementation] },
        textMeasurer: measureLabel,
      },
    );
    const expectedModel = [
      { name: 'value', type: 'continuous' },
      { name: 'group', type: 'categorical', order: ['B', 'A'] },
      { name: 'range' },
    ];

    expect(dataArtifact.rootDataView.model).toEqual(expectedModel);
    expect(dataArtifact.markDataViews[0].dataView.model).toEqual(expectedModel);
    expect(dataArtifact.markDataViews[0].dataView.model.find(field => field.name === 'range')).toEqual({
      name: 'range',
    });
    expect(dataArtifact.markDataViews[0].dataView.rows).toEqual([]);
  });

  it('标记本地转换字段馈送源字段集合', () => {
    const fields = collectSourceFieldSets(groupPointSpec()).sourceFields;

    expect([...fields].sort()).toEqual(['category', 'value']);
  });

  it('标记本地同名输出保留源字段', () => {
    const spec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'sales' },
      scales: [
        { type: 'linear', name: 'x' },
        { type: 'linear', name: 'value' },
      ],
      coordinate: { type: 'cartesian2D', x: 'x', y: 'value' },
      marks: [
        {
          type: 'point',
          transforms: [{ operation: { kind: 'normalize', params: { field: 'value', as: 'value' } } }],
          encodings: { position: { x: { field: 'x' }, y: { field: 'value' } } },
        },
      ],
    });

    expect([...collectSourceFieldSets(spec).sourceFields].sort()).toEqual(['value', 'x']);
  });

  it('内置标记与数据视图均使用局部变换行下沉', () => {
    const { child, dataArtifact } = lowerPlotWithDataArtifact(
      groupPointSpec(),
      {
        sales: [
          { category: 'A', value: 4 },
          { category: 'A', value: 6 },
          { category: 'B', value: 3 },
        ],
      },
      { ...opts, textMeasurer: measureLabel },
    );

    expect(((child as IRScope).children[0] as IRScope).children).toHaveLength(2);
    expect(dataArtifact.markDataViews[0].dataView.rows).toEqual([
      expect.objectContaining({ category: 'A', total: 10 }),
      expect.objectContaining({ category: 'B', total: 3 }),
    ]);
  });

  it('标记本地转换使用自定义转换注册表并将派生值投影到图元位置', () => {
    const spec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'sales' },
      scales: [
        { type: 'linear', name: 'x', domain: [0, 1], domainPadding: 0 },
        { type: 'linear', name: 'value', domain: [0, 20], domainPadding: 0 },
      ],
      coordinate: { type: 'cartesian2D', x: 'x', y: 'value' },
      marks: [
        {
          type: 'point',
          properties: { autoPadding: false },
          transforms: [{ operation: { kind: 'double-local', params: { field: 'value', as: 'double' } } }],
          encodings: { position: { x: { field: 'x' }, y: { field: 'double' } } },
        },
      ],
    });
    const { child } = lowerPlotWithDataArtifact(
      spec,
      {
        sales: [
          { x: 0, value: 2 },
          { x: 1, value: 5 },
        ],
      },
      {
        definitions: { dataTransforms: [doubleTransform] },
        implementations: { dataTransforms: [doubleTransformImplementation] },
        textMeasurer: measureLabel,
        ...opts,
      },
    );
    const nodes = ((child as IRScope).children[0] as IRScope).children as Array<IRNode>;

    expect(nodes).toHaveLength(2);
    // y domain [0, 20] → [300, 0]: double=4 → 240, double=10 → 150
    expect((nodes[0].position as [number, number])[1]).toBeCloseTo(240, 6);
    expect((nodes[1].position as [number, number])[1]).toBeCloseTo(150, 6);
  });

  it('标记本地自定义转换字段使用相同的注册表', () => {
    const spec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'sales' },
      scales: [
        { type: 'linear', name: 'x' },
        { type: 'linear', name: 'value' },
      ],
      coordinate: { type: 'cartesian2D', x: 'x', y: 'value' },
      marks: [
        {
          type: 'point',
          transforms: [{ operation: { kind: 'double-local', params: { field: 'value', as: 'double' } } }],
          encodings: { position: { x: { field: 'x' }, y: { field: 'double' } } },
        },
      ],
    });

    const fields = collectSourceFieldSets(spec, resolveDataTransformRegistry([doubleTransform])).sourceFields;

    expect([...fields].sort()).toEqual(['value', 'x']);
  });
});
