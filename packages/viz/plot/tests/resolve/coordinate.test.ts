import type { IRNode, IRScope } from '@retikz/core';
import { describe, expect, it } from 'vitest';
import { literal, object } from 'zod';

import type { CoordinateFrame } from '../../src/contract';
import { createCoordinateFrame, defineCoordinate } from '../../src/contract';
import type { PlotsLoweringOptions } from '../../src/pipeline';
import { lowerPlotCandidate } from '../../src/pipeline/lower';
import type { IRPlot } from '../../src/schemas';
import { PlotSchema } from '../../src/schemas';
import { measureLabel } from '../helpers/text-measurement';

const expandOf = (
  spec: IRPlot,
  datasets: Record<string, Array<Record<string, unknown>>>,
  options?: PlotsLoweringOptions,
): IRScope =>
  lowerPlotCandidate(spec, datasets, {
    layout: { width: 480, height: 300 },
    textMeasurer: measureLabel,
    ...options,
  }).child as IRScope;

describe('resolveRoleOrder — 同角色分类顺序解析与优先级', () => {
  it('显式比例尺 domain 优先于字段 order', () => {
    const makeSpec = (order?: Array<string>) =>
      PlotSchema.parse({
        namespace: 'plot',
        type: 'plot',
        data: {
          reference: 'd',
          model: [
            { name: 'cat', type: 'categorical', ...(order ? { order } : {}) },
            { name: 'val', type: 'continuous' },
          ],
        },
        scales: [
          { type: 'band', name: 'xv', domain: ['L', 'M', 'S'] },
          { type: 'linear', name: 'yv' },
        ],
        coordinate: { type: 'cartesian2D', x: 'xv', y: 'yv' },
        marks: [{ type: 'point', encodings: { position: { x: { field: 'cat' }, y: { field: 'val' } } } }],
      });
    const rows = {
      d: [
        { cat: 'S', val: 1 },
        { cat: 'M', val: 2 },
        { cat: 'L', val: 3 },
      ],
    };
    const xsOf = (spec: IRPlot) =>
      (expandOf(spec, rows).children[0] as IRScope).children.map(c => ((c as IRNode).position as [number, number])[0]);

    expect(xsOf(makeSpec(['S', 'M', 'L']))).toEqual(xsOf(makeSpec()));
  });

  it('接受等价显式类别顺序（含 -0 与 0 等价），拒绝同角色冲突顺序', () => {
    const equivalentPlot: IRPlot = {
      namespace: 'plot',
      type: 'plot',
      data: {
        reference: 'd',
        model: [
          { name: 'cat1', type: 'categorical', order: ['b', 'a'] },
          { name: 'cat2', type: 'categorical', order: ['b', 'a'] },
          { name: 'v', type: 'continuous' },
        ],
      },
      coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
      scales: [
        { type: 'band', name: 'x' },
        { type: 'linear', name: 'y', domain: [0, 10] },
      ],
      marks: [
        { type: 'point', encodings: { position: { x: { field: 'cat1' }, y: { field: 'v' } } } },
        { type: 'point', encodings: { position: { x: { field: 'cat2' }, y: { field: 'v' } } } },
      ],
    };
    const rows = [
      { cat1: 'a', cat2: 'a', v: 1 },
      { cat1: 'b', cat2: 'b', v: 2 },
    ];
    expect(() => expandOf(equivalentPlot, { d: rows })).not.toThrow();

    const zeroSignedPlot: IRPlot = {
      ...equivalentPlot,
      data: {
        reference: 'd',
        model: [
          { name: 'cat1', type: 'categorical', order: [-0, 1] },
          { name: 'cat2', type: 'categorical', order: [0, 1] },
          { name: 'v', type: 'continuous' },
        ],
      },
    };
    expect(() =>
      expandOf(zeroSignedPlot, {
        d: [
          { cat1: 0, cat2: 0, v: 1 },
          { cat1: 1, cat2: 1, v: 2 },
        ],
      }),
    ).not.toThrow();

    const conflictingArrayPlot: IRPlot = {
      ...equivalentPlot,
      data: {
        reference: 'd',
        model: [
          { name: 'cat1', type: 'categorical', order: ['b', 'a'] },
          { name: 'cat2', type: 'categorical', order: ['a', 'b'] },
          { name: 'v', type: 'continuous' },
        ],
      },
    };
    expect(() => expandOf(conflictingArrayPlot, { d: rows })).toThrow(/conflicting orders/);

    const conflictingEnumPlot = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: {
        reference: 'd',
        model: [
          { name: 'a', type: 'categorical', order: 'ascending' },
          { name: 'b', type: 'categorical', order: 'descending' },
          { name: 'val', type: 'continuous' },
        ],
      },
      scales: [{ type: 'linear', name: 'yv' }],
      coordinate: { type: 'cartesian2D', y: 'yv' },
      marks: [
        { type: 'point', encodings: { position: { x: { field: 'a' }, y: { field: 'val' } } } },
        { type: 'point', encodings: { position: { x: { field: 'b' }, y: { field: 'val' } } } },
      ],
    });
    expect(() => expandOf(conflictingEnumPlot, { d: [{ a: 'x', b: 'p', val: 1 }] })).toThrow();
  });
});

describe('resolveCoordinateFrame — 必填角色、维度与定义一致性校验', () => {
  const custom1D = defineCoordinate({
    type: 'sine',
    schema: object({ type: literal('sine') }),
    roles: ['x'],
    layout: (_operation, context) => ({
      plotArea: { x: 0, y: 0, width: context.size.width, height: context.size.height },
      ranges: { x: [0, context.size.width] },
    }),
    createFrame: (_operation, _layout, context) => {
      const scale = context.scales.x!;
      return createCoordinateFrame(
        'sine',
        { x: { scale } },
        {
          mapRoles: ([v]) => {
            const sx = scale.coordinate(v);
            return Number.isFinite(sx) ? [sx] : null;
          },
          projectPoint: ([sx]) => (Number.isFinite(sx) ? [sx, 0] : null),
        },
      );
    },
  });

  const custom2D = defineCoordinate({
    type: 'bridge',
    schema: object({ type: literal('bridge') }),
    roles: ['x', 'y'],
    layout: (_operation, context) => ({
      plotArea: { x: 0, y: 0, width: context.size.width, height: context.size.height },
      ranges: {},
    }),
    createFrame: () =>
      createCoordinateFrame(
        'bridge',
        { x: {}, y: {} },
        {
          mapRoles: ([x, y]) => [Number(x), Number(y)],
          projectPoint: ([x, y]) => [x, y],
        },
      ),
  });

  it('cartesian2D 与 polar2D 缺少必填位置角色或未知比例尺时 fail-loud', () => {
    const cartMissingY = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      scales: [{ type: 'linear', name: 'x', domainPadding: 0 }],
      coordinate: { type: 'cartesian2D', x: 'x', y: 'x' },
      marks: [{ type: 'point', encodings: { position: { x: { field: 'a' } } } }],
    });
    expect(() => expandOf(cartMissingY, { d: [{ a: 1 }] })).toThrow(/cartesian2D|requires|y/i);

    const polarMissingY = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      scales: [
        { type: 'linear', name: 'a', domainPadding: 0 },
        { type: 'linear', name: 'r', domainPadding: 0 },
      ],
      coordinate: { type: 'polar2D', x: 'a', y: 'r' },
      marks: [{ type: 'point', encodings: { position: { x: { field: 'theta' } } } }],
    });
    expect(() => expandOf(polarMissingY, { d: [{ theta: 0 }] })).toThrow(/polar2D|requires|y/i);

    const polarUnknownScale = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      scales: [
        { type: 'linear', name: 'a', domainPadding: 0 },
        { type: 'linear', name: 'r', domainPadding: 0 },
      ],
      coordinate: { type: 'polar2D', x: 'missing', y: 'r' },
      marks: [{ type: 'point', encodings: { position: { x: { field: 'theta' }, y: { field: 'value' } } } }],
    });
    expect(() => expandOf(polarUnknownScale, { d: [{ theta: 0, value: 1 }] })).toThrow(/missing|unknown scale/);
  });

  it.each(['angle', 'radius'] as const)('cartesian2D 坐标定义角色拒绝 %s 轴维度', dimension => {
    const spec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      scales: [
        { type: 'linear', name: 'x', domainPadding: 0 },
        { type: 'linear', name: 'y', domainPadding: 0 },
      ],
      coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
      marks: [{ type: 'point', encodings: { position: { x: { field: 'a' }, y: { field: 'b' } } } }],
      guides: [{ type: 'axis', dimension }],
    });

    expect(() => expandOf(spec, { d: [{ a: 0, b: 0 }] })).toThrow(
      new RegExp(`does not support axis dimension "${dimension}"`),
    );
  });

  it('自定义坐标 definition 返回的 frame type 或 roles 不一致时 fail-loud', () => {
    const spec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      scales: [],
      coordinate: { type: 'sine' },
      marks: [{ type: 'point', encodings: { position: { x: { field: 'v' } } }, properties: { autoPadding: false } }],
    });

    const badType = defineCoordinate({
      ...custom1D,
      createFrame: (op, layout, ctx) => ({ ...custom1D.createFrame(op, layout, ctx), type: 'other' }),
    });
    expect(() => expandOf(spec, { d: [{ v: 1 }] }, { definitions: { coordinates: [badType] } })).toThrow(
      /sine.*frame type/,
    );

    const badRoles = defineCoordinate({
      ...custom1D,
      createFrame: (op, layout, ctx) => ({ ...custom1D.createFrame(op, layout, ctx), roles: { x: {}, y: {} } }),
    });
    expect(() => expandOf(spec, { d: [{ v: 1 }] }, { definitions: { coordinates: [badRoles] } })).toThrow(
      /frame roles.*x/,
    );

    const skippedRoles = defineCoordinate({
      ...custom1D,
      createFrame: (op, layout, ctx) => ({
        ...custom1D.createFrame(op, layout, ctx),
        roles: { y: {} } as unknown as CoordinateFrame['roles'],
      }),
    });
    expect(() => expandOf(spec, { d: [{ v: 1 }] }, { definitions: { coordinates: [skippedRoles] } })).toThrow(
      /frame roles.*x/,
    );
  });

  it('未注册自定义坐标、缺少自定义必填角色或非法引导维度均 fail-loud', () => {
    const unknownSpec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      scales: [],
      coordinate: { type: 'sine' },
      marks: [{ type: 'point', encodings: { position: { x: { field: 'v' } } }, properties: { autoPadding: false } }],
    });
    expect(() => expandOf(unknownSpec, { d: [{ v: 1 }] }, { definitions: { coordinates: [custom2D] } })).toThrow(
      /coordinate type "sine" is not registered/i,
    );

    const missingRoleSpec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      scales: [],
      coordinate: { type: 'bridge' },
      marks: [{ type: 'point', encodings: { position: { x: { field: 'x' } } }, properties: { autoPadding: false } }],
    });
    expect(() => expandOf(missingRoleSpec, { d: [{ x: 1 }] }, { definitions: { coordinates: [custom2D] } })).toThrow(
      /bridge.*requires.*y/i,
    );

    const invalidDimSpec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      scales: [],
      coordinate: { type: 'bridge' },
      marks: [
        {
          type: 'point',
          encodings: { position: { x: { field: 'x' }, y: { field: 'y' } } },
          properties: { autoPadding: false },
        },
      ],
      guides: [{ type: 'axis', dimension: 'angle' }],
    });
    expect(() =>
      expandOf(invalidDimSpec, { d: [{ x: 0, y: 0 }] }, { definitions: { coordinates: [custom2D] } }),
    ).toThrow(/does not support axis dimension "angle"/);
  });
});
