import type { IRNode, IRPath, IRScope } from '@retikz/core';
import { describe, expect, it } from 'vitest';
import { literal, number, object } from 'zod';

import type { AnyCoordinateDefinition, DimensionRole } from '../../src/contract';
import { createCoordinateFrame, defineCoordinate } from '../../src/contract';
import type { PlotsLoweringOptions } from '../../src/pipeline/expand';
import { lowerPlotWithDataArtifact } from '../../src/pipeline/expand/lower';
import type { IRPlot } from '../../src/schemas';
import { PlotSchema } from '../../src/schemas';
import { compileTestResult } from '../helpers/compilation';
import { measureLabel } from '../helpers/text-measurement';

type Datasets = Record<string, Array<Record<string, unknown>>>;

const expandOf = (spec: IRPlot, datasets: Datasets, options?: PlotsLoweringOptions): IRScope =>
  lowerPlotWithDataArtifact(spec, datasets, { ...options, textMeasurer: measureLabel }).child as IRScope;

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
  resolve: (operation, context) => {
    const values = context.collectRoleValues('x');
    const scaleDef = context.resolveScaleForRole('x', undefined, values);
    const scale = context.buildPositionScale(scaleDef, values, [0, context.width]);
    const amplitude = operation.amplitude ?? AMPLITUDE;
    const cycles = operation.cycles ?? CYCLES;

    return {
      frame: createCoordinateFrame('sine', ['x'], roleValues => {
        const screenX = scale.coordinate(roleValues[0]);
        if (!Number.isFinite(screenX)) return null;
        return [screenX, MID_Y - amplitude * Math.sin((screenX / context.width) * 2 * Math.PI * cycles)];
      }),
      plotArea: { x: 0, y: 0, width: context.width, height: context.height },
      gridLayers: [],
      axisLayers: [],
    };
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
  resolve: (operation, context) => {
    const xValues = context.collectRoleValues('x');
    const yValues = context.collectRoleValues('y');
    const xScale = context.buildPositionScale(context.resolveScaleForRole('x', undefined, xValues), xValues, [
      0,
      context.width,
    ]);
    const yScale = context.buildPositionScale(context.resolveScaleForRole('y', undefined, yValues), yValues, [
      context.height - 40,
      40,
    ]);
    const archHeight = operation.archHeight ?? ARCH_HEIGHT;

    const projectRoles = (values: ReadonlyArray<unknown>): [number, number] | null => {
      const screenX = xScale.coordinate(values[0]);
      const yOffset = yScale.coordinate(values[1]);
      if (!Number.isFinite(screenX) || !Number.isFinite(yOffset)) return null;

      const t = screenX / context.width;

      return [screenX, yOffset - archHeight * (1 - (2 * t - 1) ** 2)];
    };

    const mapRoles = (values: ReadonlyArray<unknown>) => {
      const mapped = [xScale.coordinate(values[0]), yScale.coordinate(values[1])];
      return mapped.every(Number.isFinite) ? mapped : null;
    };
    const projectMappedRoles = (values: ReadonlyArray<number>): [number, number] => {
      const t = values[0] / context.width;
      return [values[0], values[1] - archHeight * (1 - (2 * t - 1) ** 2)];
    };
    const tangentAt = (role: DimensionRole, values: ReadonlyArray<number>): [number, number] =>
      role === 'y' ? [0, 1] : [1, (4 * archHeight * ((2 * values[0]) / context.width - 1)) / context.width];
    const frame = createCoordinateFrame('bridge', ['x', 'y'], projectRoles, {
      roleScales: { x: xScale, y: yScale },
      mapRoles,
      projectMappedRoles,
      tangentAt,
    });
    const gridLayers: Array<IRScope> = [];
    const axisLayers: Array<IRScope> = [];

    for (const guide of context.axisGuides) {
      const lowered = context.lowerAxis(frame, guide, context.fontSize, context.provenance);
      if (lowered.gridLayer) gridLayers.push(lowered.gridLayer);
      if (lowered.axisLayer) axisLayers.push(lowered.axisLayer);
    }

    return {
      frame,
      plotArea: { x: 0, y: 0, width: context.width, height: context.height },
      gridLayers,
      axisLayers,
    };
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
  resolve: (_operation, context) => {
    const uValues = context.collectRoleValues('x');
    const vValues = context.collectRoleValues('y');
    const uScale = context.buildPositionScale(context.resolveScaleForRole('x', undefined, uValues), uValues, [
      0,
      context.width,
    ]);
    const vScale = context.buildPositionScale(context.resolveScaleForRole('y', undefined, vValues), vValues, [
      context.height,
      0,
    ]);

    const projectRoles = (values: ReadonlyArray<unknown>): [number, number] | null => {
      const u = uScale.coordinate(values[0]);
      const v = vScale.coordinate(values[1]);
      return Number.isFinite(u) && Number.isFinite(v) ? [u, v] : null;
    };

    const frame = createCoordinateFrame('uv', ['x', 'y'], projectRoles, { roleScales: { x: uScale, y: vScale } });
    const gridLayers: Array<IRScope> = [];
    const axisLayers: Array<IRScope> = [];

    for (const guide of context.axisGuides) {
      const lowered = context.lowerAxis(frame, guide, context.fontSize, context.provenance);
      if (lowered.gridLayer) gridLayers.push(lowered.gridLayer);
      if (lowered.axisLayer) axisLayers.push(lowered.axisLayer);
    }

    return {
      frame,
      plotArea: { x: 0, y: 0, width: context.width, height: context.height },
      gridLayers,
      axisLayers,
    };
  },
});

const axisLayersOf = (root: IRScope): Array<IRScope> =>
  (root.children as ReadonlyArray<unknown>).filter(
    (child): child is IRScope =>
      (child as { type?: string; children?: Array<{ type?: string }> }).type === 'scope' &&
      ((child as { children?: Array<{ type?: string }> }).children ?? []).some(
        grandchild => grandchild.type === 'path',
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
    resolve: (_operation, context) => {
      const values = context.collectRoleValues('x');
      const scale = context.buildPositionScale(context.resolveScaleForRole('x', undefined, values), values, [
        0,
        context.width,
      ]);

      const projectRoles = (roleValues: ReadonlyArray<unknown>): [number, number] | null => {
        const sx = scale.coordinate(roleValues[0]);
        if (!Number.isFinite(sx)) return null;
        return flat ? [sx, MID_Y] : [sx, MID_Y - AMPLITUDE * Math.sin((sx / context.width) * 2 * Math.PI * CYCLES)];
      };

      const mapRoles = (roleValues: ReadonlyArray<unknown>) => {
        const sx = scale.coordinate(roleValues[0]);
        return Number.isFinite(sx) ? [sx] : null;
      };
      const projectMappedRoles = (mappedValues: ReadonlyArray<number>): [number, number] => {
        const sx = mappedValues[0];
        return flat ? [sx, MID_Y] : [sx, MID_Y - AMPLITUDE * Math.sin((sx / context.width) * 2 * Math.PI * CYCLES)];
      };
      const tangentAt = tangentAtOf?.(projectMappedRoles);
      const frame = createCoordinateFrame(type, ['x'], projectRoles, {
        roleScales: { x: scale },
        mapRoles,
        projectMappedRoles,
        ...(tangentAt !== undefined ? { tangentAt } : {}),
      });
      const gridLayers: Array<IRScope> = [];
      const axisLayers: Array<IRScope> = [];

      for (const guide of context.axisGuides) {
        const lowered = context.lowerAxis(frame, guide, context.fontSize, context.provenance);
        if (lowered.gridLayer) gridLayers.push(lowered.gridLayer);
        if (lowered.axisLayer) axisLayers.push(lowered.axisLayer);
      }

      return {
        frame,
        plotArea: { x: 0, y: 0, width: context.width, height: context.height },
        gridLayers,
        axisLayers,
      };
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
  it.each([undefined, true, false])('自定义一维帧的绘图区由显式能力控制：%s', supportsPlotArea => {
    const coordinate = defineCoordinate({
      ...sineCoordinate,
      resolve: (operation, context) => {
        const resolution = sineCoordinate.resolve(operation, context);
        return {
          ...resolution,
          frame: createCoordinateFrame('sine', ['x'], resolution.frame.projectRoles, { supportsPlotArea }),
        };
      },
    });
    const scope = expandOf({ ...sineSpec(), id: 'custom' }, { d: [{ v: 0 }, { v: 1 }] }, opts([coordinate]));
    expect(scope.children.some(child => child.id === 'custom.plotArea')).toBe(supportsPlotArea !== false);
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
      opts([uvCoordinate]),
    );
    const points = positionsOf(root.children[0] as IRScope);

    expect(points).toHaveLength(2);
    expect(points[0]).toEqual([0, HEIGHT]);
    expect(points[1]).toEqual([WIDTH, 0]);
    expect(axisLayersOf(root)).toHaveLength(1);
  });

  it('自定义打开路径使用 projectRoles，闭合模式明确拒绝', () => {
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
      if (step.kind !== 'move' && step.kind !== 'line') return [];
      const position = step.to;
      return isNumericPosition(position) ? [position] : [];
    });

    expect(positions).toHaveLength(3);

    rows.forEach((row, index) => {
      const screenX = (row.x / 10) * WIDTH;
      const screenY = HEIGHT - 40 + (row.y / 10) * (40 - (HEIGHT - 40));
      const t = screenX / WIDTH;

      expect(positions[index][0]).toBeCloseTo(screenX, 6);
      expect(positions[index][1]).toBeCloseTo(screenY - ARCH_HEIGHT * (1 - (2 * t - 1) ** 2), 6);
    });
  });

  it.each([
    ['closed cycle', { closed: true }, undefined],
    ['cycle closure', { closure: { kind: 'cycle' as const } }, undefined],
    ['baseline closure', { closure: { kind: 'baseline' as const } }, undefined],
    ['stack closure', undefined, { baseline: 'baseline' }],
  ])('自定义路径 %s 仍然失败', (_label, pathShape, encodingClosure) => {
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

    expect(() =>
      firstLayer(
        spec,
        {
          d: [
            { x: 0, y: 0, baseline: 0 },
            { x: 10, y: 10, baseline: 0 },
          ],
        },
        opts([bridgeCoordinate]),
      ),
    ).toThrow(/path mark is not supported under the bridge coordinate system/);
  });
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

  it('TC-08 & TC-09: 自定义坐标系通过 plotAreaGeometry 与 lowerGridLayers 接入绘图区背景与网格快路', () => {
    const customGridAndArea = defineCoordinate({
      type: 'diamond',
      schema: object({ type: literal('diamond') }),
      roles: ['x', 'y'],
      resolve: (_operation, context) => {
        const xScale = context.buildPositionScale(
          context.resolveScaleForRole('x', undefined, context.collectRoleValues('x')),
          context.collectRoleValues('x'),
          [0, context.width],
        );
        const yScale = context.buildPositionScale(
          context.resolveScaleForRole('y', undefined, context.collectRoleValues('y')),
          context.collectRoleValues('y'),
          [context.height, 0],
        );
        const frame = createCoordinateFrame(
          'diamond',
          ['x', 'y'],
          values => [xScale.coordinate(values[0]), yScale.coordinate(values[1])],
          {
            roleScales: { x: xScale, y: yScale },
            plotAreaGeometry: {
              position: [context.width / 2, context.height / 2],
              shape: 'diamond',
              minimumSize: { width: context.width, height: context.height },
            },
            lowerGridLayers: gridCtx =>
              gridCtx.gridGuides
                .filter(guide => Boolean(guide.grid))
                .map(guide => ({
                  type: 'scope' as const,
                  meta: { source: 'plot', layer: 'grid', custom: guide.dimension },
                  children: [
                    {
                      type: 'path' as const,
                      children: [
                        { type: 'step' as const, kind: 'move' as const, to: [0, 0] as [number, number] },
                        {
                          type: 'step' as const,
                          kind: 'line' as const,
                          to: [context.width, context.height] as [number, number],
                        },
                      ],
                    },
                  ],
                })),
          },
        );
        return {
          frame,
          plotArea: { x: 0, y: 0, width: context.width, height: context.height },
          gridLayers: [],
          axisLayers: [],
        };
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
      opts([customGridAndArea]),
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
      scope => scope.meta?.layer === 'grid' && scope.meta.custom === 'x',
    );
    expect(customGridScopes.length).toBeGreaterThanOrEqual(2);
  });
});
