import type { IRNode, IRPath, IRScope } from '@retikz/core';
import { defineScale } from '@retikz/data';
import { ribbonPathDefinition } from '@retikz/extension';
import { describe, expect, it } from 'vitest';
import { literal, number, object, strictObject, string } from 'zod';

import type { AnyCoordinateDefinition } from '../../src/contract';
import { createCoordinateFrame, defineCoordinate } from '../../src/contract';
import type { PlotsLoweringOptions } from '../../src/pipeline';
import { lowerPlotCandidate } from '../../src/pipeline/lower';
import { MARK_REGISTRY, resolveCoordinateRegistry, resolvePlotScaleRegistry } from '../../src/providers';
import { createMarkPaddingContext, resolveCoordinateFrame } from '../../src/resolve';
import type { IRPlot } from '../../src/schemas';
import { PlotSchema } from '../../src/schemas';
import type { DimensionRole } from '../../src/shared';
import { compileTestResult } from '../helpers/compilation';
import { frameByScopeOf, framesOf } from '../helpers/plan';
import { measureLabel } from '../helpers/text-measurement';

type Datasets = Record<string, Array<Record<string, unknown>>>;

const expandOf = (spec: IRPlot, datasets: Datasets, options?: PlotsLoweringOptions): IRScope =>
  lowerPlotCandidate(spec, datasets, { ...options, textMeasurer: measureLabel }).child as IRScope;

const firstLayer = (spec: IRPlot, datasets: Datasets, options?: PlotsLoweringOptions): IRScope =>
  expandOf(spec, datasets, options).children[0] as IRScope;

const positionsOf = (layer: IRScope): Array<[number, number]> =>
  layer.children.map(child => (child as IRNode).position as [number, number]);

const isNumericPosition = (value: unknown): value is [number, number] =>
  Array.isArray(value) && value.length === 2 && value.every(part => typeof part === 'number');

const WIDTH = 480;

const HEIGHT = 240;

const opts = (coordinates: Array<AnyCoordinateDefinition>): PlotsLoweringOptions => ({
  layout: { width: WIDTH, height: HEIGHT },
  definitions: { coordinates },
});

const MID_Y = HEIGHT / 2;

const AMPLITUDE = 50;

const CYCLES = 1.5;

const sineCoordinate = defineCoordinate({
  type: 'sine',
  schema: object({
    type: literal('sine').describe('Discriminator: sine custom coordinate operation'),
    amplitude: number().optional().describe('Sine amplitude in user units'),
    cycles: number().optional().describe('Number of sine cycles across the canvas'),
  }),
  roles: ['x'],
  layout: (_operation, context) => ({
    plotArea: { x: 0, y: 0, width: context.size.width, height: context.size.height },
    ranges: { x: [0, context.size.width] },
  }),
  createFrame: (operation, layout, context) => {
    const scale = context.scales.x!;
    const amplitude = operation.amplitude ?? AMPLITUDE;
    const cycles = operation.cycles ?? CYCLES;
    const width = layout.plotArea.width;

    return createCoordinateFrame(
      'sine',
      { x: {} },
      {
        mapRoles: roleValues => {
          const screenX = scale.coordinate(roleValues[0]);
          return Number.isFinite(screenX) ? [screenX] : null;
        },
        projectPoint: ([screenX]) =>
          Number.isFinite(screenX)
            ? [screenX, MID_Y - amplitude * Math.sin((screenX / width) * 2 * Math.PI * cycles)]
            : null,
      },
    );
  },
});

const ARCH_HEIGHT = 70;

const bridgeCoordinate = defineCoordinate({
  type: 'bridge',
  schema: object({
    type: literal('bridge').describe('Discriminator: bridge custom coordinate operation'),
    archHeight: number().optional().describe('Arch height in user units'),
  }),
  roles: ['x', 'y'],
  layout: (_operation, context) => ({
    plotArea: { x: 0, y: 0, width: context.size.width, height: context.size.height },
    ranges: { x: [0, context.size.width], y: [context.size.height - 40, 40] },
  }),
  createFrame: (operation, layout, context) => {
    const xScale = context.scales.x!;
    const yScale = context.scales.y!;
    const width = layout.plotArea.width;
    const archHeight = operation.archHeight ?? ARCH_HEIGHT;

    const mapRoles = (values: ReadonlyArray<unknown>) => {
      const mapped = [xScale.coordinate(values[0]), yScale.coordinate(values[1])];
      return mapped.every(Number.isFinite) ? mapped : null;
    };
    const projectPoint = (values: ReadonlyArray<number>): [number, number] => {
      const t = values[0] / width;
      return [values[0], values[1] - archHeight * (1 - (2 * t - 1) ** 2)];
    };
    return createCoordinateFrame(
      'bridge',
      {
        x: {
          scale: xScale,
          tangentAt: values => [1, (4 * archHeight * ((2 * values[0]) / width - 1)) / width],
        },
        y: {
          scale: yScale,
          tangentAt: () => [0, 1],
        },
      },
      {
        mapRoles,
        projectPoint,
      },
    );
  },
});

const sineSpec = (): IRPlot =>
  PlotSchema.parse({
    namespace: 'plot',
    type: 'plot',
    data: { reference: 'd' },
    scales: [],
    coordinate: { type: 'sine' },
    marks: [{ type: 'point', encodings: { position: { x: { field: 'v' } } }, properties: { autoPadding: false } }],
  });

const bridgeSpec = (): IRPlot =>
  PlotSchema.parse({
    namespace: 'plot',
    type: 'plot',
    data: { reference: 'd' },
    scales: [],
    coordinate: { type: 'bridge', archHeight: ARCH_HEIGHT },
    marks: [
      {
        type: 'point',
        encodings: { position: { x: { field: 'x' }, y: { field: 'y' } } },
        properties: { autoPadding: false },
      },
    ],
  });

const uvCoordinate = defineCoordinate({
  type: 'uv',
  schema: object({
    type: literal('uv').describe('Discriminator: uv custom coordinate operation'),
  }),
  roles: ['x', 'y'],
  layout: (_operation, context) => ({
    plotArea: { x: 0, y: 0, width: context.size.width, height: context.size.height },
    ranges: { x: [0, context.size.width], y: [context.size.height, 0] },
  }),
  createFrame: (_operation, _layout, context) => {
    const uScale = context.scales.x!;
    const vScale = context.scales.y!;

    return createCoordinateFrame(
      'uv',
      { x: { scale: uScale }, y: { scale: vScale } },
      {
        mapRoles: values => {
          const u = uScale.coordinate(values[0]);
          const v = vScale.coordinate(values[1]);
          return Number.isFinite(u) && Number.isFinite(v) ? [u, v] : null;
        },
        projectPoint: ([u, v]) => (Number.isFinite(u) && Number.isFinite(v) ? [u, v] : null),
      },
    );
  },
});

const axisLayersOf = (root: IRScope): Array<IRScope> =>
  (root.children as ReadonlyArray<unknown>).filter(
    (child): child is IRScope =>
      (child as { type?: string; children?: Array<{ type?: string }> }).type === 'scope' &&
      ((child as { children?: Array<{ type?: string }> }).children ?? []).some(
        grandchild => grandchild.type === 'path',
      ) &&
      ((child as { children?: Array<{ type?: string }> }).children ?? []).some(
        grandchild => grandchild.type === 'node',
      ),
  );

const defineSineCoordinate = (
  type: string,
  tangentAtOf?: (
    projectRoles: (values: ReadonlyArray<number>) => [number, number] | null,
  ) => (role: DimensionRole, values: ReadonlyArray<number>) => [number, number] | null,
  flat = false,
): AnyCoordinateDefinition =>
  defineCoordinate({
    type,
    schema: object({ type: literal(type).describe('Discriminator: sine axis test coordinate operation') }),
    roles: ['x'],
    layout: (_operation, context) => ({
      plotArea: { x: 0, y: 0, width: context.size.width, height: context.size.height },
      ranges: { x: [0, context.size.width] },
    }),
    createFrame: (_operation, layout, context) => {
      const scale = context.scales.x!;
      const width = layout.plotArea.width;

      const mapRoles = (roleValues: ReadonlyArray<unknown>) => {
        const sx = scale.coordinate(roleValues[0]);
        return Number.isFinite(sx) ? [sx] : null;
      };
      const projectPoint = (mappedValues: ReadonlyArray<number>): [number, number] => {
        const sx = mappedValues[0];
        return flat ? [sx, MID_Y] : [sx, MID_Y - AMPLITUDE * Math.sin((sx / width) * 2 * Math.PI * CYCLES)];
      };
      const tangentAt = tangentAtOf?.(projectPoint);
      return createCoordinateFrame(
        type,
        {
          x: {
            scale,
            ...(tangentAt !== undefined ? { tangentAt: values => tangentAt('x', values) } : {}),
          },
        },
        {
          mapRoles,
          projectPoint,
        },
      );
    },
  });

const sineFramedTangentX = defineSineCoordinate('sineFramed', projectRoles => (_role, values) => {
  const origin = projectRoles(values);
  return origin ? [1, 0] : null;
});

const sineNumeric = defineSineCoordinate('sineNumeric');

const degenerateFramed = defineSineCoordinate(
  'degenerate',
  projectRoles => (_role, values) => {
    const origin = projectRoles(values);
    return origin ? [0, 0] : null;
  },
  true,
);

const sineAxisSpec = (type = 'sineFramed'): IRPlot =>
  PlotSchema.parse({
    namespace: 'plot',
    type: 'plot',
    data: { reference: 'd' },
    scales: [],
    coordinate: { type },
    marks: [{ type: 'point', encodings: { position: { x: { field: 'v' } } }, properties: { autoPadding: false } }],
    guides: [{ type: 'axis', dimension: 'x' }],
  });

type StepLike = { kind?: string; to?: [number, number] };

type PathLike = { type?: string; children?: Array<StepLike> };

const pathsOf = (layer: IRScope): Array<PathLike> =>
  (layer.children as Array<PathLike>).filter(child => child.type === 'path');

const moveCount = (path: PathLike): number => (path.children ?? []).filter(step => step.kind === 'move').length;

const polylineStepsOf = (layer: IRScope): number =>
  pathsOf(layer).find(path => moveCount(path) === 1)?.children?.length ?? 0;

const tickSegmentsOf = (layer: IRScope): Array<[number, number]> => {
  const steps = pathsOf(layer).find(path => moveCount(path) > 1)?.children ?? [];
  const segments: Array<[number, number]> = [];

  for (let i = 0; i + 1 < steps.length; i += 2) {
    const from = steps[i].to;
    const to = steps[i + 1].to;
    if (from && to) segments.push([to[0] - from[0], to[1] - from[1]]);
  }

  return segments;
};

const labelNodesOf = (layer: IRScope): Array<IRNode> =>
  (layer.children as Array<IRNode>).filter(child => (child as { type?: string }).type === 'node');

describe('custom coordinate — 一维与二维曲线投影', () => {
  it.each([
    { label: '省略（默认矩形）', plotAreaGeometry: undefined, expected: true },
    {
      label: '显式几何',
      plotAreaGeometry: { position: [50, 50] as [number, number], shape: 'circle' as const, minimumSize: 40 },
      expected: true,
    },
    { label: 'null（关闭绘图区）', plotAreaGeometry: null, expected: false },
  ])('自定义一维帧的绘图区由 plotAreaGeometry 显式控制：$label', ({ plotAreaGeometry, expected }) => {
    const coordinate = defineCoordinate({
      ...sineCoordinate,
      createFrame: (operation, layout, context) => {
        const frame = sineCoordinate.createFrame(operation, layout, context);
        return createCoordinateFrame(
          'sine',
          { x: {} },
          {
            mapRoles: frame.mapRoles,
            projectPoint: frame.projectPoint,
            plotAreaGeometry,
          },
        );
      },
    });
    const scope = expandOf({ ...sineSpec(), id: 'custom' }, { d: [{ v: 0 }, { v: 1 }] }, opts([coordinate]));
    expect(scope.children.some(child => child.id === 'custom.plotArea')).toBe(expected);
    const content = scope.children.find((child): child is IRScope => child.type === 'scope');
    expect(content).toBeDefined();
    expect(content!.children.length).toBeGreaterThan(0);
  });

  it('点落在正弦曲线上并编译为合法 Core IR', () => {
    const rows = Array.from({ length: 13 }, (_unused, i) => ({ v: i }));
    const scaleAt = (v: number): number => (v / 12) * WIDTH;
    const layer = firstLayer(sineSpec(), { d: rows }, opts([sineCoordinate]));
    const positions = positionsOf(layer);

    expect(positions).toHaveLength(13);

    for (const row of rows) {
      const sx = scaleAt(row.v);
      const expectedY = MID_Y - AMPLITUDE * Math.sin((sx / WIDTH) * 2 * Math.PI * CYCLES);
      const found = positions.find(p => Math.abs(p[0] - sx) < 1e-6)!;

      expect(found[1]).toBeCloseTo(expectedY, 6);
    }

    expect(new Set(positions.map(p => p[1].toFixed(2))).size).toBeGreaterThan(3);
    expect(() => compileTestResult({ version: 1, type: 'scene', children: [layer] }).scene).not.toThrow();
  });

  it('点落在「拱形 x 基线 + 竖直 y」上', () => {
    const rows: Array<Record<string, number>> = [];

    for (const x of [0, 5, 10]) for (const y of [0, 10]) rows.push({ x, y });
    const xAt = (x: number): number => (x / 10) * WIDTH;
    const yAt = (y: number): number => HEIGHT - 40 + (y / 10) * (40 - (HEIGHT - 40));
    const positions = positionsOf(firstLayer(bridgeSpec(), { d: rows }, opts([bridgeCoordinate])));

    expect(positions).toHaveLength(6);

    rows.forEach((row, index) => {
      const sx = xAt(row.x);
      const t = sx / WIDTH;
      const expected: [number, number] = [sx, yAt(row.y) - ARCH_HEIGHT * (1 - (2 * t - 1) ** 2)];

      expect(positions[index][0]).toBeCloseTo(expected[0], 6);
      expect(positions[index][1]).toBeCloseTo(expected[1], 6);
    });

    const base = rows.map((row, index) => ({ x: row.x, y: row.y, p: positions[index] })).filter(entry => entry.y === 0);

    expect(base.find(entry => entry.x === 5)!.p[1]).toBeLessThan(base.find(entry => entry.x === 0)!.p[1]);
  });

  it('自定义坐标将 x、y 角色映射到任意字段及坐标轴', () => {
    const spec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      scales: [],
      coordinate: { type: 'uv' },
      marks: [
        {
          type: 'point',
          encodings: { position: { x: { field: 'u' }, y: { field: 'v' } } },
          properties: { autoPadding: false },
        },
      ],
      guides: [{ type: 'axis', dimension: 'x' }],
    });
    const root = expandOf(
      spec,
      {
        d: [
          { u: 0, v: 0 },
          { u: 10, v: 10 },
        ],
      },
      { ...opts([uvCoordinate]), provenance: true },
    );
    const markLayer = root.children.find(
      (child): child is IRScope => !('namespace' in child) && child.type === 'scope' && child.meta?.layer === 'mark',
    );
    expect(markLayer).toBeDefined();
    const points = positionsOf(markLayer!);

    expect(points).toHaveLength(2);
    expect(points[0]).toEqual([0, HEIGHT]);
    expect(points[1]).toEqual([WIDTH, 0]);
    expect(axisLayersOf(root)).toHaveLength(1);
  });

  it('自定义打开路径使用两段映射投影并沿曲线坐标采样拟合', () => {
    const openSpec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      scales: [],
      coordinate: { type: 'bridge', archHeight: ARCH_HEIGHT },
      marks: [
        {
          type: 'path',
          encodings: { order: 'x', position: { x: { field: 'x' }, y: { field: 'y' } } },
          properties: { closed: false },
        },
      ],
    });
    const rows = [
      { x: 0, y: 0 },
      { x: 5, y: 10 },
      { x: 10, y: 0 },
    ];
    const layer = firstLayer(openSpec, { d: rows }, opts([bridgeCoordinate]));
    const path = layer.children[0] as IRPath;
    const positions = path.children.flatMap(step => {
      if (step.kind !== 'move' && step.kind !== 'line' && step.kind !== 'cubic') return [];
      const position = step.to;
      return isNumericPosition(position) ? [position] : [];
    });

    expect(path.children.some(step => step.kind === 'cubic')).toBe(true);
    expect(positions.length).toBeGreaterThan(3);

    rows.forEach(row => {
      const screenX = (row.x / 10) * WIDTH;
      const screenY = HEIGHT - 40 + (row.y / 10) * (40 - (HEIGHT - 40));
      const t = screenX / WIDTH;
      const expectedY = screenY - ARCH_HEIGHT * (1 - (2 * t - 1) ** 2);

      expect(positions.some(pt => Math.abs(pt[0] - screenX) < 1e-6 && Math.abs(pt[1] - expectedY) < 1e-6)).toBe(true);
    });
  });

  it.each([
    ['closed cycle', { closed: true }, undefined],
    ['cycle closure', { closure: { kind: 'cycle' as const } }, undefined],
    ['baseline closure', { closure: { kind: 'baseline' as const } }, undefined],
    ['stack closure', undefined, { baseline: 'baseline' }],
  ])(
    '二维自定义坐标默认支持 %s 闭合路径，plotAreaGeometry: null 才拒绝 PathMark',
    (_label, pathShape, encodingClosure) => {
      const spec = PlotSchema.parse({
        namespace: 'plot',
        type: 'plot',
        data: { reference: 'd' },
        scales: [],
        coordinate: { type: 'bridge' },
        marks: [
          {
            type: 'path',
            ...(pathShape === undefined ? {} : { properties: pathShape }),
            encodings: {
              position: { x: { field: 'x' }, y: { field: 'y' } },
              ...(encodingClosure === undefined ? {} : { closure: encodingClosure }),
            },
          },
        ],
      });

      const layer = firstLayer(
        spec,
        {
          d: [
            { x: 0, y: 0, baseline: 0 },
            { x: 10, y: 10, baseline: 0 },
          ],
        },
        opts([bridgeCoordinate]),
      );
      const paths = layer.children.filter((child): child is IRPath => child.type === 'path');
      expect(paths).toHaveLength(1);
      expect(paths[0].children.at(-1)?.kind).toBe('cycle');

      const noPlotAreaCoord = defineCoordinate({
        type: 'bridge-no-area',
        schema: object({ type: literal('bridge-no-area') }),
        roles: ['x', 'y'],
        layout: (_op, context) => ({
          plotArea: { x: 0, y: 0, width: context.size.width, height: context.size.height },
          ranges: { x: [0, context.size.width], y: [context.size.height, 0] },
        }),
        createFrame: (_op, _layout, context) =>
          createCoordinateFrame(
            'bridge-no-area',
            { x: { scale: context.scales.x }, y: { scale: context.scales.y } },
            {
              mapRoles: ([x, y]) => [context.scales.x!.coordinate(x), context.scales.y!.coordinate(y)],
              projectPoint: ([px, py]) => [px, py],
              plotAreaGeometry: null,
            },
          ),
      });
      expect(() =>
        firstLayer(
          PlotSchema.parse({ ...spec, coordinate: { type: 'bridge-no-area' } }),
          {
            d: [
              { x: 0, y: 0, baseline: 0 },
              { x: 10, y: 10, baseline: 0 },
            ],
          },
          opts([noPlotAreaCoord]),
        ),
      ).toThrow(/path mark is not supported under the bridge-no-area coordinate system/);
    },
  );
});

describe('custom coordinate — 曲线轴与 tangentAt 消费', () => {
  it('自定义轴引导下弯曲轴', () => {
    const spec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      scales: [],
      coordinate: { type: 'bridge', archHeight: ARCH_HEIGHT },
      marks: [
        {
          type: 'point',
          encodings: { position: { x: { field: 'x' }, y: { field: 'y' } } },
          properties: { autoPadding: false },
        },
      ],
      guides: [
        { type: 'axis', dimension: 'x' },
        { type: 'axis', dimension: 'y' },
      ],
    });
    const root = expandOf(
      spec,
      {
        d: [
          { x: 0, y: 0 },
          { x: 10, y: 10 },
        ],
      },
      opts([bridgeCoordinate]),
    );

    expect(root.children.length).toBeGreaterThanOrEqual(3);

    const axisLayer = root.children[root.children.length - 2] as IRScope;
    const hasPolyline = axisLayer.children.some(child => {
      const path = child as { type?: string; children?: Array<unknown> };
      return path.type === 'path' && (path.children?.length ?? 0) >= 4;
    });

    expect(hasPolyline).toBe(true);
  });

  it('弯曲轴消费解析切向 tangentAt', () => {
    const rows = Array.from({ length: 13 }, (_unused, i) => ({ v: i }));
    const root = expandOf(sineAxisSpec('sineFramed'), { d: rows }, opts([sineFramedTangentX]));
    const axisLayer = axisLayersOf(root)[0];
    const segments = tickSegmentsOf(axisLayer);

    expect(segments.length).toBeGreaterThan(0);

    for (const [dx] of segments) expect(Math.abs(dx)).toBeLessThan(1e-6);
  });

  it('缺失 tangentAt 时退回到数值采样', () => {
    const rows = Array.from({ length: 13 }, (_unused, i) => ({ v: i }));
    const root = expandOf(sineAxisSpec('sineNumeric'), { d: rows }, opts([sineNumeric]));
    const axisLayer = axisLayersOf(root)[0];

    expect(polylineStepsOf(axisLayer)).toBeGreaterThanOrEqual(4);
    expect(tickSegmentsOf(axisLayer).some(([dx]) => Math.abs(dx) > 1e-6)).toBe(true);
  });

  it('简并零切向防护不产生 NaN', () => {
    const rows = Array.from({ length: 5 }, (_unused, i) => ({ v: i }));
    const root = expandOf(sineAxisSpec('degenerate'), { d: rows }, opts([degenerateFramed]));
    const labels = labelNodesOf(axisLayersOf(root)[0]);

    expect(labels.length).toBeGreaterThan(0);

    for (const node of labels) {
      const position = node.position as [number, number];

      expect(Number.isFinite(position[0])).toBe(true);
      expect(Number.isFinite(position[1])).toBe(true);
    }
  });

  it('即使自定义角色为 2d，曲轴法线也使用轴切线', () => {
    const spec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      scales: [],
      coordinate: { type: 'bridge', archHeight: ARCH_HEIGHT },
      marks: [
        {
          type: 'point',
          encodings: { position: { x: { field: 'x' }, y: { field: 'y' } } },
          properties: { autoPadding: false },
        },
      ],
      guides: [{ type: 'axis', dimension: 'x' }],
    });
    const rows: Array<Record<string, number>> = [];

    for (const x of [0, 5, 10]) for (const y of [0, 10]) rows.push({ x, y });
    const root = expandOf(spec, { d: rows }, opts([bridgeCoordinate]));
    const axisLayer = axisLayersOf(root)[0];

    expect(polylineStepsOf(axisLayer)).toBeGreaterThanOrEqual(4);

    const labels = labelNodesOf(axisLayer);

    expect(labels.length).toBeGreaterThan(0);

    for (const node of labels) {
      const position = node.position as [number, number];

      expect(Number.isFinite(position[0])).toBe(true);
      expect(Number.isFinite(position[1])).toBe(true);
    }
  });

  it('TC-08 & TC-09: 自定义坐标系通过 plotAreaGeometry 与 lowerGrid 接入绘图区背景与网格下沉', () => {
    const customGridAndArea = defineCoordinate({
      type: 'diamond',
      schema: object({ type: literal('diamond') }),
      roles: ['x', 'y'],
      layout: (_operation, context) => ({
        plotArea: { x: 0, y: 0, width: context.size.width, height: context.size.height },
        ranges: { x: [0, context.size.width], y: [context.size.height, 0] },
      }),
      createFrame: (_operation, layout, context) => {
        const xScale = context.scales.x!;
        const yScale = context.scales.y!;
        return createCoordinateFrame(
          'diamond',
          { x: { scale: xScale }, y: { scale: yScale } },
          {
            mapRoles: values => [xScale.coordinate(values[0]), yScale.coordinate(values[1])],
            projectPoint: ([px, py]) => [px, py],
            plotAreaGeometry: {
              position: [layout.plotArea.width / 2, layout.plotArea.height / 2],
              shape: 'diamond',
              minimumSize: { width: layout.plotArea.width, height: layout.plotArea.height },
            },
          },
        );
      },
      guides: {
        projectGridLine: (_operation, _frame, layout, { role, coordinate }) =>
          role === 'x' && Number.isFinite(coordinate)
            ? [
                { kind: 'move', to: [coordinate, 0] },
                { kind: 'line', to: [coordinate, layout.plotArea.height] },
              ]
            : null,
      },
    });

    const spec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      id: 'dplot',
      data: { reference: 'd' },
      scales: [],
      view: {
        defaultView: 'main',
        arrangements: [
          {
            kind: 'facet',
            id: 'f',
            view: 'main',
            coordinate: { type: 'diamond' },
            column: { field: 'g' },
          },
        ],
      },
      marks: [{ type: 'point', encodings: { position: { x: { field: 'x' }, y: { field: 'y' } } } }],
      guides: [{ type: 'axis', dimension: 'x', grid: true }],
      defaultPlot: { plotArea: { fill: '#f8fafc', border: { stroke: '#cbd5e1' } } },
    });
    const root = expandOf(
      spec,
      {
        d: [
          { g: 'A', x: 0, y: 0 },
          { g: 'B', x: 10, y: 10 },
        ],
      },
      { ...opts([customGridAndArea]), provenance: true },
    );

    const collectAllNodes = (scope: IRScope): Array<IRNode> =>
      scope.children.flatMap(child =>
        'namespace' in child
          ? []
          : child.type === 'node'
            ? [child]
            : child.type === 'scope'
              ? collectAllNodes(child)
              : [],
      );
    const collectAllScopes = (scope: IRScope): Array<IRScope> =>
      scope.children.flatMap(child =>
        'namespace' in child ? [] : child.type === 'scope' ? [child, ...collectAllScopes(child)] : [],
      );

    const plotAreaNodes = collectAllNodes(root).filter(node => node.shape === 'diamond');
    expect(plotAreaNodes.length).toBeGreaterThanOrEqual(2);
    const customGridScopes = collectAllScopes(root).filter(
      scope => scope.meta?.layer === 'grid' && scope.meta.dimension === 'x',
    );
    expect(customGridScopes.length).toBeGreaterThanOrEqual(2);
  });

  it('外层轴溢出收敛只迭代 layout/createFrame 与 guides.layoutAxes，收敛后仅投影发射一次 guides.projectGridLine', () => {
    const events: Array<string> = [];
    const seenReserves: Array<number> = [];
    let gridLogged = false;

    const convergentCoord = defineCoordinate({
      type: 'convergent',
      schema: object({ type: literal('convergent') }),
      roles: ['x', 'y'],
      maxAxisReservePasses: 3,
      refineAxisReserve: (_op, context) => {
        const needMore = context.plotArea.height === context.height;
        events.push(`refine:${needMore ? 0 : 1}`);
        return needMore ? { top: 0, right: 0, bottom: 20, left: 0 } : null;
      },
      layout: (_op, context) => {
        const bottomReserve = context.reserve.bottom;
        seenReserves.push(bottomReserve);
        events.push(`layout:${bottomReserve}`);
        const plotArea = {
          x: 0,
          y: 0,
          width: context.size.width,
          height: context.size.height - bottomReserve,
        };
        return {
          plotArea,
          ranges: { x: [0, plotArea.width], y: [plotArea.height, 0] },
          bottomReserve,
        };
      },
      createFrame: (_op, _layout, context) => {
        const xScale = context.scales.x!;
        const yScale = context.scales.y!;
        return createCoordinateFrame(
          'convergent',
          { x: { scale: xScale }, y: { scale: yScale } },
          {
            mapRoles: values => [xScale.coordinate(values[0]), yScale.coordinate(values[1])],
            projectPoint: ([px, py]) => [px, py],
          },
        );
      },
      guides: {
        layoutAxes: (_op, _frame, layout, axisCtx) => {
          events.push(`layoutAxes:${layout.bottomReserve}`);
          return axisCtx.axes.map(() => ({
            baseline: {
              commands: [
                { kind: 'move', to: [0, layout.plotArea.height] },
                { kind: 'line', to: [layout.plotArea.width, layout.plotArea.height] },
              ],
            },
            tickLabels: [],
          }));
        },
        projectGridLine: (_op, _frame, layout, { role, coordinate }) => {
          if (!gridLogged) {
            gridLogged = true;
            events.push(`projectGridLine:${layout.bottomReserve}`);
          }
          return role === 'x'
            ? [
                { kind: 'move', to: [coordinate, 0] },
                { kind: 'line', to: [coordinate, layout.plotArea.height] },
              ]
            : null;
        },
      },
    });

    const spec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      scales: [],
      coordinate: { type: 'convergent' },
      marks: [{ type: 'point', encodings: { position: { x: { field: 'x' }, y: { field: 'y' } } } }],
      guides: [{ type: 'axis', dimension: 'x', ticks: { values: [0, 10] }, grid: true }],
    });
    const root = expandOf(
      spec,
      {
        d: [
          { x: 0, y: 0 },
          { x: 10, y: 10 },
        ],
      },
      { ...opts([convergentCoord]), provenance: true },
    );

    expect(seenReserves).toEqual([0, 20]);
    expect(events).toEqual([
      'layout:0',
      'layoutAxes:0',
      'refine:0',
      'layout:20',
      'layoutAxes:20',
      'refine:1',
      'projectGridLine:20',
    ]);
    const scopes = root.children.filter((child): child is IRScope => !('namespace' in child) && child.type === 'scope');
    const axisScope = scopes.find(scope => scope.meta?.layer === 'axis');
    const gridScope = scopes.find(scope => scope.meta?.layer === 'grid');
    expect(axisScope).toBeDefined();
    expect(gridScope).toBeDefined();
    // 收敛后最终高度为 240 - 20 = 220，轴与网格均按最终帧发射
    const axisPath = axisScope!.children[0] as { type: string; children: Array<{ to?: [number, number] }> };
    expect(axisPath.children[0]?.to?.[1]).toBe(220);
    const gridPath = gridScope!.children[0] as { type: string; children: Array<{ to?: [number, number] }> };
    expect(gridPath.children[1]?.to?.[1]).toBe(220);
  });

  it('maxAxisReservePasses 校验非法值并遵守默认（3 轮）与显式轮数上限，且保留空轴 null 槽位对齐', () => {
    const makeDef = (type: string, maxAxisReservePasses?: number) => {
      const observedSlots: Array<Array<boolean>> = [];
      let resolveCount = 0;
      const def = defineCoordinate({
        type,
        schema: object({ type: literal(type) }),
        roles: ['x', 'y'],
        ...(maxAxisReservePasses !== undefined ? { maxAxisReservePasses } : {}),
        refineAxisReserve: (_op, context) => {
          observedSlots.push(context.axisLayouts.map(layout => layout !== null));
          return { top: 0, right: 0, bottom: 5, left: 0 };
        },
        layout: (_op, context) => {
          resolveCount += 1;
          return {
            plotArea: { x: 0, y: 0, width: context.size.width, height: context.size.height },
            ranges: { x: [0, context.size.width], y: [context.size.height, 0] },
          };
        },
        createFrame: (_op, _layout, context) => {
          const xScale = context.scales.x!;
          const yScale = context.scales.y!;
          return createCoordinateFrame(
            type,
            { x: { scale: xScale }, y: { scale: yScale } },
            {
              mapRoles: values => [xScale.coordinate(values[0]), yScale.coordinate(values[1])],
              projectPoint: ([px, py]) => [px, py],
            },
          );
        },
        guides: {
          layoutAxes: (_op, _frame, layout, axisCtx) =>
            axisCtx.axes.map((_axis, index) =>
              index === 0
                ? null
                : {
                    baseline: {
                      commands: [
                        { kind: 'move', to: [0, 0] },
                        { kind: 'line', to: [0, layout.plotArea.height] },
                      ],
                    },
                    tickLabels: [],
                  },
            ),
        },
      });
      return { def, getResolveCount: () => resolveCount, observedSlots };
    };

    const runWith = (type: string, maxPasses?: number) => {
      const built = makeDef(type, maxPasses);
      const spec = PlotSchema.parse({
        namespace: 'plot',
        type: 'plot',
        data: { reference: 'd' },
        scales: [],
        coordinate: { type },
        marks: [{ type: 'point', encodings: { position: { x: { field: 'x' }, y: { field: 'y' } } } }],
        guides: [
          { type: 'axis', dimension: 'x' },
          { type: 'axis', dimension: 'y' },
        ],
      });
      expandOf(
        spec,
        {
          d: [
            { x: 0, y: 0 },
            { x: 10, y: 10 },
          ],
        },
        opts([built.def]),
      );
      return built;
    };

    for (const invalid of [Number.NaN, Number.POSITIVE_INFINITY, 0, -1, 1.5]) {
      expect(() => runWith('bad-passes', invalid)).toThrow(/bad-passes.*maxAxisReservePasses/);
    }

    const defaultCapped = runWith('default-cap');
    expect(defaultCapped.getResolveCount()).toBe(3);
    expect(defaultCapped.observedSlots).toEqual([
      [false, true],
      [false, true],
    ]);

    const explicitCapped = runWith('explicit-cap', 2);
    expect(explicitCapped.getResolveCount()).toBe(2);
    expect(explicitCapped.observedSlots).toEqual([[false, true]]);
  });

  it('跨视图显式开启网格投放到无 lowerGrid 的自定义视图时报错，且校验目标坐标系角色', () => {
    const noGridCoord = defineCoordinate({
      type: 'no-grid-target',
      schema: object({ type: literal('no-grid-target') }),
      roles: ['x', 'y'],
      layout: (_op, context) => ({
        plotArea: { x: 0, y: 0, width: context.size.width, height: context.size.height },
        ranges: { x: [0, context.size.width], y: [context.size.height, 0] },
      }),
      createFrame: (_op, _layout, context) => {
        const xScale = context.scales.x!;
        const yScale = context.scales.y!;
        return createCoordinateFrame(
          'no-grid-target',
          { x: { scale: xScale }, y: { scale: yScale } },
          {
            mapRoles: values => [xScale.coordinate(values[0]), yScale.coordinate(values[1])],
            projectPoint: ([px, py]) => [px, py],
            projectSegment: null,
          },
        );
      },
    });

    const crossViewRejectSpec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      scales: [],
      view: {
        defaultView: 'viewA',
        views: [
          { id: 'viewA', coordinate: { type: 'cartesian2D' } },
          {
            id: 'viewB',
            coordinate: { type: 'no-grid-target' },
            placement: { kind: 'overlay', target: 'viewA' },
          },
        ],
      },
      marks: [
        { type: 'point', coordinateView: 'viewA', encodings: { position: { x: { field: 'x' }, y: { field: 'y' } } } },
        { type: 'point', coordinateView: 'viewB', encodings: { position: { x: { field: 'x' }, y: { field: 'y' } } } },
      ],
      guides: [
        {
          type: 'axis',
          coordinateView: 'viewA',
          dimension: 'x',
          grid: { applyTo: 'selected', select: { view: 'viewB' } },
        },
      ],
    });

    expect(() =>
      expandOf(
        crossViewRejectSpec,
        {
          d: [
            { x: 0, y: 0 },
            { x: 10, y: 10 },
          ],
        },
        opts([noGridCoord]),
      ),
    ).toThrow(/does not render grid lines/);

    const crossRoleSpec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      scales: [],
      view: {
        defaultView: 'main2d',
        views: [
          { id: 'main2d', coordinate: { type: 'cartesian2D' } },
          {
            id: 'line1d',
            coordinate: { type: 'cartesian1D' },
            placement: { kind: 'overlay', target: 'main2d' },
          },
        ],
      },
      marks: [
        { type: 'point', coordinateView: 'main2d', encodings: { position: { x: { field: 'x' }, y: { field: 'y' } } } },
        { type: 'point', coordinateView: 'line1d', encodings: { position: { x: { field: 'x' } } } },
      ],
      guides: [
        {
          type: 'axis',
          coordinateView: 'main2d',
          dimension: 'y',
          grid: { applyTo: 'selected', select: { view: 'line1d' } },
        },
      ],
    });

    expect(() =>
      expandOf(crossRoleSpec, {
        d: [
          { x: 0, y: 0 },
          { x: 10, y: 10 },
        ],
      }),
    ).toThrow(/cartesian1D coordinate system does not support axis dimension "y"/);
  });

  it('分面底行面板复用已参与布局的 y 轴槽位，仅补下沉未参与留白的共享 x 轴', () => {
    const calls: Array<Array<string>> = [];
    const trackedCoord = defineCoordinate({
      type: 'tracked-facet',
      schema: object({ type: literal('tracked-facet') }),
      roles: ['x', 'y'],
      layout: (_op, context) => ({
        plotArea: { x: 0, y: 0, width: context.size.width, height: context.size.height },
        ranges: { x: [0, context.size.width], y: [context.size.height, 0] },
      }),
      createFrame: (_op, _layout, context) => {
        const xScale = context.scales.x!;
        const yScale = context.scales.y!;
        return createCoordinateFrame(
          'tracked-facet',
          { x: { scale: xScale }, y: { scale: yScale } },
          {
            mapRoles: values => [xScale.coordinate(values[0]), yScale.coordinate(values[1])],
            projectPoint: ([px, py]) => [px, py],
          },
        );
      },
      guides: {
        layoutAxes: (_op, _frame, _layout, axisCtx) => {
          calls.push(axisCtx.axes.map(axis => axis.guide.dimension));
          return axisCtx.axes.map(axis =>
            axis.guide.id === 'empty-y'
              ? null
              : {
                  baseline: {
                    commands: [
                      { kind: 'move', to: [0, 0] },
                      { kind: 'line', to: [10, 10] },
                    ],
                  },
                  tickLabels: [],
                },
          );
        },
      },
    });

    const spec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      id: 'facetPlot',
      data: { reference: 'd' },
      scales: [],
      view: {
        defaultView: 'main',
        arrangements: [
          {
            kind: 'facet',
            id: 'f',
            view: 'main',
            coordinate: { type: 'tracked-facet' },
            column: { field: 'g' },
          },
        ],
      },
      marks: [{ type: 'point', encodings: { position: { x: { field: 'x' }, y: { field: 'y' } } } }],
      guides: [
        { type: 'axis', id: 'empty-y', dimension: 'y', placement: { kind: 'side', side: 'right' } },
        { type: 'axis', id: 'kept-y', dimension: 'y', placement: { kind: 'side', side: 'left' } },
        { type: 'axis', id: 'shared-x', dimension: 'x' },
      ],
    });

    const root = expandOf(
      spec,
      {
        d: [
          { g: 'A', x: 0, y: 0 },
          { g: 'B', x: 10, y: 10 },
        ],
      },
      { ...opts([trackedCoord]), provenance: true },
    );

    // 左面板：布局阶段计算 ['y' (null 槽位), 'y' (非空复用)]，展示阶段仅增量补算 ['x']（不再重算已知 null 或非空槽位）；右面板：仅补算 ['x']
    expect(calls).toEqual([['y', 'y'], ['x'], ['x']]);
    const innerScope = root.children[0] as IRScope;
    const leftPanel = innerScope.children[0] as IRScope;
    const leftAxisIds = leftPanel.children
      .filter(
        (child): child is IRScope => !('namespace' in child) && child.type === 'scope' && child.meta?.layer === 'axis',
      )
      .map(scope => scope.id);
    // null 槽位被过滤，复用轴与增量补算轴保持声明顺序与面板本地身份
    expect(leftAxisIds).toEqual(['facetPlot.view.f_panel___A.kept-y', 'facetPlot.view.f_panel___A.shared-x']);
  });

  it('guides.layoutAxes 长度不匹配（根与分面）、缺失 roleScales[role]、重复路由网格与退化曲线均符合契约', () => {
    // 1. layoutAxes 返回长度与 guides 不匹配 fail-loud（根视图 & 分面增量补算）
    const mismatchCoord = defineCoordinate({
      type: 'mismatch-axes',
      schema: object({ type: literal('mismatch-axes') }),
      roles: ['x', 'y'],
      layout: (_op, context) => ({
        plotArea: { x: 0, y: 0, width: context.size.width, height: context.size.height },
        ranges: { x: [0, context.size.width], y: [context.size.height, 0] },
      }),
      createFrame: (_op, _layout, context) => {
        const xScale = context.scales.x!;
        const yScale = context.scales.y!;
        return createCoordinateFrame(
          'mismatch-axes',
          { x: { scale: xScale }, y: { scale: yScale } },
          {
            mapRoles: values => [xScale.coordinate(values[0]), yScale.coordinate(values[1])],
            projectPoint: ([px, py]) => [px, py],
          },
        );
      },
      guides: {
        layoutAxes: () => [],
      },
    });
    expect(() =>
      expandOf(
        PlotSchema.parse({
          namespace: 'plot',
          type: 'plot',
          data: { reference: 'd' },
          scales: [],
          coordinate: { type: 'mismatch-axes' },
          marks: [{ type: 'point', encodings: { position: { x: { field: 'x' }, y: { field: 'y' } } } }],
          guides: [{ type: 'axis', dimension: 'x' }],
        }),
        { d: [{ x: 0, y: 0 }] },
        opts([mismatchCoord]),
      ),
    ).toThrow(/returned 0 layout\(s\) for 1 guide\(s\)/);

    // 1b. 分面增量补算阶段 layoutAxes 返回长度不匹配同样 fail-loud
    const facetMismatchCoord = defineCoordinate({
      type: 'facet-mismatch-axes',
      schema: object({ type: literal('facet-mismatch-axes') }),
      roles: ['x', 'y'],
      layout: (_op, context) => ({
        plotArea: { x: 0, y: 0, width: context.size.width, height: context.size.height },
        ranges: { x: [0, context.size.width], y: [context.size.height, 0] },
      }),
      createFrame: (_op, _layout, context) => {
        const xScale = context.scales.x!;
        const yScale = context.scales.y!;
        return createCoordinateFrame(
          'facet-mismatch-axes',
          { x: { scale: xScale }, y: { scale: yScale } },
          {
            mapRoles: values => [xScale.coordinate(values[0]), yScale.coordinate(values[1])],
            projectPoint: ([px, py]) => [px, py],
          },
        );
      },
      guides: {
        layoutAxes: (_op, _frame, _layout, axisCtx) =>
          axisCtx.axes.some(axis => axis.guide.dimension === 'x') ? [] : axisCtx.axes.map(() => null),
      },
    });
    expect(() =>
      expandOf(
        PlotSchema.parse({
          namespace: 'plot',
          type: 'plot',
          data: { reference: 'd' },
          scales: [],
          view: {
            defaultView: 'main',
            arrangements: [
              {
                kind: 'facet',
                id: 'f',
                view: 'main',
                coordinate: { type: 'facet-mismatch-axes' },
                column: { field: 'g' },
              },
            ],
          },
          marks: [{ type: 'point', encodings: { position: { x: { field: 'x' }, y: { field: 'y' } } } }],
          guides: [
            { type: 'axis', dimension: 'y' },
            { type: 'axis', dimension: 'x' },
          ],
        }),
        {
          d: [
            { g: 'A', x: 0, y: 0 },
            { g: 'B', x: 10, y: 10 },
          ],
        },
        opts([facetMismatchCoord]),
      ),
    ).toThrow(/returned 0 layout\(s\) for 1 guide\(s\)/);

    // 2. 缺失 frame.roleScales[role]：显式开启 grid 时 fail-loud，主题默认 grid 时跳过
    const noRoleScaleCoord = defineCoordinate({
      type: 'no-role-scale-grid',
      schema: object({ type: literal('no-role-scale-grid') }),
      roles: ['x', 'y'],
      layout: (_op, context) => ({
        plotArea: { x: 0, y: 0, width: context.size.width, height: context.size.height },
        ranges: { x: [0, context.size.width], y: [context.size.height, 0] },
      }),
      createFrame: (_op, _layout, context) => {
        const xScale = context.scales.x!;
        const yScale = context.scales.y!;
        return createCoordinateFrame(
          'no-role-scale-grid',
          { x: {}, y: { scale: yScale } },
          {
            mapRoles: values => [xScale.coordinate(values[0]), yScale.coordinate(values[1])],
            projectPoint: ([px, py]) => [px, py],
          },
        );
      },
      guides: {
        projectGridLine: (_op, _frame, layout, { coordinate }) => [
          { kind: 'move', to: [coordinate, 0] },
          { kind: 'line', to: [coordinate, layout.plotArea.height] },
        ],
      },
    });
    expect(() =>
      expandOf(
        PlotSchema.parse({
          namespace: 'plot',
          type: 'plot',
          data: { reference: 'd' },
          scales: [],
          coordinate: { type: 'no-role-scale-grid' },
          marks: [{ type: 'point', encodings: { position: { x: { field: 'x' }, y: { field: 'y' } } } }],
          guides: [{ type: 'axis', dimension: 'x', grid: true }],
        }),
        { d: [{ x: 0, y: 0 }] },
        opts([noRoleScaleCoord]),
      ),
    ).toThrow(/without frame\.roles\.x\.scale/);

    expect(() =>
      expandOf(
        PlotSchema.parse({
          namespace: 'plot',
          type: 'plot',
          data: { reference: 'd' },
          scales: [],
          coordinate: { type: 'no-role-scale-grid' },
          marks: [{ type: 'point', encodings: { position: { x: { field: 'x' }, y: { field: 'y' } } } }],
          guides: [{ type: 'axis', dimension: 'x' }],
          defaultPlot: { axis: { grid: {} } },
        }),
        { d: [{ x: 0, y: 0 }] },
        opts([noRoleScaleCoord]),
      ),
    ).not.toThrow();

    // 3. 退化网格曲线跳过，合法曲线仍正常发射；多视图路由到同帧的重复网格放置键按 axisRoleName fail-loud
    let gridCallIndex = 0;
    const customGridCoord = defineCoordinate({
      type: 'degenerate-and-routed-grid',
      schema: object({ type: literal('degenerate-and-routed-grid') }),
      roles: ['x', 'y'],
      layout: (_op, context) => {
        gridCallIndex = 0;
        return {
          plotArea: { x: 0, y: 0, width: context.size.width, height: context.size.height },
          ranges: { x: [0, context.size.width], y: [context.size.height, 0] },
        };
      },
      createFrame: (_op, _layout, context) => {
        const xScale = context.scales.x!;
        const yScale = context.scales.y!;
        return createCoordinateFrame(
          'degenerate-and-routed-grid',
          { x: { scale: xScale }, y: { scale: yScale } },
          {
            mapRoles: values => [xScale.coordinate(values[0]), yScale.coordinate(values[1])],
            projectPoint: ([px, py]) => [px, py],
          },
        );
      },
      guides: {
        axisRoleName: role => (role === 'x' ? 'theta' : 'rho'),
        projectGridLine: (_op, _frame, layout, { coordinate }) => {
          const mode = gridCallIndex++;
          if (mode === 0) return [{ kind: 'move', to: [coordinate, 0] }];
          if (mode === 1)
            return [
              { kind: 'move', to: [Number.NaN, 0] },
              { kind: 'line', to: [coordinate, layout.plotArea.height] },
            ];
          if (mode === 2) return [{ kind: 'arc', center: [100, 100], radius: 0, startAngle: 0, endAngle: 360 }];
          if (mode === 3) return [{ kind: 'arc', center: [100, 100], radius: 40, startAngle: 0, endAngle: Number.NaN }];
          return [
            { kind: 'move', to: [coordinate, 0] },
            { kind: 'line', to: [coordinate, layout.plotArea.height] },
          ];
        },
      },
    });
    const degenerateRoot = expandOf(
      PlotSchema.parse({
        namespace: 'plot',
        type: 'plot',
        data: { reference: 'd' },
        scales: [
          { type: 'linear', name: 'xs', domain: [0, 4], domainPadding: 0 },
          { type: 'linear', name: 'ys', domain: [0, 10], domainPadding: 0 },
        ],
        coordinate: { type: 'degenerate-and-routed-grid' },
        marks: [
          {
            type: 'point',
            properties: { autoPadding: false },
            encodings: { position: { x: { field: 'x' }, y: { field: 'y' } } },
          },
        ],
        guides: [{ type: 'axis', dimension: 'x', ticks: { values: [0, 1, 2, 3, 4] }, grid: true }],
      }),
      {
        d: [
          { x: 0, y: 0 },
          { x: 4, y: 10 },
        ],
      },
      { ...opts([customGridCoord]), provenance: true },
    );
    const degenerateGridScope = degenerateRoot.children.find(
      (child): child is IRScope => !('namespace' in child) && child.type === 'scope' && child.meta?.layer === 'grid',
    );
    expect(degenerateGridScope).toBeDefined();
    // 前 4 条退化曲线（单点折线 / 含 NaN 顶点折线 / 零半径圆 / 非有限圆弧角）被跳过，仅第 5 条合法线段发射为 1 条 path (2 steps)
    expect(degenerateGridScope!.children).toHaveLength(1);
    expect((degenerateGridScope!.children[0] as { children: Array<unknown> }).children).toHaveLength(2);

    // 跨视图路由到同一目标帧的重复网格放置键应按 axisRoleName ('theta:auto') 报重
    expect(() =>
      expandOf(
        PlotSchema.parse({
          namespace: 'plot',
          type: 'plot',
          data: { reference: 'd' },
          scales: [{ type: 'linear', name: 'xs', domain: [0, 10], domainPadding: 0 }],
          view: {
            defaultView: 'main',
            views: [
              { id: 'main', coordinate: { type: 'degenerate-and-routed-grid' } },
              {
                id: 'aux',
                coordinate: { type: 'degenerate-and-routed-grid' },
                placement: { kind: 'overlay', target: 'main' },
              },
            ],
          },
          marks: [
            {
              type: 'point',
              coordinateView: 'main',
              encodings: { position: { x: { field: 'x' }, y: { field: 'y' } } },
            },
            { type: 'point', coordinateView: 'aux', encodings: { position: { x: { field: 'x' }, y: { field: 'y' } } } },
          ],
          guides: [
            { type: 'axis', coordinateView: 'main', dimension: 'x', grid: { applyTo: 'local' } },
            {
              type: 'axis',
              coordinateView: 'aux',
              dimension: 'x',
              grid: { applyTo: 'selected', select: { view: 'main' } },
            },
          ],
        }),
        {
          d: [
            { x: 0, y: 0 },
            { x: 10, y: 10 },
          ],
        },
        opts([customGridCoord]),
      ),
    ).toThrow(/duplicate axis.*theta:auto/i);
  });

  it('反转 scaffold track + containment + includeDomain 下轴跨度、刻度坐标、网格跨度与域端点语义独立且准确', () => {
    const spec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      width: 400,
      height: 300,
      data: { reference: 'd' },
      scales: [
        { type: 'linear', name: 'sx', domain: [0, 10], reverse: true, domainPadding: 0 },
        { type: 'linear', name: 'sy', domain: [0, 10], domainPadding: 0 },
      ],
      view: {
        defaultView: 'top',
        arrangements: [
          {
            kind: 'track',
            id: 'stack',
            coordinate: { type: 'cartesian2D', x: 'sx', y: 'sy' },
            sharedRoles: ['x'],
            policy: { axis: { x: 'local' } },
            tracks: [
              { id: 't1', view: 'top', band: { role: 'y', start: 0.5, end: 1 } },
              { id: 't2', view: 'bottom', band: { role: 'y', start: 0, end: 0.5 } },
            ],
          },
        ],
      },
      marks: [
        {
          type: 'point',
          coordinateView: 'top',
          properties: {
            autoPadding: false,
            size: 12,
            placement: { adjustments: [{ kind: 'jitter', role: 'x', span: 24, seed: 1 }] },
          },
          encodings: { position: { x: { field: 'x' }, y: { field: 'y' } } },
        },
        {
          type: 'point',
          coordinateView: 'bottom',
          properties: { autoPadding: false },
          encodings: { position: { x: { field: 'x' }, y: { field: 'y' } } },
        },
      ],
      guides: [
        {
          type: 'axis',
          coordinateView: 'top',
          dimension: 'x',
          ticks: { values: [5] },
          grid: { includeDomain: true },
        },
      ],
    });

    const lowered = lowerPlotCandidate(
      spec,
      {
        d: [
          { x: 0, y: 2 },
          { x: 0, y: 2 },
          { x: 10, y: 8 },
          { x: 10, y: 8 },
        ],
      },
      { layout: { width: 400, height: 300 }, textMeasurer: measureLabel, provenance: true },
    );

    const topFrame = frameByScopeOf(lowered.plan).get('top')!;
    const bottomFrame = frameByScopeOf(lowered.plan).get('bottom')!;
    const activeTopXRange = topFrame.roles.x.scale!.range();
    const unnarrowedXRange = bottomFrame.roles.x.scale!.range();
    // 1. containment 收窄了 top 的活跃 x 映射范围，且反转方向保持 [high, low]
    expect(activeTopXRange[0]).toBeGreaterThan(activeTopXRange[1]);
    expect(Math.abs(activeTopXRange[0] - activeTopXRange[1])).toBeLessThan(
      Math.abs(unnarrowedXRange[0] - unnarrowedXRange[1]),
    );

    const root = lowered.child as IRScope;
    const topGridScope = root.children.find(
      (child): child is IRScope =>
        !('namespace' in child) &&
        child.type === 'scope' &&
        child.meta?.layer === 'grid' &&
        child.meta.coordinateView === 'top',
    );
    expect(topGridScope).toBeDefined();
    const gridSteps = (topGridScope!.children[0] as { children: Array<{ to?: [number, number] }> }).children;
    const gridXs: Array<number> = [];
    const gridYSpans: Array<[number, number]> = [];
    for (let i = 0; i + 1 < gridSteps.length; i += 2) {
      gridXs.push(gridSteps[i].to![0]);
      gridYSpans.push([gridSteps[i].to![1], gridSteps[i + 1].to![1]]);
    }
    // 2. includeDomain 追加的端点严格对齐当前映射比例尺 activeTopXRange（含 5 的中点 + 收窄后的两端点）
    expect(gridXs).toHaveLength(3);
    expect(gridXs[0]).toBeCloseTo(topFrame.roles.x.scale!.coordinate(5), 5);
    expect(gridXs[1]).toBeCloseTo(activeTopXRange[0], 5);
    expect(gridXs[2]).toBeCloseTo(activeTopXRange[1], 5);
    // 3. 正交 y 网格跨度对齐 top track 的完整 y band 跨度
    const topYRange = topFrame.roles.y!.scale!.range();
    const expectedMinY = Math.min(topYRange[0], topYRange[1]);
    const expectedMaxY = Math.max(topYRange[0], topYRange[1]);
    for (const [y0, y1] of gridYSpans) {
      expect(Math.min(y0, y1)).toBeCloseTo(expectedMinY, 5);
      expect(Math.max(y0, y1)).toBeCloseTo(expectedMaxY, 5);
    }

    // 4. 独立断言发射出的 x 轴基线端点保持未收窄的共享跨度，而刻度锚点仍使用收窄后的活跃映射比例尺
    const topAxisScope = root.children.find(
      (child): child is IRScope =>
        !('namespace' in child) &&
        child.type === 'scope' &&
        child.meta?.layer === 'axis' &&
        child.meta.coordinateView === 'top',
    );
    expect(topAxisScope).toBeDefined();
    const axisPaths = topAxisScope!.children.filter(
      (child): child is IRPath => !('namespace' in child) && child.type === 'path',
    );
    const baselineSteps = axisPaths[0].children as Array<{ to?: [number, number] }>;
    expect(baselineSteps[0].to![0]).toBeCloseTo(unnarrowedXRange[0], 5);
    expect(baselineSteps[1].to![0]).toBeCloseTo(unnarrowedXRange[1], 5);
    const tickLineSteps = axisPaths[1].children as Array<{ to?: [number, number] }>;
    expect(tickLineSteps[0].to![0]).toBeCloseTo(topFrame.roles.x.scale!.coordinate(5), 5);
  });

  it('通用曲轴回退（省略 layoutAxes）在轨道与 containment 下按 roleRanges 采样轴基线并保留活跃刻度映射', () => {
    const genericTrackCoord = defineCoordinate({
      type: 'generic-track-coord',
      schema: strictObject({
        type: literal('generic-track-coord'),
        x: string().optional(),
        y: string().optional(),
      }),
      roles: ['x', 'y'],
      layout: (_operation, context) => ({
        plotArea: { x: 40, y: 20, width: context.size.width - 60, height: context.size.height - 40 },
        ranges: { x: [40, context.size.width - 20], y: [context.size.height - 20, 20] },
      }),
      createFrame: (_operation, _layout, context) => {
        const xScale = context.scales.x!;
        const yScale = context.scales.y!;

        const mapRoles = (values: ReadonlyArray<unknown>): ReadonlyArray<number> | null => {
          const x = xScale.coordinate(values[0]);
          const y = yScale.coordinate(values[1]);
          return Number.isFinite(x) && Number.isFinite(y) ? [x, y] : null;
        };
        const projectPoint = (values: ReadonlyArray<number>): [number, number] | null =>
          Number.isFinite(values[0]) && Number.isFinite(values[1]) ? [values[0], values[1]] : null;

        return createCoordinateFrame(
          'generic-track-coord',
          {
            x: {
              scale: xScale,
              cyclic: false,
              boundaryNormalAt: () => [1, 0],
              screenExtentToRoleUnits: (_mapped, screenExtent) => screenExtent,
            },
            y: {
              scale: yScale,
              cyclic: false,
              boundaryNormalAt: () => [0, -1],
              screenExtentToRoleUnits: (_mapped, screenExtent) => screenExtent,
            },
          },
          {
            mapRoles,
            projectPoint,
          },
        );
      },
      // 仅提供 projectGridLine、省略 layoutAxes 以触发通用曲轴回退
      guides: {
        projectGridLine: (_operation, _frame, layout, { role, coordinate, roleRanges, logicalRanges }) => {
          if (!Number.isFinite(coordinate)) return null;
          if (role === 'x') {
            const [y0, y1] = roleRanges?.y ?? logicalRanges.y ?? layout.ranges.y;
            return [
              { kind: 'move', to: [coordinate, y0] },
              { kind: 'line', to: [coordinate, y1] },
            ];
          }
          return null;
        },
      },
    });

    const spec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      width: 400,
      height: 260,
      data: { reference: 'd' },
      scales: [
        { type: 'linear', name: 'sx', domain: [0, 10], domainPadding: 0 },
        { type: 'linear', name: 'sy', domain: [0, 10], domainPadding: 0 },
      ],
      view: {
        defaultView: 'top',
        arrangements: [
          {
            kind: 'track',
            id: 'stack',
            coordinate: { type: 'generic-track-coord', x: 'sx', y: 'sy' },
            sharedRoles: ['x'],
            policy: { axis: { x: 'local' } },
            tracks: [
              { id: 't1', view: 'top', band: { role: 'y', start: 0.5, end: 1 } },
              { id: 't2', view: 'bottom', band: { role: 'y', start: 0, end: 0.5 } },
            ],
          },
        ],
      },
      marks: [
        {
          type: 'point',
          coordinateView: 'top',
          properties: {
            autoPadding: false,
            size: 12,
            placement: { adjustments: [{ kind: 'jitter', role: 'x', span: 30, seed: 1 }] },
          },
          encodings: { position: { x: { field: 'x' }, y: { field: 'y' } } },
        },
        {
          type: 'point',
          coordinateView: 'bottom',
          properties: { autoPadding: false },
          encodings: { position: { x: { field: 'x' }, y: { field: 'y' } } },
        },
      ],
      guides: [{ type: 'axis', coordinateView: 'top', dimension: 'x', ticks: { values: [0, 5, 10] }, grid: true }],
    });

    const lowered = lowerPlotCandidate(
      spec,
      {
        d: [
          { x: 0, y: 2 },
          { x: 0, y: 2 },
          { x: 10, y: 8 },
          { x: 10, y: 8 },
        ],
      },
      {
        ...opts([genericTrackCoord]),
        layout: { width: 400, height: 260 },
        textMeasurer: measureLabel,
        provenance: true,
      },
    );
    const topFrame = frameByScopeOf(lowered.plan).get('top')!;
    const bottomFrame = frameByScopeOf(lowered.plan).get('bottom')!;
    const activeTopX = topFrame.roles.x.scale!.range();
    const sharedX = bottomFrame.roles.x.scale!.range();
    expect(Math.abs(activeTopX[1] - activeTopX[0])).toBeLessThan(Math.abs(sharedX[1] - sharedX[0]));

    const root = lowered.child as IRScope;
    const topAxis = root.children.find(
      (child): child is IRScope =>
        !('namespace' in child) &&
        child.type === 'scope' &&
        child.meta?.layer === 'axis' &&
        child.meta.coordinateView === 'top',
    )!;
    const axisPaths = topAxis.children.filter(
      (child): child is IRPath => !('namespace' in child) && child.type === 'path',
    );
    const baselineSteps = axisPaths[0].children as Array<{ to?: [number, number] }>;
    // 通用曲轴基线使用未收窄的 sharedX roleRanges 覆盖，而首刻度点落在收窄后的活跃 scale.coordinate(0)
    expect(baselineSteps[0].to![0]).toBeCloseTo(sharedX[0], 5);
    expect(baselineSteps[baselineSteps.length - 1].to![0]).toBeCloseTo(sharedX[1], 5);
    const tickLineSteps = axisPaths[1].children as Array<{ to?: [number, number] }>;
    expect(tickLineSteps[0].to![0]).toBeCloseTo(topFrame.roles.x.scale!.coordinate(0), 5);
  });

  it('分面合并可见轴跨复用与增量批次按 axisRoleName 碰撞时 fail-loud，且同维对侧无 ID 轴的未派发显式网格不误伤主题默认网格', () => {
    // 1. 分面跨复用（y）与增量批次（x）经 axisRoleName 映射到同一规范名并均用 auto 时应报重复放置
    const collidingRoleCoord = defineCoordinate({
      type: 'colliding-facet-role',
      schema: strictObject({ type: literal('colliding-facet-role') }),
      roles: ['x', 'y'],
      layout: (_op, context) => ({
        plotArea: { x: 20, y: 20, width: context.size.width - 40, height: context.size.height - 40 },
        ranges: { x: [20, context.size.width - 20], y: [context.size.height - 20, 20] },
      }),
      createFrame: (_op, _layout, context) => {
        const xScale = context.scales.x!;
        const yScale = context.scales.y!;
        return createCoordinateFrame(
          'colliding-facet-role',
          { x: { scale: xScale }, y: { scale: yScale } },
          {
            mapRoles: values => [xScale.coordinate(values[0]), yScale.coordinate(values[1])],
            projectPoint: ([px, py]) => [px, py],
          },
        );
      },
      guides: {
        axisRoleName: () => 'shared',
        layoutAxes: (_op, _frame, _layout, axisContext) =>
          axisContext.axes.map(() => ({
            baseline: {
              commands: [
                { kind: 'move', to: [20, 20] },
                { kind: 'line', to: [100, 20] },
              ],
            },
            tickLabels: [],
          })),
      },
    });
    const facetCollideSpec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      scales: [],
      view: {
        defaultView: 'main',
        arrangements: [
          {
            kind: 'facet',
            id: 'f',
            view: 'main',
            coordinate: { type: 'colliding-facet-role' },
            column: { field: 'panel' },
          },
        ],
      },
      marks: [{ type: 'point', encodings: { position: { x: { field: 'x' }, y: { field: 'y' } } } }],
      guides: [
        { type: 'axis', dimension: 'x' },
        { type: 'axis', dimension: 'y' },
      ],
    });
    expect(() =>
      expandOf(
        facetCollideSpec,
        {
          d: [
            { panel: 'A', x: 1, y: 2 },
            { panel: 'B', x: 3, y: 4 },
          ],
        },
        opts([collidingRoleCoord]),
      ),
    ).toThrow(/duplicate axis.*shared:auto/i);

    // 2. 同维对侧无 ID 轴：底轴显式 grid: { applyTo: 'none' }，顶轴仅继承主题默认网格；目标帧缺 roleScales 或缺 projectGridLine 时均不应误报
    const missingScaleCoord = defineCoordinate({
      type: 'missing-scale-opposite-grid',
      schema: strictObject({ type: literal('missing-scale-opposite-grid') }),
      roles: ['x', 'y'],
      layout: (_op, context) => ({
        plotArea: { x: 0, y: 0, width: context.size.width, height: context.size.height },
        ranges: {},
      }),
      createFrame: () =>
        createCoordinateFrame(
          'missing-scale-opposite-grid',
          { x: {}, y: {} },
          {
            mapRoles: () => [10, 10],
            projectPoint: () => [10, 10],
          },
        ),
      guides: {
        layoutAxes: (_op, _frame, _layout, { axes }) => axes.map(() => null),
        projectGridLine: () => null,
      },
    });
    const missingProjectGridCoord = defineCoordinate({
      type: 'missing-grid-cap-opposite',
      schema: strictObject({ type: literal('missing-grid-cap-opposite') }),
      roles: ['x', 'y'],
      layout: (_op, context) => ({
        plotArea: { x: 0, y: 0, width: context.size.width, height: context.size.height },
        ranges: {},
      }),
      createFrame: () =>
        createCoordinateFrame(
          'missing-grid-cap-opposite',
          { x: {}, y: {} },
          {
            mapRoles: () => [10, 10],
            projectPoint: () => [10, 10],
            projectSegment: null,
          },
        ),
      guides: {
        layoutAxes: (_op, _frame, _layout, { axes }) => axes.map(() => null),
      },
    });
    for (const coordDef of [missingScaleCoord, missingProjectGridCoord]) {
      const oppositeSpec = PlotSchema.parse({
        namespace: 'plot',
        type: 'plot',
        data: { reference: 'd' },
        scales: [],
        defaultPlot: { axis: { grid: {} } },
        coordinate: { type: coordDef.type },
        marks: [{ type: 'point', encodings: { position: { x: { field: 'x' }, y: { field: 'y' } } } }],
        guides: [
          { type: 'axis', dimension: 'x', placement: { kind: 'edge', edge: 'bottom' }, grid: { applyTo: 'none' } },
          { type: 'axis', dimension: 'x', placement: { kind: 'edge', edge: 'top' } },
        ],
      });
      expect(() =>
        expandOf(
          oppositeSpec,
          {
            d: [
              { x: 0, y: 0 },
              { x: 1, y: 1 },
            ],
          },
          opts([coordDef]),
        ),
      ).not.toThrow();
    }

    // 3. 自定义 layoutAxes / projectGridLine 抛出原始 Error 时，统一包装为 RetikzPlotError 并保留原始 cause
    const rawAxisBoom = new Error('raw axis boom');
    const rawGridBoom = new Error('raw grid boom');
    const throwingAxisCoord = defineCoordinate({
      type: 'throwing-axis-hook',
      schema: strictObject({ type: literal('throwing-axis-hook') }),
      roles: ['x', 'y'],
      layout: (_op, context) => ({
        plotArea: { x: 0, y: 0, width: context.size.width, height: context.size.height },
        ranges: {},
      }),
      createFrame: () =>
        createCoordinateFrame(
          'throwing-axis-hook',
          { x: {}, y: {} },
          {
            mapRoles: () => [10, 10],
            projectPoint: () => [10, 10],
          },
        ),
      guides: {
        layoutAxes: () => {
          throw rawAxisBoom;
        },
      },
    });
    const throwingGridCoord = defineCoordinate({
      type: 'throwing-grid-hook',
      schema: strictObject({ type: literal('throwing-grid-hook') }),
      roles: ['x', 'y'],
      layout: (_op, context) => ({
        plotArea: { x: 0, y: 0, width: context.size.width, height: context.size.height },
        ranges: { x: [0, context.size.width] },
      }),
      createFrame: (_op, _layout, context) =>
        createCoordinateFrame(
          'throwing-grid-hook',
          { x: { scale: context.scales.x! }, y: {} },
          {
            mapRoles: () => [10, 10],
            projectPoint: () => [10, 10],
          },
        ),
      guides: {
        projectGridLine: () => {
          throw rawGridBoom;
        },
      },
    });
    let axisCaught: unknown;
    try {
      expandOf(
        PlotSchema.parse({
          namespace: 'plot',
          type: 'plot',
          data: { reference: 'd' },
          scales: [],
          coordinate: { type: 'throwing-axis-hook' },
          marks: [{ type: 'point', encodings: { position: { x: { field: 'x' }, y: { field: 'y' } } } }],
          guides: [{ type: 'axis', dimension: 'x' }],
        }),
        { d: [{ x: 0, y: 0 }] },
        opts([throwingAxisCoord]),
      );
    } catch (error) {
      axisCaught = error;
    }
    expect(axisCaught).toBeInstanceOf(Error);
    expect((axisCaught as Error).message).toMatch(/throwing-axis-hook.*guides\.layoutAxes failed/);
    expect((axisCaught as Error & { cause?: unknown }).cause).toBe(rawAxisBoom);

    let gridCaught: unknown;
    try {
      expandOf(
        PlotSchema.parse({
          namespace: 'plot',
          type: 'plot',
          data: { reference: 'd' },
          scales: [],
          coordinate: { type: 'throwing-grid-hook' },
          marks: [{ type: 'point', encodings: { position: { x: { field: 'x' }, y: { field: 'y' } } } }],
          guides: [{ type: 'axis', dimension: 'x', ticks: { values: [0] }, grid: true }],
        }),
        { d: [{ x: 0, y: 0 }] },
        opts([throwingGridCoord]),
      );
    } catch (error) {
      gridCaught = error;
    }
    expect(gridCaught).toBeInstanceOf(Error);
    expect((gridCaught as Error).message).toMatch(/throwing-grid-hook.*guides\.projectGridLine failed/);
    expect((gridCaught as Error & { cause?: unknown }).cause).toBe(rawGridBoom);
  });

  it('polar1D 分类角轴经 density 抽样时，网格辐条仍与完整角骨架轴边界对齐', () => {
    const categories = ['A', 'B', 'C', 'D', 'E', 'F'];
    const spec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      id: 'polar-1d-skeleton',
      data: { reference: 'd' },
      scales: [{ name: 'theta', type: 'point' }],
      coordinate: { type: 'polar1D', x: 'theta', radius: 0.8 },
      marks: [{ type: 'point', encodings: { position: { x: { field: 'k' } } } }],
      guides: [
        {
          type: 'axis',
          dimension: 'x',
          ticks: { density: { kind: 'sample', maxCount: 3 } },
          grid: { includeDomain: false, ticks: { values: ['B'] } },
        },
      ],
    });

    const root = expandOf(
      spec,
      { d: categories.map(k => ({ k })) },
      { layout: { width: 320, height: 320 }, provenance: true },
    );

    const collectAllScopes = (scope: IRScope): Array<IRScope> =>
      scope.children.flatMap(child =>
        'namespace' in child ? [] : child.type === 'scope' ? [child, ...collectAllScopes(child)] : [],
      );
    const scopes = collectAllScopes(root);
    const axisScope = scopes.find(scope => scope.meta?.layer === 'axis');
    const gridScope = scopes.find(scope => scope.meta?.layer === 'grid');
    expect(axisScope).toBeDefined();
    expect(gridScope).toBeDefined();

    const allPathSteps = (scope: IRScope) =>
      scope.children.flatMap(child => (!('namespace' in child) && child.type === 'path' ? (child.children ?? []) : []));

    // 提取轴边界闭环折线顶点（来自首条轴路径）
    const axisPath = axisScope!.children.find(child => !('namespace' in child) && child.type === 'path');
    const axisSteps =
      axisPath && !('namespace' in axisPath) && axisPath.type === 'path' ? (axisPath.children ?? []) : [];
    const axisVertices = axisSteps.flatMap(step => ('to' in step && Array.isArray(step.to) ? [step.to] : []));
    expect(axisVertices.length).toBeGreaterThanOrEqual(categories.length);

    const gridEndpoints = allPathSteps(gridScope!).flatMap(step =>
      step.kind === 'line' && Array.isArray(step.to) ? [step.to] : [],
    );
    expect(gridEndpoints).toHaveLength(1);

    // 未入选抽样刻度的 'B' 网格辐条必须落到 6 边形轴骨架的真实顶点上，而非退化 3 边形弦线中点
    const [gx, gy] = gridEndpoints[0];
    const matchesAxisVertex = axisVertices.some(([ax, ay]) => Math.hypot(gx - ax, gy - ay) < 1e-3);
    expect(matchesAxisVertex).toBe(true);
  });

  it('自定义旋转椭圆坐标系经 PathCommand 端到端贯穿轴、网格、Link 与 Path 并通过 Core Scene 编译', () => {
    const cx = WIDTH / 2;
    const cy = HEIGHT / 2;
    const rotDeg = 25;
    const cosR = Math.cos((rotDeg * Math.PI) / 180);
    const sinR = Math.sin((rotDeg * Math.PI) / 180);

    const projectEllipsePoint = (angleDeg: number, radius: number): [number, number] => {
      const rad = (angleDeg * Math.PI) / 180;
      const lx = radius * Math.cos(rad);
      const ly = radius * 0.6 * Math.sin(rad);
      return [cx + lx * cosR - ly * sinR, cy + lx * sinR + ly * cosR];
    };

    const ellipticCoord = defineCoordinate({
      type: 'elliptic',
      schema: strictObject({ type: literal('elliptic') }),
      roles: ['x', 'y'],
      layout: (_op, context) => ({
        plotArea: { x: 0, y: 0, width: context.size.width, height: context.size.height },
        ranges: { x: [0, 180], y: [20, 80] },
      }),
      createFrame: (_op, _layout, context) => {
        const xScale = context.scales.x!;
        const yScale = context.scales.y!;
        const mapRoles = ([a, r]: ReadonlyArray<unknown>): ReadonlyArray<number> | null => {
          const ma = xScale.coordinate(a);
          const mr = yScale.coordinate(r);
          return Number.isFinite(ma) && Number.isFinite(mr) ? [ma, mr] : null;
        };
        const projectPoint = ([angleDeg, radius]: ReadonlyArray<number>): [number, number] =>
          projectEllipsePoint(angleDeg, radius);
        return createCoordinateFrame(
          'elliptic',
          { x: { scale: xScale }, y: { scale: yScale } },
          {
            mapRoles,
            projectPoint,
            projectSegment: ({ from, to }) =>
              Math.abs(from[1] - to[1]) < 1e-6 && from[1] > 0
                ? [
                    {
                      kind: 'ellipseArc',
                      center: [cx, cy],
                      radiusX: from[1],
                      radiusY: from[1] * 0.6,
                      rotation: rotDeg,
                      startAngle: from[0],
                      endAngle: to[0],
                    },
                  ]
                : [
                    { kind: 'move', to: projectPoint(from) },
                    { kind: 'line', to: projectPoint(to) },
                  ],
          },
        );
      },
      guides: {
        projectGridLine: (_op, _frame, _layout, { role, coordinate }) =>
          role === 'y' && coordinate > 0
            ? [
                {
                  kind: 'ellipseArc',
                  center: [cx, cy],
                  radiusX: coordinate,
                  radiusY: coordinate * 0.6,
                  rotation: rotDeg,
                  startAngle: 0,
                  endAngle: 180,
                },
              ]
            : null,
      },
    });

    const spec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      id: 'elliptic-e2e',
      data: { reference: 'd' },
      scales: [
        { type: 'linear', name: 'x', domain: [0, 180], domainPadding: 0 },
        { type: 'linear', name: 'y', domain: [20, 80], domainPadding: 0 },
      ],
      coordinate: { type: 'elliptic' },
      marks: [
        {
          type: 'path',
          encodings: { position: { x: { field: 'x' }, y: { field: 'y' } } },
          properties: { closed: false },
        },
        {
          type: 'link',
          encodings: {
            from: { x: { value: 0 }, y: { value: 60 } },
            to: { x: { value: 180 }, y: { value: 60 } },
          },
        },
      ],
      guides: [
        { type: 'axis', dimension: 'x' },
        { type: 'axis', dimension: 'y', grid: true },
      ],
    });
    const root = expandOf(
      spec,
      {
        d: [
          { x: 0, y: 50 },
          { x: 90, y: 50 },
          { x: 180, y: 50 },
        ],
      },
      { ...opts([ellipticCoord]), provenance: true },
    );

    const collectAllPaths = (scope: IRScope): Array<IRPath> =>
      scope.children.flatMap(child =>
        'namespace' in child
          ? []
          : child.type === 'path'
            ? [child as IRPath]
            : child.type === 'scope'
              ? collectAllPaths(child)
              : [],
      );
    const allPaths = collectAllPaths(root);
    // 旋转 ellipseArc 统一被分解为解析 cubic 步骤
    expect(allPaths.filter(path => path.children.some(step => step.kind === 'cubic')).length).toBeGreaterThanOrEqual(4);

    const compiled = compileTestResult({ version: 1, type: 'scene', children: [root] });
    const countCompiledPaths = (primitives: typeof compiled.scene.primitives): number =>
      primitives.reduce(
        (total, primitive) =>
          total +
          (primitive.type === 'path' ? 1 : primitive.type === 'group' ? countCompiledPaths(primitive.children) : 0),
        0,
      );
    expect(countCompiledPaths(compiled.scene.primitives)).toBeGreaterThanOrEqual(4);
  });

  it('自定义 1D/3D 坐标系支持默认 Link/Ribbon 与 3D Path 基线闭合，显式网格按维度 fail-loud、主题网格静默跳过', () => {
    const coord3D = defineCoordinate({
      type: 'iso3d',
      schema: strictObject({ type: literal('iso3d') }),
      roles: ['x', 'y', 'z'],
      layout: (_op, context) => ({
        plotArea: { x: 0, y: 0, width: context.size.width, height: context.size.height },
        ranges: { x: [40, 240], y: [200, 60], z: [0, 120] },
      }),
      createFrame: (_op, _layout, context) => {
        const xScale = context.scales.x!;
        const yScale = context.scales.y!;
        const zScale = context.scales.z!;
        const mapRoles = ([x, y, z]: ReadonlyArray<unknown>): ReadonlyArray<number> | null => {
          const mx = xScale.coordinate(x);
          const my = yScale.coordinate(y);
          const mz = zScale.coordinate(z);
          return Number.isFinite(mx) && Number.isFinite(my) && Number.isFinite(mz) ? [mx, my, mz] : null;
        };
        const projectPoint = ([mx, my, mz]: ReadonlyArray<number>): [number, number] => [
          mx + 0.5 * mz + 12 * Math.sin(mz / 40),
          my - 0.35 * mz,
        ];
        return createCoordinateFrame(
          'iso3d',
          { x: { scale: xScale }, y: { scale: yScale }, z: { scale: zScale } },
          {
            mapRoles,
            projectPoint,
          },
        );
      },
    });

    const rows3D = [
      { x: 0, y: 4, z: 0 },
      { x: 5, y: 8, z: 5 },
      { x: 10, y: 6, z: 10 },
    ];
    // 1. 3D Path（含基线闭合保留第 3 角色 z）与 Link + Ribbon（无自定义 projectSegment）均自动走默认采样拟合，主题默认网格静默跳过
    const spec3D = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      scales: [
        { type: 'linear', name: 'x', domain: [0, 10], domainPadding: 0 },
        { type: 'linear', name: 'y', domain: [0, 10], domainPadding: 0 },
        { type: 'linear', name: 'z', domain: [0, 10], domainPadding: 0 },
      ],
      coordinate: { type: 'iso3d' },
      marks: [
        {
          type: 'path',
          encodings: { position: { x: { field: 'x' }, y: { field: 'y' }, z: { field: 'z' } } },
          properties: { closure: { kind: 'baseline', baseline: 0 }, fill: 'rgba(14, 165, 233, 0.2)' },
        },
        {
          type: 'link',
          encodings: {
            from: { x: { value: 0 }, y: { value: 2 }, z: { value: 0 } },
            to: { x: { value: 10 }, y: { value: 9 }, z: { value: 10 } },
          },
          properties: { kind: 'ribbon', ribbon: { width: { kind: 'fixed', value: 8 } } },
        },
      ],
      guides: [{ type: 'axis', dimension: 'x' }],
    });
    const root3D = expandOf(spec3D, { d: rows3D }, opts([coord3D]));
    const compiled3D = compileTestResult(
      { version: 1, type: 'scene', children: [root3D] },
      { paths: [ribbonPathDefinition] },
    );
    const count3DPaths = (primitives: typeof compiled3D.scene.primitives): number =>
      primitives.reduce(
        (total, primitive) =>
          total + (primitive.type === 'path' ? 1 : primitive.type === 'group' ? count3DPaths(primitive.children) : 0),
        0,
      );
    expect(count3DPaths(compiled3D.scene.primitives)).toBeGreaterThanOrEqual(2);

    // 2. 3D 坐标系作者显式启用 grid: true 时 fail-loud
    expect(() =>
      expandOf(
        PlotSchema.parse({ ...spec3D, guides: [{ type: 'axis', dimension: 'x', grid: true }] }),
        { d: rows3D },
        opts([coord3D]),
      ),
    ).toThrow(/does not render grid lines/);

    // 3. 1D 坐标系支持默认 Link，但显式 grid: true fail-loud
    const link1DSpec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      scales: [],
      coordinate: { type: 'sineNumeric' },
      marks: [
        {
          type: 'link',
          encodings: { from: { x: { value: 0 } }, to: { x: { value: 12 } } },
        },
      ],
    });
    const link1DRoot = expandOf(link1DSpec, { d: [{ v: 0 }, { v: 12 }] }, opts([sineNumeric]));
    const link1DPath = (link1DRoot.children[0] as IRScope).children[0] as IRPath;
    expect(link1DPath.children.some(step => step.kind === 'cubic')).toBe(true);
    expect(() =>
      expandOf(
        PlotSchema.parse({ ...sineAxisSpec('sineNumeric'), guides: [{ type: 'axis', dimension: 'x', grid: true }] }),
        { d: [{ v: 0 }, { v: 12 }] },
        opts([sineNumeric]),
      ),
    ).toThrow(/does not render grid lines/);
  });

  it('覆盖二维默认网格缺少正交跨度、projectSegment: null、Ribbon 拒多子路径/close、曲轴开放填充与2D step，及离散轴含 null 刻度标题回退', () => {
    // 1. 2D 自定义坐标缺少正交 roleScale 时：主题默认网格跳过，作者显式 grid: true 报错
    const missingOrthogonalCoord = defineCoordinate({
      type: 'only-x-scale',
      schema: strictObject({ type: literal('only-x-scale') }),
      roles: ['x', 'y'],
      layout: (_op, context) => ({
        plotArea: { x: 0, y: 0, width: context.size.width, height: context.size.height },
        ranges: { x: [0, context.size.width] },
      }),
      createFrame: (_op, _layout, context) => {
        const xScale = context.scales.x!;
        return createCoordinateFrame(
          'only-x-scale',
          { x: { scale: xScale }, y: {} },
          {
            mapRoles: ([x, y]) => [xScale.coordinate(x), Number(y) * 10],
            projectPoint: ([mx, my]) => [mx, my],
          },
        );
      },
    });
    const missingGridSpec = (explicitGrid: boolean) =>
      PlotSchema.parse({
        namespace: 'plot',
        type: 'plot',
        data: { reference: 'd' },
        scales: [{ type: 'linear', name: 'x', domain: [0, 10], domainPadding: 0 }],
        coordinate: { type: 'only-x-scale' },
        marks: [{ type: 'point', encodings: { position: { x: { field: 'x' }, y: { field: 'y' } } } }],
        guides: [{ type: 'axis', dimension: 'x', ...(explicitGrid ? { grid: true } : {}) }],
      });
    expect(() =>
      expandOf(
        missingGridSpec(false),
        {
          d: [
            { x: 0, y: 1 },
            { x: 10, y: 2 },
          ],
        },
        opts([missingOrthogonalCoord]),
      ),
    ).not.toThrow();
    // 注意：缺少正交跨度时 projectCoordinateGridLine 返回 null，单条网格线被安全跳过不抛异常；但显式 projectSegment: null 会 fail-loud
    const noSegCoord = defineCoordinate({
      type: 'no-seg',
      schema: strictObject({ type: literal('no-seg') }),
      roles: ['x', 'y'],
      layout: (_op, context) => ({
        plotArea: { x: 0, y: 0, width: context.size.width, height: context.size.height },
        ranges: { x: [0, context.size.width], y: [context.size.height, 0] },
      }),
      createFrame: (_op, _layout, context) => {
        const xScale = context.scales.x!;
        const yScale = context.scales.y!;
        return createCoordinateFrame(
          'no-seg',
          { x: { scale: xScale }, y: { scale: yScale } },
          {
            mapRoles: ([x, y]) => [xScale.coordinate(x), yScale.coordinate(y)],
            projectPoint: ([mx, my]) => [mx, my],
            projectSegment: null,
          },
        );
      },
    });
    const makeLinkSpec = (connection: 'coordinate' | 'straight') =>
      PlotSchema.parse({
        namespace: 'plot',
        type: 'plot',
        data: { reference: 'd' },
        scales: [],
        coordinate: { type: 'no-seg' },
        marks: [
          {
            type: 'link',
            encodings: {
              from: { x: { value: 0 }, y: { value: 0 } },
              to: { x: { value: 10 }, y: { value: 10 } },
            },
            properties: { connection },
          },
        ],
      });
    expect(() =>
      expandOf(
        makeLinkSpec('coordinate'),
        {
          d: [
            { x: 0, y: 0 },
            { x: 10, y: 10 },
          ],
        },
        opts([noSegCoord]),
      ),
    ).toThrow(/does not support coordinate connection/);
    expect(
      (
        (
          expandOf(
            makeLinkSpec('straight'),
            {
              d: [
                { x: 0, y: 0 },
                { x: 10, y: 10 },
              ],
            },
            opts([noSegCoord]),
          ).children[0] as IRScope
        ).children[0] as IRPath
      ).children,
    ).toHaveLength(2);

    // 2. Ribbon 拒绝自定义 projectSegment 返回多子路径或含 close 命令
    for (const [label, badCommands] of [
      [
        'multi-subpath',
        [
          { kind: 'move' as const, to: [0, 0] as [number, number] },
          { kind: 'line' as const, to: [50, 0] as [number, number] },
          { kind: 'move' as const, to: [60, 0] as [number, number] },
          { kind: 'line' as const, to: [100, 0] as [number, number] },
        ],
      ],
      [
        'closed-loop',
        [
          { kind: 'move' as const, to: [0, 0] as [number, number] },
          { kind: 'line' as const, to: [50, 50] as [number, number] },
          { kind: 'line' as const, to: [100, 0] as [number, number] },
          { kind: 'close' as const },
        ],
      ],
      [
        'full-circle-close',
        [
          { kind: 'move' as const, to: [150, 100] as [number, number] },
          { kind: 'arc' as const, center: [100, 100] as [number, number], radius: 50, startAngle: 0, endAngle: 360 },
          { kind: 'close' as const },
        ],
      ],
    ] as const) {
      const badRibbonCoord = defineCoordinate({
        type: `bad-ribbon-${label}`,
        schema: strictObject({ type: literal(`bad-ribbon-${label}`) }),
        roles: ['x', 'y'],
        layout: (_op, context) => ({
          plotArea: { x: 0, y: 0, width: context.size.width, height: context.size.height },
          ranges: { x: [0, context.size.width], y: [context.size.height, 0] },
        }),
        createFrame: (_op, _layout, context) => {
          const xScale = context.scales.x!;
          const yScale = context.scales.y!;
          return createCoordinateFrame(
            `bad-ribbon-${label}`,
            { x: { scale: xScale }, y: { scale: yScale } },
            {
              mapRoles: ([x, y]) => [xScale.coordinate(x), yScale.coordinate(y)],
              projectPoint: ([mx, my]) => [mx, my],
              projectSegment: () => badCommands,
            },
          );
        },
      });
      const ribbonSpec = PlotSchema.parse({
        namespace: 'plot',
        type: 'plot',
        data: { reference: 'd' },
        scales: [],
        coordinate: { type: `bad-ribbon-${label}` },
        marks: [
          {
            type: 'link',
            encodings: {
              from: { x: { value: 0 }, y: { value: 0 } },
              to: { x: { value: 10 }, y: { value: 10 } },
            },
            properties: { kind: 'ribbon', ribbon: { width: { kind: 'fixed', value: 6 } } },
          },
        ],
      });
      expect(() =>
        expandOf(
          ribbonSpec,
          {
            d: [
              { x: 0, y: 0 },
              { x: 10, y: 10 },
            ],
          },
          opts([badRibbonCoord]),
        ),
      ).toThrow(/single continuous open centerline/);
    }

    // 3. bridgeCoordinate 开放填充 PathMark 与 2D step/stepBefore/stepAfter 均沿拱形曲线投影
    const bridgeRows = [
      { x: 0, y: 2 },
      { x: 5, y: 8 },
      { x: 10, y: 4 },
    ];
    for (const curve of ['linear', 'step', 'stepBefore', 'stepAfter'] as const) {
      const stepSpec = PlotSchema.parse({
        namespace: 'plot',
        type: 'plot',
        data: { reference: 'd' },
        scales: [],
        coordinate: { type: 'bridge', archHeight: ARCH_HEIGHT },
        marks: [
          {
            type: 'path',
            encodings: { order: 'x', position: { x: { field: 'x' }, y: { field: 'y' } } },
            properties: { closed: false, curve, fill: 'rgba(59, 130, 246, 0.15)' },
          },
        ],
      });
      const path = firstLayer(stepSpec, { d: bridgeRows }, opts([bridgeCoordinate])).children[0] as IRPath;
      expect(path.children.some(step => step.kind === 'cubic')).toBe(true);
    }

    // 4. 离散轴禁闭线段投影且含不可投影 (null) 刻度时，保留非空离散基线且轴标题回退稳定定位
    const sparseDiscreteCoord = defineCoordinate({
      type: 'sparse-discrete',
      schema: strictObject({ type: literal('sparse-discrete') }),
      roles: ['x'],
      layout: (_op, context) => ({
        plotArea: { x: 0, y: 0, width: context.size.width, height: context.size.height },
        ranges: { x: [40, 440] },
      }),
      createFrame: (_op, _layout, context) => {
        const scale = context.scales.x!;
        return createCoordinateFrame(
          'sparse-discrete',
          { x: { scale } },
          {
            mapRoles: ([cat]) => (cat === 'SKIP' ? null : [scale.coordinate(cat)]),
            projectPoint: ([px]) => (Number.isFinite(px) ? [px, 120] : null),
            projectSegment: null,
          },
        );
      },
    });
    const sparseAxisSpec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      scales: [{ type: 'band', name: 'x', domain: ['A', 'SKIP', 'B', 'C'] }],
      coordinate: { type: 'sparse-discrete' },
      marks: [{ type: 'point', encodings: { position: { x: { field: 'cat' } } }, properties: { autoPadding: false } }],
      guides: [{ type: 'axis', dimension: 'x', title: 'Category' }],
    });
    const sparseRoot = expandOf(
      sparseAxisSpec,
      { d: [{ cat: 'A' }, { cat: 'SKIP' }, { cat: 'B' }, { cat: 'C' }] },
      { ...opts([sparseDiscreteCoord]), provenance: true },
    );
    const sparseAxis = axisLayersOf(sparseRoot)[0];
    expect(sparseAxis).toBeDefined();
    const titleNode = labelNodesOf(sparseAxis).find(node => node.text === 'Category');
    expect(titleNode).toBeDefined();
    expect(isNumericPosition(titleNode?.position)).toBe(true);
    expect(polylineStepsOf(sparseAxis)).toBe(3); // 3 个非空刻度 A -> B -> C

    // 5. mapRoles 返回原输入缓冲数组时，PathMark 仍保持各行顶点独立不串写成末行
    const identityMapCoord = defineCoordinate({
      type: 'identity-map',
      schema: strictObject({ type: literal('identity-map') }),
      roles: ['x', 'y'],
      layout: (_op, context) => ({
        plotArea: { x: 0, y: 0, width: context.size.width, height: context.size.height },
        ranges: { x: [0, context.size.width], y: [context.size.height, 0] },
      }),
      createFrame: (_op, _layout, context) => {
        const xScale = context.scales.x!;
        const yScale = context.scales.y!;
        const mapRoles = (values: ReadonlyArray<unknown>): ReadonlyArray<number> | null =>
          values.every(value => typeof value === 'number' && Number.isFinite(value))
            ? (values as ReadonlyArray<number>)
            : null;
        const projectPoint = ([mx, my]: ReadonlyArray<number>): [number, number] => [mx * 20, my * 10];
        return createCoordinateFrame(
          'identity-map',
          { x: { scale: xScale }, y: { scale: yScale } },
          {
            mapRoles,
            projectPoint,
          },
        );
      },
    });
    const identityPathSpec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      scales: [],
      coordinate: { type: 'identity-map' },
      marks: [
        {
          type: 'path',
          encodings: { position: { x: { field: 'x' }, y: { field: 'y' } } },
          properties: { closed: false },
        },
      ],
    });
    const identityPath = firstLayer(
      identityPathSpec,
      {
        d: [
          { x: 1, y: 2 },
          { x: 5, y: 8 },
          { x: 9, y: 3 },
        ],
      },
      opts([identityMapCoord]),
    ).children[0] as IRPath;
    const identityPoints = identityPath.children
      .filter(step => step.kind === 'move' || step.kind === 'line')
      .map(step => (step as { to: [number, number] }).to);
    expect(identityPoints).toEqual([
      [20, 20],
      [100, 80],
      [180, 30],
    ]);
  });

  it('polar1D 在不同文本测量宽度下经 TLayout 保留独立 outerRadius，自定义 TLayout 与 plotArea 解耦透传', () => {
    const polar1DSpec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      scales: [{ type: 'linear', name: 'a', domain: [0, 360] }],
      coordinate: { type: 'polar1D', x: 'a', radius: 0.7 },
      marks: [{ type: 'point', properties: { autoPadding: false }, encodings: { position: { x: { field: 'a' } } } }],
      guides: [{ type: 'axis', dimension: 'x', ticks: { values: [0, 90, 180, 270] } }],
    });
    const narrowResult = lowerPlotCandidate(
      polar1DSpec,
      { d: [{ a: 0 }, { a: 180 }] },
      {
        layout: { width: 280, height: 280 },
        textMeasurer: () => ({ width: 8, height: 11, ascent: 9, descent: 2 }),
      },
    );
    const wideResult = lowerPlotCandidate(
      polar1DSpec,
      { d: [{ a: 0 }, { a: 180 }] },
      {
        layout: { width: 280, height: 280 },
        textMeasurer: () => ({ width: 52, height: 11, ascent: 9, descent: 2 }),
      },
    );
    const narrowFrame = framesOf(narrowResult.plan)[0];
    const wideFrame = framesOf(wideResult.plan)[0];
    const narrowP0 = narrowFrame.projectPoint(narrowFrame.mapRoles([0])!)!;
    const narrowP180 = narrowFrame.projectPoint(narrowFrame.mapRoles([180])!)!;
    const wideP0 = wideFrame.projectPoint(wideFrame.mapRoles([0])!)!;
    const wideP180 = wideFrame.projectPoint(wideFrame.mapRoles([180])!)!;
    const narrowDist = Math.hypot(narrowP0[0] - narrowP180[0], narrowP0[1] - narrowP180[1]);
    const wideDist = Math.hypot(wideP0[0] - wideP180[0], wideP0[1] - wideP180[1]);
    expect(narrowDist).toBeGreaterThan(wideDist + 20);

    // 同一 plotAreaOverride 下，自定义 TLayout 专属字段仍按次独立透传至 createFrame
    const seenRadii: Array<number> = [];
    const layoutCarryingCoord = defineCoordinate({
      type: 'layout-state-coord',
      schema: strictObject({ type: literal('layout-state-coord') }),
      roles: ['x'],
      layout: (_op, ctx) => {
        const measured = ctx.textMeasurer({ text: 'probe', font: { size: ctx.fontSize } });
        const effectiveRadius = Math.max(20, 100 - measured.width);
        return {
          plotArea: ctx.plotAreaOverride ?? { x: 0, y: 0, width: ctx.size.width, height: ctx.size.height },
          ranges: { x: [0, 360] as [number, number] },
          effectiveRadius,
        };
      },
      createFrame: (_op, layout, ctx) => {
        seenRadii.push(layout.effectiveRadius);
        const scale = ctx.scales.x!;
        return createCoordinateFrame(
          'layout-state-coord',
          { x: {} },
          {
            mapRoles: ([v]) => [scale.coordinate(v)],
            projectPoint: ([y]) => [layout.plotArea.x + layout.effectiveRadius, y],
          },
        );
      },
    });
    const sameAreaSpec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      scales: [],
      coordinate: { type: 'layout-state-coord' },
      marks: [{ type: 'point', properties: { autoPadding: false }, encodings: { position: { x: { field: 'a' } } } }],
    });
    const fixedArea = { x: 10, y: 10, width: 200, height: 200 };
    for (const width of [10, 45]) {
      resolveCoordinateFrame(sameAreaSpec, {
        rows: [{ a: 0 }, { a: 10 }],
        model: [{ name: 'a', type: 'continuous' }],
        width: 240,
        height: 240,
        fontSize: 11,
        plotAreaOverride: fixedArea,
        textMeasurer: () => ({ width, height: 11, ascent: 9, descent: 2 }),
        registries: {
          coordinates: resolveCoordinateRegistry([layoutCarryingCoord]),
          scales: resolvePlotScaleRegistry(),
        },
      });
    }
    expect(seenRadii).toEqual([90, 55]);
  });

  it('无 ticks 能力的自定义位置比例尺在无轴引导时仅执行投影不触发 ticks()，且共享 markPadding 刷新不修改旧帧只读比例尺', () => {
    let ticksCalled = 0;
    const noTicksScale = defineScale({
      kind: 'no-ticks-pos',
      paramsSchema: strictObject({}),
      isFieldCompatible: () => true,
      resolve: operation => {
        const domain = (operation.domain as [number, number] | undefined) ?? [0, 10];
        const range = (operation.range as [number, number] | undefined) ?? [0, 100];
        const build = (d: [number, number], r: [number, number]) => ({
          domain: d,
          range: r,
          map: (value: unknown) => {
            const n = Number(value);
            return Number.isFinite(n) ? r[0] + ((n - d[0]) / (d[1] - d[0])) * (r[1] - r[0]) : undefined;
          },
          ticks: () => {
            ticksCalled += 1;
            throw new Error('ticks() should never be invoked without axis guides');
          },
          rebuild: (changes: { domain?: ReadonlyArray<unknown>; range?: ReadonlyArray<unknown> }) =>
            build(
              (changes.domain as [number, number] | undefined) ?? d,
              (changes.range as [number, number] | undefined) ?? r,
            ),
        });
        return build(domain, range);
      },
    });
    const noGuideSpec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      scales: [{ type: 'no-ticks-pos', name: 'sx', domain: [0, 10] }],
      coordinate: { type: 'cartesian2D', x: 'sx' },
      marks: [
        {
          type: 'point',
          properties: { autoPadding: false },
          encodings: { position: { x: { field: 'x' }, y: { field: 'y' } } },
        },
      ],
    });
    const noGuideLayer = firstLayer(
      noGuideSpec,
      {
        d: [
          { x: 0, y: 0 },
          { x: 10, y: 10 },
        ],
      },
      {
        layout: { width: WIDTH, height: HEIGHT },
        definitions: {
          scales: [noTicksScale],
          positionScalePolicies: { 'no-ticks-pos': { continuity: 'continuous', allowsBaseline: true } },
        },
      },
    );
    expect(noGuideLayer.children).toHaveLength(2);
    expect(ticksCalled).toBe(0);

    // 不可变旧帧断言：markPadding.finishLayout 更新共享 padding 后，第一轮旧帧的 PositionScale 快照完全不变
    const paddingSpec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      scales: [
        { type: 'linear', name: 'sx', domain: [0, 10], domainPadding: { kind: 'mark', marks: ['pts'] } },
        { type: 'linear', name: 'sy', domain: [0, 10], domainPadding: 0 },
      ],
      coordinate: { type: 'cartesian2D', x: 'sx', y: 'sy' },
      marks: [
        {
          type: 'point',
          id: 'pts',
          encodings: { position: { x: { field: 'x' }, y: { field: 'y' } } },
          properties: { size: 16 },
        },
      ],
    });
    const registries = {
      coordinates: resolveCoordinateRegistry(),
      scales: resolvePlotScaleRegistry(),
    };
    const paddingRows = [
      { x: 0, y: 0 },
      { x: 10, y: 10 },
    ];
    const paddingModel = [
      { name: 'x', type: 'continuous' as const },
      { name: 'y', type: 'continuous' as const },
    ];
    const markPadding = createMarkPaddingContext({
      markRegistry: MARK_REGISTRY,
      getMarkChannels: () => ({}),
    });
    const resolvePass = () =>
      resolveCoordinateFrame(paddingSpec, {
        rows: paddingRows,
        model: paddingModel,
        width: 300,
        height: 200,
        fontSize: 11,
        textMeasurer: measureLabel,
        markPadding,
        registries,
      });

    markPadding.beginLayout();
    const pass1 = resolvePass();
    const oldXScale = pass1.frame.roles.x.scale!;
    const snapshot = {
      coord0: oldXScale.coordinate(0),
      domain: [...oldXScale.domain()],
      range: [...oldXScale.range()],
      step: oldXScale.step,
      bandwidth: oldXScale.bandwidth,
    };
    expect(markPadding.finishLayout()).toBe(false);

    markPadding.beginLayout();
    const pass2 = resolvePass();
    const newXScale = pass2.frame.roles.x.scale!;
    // 新帧比例尺已反映留白更新，旧帧比例尺完全保持原快照不变
    expect(newXScale.coordinate(0)).not.toBeCloseTo(snapshot.coord0, 3);
    expect(oldXScale.coordinate(0)).toBe(snapshot.coord0);
    expect(oldXScale.domain()).toEqual(snapshot.domain);
    expect(oldXScale.range()).toEqual(snapshot.range);
    expect(oldXScale.step).toBe(snapshot.step);
    expect(oldXScale.bandwidth).toBe(snapshot.bandwidth);
  });

  it('同角色多轴携带各自显式 ticks 时独立保留刻度标签，互不覆盖', () => {
    const dualXAxisSpec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      scales: [
        { type: 'linear', name: 'sx', domain: [0, 10], domainPadding: 0 },
        { type: 'linear', name: 'sy', domain: [0, 10], domainPadding: 0 },
      ],
      coordinate: { type: 'cartesian2D', x: 'sx', y: 'sy' },
      marks: [
        {
          type: 'point',
          properties: { autoPadding: false },
          encodings: { position: { x: { field: 'x' }, y: { field: 'y' } } },
        },
      ],
      guides: [
        { type: 'axis', dimension: 'x', placement: { kind: 'side', side: 'bottom' }, ticks: { values: [0, 5, 10] } },
        { type: 'axis', dimension: 'x', placement: { kind: 'side', side: 'top' }, ticks: { values: [2, 8] } },
      ],
    });
    const root = expandOf(
      dualXAxisSpec,
      {
        d: [
          { x: 0, y: 0 },
          { x: 10, y: 10 },
        ],
      },
      { layout: { width: WIDTH, height: HEIGHT }, provenance: true },
    );
    const axes = axisLayersOf(root);
    expect(axes).toHaveLength(2);
    expect(labelNodesOf(axes[0]).map(node => node.text)).toEqual(['0', '5', '10']);
    expect(labelNodesOf(axes[1]).map(node => node.text)).toEqual(['2', '8']);
  });

  it('未声明 domainPadding.screenAxes 的自定义二维坐标遵循默认预布局范围且忽略 initialRanges 中的 undefined 键', () => {
    const observed: { x?: readonly [number, number]; y?: readonly [number, number] } = {};
    const minimalCoord = defineCoordinate({
      type: 'minimal-2d',
      schema: strictObject({ type: literal('minimal-2d') }),
      roles: ['x', 'y'],
      initialRanges: () => ({ x: undefined }),
      layout: (_op, ctx) => {
        observed.x = ctx.roles.x?.scale.range();
        observed.y = ctx.roles.y?.scale.range();
        return {
          plotArea: { x: 0, y: 0, width: ctx.size.width, height: ctx.size.height },
          ranges: {},
        };
      },
      createFrame: (_op, _layout, ctx) =>
        createCoordinateFrame(
          'minimal-2d',
          { x: { scale: ctx.scales.x }, y: { scale: ctx.scales.y } },
          {
            mapRoles: ([x, y]) => [ctx.scales.x!.coordinate(x), ctx.scales.y!.coordinate(y)],
            projectPoint: ([mx, my]) => [mx, my],
          },
        ),
    });

    const spec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      scales: [],
      coordinate: { type: 'minimal-2d' },
      marks: [
        {
          type: 'point',
          properties: { autoPadding: false },
          encodings: { position: { x: { field: 'a' }, y: { field: 'b' } } },
        },
      ],
    });
    const resolution = resolveCoordinateFrame(spec, {
      rows: [
        { a: 0, b: 0 },
        { a: 10, b: 10 },
      ],
      model: [
        { name: 'a', type: 'continuous' },
        { name: 'b', type: 'continuous' },
      ],
      width: 640,
      height: 300,
      fontSize: 11,
      roleRangeOverrides: { x: [12, 34] },
      textMeasurer: measureLabel,
      registries: {
        coordinates: resolveCoordinateRegistry([minimalCoord]),
        scales: resolvePlotScaleRegistry(),
      },
    });
    // 未声明 screenAxes：多角色默认 x -> [0, 640]，y -> [300, 0]；initialRanges.x = undefined 不提前叠加 roleRangeOverrides
    expect(observed.x).toEqual([0, 640]);
    expect(observed.y).toEqual([300, 0]);
    expect(resolution.frame.roles.y?.scale?.range()).toEqual([300, 0]);
    expect(resolution.frame.roles.x.scale?.range()).toEqual([12, 34]);
  });

  it('自定义坐标通过 domainPadding.screenAxes 声明屏幕轴向并自动按次角色纳入 Path 基线', () => {
    const observed: { x?: readonly [number, number]; y?: readonly [number, number] } = {};
    const transposedCoord = defineCoordinate({
      type: 'transposed-2d',
      schema: strictObject({ type: literal('transposed-2d') }),
      roles: ['x', 'y'],
      domainPadding: { roles: ['x', 'y'], screenAxes: { x: 'y', y: 'x' } },
      layout: (_op, ctx) => {
        observed.x = ctx.roles.x?.scale.range();
        observed.y = ctx.roles.y?.scale.range();
        return {
          plotArea: { x: 0, y: 0, width: ctx.size.width, height: ctx.size.height },
          ranges: { x: [ctx.size.height, 0], y: [0, ctx.size.width] },
        };
      },
      createFrame: (_op, _layout, ctx) =>
        createCoordinateFrame(
          'transposed-2d',
          { x: { scale: ctx.scales.x }, y: { scale: ctx.scales.y } },
          {
            mapRoles: ([x, y]) => [ctx.scales.x!.coordinate(x), ctx.scales.y!.coordinate(y)],
            projectPoint: ([mx, my]) => [my, mx],
          },
        ),
    });

    const spec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      scales: [],
      coordinate: { type: 'transposed-2d' },
      marks: [
        {
          type: 'path',
          properties: { closure: { kind: 'baseline' } },
          encodings: { position: { x: { field: 'a' }, y: { field: 'b' } } },
        },
        {
          type: 'point',
          properties: {
            size: 5,
            autoPadding: { kind: 'max-radius', clearance: { top: 20, bottom: 0, left: 0, right: 0 } },
          },
          encodings: { position: { x: { field: 'a' }, y: { field: 'b' } } },
        },
      ],
    });
    const [frame] = framesOf(
      lowerPlotCandidate(
        spec,
        {
          d: [
            { a: 10, b: 40 },
            { a: 20, b: 80 },
          ],
        },
        {
          layout: { width: 400, height: 200 },
          textMeasurer: measureLabel,
          definitions: { coordinates: [transposedCoord] },
        },
      ).plan,
    );
    // screenAxes: { x: 'y', y: 'x' } 使默认预布局范围与方向自动按屏幕轴对齐
    expect(observed.x).toEqual([200, 0]);
    expect(observed.y).toEqual([0, 400]);
    // 次角色 roles[1] ('y') 自动纳入 Path 0 基线，x 角色不纳入 0 基线
    const xDomain = frame.roles.x.scale!.domain() as [number, number];
    const yDomain = frame.roles.y!.scale!.domain() as [number, number];
    expect(yDomain[0]).toBeLessThanOrEqual(0);
    expect(xDomain[0]).toBeGreaterThan(0);
    // x 映射到屏幕 y 轴（递减），top: 20 扩宽数据上界（20 以上）幅度明显大于 bottom: 0 对下界（10 以下）的扩宽
    expect(xDomain[1] - 20).toBeGreaterThan(10 - xDomain[0]);
  });

  it('自定义坐标 Schema 默认比例尺绑定在 scaffold 反向范围与路径仅 move 段过滤中保持一致', () => {
    let polylineCalls = 0;
    const defaultedCoord = defineCoordinate({
      type: 'default-bound-2d',
      schema: strictObject({
        type: literal('default-bound-2d'),
        u: string().default('sx'),
        v: string().default('sy'),
      }),
      roles: ['x', 'y'],
      scaleBinding: {
        read: op => ({ x: op.u, y: op.v }),
        bind: (op, names) => ({
          ...op,
          ...(names.x !== undefined ? { u: names.x } : {}),
          ...(names.y !== undefined ? { v: names.y } : {}),
        }),
      },
      layout: (_op, ctx) => ({
        plotArea: { x: 0, y: 0, width: ctx.size.width, height: ctx.size.height },
        ranges: { x: [0, ctx.size.width] as [number, number], y: [ctx.size.height, 0] as [number, number] },
      }),
      createFrame: (_op, _layout, ctx) =>
        createCoordinateFrame(
          'default-bound-2d',
          { x: { scale: ctx.scales.x }, y: { scale: ctx.scales.y } },
          {
            mapRoles: ([x, y]) => {
              const mx = ctx.scales.x!.coordinate(x);
              const my = ctx.scales.y!.coordinate(y);
              return Number.isFinite(mx) && Number.isFinite(my) ? [mx, my] : null;
            },
            projectPoint: ([mx, my]) => [mx, my],
            projectPolyline: vertices => {
              polylineCalls += 1;
              // 首段退化为仅 move（不可绘），第二段正常返回线段
              if (polylineCalls === 1) return [{ kind: 'move', to: [vertices[0][0], vertices[0][1]] }];
              return [
                { kind: 'move', to: [vertices[0][0], vertices[0][1]] },
                { kind: 'line', to: [vertices[1][0], vertices[1][1]] },
              ];
            },
          },
        ),
    });

    // 1. scaffold 坐标省略显式 u/v，依赖 schema 默认绑定反向比例尺 sx(reverse: true)
    const trackSpec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      scales: [
        { type: 'linear', name: 'sx', domain: [0, 10], domainPadding: 0, reverse: true },
        { type: 'linear', name: 'sy', domain: [0, 10], domainPadding: 0 },
      ],
      view: {
        defaultView: 'top',
        arrangements: [
          {
            kind: 'track',
            id: 'lanes',
            coordinate: { type: 'default-bound-2d' },
            sharedRoles: ['x'],
            tracks: [
              { id: 'top', view: 'top', band: { role: 'y', start: 0, end: 0.5 } },
              { id: 'bottom', view: 'bottom', band: { role: 'y', start: 0.5, end: 1 } },
            ],
          },
        ],
      },
      marks: [
        {
          type: 'point',
          coordinateView: 'top',
          properties: { autoPadding: false },
          encodings: { position: { x: { field: 'x' }, y: { field: 'y' } } },
        },
        {
          type: 'point',
          coordinateView: 'bottom',
          properties: { autoPadding: false },
          encodings: { position: { x: { field: 'x' }, y: { field: 'y' } } },
        },
      ],
    });
    const trackLowered = lowerPlotCandidate(
      trackSpec,
      {
        d: [
          { x: 0, y: 0 },
          { x: 10, y: 10 },
        ],
      },
      {
        layout: { width: 400, height: 200 },
        definitions: { coordinates: [defaultedCoord] },
        textMeasurer: measureLabel,
      },
    );
    const topFrame = frameByScopeOf(trackLowered.plan).get('top')!;
    // scaffold 反向 x 正确还原逻辑范围后再由 track 反向，最终保持 [400, 0] 而非双重反转为 [0, 400]
    expect(topFrame.roles.x.scale?.range()).toEqual([400, 0]);

    // 2. 路径首段仅返回 move 时在编译期即被过滤，剩余唯一有效段不生成偏移的 .segment.2 ID
    polylineCalls = 0;
    const pathSpec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      id: 'p',
      data: { reference: 'd' },
      scales: [
        { type: 'linear', name: 'sx', domain: [0, 10], domainPadding: 0 },
        { type: 'linear', name: 'sy', domain: [0, 10], domainPadding: 0 },
      ],
      coordinate: { type: 'default-bound-2d' },
      marks: [
        {
          type: 'path',
          encodings: { series: 's', position: { x: { field: 'x' }, y: { field: 'y' } } },
        },
      ],
    });
    const pathRoot = expandOf(
      pathSpec,
      {
        d: [
          { s: 'a', x: 0, y: 0 },
          { s: 'a', x: 2, y: 2 },
          { s: 'a', x: Number.NaN, y: 3 },
          { s: 'a', x: 5, y: 5 },
          { s: 'a', x: 8, y: 8 },
        ],
      },
      { layout: { width: 400, height: 200 }, definitions: { coordinates: [defaultedCoord] }, provenance: true },
    );
    const collectPaths = (child: IRScope): Array<IRPath> =>
      child.children.flatMap(item =>
        'namespace' in item
          ? []
          : item.type === 'path' && item.children !== undefined
            ? [item as IRPath]
            : item.type === 'scope'
              ? collectPaths(item)
              : [],
      );
    const emittedPaths = collectPaths(pathRoot);
    expect(emittedPaths).toHaveLength(1);
    expect(emittedPaths[0].id).toBeUndefined();
  });
});
