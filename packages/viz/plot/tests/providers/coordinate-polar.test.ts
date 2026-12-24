import type { IRChild, IRNode, IRScope } from '@retikz/core';
import { defineScale, FieldMeasurementType, resolveScale } from '@retikz/data';
import { describe, expect, it } from 'vitest';
import { strictObject } from 'zod';

import type { PlotsLoweringOptions } from '../../src/pipeline/expand';
import { lowerPlotWithDataArtifact } from '../../src/pipeline/expand/lower';
import type { PolarCoordinateFrame } from '../../src/providers/coordinate/features/polar/types';
import type { IRPlot } from '../../src/schemas';
import { PlotSchema, PolarInterpolation } from '../../src/schemas';
import { measureLabel } from '../helpers/text-measurement';

type Datasets = Record<string, Array<Record<string, unknown>>>;

const expandOf = (spec: IRPlot, datasets: Datasets, options?: PlotsLoweringOptions): IRScope =>
  lowerPlotWithDataArtifact(spec, datasets, { ...options, textMeasurer: measureLabel }).child as IRScope;

const firstLayer = (spec: IRPlot, datasets: Datasets, options?: PlotsLoweringOptions): IRScope =>
  expandOf(spec, datasets, options).children[0] as IRScope;

const positionsOf = (layer: IRScope): Array<[number, number]> =>
  layer.children.map(child => (child as IRNode).position as [number, number]);

const isNode = (child: IRChild): child is IRNode => child.type === 'node';

const isScope = (child: IRChild): child is IRScope => child.type === 'scope';

const opts: PlotsLoweringOptions = { layout: { width: 480, height: 300 } };

const resolvedInterpolationOf = (
  spec: IRPlot,
  datasets: Datasets,
  options?: PlotsLoweringOptions,
): string | undefined => {
  const { dataArtifact } = lowerPlotWithDataArtifact(spec, datasets, {
    ...opts,
    ...options,
    layout: { ...opts.layout, ...options?.layout },
    textMeasurer: measureLabel,
  });
  const frame = [...dataArtifact.frameByCoordinateScopeId.values()][0];
  return frame.type === 'polar2D' ? (frame as PolarCoordinateFrame).interpolation : undefined;
};

const polarPointSpec = (encoding: Record<string, unknown>, extra: Partial<Record<string, unknown>> = {}): IRPlot =>
  PlotSchema.parse({
    namespace: 'plot',
    type: 'plot',
    data: { reference: 'd' },
    scales: [
      { type: 'linear', name: 'a', domainPadding: 0 },
      { type: 'linear', name: 'r', domainPadding: 0 },
    ],
    coordinate: { type: 'polar2D', x: 'a', y: 'r', ...extra },
    marks: [{ type: 'point', encodings: { position: encoding } }],
  });

describe('polar2D 投影与插值几何', () => {
  it('推断连续角度刻度的极坐标插值', () => {
    const spec = polarPointSpec({ x: { field: 'theta' }, y: { field: 'value' } });

    expect(resolvedInterpolationOf(spec, { d: [{ theta: 0, value: 1 }] })).toBe(PolarInterpolation.Polar);
  });

  it.each(['band', 'point'] as const)('推断 %s 角度刻度的弦插值', type => {
    const spec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      scales: [
        { type, name: 'a' },
        { type: 'linear', name: 'r', domain: [0, 10] },
      ],
      coordinate: { type: 'polar2D', x: 'a', y: 'r' },
      marks: [{ type: 'point', encodings: { position: { x: { field: 'category' }, y: { field: 'value' } } } }],
    });

    expect(resolvedInterpolationOf(spec, { d: [{ category: 'A', value: 1 }] })).toBe(PolarInterpolation.Chord);
  });

  it.each([
    ['linear', PolarInterpolation.Chord],
    ['point', PolarInterpolation.Polar],
  ] as const)('坐标插值覆盖 %s 与 %s 的连续性', (type, interpolation) => {
    const spec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      scales: [
        { type, name: 'a' },
        { type: 'linear', name: 'r', domain: [0, 10] },
      ],
      coordinate: { type: 'polar2D', x: 'a', y: 'r', interpolation },
      marks: [{ type: 'point', encodings: { position: { x: { field: 'angle' }, y: { field: 'value' } } } }],
    });

    expect(resolvedInterpolationOf(spec, { d: [{ angle: type === 'point' ? 'A' : 0, value: 1 }] })).toBe(interpolation);
  });

  it.each([
    ['continuous', PolarInterpolation.Polar],
    ['discrete', PolarInterpolation.Chord],
  ] as const)('使用自定义位置刻度连续性=%s', (continuity, expected) => {
    const customScale = defineScale({
      kind: `custom-${continuity}`,
      paramsSchema: strictObject({}),
      isFieldCompatible: fieldType => fieldType !== FieldMeasurementType.Categorical,
      resolve: context => resolveScale({ kind: 'linear', domain: [0, 1] }, context),
    });
    const spec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      scales: [
        { type: `custom-${continuity}`, name: 'a' },
        { type: 'linear', name: 'r', domain: [0, 10] },
      ],
      coordinate: { type: 'polar2D', x: 'a', y: 'r' },
      marks: [
        {
          type: 'point',
          properties: { autoPadding: false },
          encodings: { position: { x: { field: 'angle' }, y: { field: 'value' } } },
        },
      ],
    });

    expect(
      resolvedInterpolationOf(
        spec,
        { d: [{ angle: 0, value: 1 }] },
        {
          definitions: {
            scales: [customScale],
            positionScalePolicies: {
              [customScale.kind]: { continuity, allowsBaseline: true },
            },
          },
        },
      ),
    ).toBe(expected);
  });

  it('极坐标完整圆在宽画布中居中', () => {
    const spec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      scales: [
        { type: 'linear', name: 'a', domainPadding: 0, domain: [0, 360] },
        { type: 'linear', name: 'r', domainPadding: 0, domain: [0, 10] },
      ],
      coordinate: { type: 'polar2D', x: 'a', y: 'r' },
      marks: [{ type: 'point', encodings: { position: { x: { field: 'theta' }, y: { field: 'value' } } } }],
    });

    const [leftmost] = positionsOf(firstLayer(spec, { d: [{ theta: 180, value: 10 }] }, opts));

    expect(leftmost[0]).toBeCloseTo(90, 6);
    expect(leftmost[1]).toBeCloseTo(150, 6);
  });

  it('角度标签边界保留中心可读半径', () => {
    const categories = ['University Farm', 'Waseca', 'Morris', 'Crookston', 'Grand Rapids', 'Duluth'];
    const rows = categories.flatMap(category => [
      { category, value: 0 },
      { category, value: 10 },
    ]);
    const spec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      scales: [
        { type: 'band', name: 'a' },
        { type: 'linear', name: 'r', domainPadding: 0, domain: [0, 10] },
      ],
      coordinate: { type: 'polar2D', x: 'a', y: 'r' },
      marks: [{ type: 'point', encodings: { position: { x: { field: 'category' }, y: { field: 'value' } } } }],
      guides: [{ type: 'axis', dimension: 'x' }],
    });

    const outer = expandOf(spec, { d: rows }, { layout: { width: 368, height: 362, fontSize: 11 } });
    const markLayer = outer.children
      .filter(isScope)
      .find(child => child.children.filter(isNode).some(node => node.text === undefined)) as IRScope;
    const markPositions = positionsOf(markLayer);
    const center = markPositions[0];
    const firstOuterPoint = markPositions[1];
    const outerRadius = Math.hypot(firstOuterPoint[0] - center[0], firstOuterPoint[1] - center[1]);
    const axisLayer = outer.children
      .filter(isScope)
      .find(child => child.children.filter(isNode).some(node => node.text === 'University Farm')) as IRScope;

    expect(center[0]).toBeCloseTo(184, 6);
    expect(center[1]).toBeCloseTo(181, 6);
    expect(outerRadius).toBeGreaterThan(80);

    for (const label of axisLayer.children.filter(isNode)) {
      const { width, height } = measureLabel({
        text: label.text!,
        font: { ...label.style?.font, size: label.style?.font?.size ?? 11 },
      });
      const [x, y] = label.position as [number, number];

      expect(x - width / 2).toBeGreaterThanOrEqual(-1e-6);
      expect(x + width / 2).toBeLessThanOrEqual(368 + 1e-6);
      expect(y - height / 2).toBeGreaterThanOrEqual(-1e-6);
      expect(y + height / 2).toBeLessThanOrEqual(362 + 1e-6);
    }
  });

  it('象限投影：0° 在中心右侧，90° 在中心下方', () => {
    const spec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      scales: [
        { type: 'linear', name: 'a', domainPadding: 0, domain: [0, 360] },
        { type: 'linear', name: 'r', domainPadding: 0, domain: [0, 10] },
      ],
      coordinate: { type: 'polar2D', x: 'a', y: 'r' },
      marks: [{ type: 'point', encodings: { position: { x: { field: 'theta' }, y: { field: 'value' } } } }],
    });
    const rows = [
      { theta: 0, value: 0 },
      { theta: 0, value: 10 },
      { theta: 90, value: 10 },
    ];
    const [center, rightmost, quarter] = positionsOf(firstLayer(spec, { d: rows }, opts));

    expect(rightmost[1]).toBeCloseTo(center[1], 6);
    expect(rightmost[0]).toBeGreaterThan(center[0]);
    expect(quarter[0]).toBeCloseTo(center[0], 6);
    expect(quarter[1]).toBeGreaterThan(center[1]);
  });

  it('半圆与整圆按比例使用角度范围', () => {
    const rows = [
      { theta: 0, value: 0 },
      { theta: 0.5, value: 10 },
    ];
    const fullSpec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      scales: [
        { type: 'linear', name: 'a', domainPadding: 0, domain: [0, 1] },
        { type: 'linear', name: 'r', domainPadding: 0, domain: [0, 10] },
      ],
      coordinate: { type: 'polar2D', x: 'a', y: 'r' },
      marks: [{ type: 'point', encodings: { position: { x: { field: 'theta' }, y: { field: 'value' } } } }],
    });
    const halfSpec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      scales: [
        { type: 'linear', name: 'a', domainPadding: 0, domain: [0, 1] },
        { type: 'linear', name: 'r', domainPadding: 0, domain: [0, 10] },
      ],
      coordinate: { type: 'polar2D', x: 'a', y: 'r', endAngle: 180 },
      marks: [{ type: 'point', encodings: { position: { x: { field: 'theta' }, y: { field: 'value' } } } }],
    });
    const [fullCenter, fullMid] = positionsOf(firstLayer(fullSpec, { d: rows }, opts));
    const [halfCenter, halfMid] = positionsOf(firstLayer(halfSpec, { d: rows }, opts));

    expect(fullMid[0]).toBeLessThan(fullCenter[0]);
    expect(halfMid[0]).toBeCloseTo(halfCenter[0], 4);
    expect(halfMid[1]).toBeGreaterThan(halfCenter[1]);
  });

  it('内部半径最小值偏离中心', () => {
    const rows = [
      { theta: 0, value: 0 },
      { theta: 0, value: 10 },
    ];
    const solidSpec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      scales: [
        { type: 'linear', name: 'a', domainPadding: 0, domain: [0, 360] },
        { type: 'linear', name: 'r', domainPadding: 0, domain: [0, 10] },
      ],
      coordinate: { type: 'polar2D', x: 'a', y: 'r' },
      marks: [{ type: 'point', encodings: { position: { x: { field: 'theta' }, y: { field: 'value' } } } }],
    });
    const [solidMin] = positionsOf(firstLayer(solidSpec, { d: rows }, opts));

    const donutSpec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      scales: [
        { type: 'linear', name: 'a', domainPadding: 0, domain: [0, 360] },
        { type: 'linear', name: 'r', domainPadding: 0, domain: [0, 10] },
      ],
      coordinate: { type: 'polar2D', x: 'a', y: 'r', innerRadius: 0.5 },
      marks: [{ type: 'point', encodings: { position: { x: { field: 'theta' }, y: { field: 'value' } } } }],
    });
    const [donutMin, donutMax] = positionsOf(firstLayer(donutSpec, { d: rows }, opts));

    expect(donutMin[0]).toBeGreaterThan(solidMin[0]);
    expect(donutMin[0]).toBeLessThan(donutMax[0]);
    expect(donutMin[1]).toBeCloseTo(solidMin[1], 4);
  });

  it('带角刻度将类别分布在圆周围', () => {
    const spec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      scales: [
        { type: 'band', name: 'a' },
        { type: 'linear', name: 'r', domainPadding: 0, domain: [0, 10] },
      ],
      coordinate: { type: 'polar2D', x: 'a', y: 'r' },
      marks: [{ type: 'point', encodings: { position: { x: { field: 'cat' }, y: { field: 'value' } } } }],
    });
    const rows = [
      { cat: 'A', value: 10 },
      { cat: 'B', value: 10 },
      { cat: 'C', value: 10 },
      { cat: 'D', value: 10 },
    ];
    const positions = positionsOf(firstLayer(spec, { d: rows }, opts));

    expect(positions).toHaveLength(4);
    expect(new Set(positions.map(p => p[0].toFixed(3))).size).toBeGreaterThan(1);
  });

  it('非有限半径跳过', () => {
    const rows = [
      { theta: 0, value: 5 },
      { theta: 1, value: 'oops' },
      { theta: 2, value: 9 },
    ];

    expect(
      positionsOf(firstLayer(polarPointSpec({ x: { field: 'theta' }, y: { field: 'value' } }), { d: rows }, opts)),
    ).toHaveLength(2);
  });

  it('零角跨度（startAngle === endAngle）在需要 domainPadding 时 fail-loud', () => {
    const zeroSweepSpec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      scales: [
        { type: 'linear', name: 'a', domain: [0, 10] },
        { type: 'linear', name: 'r', domain: [0, 10] },
      ],
      coordinate: { type: 'polar2D', x: 'a', y: 'r', startAngle: 90, endAngle: 90 },
      marks: [
        {
          type: 'point',
          encodings: { position: { x: { field: 'a' }, y: { field: 'r' } } },
          properties: { size: 6 },
        },
      ],
    });
    expect(() =>
      lowerPlotWithDataArtifact(
        zeroSweepSpec,
        { d: [{ a: 5, r: 0 }] },
        { layout: { width: 300, height: 300 }, textMeasurer: measureLabel },
      ),
    ).toThrow(/angular sweep|domainPadding/i);
  });
});
