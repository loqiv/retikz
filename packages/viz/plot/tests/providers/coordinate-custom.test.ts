import type { IRNode, IRPath, IRScope } from '@retikz/core';
import { ribbonPathDefinition } from '@retikz/extension';
import { describe, expect, it } from 'vitest';
import { literal, number, object, strictObject, string } from 'zod';

import type { AnyCoordinateDefinition } from '../../src/contract';
import { createCoordinateFrame, defineCoordinate } from '../../src/contract';
import type { PlotsLoweringOptions } from '../../src/pipeline/expand';
import { lowerPlotWithDataArtifact } from '../../src/pipeline/expand/lower';
import type { IRPlot } from '../../src/schemas';
import { PlotSchema } from '../../src/schemas';
import type { DimensionRole } from '../../src/shared';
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
    return {
      frame,
      plotArea: { x: 0, y: 0, width: context.width, height: context.height },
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

    return {
      frame,
      plotArea: { x: 0, y: 0, width: context.width, height: context.height },
    };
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
      return {
        frame,
        plotArea: { x: 0, y: 0, width: context.width, height: context.height },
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

  it('TC-08 & TC-09: 自定义坐标系通过 plotAreaGeometry 与 lowerGrid 接入绘图区背景与网格下沉', () => {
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
          },
        );
        return {
          frame,
          plotArea: { x: 0, y: 0, width: context.width, height: context.height },
          guides: {
            projectGridLine: ({ role, coordinate }) =>
              role === 'x' && Number.isFinite(coordinate)
                ? [
                    { kind: 'move', to: [coordinate, 0] },
                    { kind: 'line', to: [coordinate, context.height] },
                  ]
                : null,
          },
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

  it('外层轴溢出收敛只迭代 resolve 与 guides.layoutAxes，收敛后仅投影发射一次 guides.projectGridLine', () => {
    const events: Array<string> = [];
    const seenReserves: Array<number> = [];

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
      resolve: (_op, context) => {
        const bottomReserve = context.reserve.bottom;
        seenReserves.push(bottomReserve);
        events.push(`resolve:${bottomReserve}`);
        const xValues = context.collectRoleValues('x');
        const yValues = context.collectRoleValues('y');
        const plotArea = {
          x: 0,
          y: 0,
          width: context.width,
          height: context.height - bottomReserve,
        };
        const xScale = context.buildPositionScale(context.resolveScaleForRole('x', undefined, xValues), xValues, [
          0,
          plotArea.width,
        ]);
        const yScale = context.buildPositionScale(context.resolveScaleForRole('y', undefined, yValues), yValues, [
          plotArea.height,
          0,
        ]);
        const frame = createCoordinateFrame(
          'convergent',
          ['x', 'y'],
          values => [xScale.coordinate(values[0]), yScale.coordinate(values[1])],
          { roleScales: { x: xScale, y: yScale } },
        );
        let gridLogged = false;
        return {
          frame,
          plotArea,
          guides: {
            layoutAxes: axisCtx => {
              events.push(`layoutAxes:${bottomReserve}`);
              return axisCtx.guides.map(() => ({
                baseline: {
                  commands: [
                    { kind: 'move', to: [0, plotArea.height] },
                    { kind: 'line', to: [plotArea.width, plotArea.height] },
                  ],
                },
                tickLabels: [],
              }));
            },
            projectGridLine: ({ role, coordinate }) => {
              if (!gridLogged) {
                gridLogged = true;
                events.push(`projectGridLine:${bottomReserve}`);
              }
              return role === 'x'
                ? [
                    { kind: 'move', to: [coordinate, 0] },
                    { kind: 'line', to: [coordinate, plotArea.height] },
                  ]
                : null;
            },
          },
        };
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
      'resolve:0',
      'layoutAxes:0',
      'refine:0',
      'resolve:20',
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
        resolve: (_op, context) => {
          resolveCount += 1;
          const xValues = context.collectRoleValues('x');
          const yValues = context.collectRoleValues('y');
          const xScale = context.buildPositionScale(context.resolveScaleForRole('x', undefined, xValues), xValues, [
            0,
            context.width,
          ]);
          const yScale = context.buildPositionScale(context.resolveScaleForRole('y', undefined, yValues), yValues, [
            context.height,
            0,
          ]);
          const frame = createCoordinateFrame(
            type,
            ['x', 'y'],
            values => [xScale.coordinate(values[0]), yScale.coordinate(values[1])],
            { roleScales: { x: xScale, y: yScale } },
          );
          return {
            frame,
            plotArea: { x: 0, y: 0, width: context.width, height: context.height },
            guides: {
              layoutAxes: axisCtx =>
                axisCtx.guides.map((_guide, index) =>
                  index === 0
                    ? null
                    : {
                        baseline: {
                          commands: [
                            { kind: 'move', to: [0, 0] },
                            { kind: 'line', to: [0, context.height] },
                          ],
                        },
                        tickLabels: [],
                      },
                ),
            },
          };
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
      resolve: (_op, context) => {
        const xValues = context.collectRoleValues('x');
        const yValues = context.collectRoleValues('y');
        const xScale = context.buildPositionScale(context.resolveScaleForRole('x', undefined, xValues), xValues, [
          0,
          context.width,
        ]);
        const yScale = context.buildPositionScale(context.resolveScaleForRole('y', undefined, yValues), yValues, [
          context.height,
          0,
        ]);
        return {
          frame: createCoordinateFrame(
            'no-grid-target',
            ['x', 'y'],
            values => [xScale.coordinate(values[0]), yScale.coordinate(values[1])],
            { roleScales: { x: xScale, y: yScale } },
          ),
          plotArea: { x: 0, y: 0, width: context.width, height: context.height },
        };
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
      resolve: (_op, context) => {
        const xValues = context.collectRoleValues('x');
        const yValues = context.collectRoleValues('y');
        const xScale = context.buildPositionScale(context.resolveScaleForRole('x', undefined, xValues), xValues, [
          0,
          context.width,
        ]);
        const yScale = context.buildPositionScale(context.resolveScaleForRole('y', undefined, yValues), yValues, [
          context.height,
          0,
        ]);
        const frame = createCoordinateFrame(
          'tracked-facet',
          ['x', 'y'],
          values => [xScale.coordinate(values[0]), yScale.coordinate(values[1])],
          { roleScales: { x: xScale, y: yScale } },
        );
        return {
          frame,
          plotArea: { x: 0, y: 0, width: context.width, height: context.height },
          guides: {
            layoutAxes: axisCtx => {
              calls.push(axisCtx.guides.map(guide => guide.dimension));
              return axisCtx.guides.map(guide =>
                guide.id === 'empty-y'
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
        };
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
      resolve: (_op, context) => {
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
        return {
          frame: createCoordinateFrame(
            'mismatch-axes',
            ['x', 'y'],
            values => [xScale.coordinate(values[0]), yScale.coordinate(values[1])],
            { roleScales: { x: xScale, y: yScale } },
          ),
          plotArea: { x: 0, y: 0, width: context.width, height: context.height },
          guides: {
            layoutAxes: () => [],
          },
        };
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
      resolve: (_op, context) => {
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
        return {
          frame: createCoordinateFrame(
            'facet-mismatch-axes',
            ['x', 'y'],
            values => [xScale.coordinate(values[0]), yScale.coordinate(values[1])],
            { roleScales: { x: xScale, y: yScale } },
          ),
          plotArea: { x: 0, y: 0, width: context.width, height: context.height },
          guides: {
            layoutAxes: axisCtx =>
              axisCtx.guides.some(guide => guide.dimension === 'x') ? [] : axisCtx.guides.map(() => null),
          },
        };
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
      resolve: (_op, context) => {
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
        return {
          frame: createCoordinateFrame(
            'no-role-scale-grid',
            ['x', 'y'],
            values => [xScale.coordinate(values[0]), yScale.coordinate(values[1])],
            { roleScales: { y: yScale } },
          ),
          plotArea: { x: 0, y: 0, width: context.width, height: context.height },
          guides: {
            projectGridLine: ({ coordinate }) => [
              { kind: 'move', to: [coordinate, 0] },
              { kind: 'line', to: [coordinate, context.height] },
            ],
          },
        };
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
    ).toThrow(/without frame\.roleScales\.x/);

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
    const customGridCoord = defineCoordinate({
      type: 'degenerate-and-routed-grid',
      schema: object({ type: literal('degenerate-and-routed-grid') }),
      roles: ['x', 'y'],
      resolve: (_op, context) => {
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
        let callIndex = 0;
        return {
          frame: createCoordinateFrame(
            'degenerate-and-routed-grid',
            ['x', 'y'],
            values => [xScale.coordinate(values[0]), yScale.coordinate(values[1])],
            { roleScales: { x: xScale, y: yScale } },
          ),
          plotArea: { x: 0, y: 0, width: context.width, height: context.height },
          guides: {
            axisRoleName: role => (role === 'x' ? 'theta' : 'rho'),
            projectGridLine: ({ coordinate }) => {
              const mode = callIndex++;
              if (mode === 0) return [{ kind: 'move', to: [coordinate, 0] }];
              if (mode === 1)
                return [
                  { kind: 'move', to: [Number.NaN, 0] },
                  { kind: 'line', to: [coordinate, context.height] },
                ];
              if (mode === 2) return [{ kind: 'arc', center: [100, 100], radius: 0, startAngle: 0, endAngle: 360 }];
              if (mode === 3)
                return [{ kind: 'arc', center: [100, 100], radius: 40, startAngle: 0, endAngle: Number.NaN }];
              return [
                { kind: 'move', to: [coordinate, 0] },
                { kind: 'line', to: [coordinate, context.height] },
              ];
            },
          },
        };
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

    const lowered = lowerPlotWithDataArtifact(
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

    const topFrame = lowered.dataArtifact.frameByCoordinateScopeId.get('top')!;
    const bottomFrame = lowered.dataArtifact.frameByCoordinateScopeId.get('bottom')!;
    const activeTopXRange = topFrame.roleScales!.x!.range();
    const unnarrowedXRange = bottomFrame.roleScales!.x!.range();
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
    expect(gridXs[0]).toBeCloseTo(topFrame.roleScales!.x!.coordinate(5), 5);
    expect(gridXs[1]).toBeCloseTo(activeTopXRange[0], 5);
    expect(gridXs[2]).toBeCloseTo(activeTopXRange[1], 5);
    // 3. 正交 y 网格跨度对齐 top track 的完整 y band 跨度
    const topYRange = topFrame.roleScales!.y!.range();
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
    expect(tickLineSteps[0].to![0]).toBeCloseTo(topFrame.roleScales!.x!.coordinate(5), 5);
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
      resolve: (operation, context) => {
        const xScale = context.buildPositionScale(
          context.resolveScaleForRole('x', operation.x, context.collectRoleValues('x')),
          context.collectRoleValues('x'),
          [40, context.width - 20],
        );
        const yScale = context.buildPositionScale(
          context.resolveScaleForRole('y', operation.y, context.collectRoleValues('y')),
          context.collectRoleValues('y'),
          [context.height - 20, 20],
        );
        if (context.roleRangeOverrides?.x !== undefined) xScale.setRange(context.roleRangeOverrides.x);
        if (context.roleRangeOverrides?.y !== undefined) yScale.setRange(context.roleRangeOverrides.y);
        const layoutY = [context.height - 20, 20] as const;

        const mapRoles = (values: ReadonlyArray<unknown>): ReadonlyArray<number> | null => {
          const x = xScale.coordinate(values[0]);
          const y = yScale.coordinate(values[1]);
          return Number.isFinite(x) && Number.isFinite(y) ? [x, y] : null;
        };
        const projectMappedRoles = (values: ReadonlyArray<number>): [number, number] | null =>
          Number.isFinite(values[0]) && Number.isFinite(values[1]) ? [values[0], values[1]] : null;

        return {
          frame: createCoordinateFrame(
            'generic-track-coord',
            ['x', 'y'],
            values => {
              const mapped = mapRoles(values);
              return mapped === null ? null : projectMappedRoles(mapped);
            },
            {
              roleScales: { x: xScale, y: yScale },
              mapRoles,
              projectMappedRoles,
              adjustmentBoundary: {
                isCyclic: () => false,
                unitNormal: role => (role === 'x' ? [1, 0] : [0, -1]),
                glyphExtentInRoleUnits: (_role, _mapped, screenExtent) => screenExtent,
              },
            },
          ),
          plotArea: { x: 40, y: 20, width: context.width - 60, height: context.height - 40 },
          // 仅提供 projectGridLine、省略 layoutAxes 以触发通用曲轴回退
          guides: {
            projectGridLine: ({ role, coordinate, roleRanges }) => {
              if (!Number.isFinite(coordinate)) return null;
              if (role === 'x') {
                const [y0, y1] = roleRanges?.y ?? layoutY;
                return [
                  { kind: 'move', to: [coordinate, y0] },
                  { kind: 'line', to: [coordinate, y1] },
                ];
              }
              return null;
            },
          },
        };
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

    const lowered = lowerPlotWithDataArtifact(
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
    const topFrame = lowered.dataArtifact.frameByCoordinateScopeId.get('top')!;
    const bottomFrame = lowered.dataArtifact.frameByCoordinateScopeId.get('bottom')!;
    const activeTopX = topFrame.roleScales!.x!.range();
    const sharedX = bottomFrame.roleScales!.x!.range();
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
    expect(tickLineSteps[0].to![0]).toBeCloseTo(topFrame.roleScales!.x!.coordinate(0), 5);
  });

  it('分面合并可见轴跨复用与增量批次按 axisRoleName 碰撞时 fail-loud，且同维对侧无 ID 轴的未派发显式网格不误伤主题默认网格', () => {
    // 1. 分面跨复用（y）与增量批次（x）经 axisRoleName 映射到同一规范名并均用 auto 时应报重复放置
    const collidingRoleCoord = defineCoordinate({
      type: 'colliding-facet-role',
      schema: strictObject({ type: literal('colliding-facet-role') }),
      roles: ['x', 'y'],
      resolve: (_op, context) => {
        const xScale = context.buildPositionScale(
          context.resolveScaleForRole('x', undefined, context.collectRoleValues('x')),
          context.collectRoleValues('x'),
          [20, context.width - 20],
        );
        const yScale = context.buildPositionScale(
          context.resolveScaleForRole('y', undefined, context.collectRoleValues('y')),
          context.collectRoleValues('y'),
          [context.height - 20, 20],
        );
        return {
          frame: createCoordinateFrame(
            'colliding-facet-role',
            ['x', 'y'],
            values => [xScale.coordinate(values[0]), yScale.coordinate(values[1])],
            { roleScales: { x: xScale, y: yScale } },
          ),
          plotArea: { x: 20, y: 20, width: context.width - 40, height: context.height - 40 },
          guides: {
            axisRoleName: () => 'shared',
            layoutAxes: axisContext =>
              axisContext.guides.map(() => ({
                baseline: {
                  commands: [
                    { kind: 'move', to: [20, 20] },
                    { kind: 'line', to: [100, 20] },
                  ],
                },
                tickLabels: [],
              })),
          },
        };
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
      resolve: (_op, context) => ({
        frame: createCoordinateFrame('missing-scale-opposite-grid', ['x', 'y'], () => [10, 10]),
        plotArea: { x: 0, y: 0, width: context.width, height: context.height },
        guides: {
          layoutAxes: ({ guides }) => guides.map(() => null),
          projectGridLine: () => null,
        },
      }),
    });
    const missingProjectGridCoord = defineCoordinate({
      type: 'missing-grid-cap-opposite',
      schema: strictObject({ type: literal('missing-grid-cap-opposite') }),
      roles: ['x', 'y'],
      resolve: (_op, context) => ({
        frame: createCoordinateFrame('missing-grid-cap-opposite', ['x', 'y'], () => [10, 10]),
        plotArea: { x: 0, y: 0, width: context.width, height: context.height },
        guides: {
          layoutAxes: ({ guides }) => guides.map(() => null),
        },
      }),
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
      resolve: (_op, context) => ({
        frame: createCoordinateFrame('throwing-axis-hook', ['x', 'y'], () => [10, 10]),
        plotArea: { x: 0, y: 0, width: context.width, height: context.height },
        guides: {
          layoutAxes: () => {
            throw rawAxisBoom;
          },
        },
      }),
    });
    const throwingGridCoord = defineCoordinate({
      type: 'throwing-grid-hook',
      schema: strictObject({ type: literal('throwing-grid-hook') }),
      roles: ['x', 'y'],
      resolve: (_op, context) => {
        const xScale = context.buildPositionScale(
          context.resolveScaleForRole('x', undefined, context.collectRoleValues('x')),
          context.collectRoleValues('x'),
          [0, context.width],
        );
        return {
          frame: createCoordinateFrame('throwing-grid-hook', ['x', 'y'], () => [10, 10], { roleScales: { x: xScale } }),
          plotArea: { x: 0, y: 0, width: context.width, height: context.height },
          guides: {
            projectGridLine: () => {
              throw rawGridBoom;
            },
          },
        };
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
      resolve: (_op, context) => {
        const xScale = context.buildPositionScale(
          context.resolveScaleForRole('x', undefined, context.collectRoleValues('x')),
          context.collectRoleValues('x'),
          [0, 180],
        );
        const yScale = context.buildPositionScale(
          context.resolveScaleForRole('y', undefined, context.collectRoleValues('y')),
          context.collectRoleValues('y'),
          [20, 80],
        );
        const mapRoles = ([a, r]: ReadonlyArray<unknown>): ReadonlyArray<number> | null => {
          const ma = xScale.coordinate(a);
          const mr = yScale.coordinate(r);
          return Number.isFinite(ma) && Number.isFinite(mr) ? [ma, mr] : null;
        };
        const projectMappedRoles = ([angleDeg, radius]: ReadonlyArray<number>): [number, number] =>
          projectEllipsePoint(angleDeg, radius);
        const frame = createCoordinateFrame(
          'elliptic',
          ['x', 'y'],
          values => {
            const mapped = mapRoles(values);
            return mapped === null ? null : projectMappedRoles(mapped);
          },
          {
            roleScales: { x: xScale, y: yScale },
            mapRoles,
            projectMappedRoles,
            projectSegment: (from, to) =>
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
                    { kind: 'move', to: projectMappedRoles(from) },
                    { kind: 'line', to: projectMappedRoles(to) },
                  ],
          },
        );
        return {
          frame,
          plotArea: { x: 0, y: 0, width: context.width, height: context.height },
          guides: {
            projectGridLine: ({ role, coordinate }) =>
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
        };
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
      resolve: (_op, context) => {
        const xScale = context.buildPositionScale(
          context.resolveScaleForRole('x', undefined, context.collectRoleValues('x')),
          context.collectRoleValues('x'),
          [40, 240],
        );
        const yScale = context.buildPositionScale(
          context.resolveScaleForRole('y', undefined, context.collectRoleValues('y')),
          context.collectRoleValues('y'),
          [200, 60],
        );
        const zScale = context.buildPositionScale(
          context.resolveScaleForRole('z', undefined, context.collectRoleValues('z')),
          context.collectRoleValues('z'),
          [0, 120],
        );
        const mapRoles = ([x, y, z]: ReadonlyArray<unknown>): ReadonlyArray<number> | null => {
          const mx = xScale.coordinate(x);
          const my = yScale.coordinate(y);
          const mz = zScale.coordinate(z);
          return Number.isFinite(mx) && Number.isFinite(my) && Number.isFinite(mz) ? [mx, my, mz] : null;
        };
        const projectMappedRoles = ([mx, my, mz]: ReadonlyArray<number>): [number, number] => [
          mx + 0.5 * mz + 12 * Math.sin(mz / 40),
          my - 0.35 * mz,
        ];
        return {
          frame: createCoordinateFrame(
            'iso3d',
            ['x', 'y', 'z'],
            values => {
              const mapped = mapRoles(values);
              return mapped === null ? null : projectMappedRoles(mapped);
            },
            {
              roleScales: { x: xScale, y: yScale, z: zScale },
              mapRoles,
              projectMappedRoles,
              supportsClosedPath: true,
            },
          ),
          plotArea: { x: 0, y: 0, width: context.width, height: context.height },
        };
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

  it('覆盖二维默认网格缺少正交跨度、supportsSegmentProjection:false、Ribbon 拒多子路径/close、曲轴开放填充与2D step，及离散轴含 null 刻度标题回退', () => {
    // 1. 2D 自定义坐标缺少正交 roleScale 时：主题默认网格跳过，作者显式 grid: true 报错
    const missingOrthogonalCoord = defineCoordinate({
      type: 'only-x-scale',
      schema: strictObject({ type: literal('only-x-scale') }),
      roles: ['x', 'y'],
      resolve: (_op, context) => {
        const xScale = context.buildPositionScale(
          context.resolveScaleForRole('x', undefined, context.collectRoleValues('x')),
          context.collectRoleValues('x'),
          [0, context.width],
        );
        return {
          frame: createCoordinateFrame('only-x-scale', ['x', 'y'], ([x, y]) => [xScale.coordinate(x), Number(y) * 10], {
            roleScales: { x: xScale },
            projectMappedRoles: ([mx, my]) => [mx, my],
          }),
          plotArea: { x: 0, y: 0, width: context.width, height: context.height },
        };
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
    // 注意：缺少正交跨度时 projectCoordinateGridLine 返回 null，单条网格线被安全跳过不抛异常；但显式 supportsSegmentProjection: false 会 fail-loud
    const noSegCoord = defineCoordinate({
      type: 'no-seg',
      schema: strictObject({ type: literal('no-seg') }),
      roles: ['x', 'y'],
      resolve: (_op, context) => {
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
        return {
          frame: createCoordinateFrame('no-seg', ['x', 'y'], ([x, y]) => [xScale.coordinate(x), yScale.coordinate(y)], {
            roleScales: { x: xScale, y: yScale },
            mapRoles: ([x, y]) => [xScale.coordinate(x), yScale.coordinate(y)],
            projectMappedRoles: ([mx, my]) => [mx, my],
            supportsSegmentProjection: false,
          }),
          plotArea: { x: 0, y: 0, width: context.width, height: context.height },
        };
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
        resolve: (_op, context) => {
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
          return {
            frame: createCoordinateFrame(
              `bad-ribbon-${label}`,
              ['x', 'y'],
              ([x, y]) => [xScale.coordinate(x), yScale.coordinate(y)],
              {
                roleScales: { x: xScale, y: yScale },
                mapRoles: ([x, y]) => [xScale.coordinate(x), yScale.coordinate(y)],
                projectMappedRoles: ([mx, my]) => [mx, my],
                projectSegment: () => badCommands,
              },
            ),
            plotArea: { x: 0, y: 0, width: context.width, height: context.height },
          };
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

    // 4. 离散 projectRoles-only 轴含不可投影 (null) 刻度时，保留非空离散基线且轴标题回退稳定定位
    const sparseDiscreteCoord = defineCoordinate({
      type: 'sparse-discrete',
      schema: strictObject({ type: literal('sparse-discrete') }),
      roles: ['x'],
      resolve: (_op, context) => {
        const scale = context.buildPositionScale(
          context.resolveScaleForRole('x', undefined, context.collectRoleValues('x')),
          context.collectRoleValues('x'),
          [40, 440],
        );
        return {
          frame: createCoordinateFrame(
            'sparse-discrete',
            ['x'],
            ([cat]) => (cat === 'SKIP' ? null : [scale.coordinate(cat), 120]),
            { roleScales: { x: scale } },
          ),
          plotArea: { x: 0, y: 0, width: context.width, height: context.height },
        };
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
      resolve: (_op, context) => {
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
        const mapRoles = (values: ReadonlyArray<unknown>): ReadonlyArray<number> | null =>
          values.every(value => typeof value === 'number' && Number.isFinite(value))
            ? (values as ReadonlyArray<number>)
            : null;
        const projectMappedRoles = ([mx, my]: ReadonlyArray<number>): [number, number] => [mx * 20, my * 10];
        return {
          frame: createCoordinateFrame(
            'identity-map',
            ['x', 'y'],
            values => {
              const mapped = mapRoles(values);
              return mapped === null ? null : projectMappedRoles(mapped);
            },
            { roleScales: { x: xScale, y: yScale }, mapRoles, projectMappedRoles },
          ),
          plotArea: { x: 0, y: 0, width: context.width, height: context.height },
        };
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
});
