import type { ScenePrimitive } from '@retikz/core';
import { FieldMeasurementType } from '@retikz/data';
import { describe, expect, it } from 'vitest';

import { createPlotCompositeDefinitions } from '../../src/pipeline/expand';
import { resolvePlotScaleRegistry } from '../../src/providers';
import {
  assertScaleFieldCompatible as assertScaleFieldCompatibleOp,
  derivePositionScale,
} from '../../src/resolve/scale';
import type { IRPlot } from '../../src/schemas';
import { PlotSchema } from '../../src/schemas';
import { compileTestResult } from '../helpers/compilation';

const scaleRegistry = resolvePlotScaleRegistry();

const assertScaleFieldCompatible = (
  role: string,
  scaleType: string,
  fieldType: FieldMeasurementType,
  scaleName: string,
) => assertScaleFieldCompatibleOp(role, scaleType, fieldType, scaleName, { registry: scaleRegistry });

const compile = (spec: IRPlot, datasets: Record<string, Array<Record<string, unknown>>>) =>
  compileTestResult(
    { version: 1, type: 'scene', children: [spec] },
    { composites: createPlotCompositeDefinitions(datasets) },
  ).scene;

const flattenPrimitives = (primitives: ReadonlyArray<ScenePrimitive>): Array<ScenePrimitive> =>
  primitives.flatMap(primitive => (primitive.type === 'group' ? flattenPrimitives(primitive.children) : [primitive]));

const spec = (
  coordinate: Record<string, unknown>,
  model: Array<{ name: string; type: string }>,
  scales: Array<unknown> = [],
): IRPlot =>
  PlotSchema.parse({
    namespace: 'plot',
    type: 'plot',
    data: { reference: 'd', model },
    scales,
    coordinate: { type: 'cartesian2D', ...coordinate },
    marks: [{ type: 'point', encodings: { position: { x: { field: 'a' }, y: { field: 'b' } } } }],
  });

describe('derivePositionScale — 按 FieldMeasurementType 派生默认 scale', () => {
  it.each([
    [FieldMeasurementType.Continuous, 'linear'],
    [FieldMeasurementType.Temporal, 'time'],
    [FieldMeasurementType.Categorical, 'band'],
    [undefined, 'linear'],
  ] as const)('测量类型 %s 派生 %s', (fieldType, expectedType) => {
    expect(derivePositionScale(fieldType, 'x').type).toBe(expectedType);
  });
});

describe('assertScaleFieldCompatible — 类型↔scale 兼容', () => {
  it.each([
    ['linear', FieldMeasurementType.Categorical],
    ['band', FieldMeasurementType.Temporal],
  ] as const)('拒绝不兼容组合 (%s, %s)', (scaleType, fieldType) => {
    expect(() => assertScaleFieldCompatible('x', scaleType, fieldType, 'xs')).toThrow(/incompatible/i);
  });

  it.each([
    ['band', FieldMeasurementType.Continuous],
    ['linear', FieldMeasurementType.Continuous],
    ['time', FieldMeasurementType.Temporal],
  ] as const)('允许兼容组合 (%s, %s)', (scaleType, fieldType) => {
    expect(() => assertScaleFieldCompatible('x', scaleType, fieldType, 'xs')).not.toThrow();
  });
});

describe('type-driven scale 集成', () => {
  it('忽略坐标绑定时按时间与连续类型派生并渲染图元', () => {
    const scene = compile(
      spec({}, [
        { name: 'a', type: 'temporal' },
        { name: 'b', type: 'continuous' },
      ]),
      {
        d: [
          { a: '2024-01-01', b: 10 },
          { a: '2024-02-01', b: 14 },
        ],
      },
    );
    const points = flattenPrimitives(scene.primitives).filter(primitive => primitive.type === 'ellipse');

    expect(points).toHaveLength(2);
    expect(points[0].cx).not.toBe(points[1].cx);
  });

  it('从分类字段推导 band 比例尺并输出区分位置的点图元', () => {
    const scene = compile(
      spec({}, [
        { name: 'a', type: 'categorical' },
        { name: 'b', type: 'continuous' },
      ]),
      {
        d: [
          { a: 'x', b: 1 },
          { a: 'y', b: 2 },
        ],
      },
    );
    const points = flattenPrimitives(scene.primitives).filter(primitive => primitive.type === 'ellipse');

    expect(points).toHaveLength(2);
    expect(points[0].cx).toBeLessThan(points[1].cx);
  });

  it('显式不兼容抛出', () => {
    expect(() =>
      compile(
        spec(
          { x: 'xs', y: 'ys' },
          [
            { name: 'a', type: 'categorical' },
            { name: 'b', type: 'continuous' },
          ],
          [
            { type: 'linear', name: 'xs' },
            { type: 'linear', name: 'ys' },
          ],
        ),
        { d: [{ a: 'cat', b: 1 }] },
      ),
    ).toThrow(/incompatible/i);
  });

  it('多标记显式检查所有字段类型', () => {
    const s = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: {
        reference: 'd',
        model: [
          { name: 'a', type: 'continuous' },
          { name: 'b', type: 'continuous' },
          { name: 'c', type: 'categorical' },
        ],
      },
      scales: [
        { type: 'linear', name: 'xs' },
        { type: 'linear', name: 'ys' },
      ],
      coordinate: { type: 'cartesian2D', x: 'xs', y: 'ys' },
      marks: [
        { type: 'point', encodings: { position: { x: { field: 'a' }, y: { field: 'b' } } } },
        { type: 'point', encodings: { position: { x: { field: 'c' }, y: { field: 'b' } } } },
      ],
    });

    expect(() => compile(s, { d: [{ a: 1, b: 2, c: 'x' }] })).toThrow(/incompatible/i);
  });

  it('推导时角色类型混合则抛出错误', () => {
    const s = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: {
        reference: 'd',
        model: [
          { name: 'a', type: 'continuous' },
          { name: 'b', type: 'continuous' },
          { name: 'c', type: 'categorical' },
        ],
      },
      scales: [],
      coordinate: { type: 'cartesian2D' },
      marks: [
        { type: 'point', encodings: { position: { x: { field: 'a' }, y: { field: 'b' } } } },
        { type: 'point', encodings: { position: { x: { field: 'c' }, y: { field: 'b' } } } },
      ],
    });

    expect(() => compile(s, { d: [{ a: 1, b: 2, c: 'x' }] })).toThrow(/mixed types/i);
  });

  it('未声明的绑定名称仍然抛出', () => {
    expect(() =>
      compile(
        spec(
          { x: 'missing', y: 'ys' },
          [
            { name: 'a', type: 'continuous' },
            { name: 'b', type: 'continuous' },
          ],
          [{ type: 'linear', name: 'ys' }],
        ),
        {
          d: [{ a: 1, b: 2 }],
        },
      ),
    ).toThrow(/unknown scale/i);
  });
});
