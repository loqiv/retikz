import type { IRNode, IRScope } from '@retikz/core';
import type { DataRecord } from '@retikz/data';
import { contourShapeDefinition } from '@retikz/extension';
import { boundsOf, centerOfBounds } from '@retikz/math';
import type { Position } from '@retikz/math';
import { describe, expect, it } from 'vitest';
import { literal, number, object, strictObject } from 'zod';

import type { CoordinateCell, CoordinateFrame, IntervalContext, PositionScale } from '../../src/contract';
import {
  canProjectCell,
  createCoordinateFrame,
  DEFAULT_CURVE_SAMPLES,
  defineChannel,
  defineCoordinate,
  densifyCellContour,
  getChannelField,
  projectCoordinateCell,
} from '../../src/contract';
import type { PlotsLoweringOptions } from '../../src/pipeline/expand';
import { lowerPlotWithDataArtifact } from '../../src/pipeline/expand/lower';
import { lowerMark as lowerMarkDefinition } from '../../src/pipeline/mark';
import {
  buildIntervalContext,
  createCartesianCoordinate,
  createPolarCoordinate,
  MARK_REGISTRY,
} from '../../src/providers';
import type { CartesianCoordinateFrame } from '../../src/providers/coordinate/features/cartesian/types';
import { resolveDatumAnchor, resolveMarkOperation } from '../../src/resolve/mark';
import type { IRPlot, IRPlotIntervalMark } from '../../src/schemas';
import { PlotSchema, PolarInterpolation } from '../../src/schemas';
import { compileTestResult } from '../helpers/compilation';
import { measureLabel } from '../helpers/text-measurement';

type Datasets = Record<string, Array<Record<string, unknown>>>;

const markRegistry = MARK_REGISTRY;

const lowerMark = (mark: IRPlotIntervalMark, rows: Array<DataRecord>, frame: CoordinateFrame) =>
  lowerMarkDefinition(resolveMarkOperation(mark, { registry: markRegistry }).operation, { kind: 'rows', rows }, frame);

const resolveTestDatumAnchor = (
  mark: IRPlotIntervalMark,
  row: DataRecord,
  frame: CoordinateFrame,
  context?: IntervalContext,
) => resolveDatumAnchor(mark, { kind: 'row', row, transformedIndex: 0 }, frame, { registry: markRegistry }, context);

const expandOf = (spec: IRPlot, datasets: Datasets, options: PlotsLoweringOptions): IRScope =>
  lowerPlotWithDataArtifact(spec, datasets, { ...options, textMeasurer: measureLabel }).child as IRScope;

const firstLayer = (spec: IRPlot, datasets: Datasets, options: PlotsLoweringOptions): IRScope =>
  expandOf(spec, datasets, options).children[0] as IRScope;

const nodesOf = (layer: IRScope): Array<IRNode> => {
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

const linearStub = (domain: [number, number], range: [number, number], bandwidth = 0): PositionScale => {
  const [d0, d1] = domain;
  const [r0, r1] = range;

  return {
    coordinate: (value: unknown) =>
      typeof value === 'number' && Number.isFinite(value) ? r0 + ((value - d0) / (d1 - d0)) * (r1 - r0) : NaN,
    domain: () => [d0, d1],
    get bandwidth() {
      return bandwidth;
    },
    get step() {
      return bandwidth;
    },
    ticks: () => ({ ticks: [], labels: [] }) as unknown as ReturnType<PositionScale['ticks']>,
    range: () => [r0, r1],
    setRange: () => undefined,
  };
};

const squarePolarFrame = (interpolation: 'polar' | 'chord', step = 90, startAngle = 0, endAngle = 360) =>
  createPolarCoordinate({
    center: [0, 0],
    innerRadius: 0,
    outerRadius: 100,
    startAngle,
    endAngle,
    interpolation,
    angularSkeleton: startAngle <= endAngle ? [45, 135, 225, 315] : [315, 225, 135, 45],
    primary: linearStub([0, 1], [startAngle, endAngle], step),
    secondary: linearStub([0, 1], [0, 100]),
  });

const WIDTH = 400;

const HEIGHT = 400;

const cartOpts: PlotsLoweringOptions = { layout: { width: WIDTH, height: HEIGHT } };

const cartesianBarSpec = (): IRPlot =>
  PlotSchema.parse({
    namespace: 'plot',
    type: 'plot',
    data: { reference: 'd' },
    coordinate: { type: 'cartesian2D', x: 'cat', y: 'val' },
    scales: [
      { type: 'band', name: 'cat' },
      { type: 'linear', name: 'val' },
    ],
    marks: [{ type: 'interval', encodings: { position: { x: { field: 'm' }, y: { field: 'v' } } } }],
  });

const polarBarSpec = (interpolation?: 'polar' | 'chord', markInterpolation?: 'polar' | 'chord'): IRPlot =>
  PlotSchema.parse({
    namespace: 'plot',
    type: 'plot',
    data: { reference: 'd' },
    coordinate: { type: 'polar2D', x: 'cat', y: 'val', ...(interpolation ? { interpolation } : {}) },
    scales: [
      { type: 'band', name: 'cat' },
      { type: 'linear', name: 'val' },
    ],
    marks: [
      {
        type: 'interval',
        ...(markInterpolation ? { properties: { projection: { interpolation: markInterpolation } } } : {}),
        encodings: { position: { x: { field: 'm' }, y: { field: 'v' } } },
      },
    ],
  });

const calculateContourAabbCenter = (points: ReadonlyArray<Position>): Position | null => {
  if (points.length < 3) return null;
  const bounds = boundsOf(points);
  return bounds === undefined ? null : centerOfBounds(bounds);
};

const curvedFrame = (): CartesianCoordinateFrame => {
  const base = createCartesianCoordinate(linearStub([0, 10], [0, 200], 40), linearStub([0, 10], [200, 0]));
  const projectFn = (px: number, py: number): [number, number] => [px, py + 20 * Math.sin((px / 200) * Math.PI)];

  return {
    ...base,
    projectCell: cell => {
      const points = densifyCellContour(cell, projectFn, { curvedPrimary: true, curvedSecondary: false });
      const position = calculateContourAabbCenter(points);
      return position === null ? null : { position, shape: { type: 'contour', params: { points } } };
    },
  };
};

const firstIntervalMark = (spec: IRPlot): IRPlotIntervalMark => {
  const mark = spec.marks[0];
  if (mark.type !== 'interval') throw new Error('expected interval mark');
  return mark;
};

describe('极坐标映射角色投影', () => {
  it('将离散弦角投影到其相邻的多边形边上', () => {
    const frame = squarePolarFrame(PolarInterpolation.Chord);
    const start = frame.projectPolar(45, 100);
    const end = frame.projectPolar(135, 100);

    expect(start).not.toBeNull();
    expect(end).not.toBeNull();
    expect(frame.projectMappedRoles([67.5, 100])).toEqual([
      (start?.[0] ?? 0) * 0.75 + (end?.[0] ?? 0) * 0.25,
      (start?.[1] ?? 0) * 0.75 + (end?.[1] ?? 0) * 0.25,
    ]);
  });

  it('在圆形投影上保持极弦角和连续弦角', () => {
    const expected = squarePolarFrame(PolarInterpolation.Polar).projectPolar(67.5, 100);

    expect(squarePolarFrame(PolarInterpolation.Polar).projectMappedRoles([67.5, 100])).toEqual(expected);
    expect(squarePolarFrame(PolarInterpolation.Chord, 0).projectMappedRoles([67.5, 100])).toEqual(expected);
  });

  it('在正向和反向扫描中插入循环接缝', () => {
    const expected = [Math.SQRT1_2 * 100, -Math.SQRT1_2 * 50];
    const forward = squarePolarFrame(PolarInterpolation.Chord).projectMappedRoles([337.5, 100]);
    const reversed = squarePolarFrame(PolarInterpolation.Chord, 90, 360, 0).projectMappedRoles([337.5, 100]);

    expect(forward?.[0]).toBeCloseTo(expected[0], 6);
    expect(forward?.[1]).toBeCloseTo(expected[1], 6);
    expect(reversed?.[0]).toBeCloseTo(expected[0], 6);
    expect(reversed?.[1]).toBeCloseTo(expected[1], 6);
  });

  it('使用弦长和多边形边缘深度转换字形范围', () => {
    const frame = squarePolarFrame(PolarInterpolation.Chord);

    expect(frame.adjustmentBoundary.glyphExtentInRoleUnits('x', [67.5, 100], 10)).toBeCloseTo(
      10 / ((Math.SQRT2 * 100) / 90),
      6,
    );
    expect(frame.adjustmentBoundary.glyphExtentInRoleUnits('y', [67.5, 100], 10)).toBeCloseTo(10 / Math.SQRT1_2, 6);
  });
});

describe('projectCell 闭式快路与 chord 轮廓投影', () => {
  it('笛卡尔投影单元返回矩形 Core 几何并透传圆角', () => {
    const frame = createCartesianCoordinate(linearStub([0, 10], [0, 100], 20), linearStub([0, 10], [200, 0]));
    const cell: CoordinateCell = { x: [40, 60], y: [200, 120] };

    expect(frame.projectCell(cell)).toEqual({
      position: [50, 160],
      shape: 'rectangle',
      minimumSize: { width: 20, height: 80 },
    });
    expect(frame.projectCell(cell, { cornerRadius: 4 })).toEqual({
      position: [50, 160],
      shape: 'rectangle',
      minimumSize: { width: 20, height: 80 },
      cornerRadius: 4,
    });
  });

  it('极坐标 projectCell 返回扇区 Core 几何、扇片锚点并透传圆角', () => {
    const frame = createPolarCoordinate({
      center: [200, 200],
      innerRadius: 0,
      outerRadius: 150,
      startAngle: 0,
      endAngle: 360,
      interpolation: PolarInterpolation.Polar,
      angularSkeleton: [0, 90, 180, 270],
      primary: linearStub([0, 1], [0, 360]),
      secondary: linearStub([0, 1], [0, 150]),
    });

    const geometry = frame.projectCell({ x: [30, 90], y: [40, 120] }, { cornerRadius: 5 });
    expect(geometry).not.toBeNull();
    expect(geometry?.position).toEqual([200, 200]);
    expect(geometry?.shape).toEqual({
      type: 'sector',
      params: {
        innerRadius: 40,
        outerRadius: 120,
        startAngle: 30,
        endAngle: 90,
        cornerRadius: 5,
      },
    });
    expect(geometry?.anchor?.[0]).toBeCloseTo(200 + 80 * Math.cos(Math.PI / 3), 6);
    expect(geometry?.anchor?.[1]).toBeCloseTo(200 + 80 * Math.sin(Math.PI / 3), 6);
  });

  it('极坐标 projectCell 的 chord 插值为部分单元格返回直线轮廓', () => {
    const frame = createPolarCoordinate({
      center: [0, 0],
      innerRadius: 0,
      outerRadius: 100,
      startAngle: 0,
      endAngle: 360,
      interpolation: PolarInterpolation.Chord,
      angularSkeleton: [0, 90, 180, 270],
      primary: linearStub([0, 1], [0, 360]),
      secondary: linearStub([0, 1], [0, 100]),
    });

    const geometry = frame.projectCell({ x: [0, 90], y: [40, 100] });
    const shape = geometry?.shape as { type?: string; params?: { points?: Array<[number, number]> } } | undefined;

    expect(shape?.type).toBe('contour');

    const points = shape?.params?.points;
    if (!points) return;

    expect(points).toHaveLength(4);

    const expected = [
      [40, 0],
      [0, 40],
      [0, 100],
      [100, 0],
    ];

    for (let index = 0; index < expected.length; index += 1) {
      expect(points[index][0]).toBeCloseTo(expected[index][0], 9);
      expect(points[index][1]).toBeCloseTo(expected[index][1], 9);
    }
  });

  it('内半径为零时部分单元格的 chord 插值仅使用一次圆心', () => {
    const frame = createPolarCoordinate({
      center: [0, 0],
      innerRadius: 0,
      outerRadius: 100,
      startAngle: 0,
      endAngle: 360,
      interpolation: PolarInterpolation.Chord,
      angularSkeleton: [0, 90, 180, 270],
      primary: linearStub([0, 1], [0, 360]),
      secondary: linearStub([0, 1], [0, 100]),
    });
    const geometry = frame.projectCell({ x: [0, 90], y: [0, 100] });
    const shape = geometry?.shape as { type?: string; params?: { points?: Array<[number, number]> } } | undefined;

    expect(shape?.type).toBe('contour');

    const points = shape?.params?.points;
    if (!points) return;

    expect(points).toHaveLength(3);
    expect(points.filter(point => point[0] === 0 && point[1] === 0)).toHaveLength(1);
  });

  it('整圈扫掠时极坐标 projectCell 的 chord 插值使用结构骨架，零内半径仅返回外多边形，不足三方向返回 null', () => {
    const frame = createPolarCoordinate({
      center: [0, 0],
      innerRadius: 0,
      outerRadius: 100,
      startAngle: 0,
      endAngle: 360,
      interpolation: PolarInterpolation.Chord,
      angularSkeleton: [0, 90, 180, 270],
      primary: linearStub([0, 1], [0, 360]),
      secondary: linearStub([0, 1], [0, 100]),
    });

    const ring = frame.projectCell({ x: [0, 360], y: [40, 100] });
    const ringShape = ring?.shape as { type?: string; params?: { points?: Array<[number, number]> } } | undefined;
    expect(ringShape?.type).toBe('contour');
    if (ringShape?.params?.points) {
      expect(ringShape.params.points).toHaveLength(8);
      expect(new Set(ringShape.params.points.map(point => point.map(value => value.toFixed(6)).join(','))).size).toBe(
        8,
      );
    }

    const disk = frame.projectCell({ x: [0, 360], y: [0, 100] });
    const diskShape = disk?.shape as { type?: string; params?: { points?: Array<[number, number]> } } | undefined;
    expect(diskShape?.type).toBe('contour');
    if (diskShape?.params?.points) {
      expect(diskShape.params.points).toHaveLength(4);
      expect(diskShape.params.points.every(point => Math.hypot(point[0], point[1]) === 100)).toBe(true);
    }

    const degenerate = createPolarCoordinate({
      center: [0, 0],
      innerRadius: 0,
      outerRadius: 100,
      startAngle: 0,
      endAngle: 360,
      interpolation: PolarInterpolation.Chord,
      angularSkeleton: [0, 180],
      primary: linearStub([0, 1], [0, 360]),
      secondary: linearStub([0, 1], [0, 100]),
    });
    expect(degenerate.projectCell({ x: [0, 360], y: [40, 100] })).toBeNull();
  });
});

describe('极坐标 interval projection 覆盖与边界校验', () => {
  it('离散极坐标 interval 默认使用轮廓节点，且标记插值覆盖优先于坐标配置', () => {
    const rows = [
      { m: 'A', v: 3 },
      { m: 'B', v: 6 },
      { m: 'C', v: 9 },
    ];
    const defaultNodes = nodesOf(firstLayer(polarBarSpec(), { d: rows }, cartOpts));
    const polarNodes = nodesOf(firstLayer(polarBarSpec('chord', 'polar'), { d: rows }, cartOpts));
    const chordNodes = nodesOf(firstLayer(polarBarSpec('polar', 'chord'), { d: rows }, cartOpts));

    expect(defaultNodes).toHaveLength(3);
    expect(defaultNodes.every(node => (node.shape as { type?: string } | undefined)?.type === 'contour')).toBe(true);
    expect(polarNodes.every(node => (node.shape as { type?: string } | undefined)?.type === 'sector')).toBe(true);
    expect(chordNodes.every(node => (node.shape as { type?: string } | undefined)?.type === 'contour')).toBe(true);
  });

  it('笛卡尔 interval 拒绝 projection 覆盖，极坐标拒绝非法 projection 字段与值', () => {
    const cartProjection = PlotSchema.parse({
      ...cartesianBarSpec(),
      marks: [
        {
          type: 'interval',
          encodings: { position: { x: { field: 'm' }, y: { field: 'v' } } },
          properties: { projection: { interpolation: 'chord' } },
        },
      ],
    });
    expect(() => firstLayer(cartProjection, { d: [{ m: 'A', v: 3 }] }, cartOpts)).toThrow(
      /projection.*not supported|cartesian2D/i,
    );

    const badInterpolation = PlotSchema.parse({
      ...polarBarSpec(),
      marks: [
        {
          type: 'interval',
          encodings: { position: { x: { field: 'm' }, y: { field: 'v' } } },
          properties: { projection: { interpolation: 'spline' } },
        },
      ],
    });
    const unknownKey = PlotSchema.parse({
      ...polarBarSpec(),
      marks: [
        {
          type: 'interval',
          encodings: { position: { x: { field: 'm' }, y: { field: 'v' } } },
          properties: { projection: { unknownOption: 1 } },
        },
      ],
    });

    expect(() => firstLayer(badInterpolation, { d: [{ m: 'A', v: 3 }] }, cartOpts)).toThrow(
      /invalid cell projection.*polar2D/i,
    );
    expect(() => firstLayer(unknownKey, { d: [{ m: 'A', v: 3 }] }, cartOpts)).toThrow(
      /invalid cell projection.*polar2D/i,
    );
  });
});

describe('densifyCellContour + 曲线 frame → contour 全链路', () => {
  it('忽略投影的非有限坐标且保留有效顶点', () => {
    expect(densifyCellContour({ x: [0, 1], y: [0, 1] }, (x, y) => (x ? [NaN, y] : [x, y]))).toEqual([
      [0, 1],
      [0, 0],
    ]);
  });

  it('单元格轮廓加密后保持密集且闭合', () => {
    const cell: CoordinateCell = { x: [0, 200], y: [200, 100] };
    const projectFn = (px: number, py: number): [number, number] => [px, py + 20 * Math.sin((px / 200) * Math.PI)];
    const points = densifyCellContour(cell, projectFn, { curvedPrimary: true, curvedSecondary: false });

    expect(points.length).toBe(2 * (DEFAULT_CURVE_SAMPLES + 1) + 2);
    expect(points[points.length - 1]).toEqual([0, 200]);

    const mid = points[Math.floor((DEFAULT_CURVE_SAMPLES + 1) / 2)];
    expect(Math.abs(mid[1] - 200)).toBeGreaterThan(1e-6);
  });

  it('densifyCellContour 支持逻辑角点按折线弧长退让倒圆角（不被曲边短采样段钳制，含超大半径钳制与三边退化楔形）', () => {
    // 1. 100×100 正交单元在 17 段细分（段长 ~5.88）下指定 cornerRadius: 10，验证圆角不被短采样段钳制
    const rounded = densifyCellContour({ x: [0, 100], y: [0, 100] }, (x, y) => [x, y], {
      curvedPrimary: true,
      curvedSecondary: true,
      cornerRadius: 10,
    });
    expect(rounded.some(([x, y]) => Math.hypot(x, y) < 1e-6)).toBe(false);
    const cornerArcPoints = rounded.filter(([x, y]) => x <= 10 + 1e-6 && y <= 10 + 1e-6);
    expect(cornerArcPoints.length).toBeGreaterThanOrEqual(5);
    for (const [x, y] of cornerArcPoints) {
      expect(Math.hypot(x - 10, y - 10)).toBeCloseTo(10, 6);
    }

    // 2. 超大 cornerRadius 按边长比例钳制到半边（50），所有点留在 [0, 100]×[0, 100] 内且落在半径 50 圆周上
    const clamped = densifyCellContour({ x: [0, 100], y: [0, 100] }, (x, y) => [x, y], {
      curvedPrimary: true,
      curvedSecondary: true,
      cornerRadius: 80,
    });
    expect(clamped.length).toBeGreaterThanOrEqual(16);
    for (const [x, y] of clamped) {
      expect(x).toBeGreaterThanOrEqual(-1e-6);
      expect(x).toBeLessThanOrEqual(100 + 1e-6);
      expect(y).toBeGreaterThanOrEqual(-1e-6);
      expect(y).toBeLessThanOrEqual(100 + 1e-6);
      expect(Math.hypot(x - 50, y - 50)).toBeCloseTo(50, 5);
    }

    // 3. 底边折叠为单点的 90° 极坐标楔形（3 条有效边）仍正常对 3 个逻辑角点倒圆角
    const wedge = densifyCellContour(
      { x: [0, Math.PI / 2], y: [0, 100] },
      (angle, radius) => [radius * Math.cos(angle), radius * Math.sin(angle)],
      { curvedPrimary: true, curvedSecondary: false, cornerRadius: 8 },
    );
    expect(wedge.some(([x, y]) => Math.hypot(x, y) < 1e-6)).toBe(false);
    expect(wedge.some(([x, y]) => x > 0 && x < 10 && y > 0 && y < 10)).toBe(true);
  });

  it('自定义 interval 缺少 roleScales 时明确报错', () => {
    const custom = createCoordinateFrame('curved-cell', ['x', 'y'], values => [Number(values[0]), Number(values[1])], {
      projectCell: (cell: CoordinateCell) => {
        const points = densifyCellContour(cell, (p, s) => [p, s], { curvedPrimary: false, curvedSecondary: false });
        const position = calculateContourAabbCenter(points);
        return position === null ? null : { position, shape: { type: 'contour', params: { points } } };
      },
    });
    const mark = firstIntervalMark(cartesianBarSpec());

    expect(() => lowerMark(mark, [{ m: 2, v: 3 }], custom)).toThrow(/not supported|interval|custom/i);
  });

  it('曲线坐标框架的 interval 下沉为轮廓节点，位置为各点 AABB 中心', () => {
    const mark = firstIntervalMark(cartesianBarSpec());
    const rows = [
      { m: 2, v: 3 },
      { m: 6, v: 6 },
    ];
    const layer = lowerMark(mark, rows, curvedFrame()) as IRScope;
    const nodes = nodesOf(layer);

    expect(nodes).toHaveLength(2);

    for (const node of nodes) {
      const shape = node.shape as { type?: string; params?: { points?: Array<[number, number]> } } | undefined;
      expect(shape?.type).toBe('contour');
      const points = shape?.params?.points ?? [];
      expect(points.length).toBeGreaterThanOrEqual(4);

      let minX = Infinity;
      let minY = Infinity;
      let maxX = -Infinity;
      let maxY = -Infinity;
      for (const [x, y] of points) {
        minX = Math.min(minX, x);
        minY = Math.min(minY, y);
        maxX = Math.max(maxX, x);
        maxY = Math.max(maxY, y);
      }
      const position = node.position as [number, number];
      expect(position[0]).toBeCloseTo((minX + maxX) / 2, 9);
      expect(position[1]).toBeCloseTo((minY + maxY) / 2, 9);
    }
  });

  it('轮廓 interval 节点可被路径连接并编译', () => {
    const mark = firstIntervalMark(cartesianBarSpec());
    const rows = [{ m: 4, v: 3 }];
    const layer = lowerMark(mark, rows, curvedFrame()) as IRScope;
    const node: IRNode = { ...nodesOf(layer)[0], id: 'bar0' };
    const start: [number, number] = [-200, -200];
    const scene = {
      version: 1 as const,
      type: 'scene' as const,
      children: [
        {
          type: 'scope' as const,
          children: [node],
          defaults: {
            node: {
              style: { strokeWidth: 0 },
              layout: { padding: 0 },
            },
          },
        },
        {
          type: 'path' as const,
          children: [
            { type: 'step' as const, kind: 'move' as const, to: start },
            { type: 'step' as const, kind: 'line' as const, to: { id: 'bar0' } },
          ],
        },
      ],
    };

    expect(compileTestResult(scene, { shapes: [contourShapeDefinition] }).scene).toBeTruthy();
  });
});

describe('默认二维采样兜底与 resolveDatumAnchor 同源', () => {
  it('TC-01/02/03: 二维帧未实现 projectCell 时通过 projectMappedRoles 自动采样生成闭合 contour、支持 straight 圆角并跳过退化单元', () => {
    const xScale = linearStub([0, 10], [0, 200], 40);
    const yScale = linearStub([0, 10], [200, 0]);
    const warp = ([px, py]: ReadonlyArray<number>): [number, number] | null =>
      Number.isFinite(px) && Number.isFinite(py) ? [px, py + 15 * Math.sin((px / 200) * Math.PI)] : null;
    const frame = createCoordinateFrame(
      'warp-2d',
      ['x', 'y'],
      values => warp([xScale.coordinate(values[0]), yScale.coordinate(values[1])]),
      {
        roleScales: { x: xScale, y: yScale },
        mapRoles: values => [xScale.coordinate(values[0]), yScale.coordinate(values[1])],
        projectMappedRoles: warp,
      },
    );

    expect(canProjectCell(frame)).toBe(true);

    // TC-01: 默认 coordinate 连接按 DEFAULT_CURVE_SAMPLES 沿四边采样生成闭合 contour
    const curved = projectCoordinateCell(frame, { x: [20, 80], y: [200, 100] });
    const curvedShape = curved?.shape as
      | { type?: string; params?: { points?: Array<[number, number]>; cornerRadius?: number } }
      | undefined;
    expect(curvedShape?.type).toBe('contour');
    expect(curvedShape?.params?.points?.length).toBe(4 * (DEFAULT_CURVE_SAMPLES + 1));
    expect(curvedShape?.params?.cornerRadius).toBeUndefined();
    expect(curved?.position).toEqual(calculateContourAabbCenter(curvedShape!.params!.points!)!);

    // 默认 coordinate 连接带 cornerRadius 时在逻辑角点按弧长退让烘焙圆弧，且不把 cornerRadius 透传到 Core contour
    const curvedRounded = projectCoordinateCell(frame, { x: [20, 80], y: [200, 100] }, { cornerRadius: 6 });
    const curvedRoundedShape = curvedRounded?.shape as
      | { type?: string; params?: { points?: Array<[number, number]>; cornerRadius?: number } }
      | undefined;
    expect(curvedRoundedShape?.type).toBe('contour');
    expect(curvedRoundedShape?.params?.cornerRadius).toBeUndefined();
    const sharpBottomLeft = warp([20, 200])!;
    expect(
      curvedRoundedShape?.params?.points?.some(
        ([x, y]) => Math.hypot(x - sharpBottomLeft[0], y - sharpBottomLeft[1]) < 1e-4,
      ),
    ).toBe(false);

    // TC-02: connection: 'straight' 生成 4 顶点闭合 contour 并透传 cornerRadius
    const straight = projectCoordinateCell(
      frame,
      { x: [20, 80], y: [200, 100] },
      { connection: 'straight', cornerRadius: 6 },
    );
    const straightShape = straight?.shape as
      | { type?: string; params?: { points?: Array<[number, number]>; cornerRadius?: number } }
      | undefined;
    expect(straightShape?.type).toBe('contour');
    expect(straightShape?.params?.points).toHaveLength(4);
    expect(straightShape?.params?.cornerRadius).toBe(6);

    // 非标准角色序 ['y', 'x'] 与 ['x', 'z'] 必须按 frame.roles 顺序传给 projectMappedRoles
    const swappedFrame = createCoordinateFrame('swapped-2d', ['y', 'x'], () => null, {
      projectMappedRoles: ([first, second]) => [first * 10, second],
    });
    const swappedCell = projectCoordinateCell(swappedFrame, { y: [1, 2], x: [50, 60] }, { connection: 'straight' });
    const swappedPoints = (swappedCell?.shape as { params?: { points?: Array<[number, number]> } } | undefined)?.params
      ?.points;
    expect(swappedPoints).toEqual([
      [20, 50],
      [20, 60],
      [10, 60],
      [10, 50],
    ]);

    const xzFrame = createCoordinateFrame('xz-2d', ['x', 'z'], () => null, {
      projectMappedRoles: ([x, z]) => [x, z],
    });
    const xzCell = projectCoordinateCell(xzFrame, { x: [10, 30], z: [40, 80] }, { connection: 'straight' });
    expect(xzCell?.position).toEqual([20, 60]);

    // 端到端通过 IntervalMark 消费默认兜底
    const mark = PlotSchema.parse({
      ...cartesianBarSpec(),
      marks: [
        {
          type: 'interval',
          encodings: { position: { x: { field: 'm' }, y: { field: 'v' } } },
          properties: { connection: 'straight', cornerRadius: 6 },
        },
      ],
    }).marks[0] as IRPlotIntervalMark;
    const layer = lowerMark(mark, [{ m: 2, v: 5 }], frame) as IRScope;
    const nodes = nodesOf(layer);
    expect(nodes).toHaveLength(1);
    expect(nodes[0].shape).toMatchObject({ type: 'contour', params: { cornerRadius: 6 } });
    expect(nodes[0].cornerRadius).toBeUndefined();

    // TC-03: 部分/全部点投影非有限导致有效顶点 < 3 时返回 null，IntervalMark 跳过不产非法节点
    const partialFrame = createCoordinateFrame(
      'partial-2d',
      ['x', 'y'],
      values => [Number(values[0]), Number(values[1])],
      {
        roleScales: { x: xScale, y: yScale },
        projectMappedRoles: ([px, py]) => (px > 50 ? null : [px, py]),
      },
    );
    expect(projectCoordinateCell(partialFrame, { x: [60, 80], y: [200, 100] })).toBeNull();
    expect(lowerMark(firstIntervalMark(cartesianBarSpec()), [{ m: 5, v: 4 }], partialFrame)).toBeNull();
  });

  it('TC-04: supportsCellProjection: false 或缺少 projectMappedRoles 且无 projectCell 时 fail-loud', () => {
    const xScale = linearStub([0, 10], [0, 200], 40);
    const yScale = linearStub([0, 10], [200, 0]);
    const disabledFrame = createCoordinateFrame('disabled-cell', ['x', 'y'], () => [0, 0], {
      roleScales: { x: xScale, y: yScale },
      projectMappedRoles: ([px, py]) => [px, py],
      supportsCellProjection: false,
    });
    expect(canProjectCell(disabledFrame)).toBe(false);
    expect(() => lowerMark(firstIntervalMark(cartesianBarSpec()), [{ m: 2, v: 3 }], disabledFrame)).toThrow(
      /disabled-cell|not supported/i,
    );
  });

  it('TC-07: 自定义 projectCell 返回开放 Core IRShapeValue 与显式 anchor 时原样透传且与 resolveDatumAnchor 一致', () => {
    const xScale = linearStub([0, 10], [0, 200], 40);
    const yScale = linearStub([0, 10], [200, 0]);
    const customAnchor: [number, number] = [77, 88];
    const customFrame = createCoordinateFrame('hex-cell', ['x', 'y'], () => [0, 0], {
      roleScales: { x: xScale, y: yScale },
      projectCell: () => ({
        position: [50, 60],
        anchor: customAnchor,
        shape: { type: 'polygon', params: { sides: 6 } },
        minimumSize: { width: 24, height: 24 },
      }),
    });
    const mark = firstIntervalMark(cartesianBarSpec());
    const rows = [{ m: 2, v: 3 }];
    const nodes = nodesOf(lowerMark(mark, rows, customFrame) as IRScope);
    expect(nodes).toHaveLength(1);
    expect(nodes[0].position).toEqual([50, 60]);
    expect(nodes[0].shape).toEqual({ type: 'polygon', params: { sides: 6 } });
    expect(nodes[0].layout?.minimumSize).toEqual({ width: 24, height: 24 });
    expect(resolveTestDatumAnchor(mark, rows[0], customFrame, buildIntervalContext(mark, customFrame, rows))).toEqual(
      customAnchor,
    );
  });

  it('resolveDatumAnchor 在笛卡尔与曲线坐标下与 lowerMark 节点位置同源', () => {
    const mark = firstIntervalMark(cartesianBarSpec());
    const rows = [
      { m: 2, v: 3 },
      { m: 6, v: 6 },
    ];
    for (const frame of [
      createCartesianCoordinate(linearStub([0, 10], [0, 200], 40), linearStub([0, 10], [200, 0])),
      curvedFrame(),
    ]) {
      const ctx = buildIntervalContext(mark, frame, rows);
      const nodes = nodesOf(lowerMark(mark, rows, frame) as IRScope);
      rows.forEach((row, index) => {
        const anchor = resolveTestDatumAnchor(mark, row, frame, ctx);
        const position = nodes[index].position as [number, number];
        expect(anchor).not.toBeNull();
        expect(anchor![0]).toBeCloseTo(position[0], 9);
        expect(anchor![1]).toBeCloseTo(position[1], 9);
      });
    }
  });
});

describe('自定义坐标系 projectCell 与伴生通道扩展', () => {
  it('缺少 projectMappedRoles 且无 projectCell 的自定义坐标系上 interval 明确报错', () => {
    const spec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      scales: [],
      coordinate: { type: 'noproj' },
      marks: [{ type: 'interval', encodings: { position: { x: { field: 'm' }, y: { field: 'v' } } } }],
    });
    const options: PlotsLoweringOptions = {
      layout: { width: WIDTH, height: HEIGHT },
      definitions: {
        coordinates: [
          defineCoordinate({
            type: 'noproj',
            schema: object({
              type: literal('noproj').describe('Discriminator: no-project-cell custom coordinate operation'),
            }),
            roles: ['x', 'y'],
            resolve: (_operation, ctx) => {
              const xValues = ctx.collectRoleValues('x');
              const yValues = ctx.collectRoleValues('y');
              const xScale = ctx.buildPositionScale(ctx.resolveScaleForRole('x', undefined, xValues), xValues, [
                0,
                ctx.width,
              ]);
              const yScale = ctx.buildPositionScale(ctx.resolveScaleForRole('y', undefined, yValues), yValues, [
                ctx.height,
                0,
              ]);

              return {
                frame: createCoordinateFrame('noproj', ['x', 'y'], values => {
                  const x = xScale.coordinate(values[0]);
                  const y = yScale.coordinate(values[1]);
                  return Number.isFinite(x) && Number.isFinite(y) ? [x, y] : null;
                }),
                plotArea: { x: 0, y: 0, width: ctx.width, height: ctx.height },
              };
            },
          }),
        ],
      },
    };

    expect(() => expandOf(spec, { d: [{ m: 1, v: 3 }] }, options)).toThrow(/noproj|projectCell|not supported/i);
  });

  it('带 projectCell 的自定义坐标系支持 contour 间隔下沉与分组子分带', () => {
    const curvedCoord = defineCoordinate({
      type: 'curved-cell',
      schema: object({
        type: literal('curved-cell').describe('Discriminator: project-cell custom coordinate operation'),
      }),
      roles: ['x', 'y'],
      resolve: (_operation, ctx) => {
        const xValues = ctx.collectRoleValues('x');
        const yValues = ctx.collectRoleValues('y');
        const xScale = ctx.buildPositionScale(ctx.resolveScaleForRole('x', undefined, xValues), xValues, [
          0,
          ctx.width,
        ]);
        const yScale = ctx.buildPositionScale(ctx.resolveScaleForRole('y', undefined, yValues), yValues, [
          ctx.height,
          0,
        ]);

        const projectRoles = (values: ReadonlyArray<unknown>): [number, number] | null => {
          const x = xScale.coordinate(values[0]);
          const y = yScale.coordinate(values[1]);
          return Number.isFinite(x) && Number.isFinite(y) ? [x, y + 16 * Math.sin((x / ctx.width) * Math.PI)] : null;
        };

        return {
          frame: createCoordinateFrame('curved-cell', ['x', 'y'], projectRoles, {
            roleScales: { x: xScale, y: yScale },
            projectCell: cell => {
              const points = densifyCellContour(cell, (x, y) => [x, y + 16 * Math.sin((x / ctx.width) * Math.PI)], {
                curvedPrimary: true,
              });
              const position = calculateContourAabbCenter(points);
              return position === null ? null : { position, shape: { type: 'contour', params: { points } } };
            },
          }),
          plotArea: { x: 0, y: 0, width: ctx.width, height: ctx.height },
        };
      },
    });
    const options: PlotsLoweringOptions = {
      layout: { width: WIDTH, height: HEIGHT },
      definitions: { coordinates: [curvedCoord] },
    };

    const singleSpec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      scales: [],
      coordinate: { type: 'curved-cell' },
      marks: [{ type: 'interval', encodings: { position: { x: { field: 'x' }, y: { field: 'y' } } } }],
    });
    const node = nodesOf(firstLayer(singleSpec, { d: [{ x: 3, y: 4 }] }, options))[0];
    const shape = node.shape as { type?: string; params?: { points?: Array<[number, number]> } } | undefined;
    expect(shape?.type).toBe('contour');
    expect(shape?.params?.points?.length ?? 0).toBeGreaterThanOrEqual(4);

    const groupedSpec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      scales: [],
      coordinate: { type: 'curved-cell' },
      marks: [
        {
          type: 'interval',
          encodings: {
            series: 'series',
            bounds: { x: { group: 'series' } },
            position: { x: { field: 'x' }, y: { field: 'y' } },
          },
        },
      ],
    });
    const groupedNodes = nodesOf(
      firstLayer(
        groupedSpec,
        {
          d: [
            { x: 'A', y: 4, series: 'left' },
            { x: 'A', y: 6, series: 'right' },
          ],
        },
        options,
      ),
    );
    expect(groupedNodes).toHaveLength(2);
    expect((groupedNodes[0].position as [number, number])[0]).toBeLessThan(
      (groupedNodes[1].position as [number, number])[0],
    );
  });

  it('自定义坐标系通过 projectionSchemas、伴生 channels 与 cellProjectionChannels 与内置坐标系走同一契约', () => {
    const liftCoordinate = defineCoordinate({
      type: 'lift-cell',
      schema: object({ type: literal('lift-cell') }),
      roles: ['x', 'y'],
      projectionSchemas: {
        cell: strictObject({
          lift: number().min(0).optional(),
        }),
      },
      channels: [
        defineChannel<number>({
          channel: 'lift.amount',
          resolve: (_ctx, binding) => {
            const field = getChannelField(binding);
            return {
              resolver: row => {
                const value = Number(row[field]);
                return Number.isFinite(value) && value >= 0 ? value : undefined;
              },
            };
          },
        }),
      ],
      cellProjectionChannels: { 'lift.amount': 'lift' },
      resolve: (_operation, ctx) => {
        const xValues = ctx.collectRoleValues('x');
        const yValues = ctx.collectRoleValues('y');
        const xScale = ctx.buildPositionScale(ctx.resolveScaleForRole('x', undefined, xValues), xValues, [
          0,
          ctx.width,
        ]);
        const yScale = ctx.buildPositionScale(ctx.resolveScaleForRole('y', undefined, yValues), yValues, [
          ctx.height,
          0,
        ]);
        const projectRoles = (values: ReadonlyArray<unknown>): [number, number] | null => {
          const x = xScale.coordinate(values[0]);
          const y = yScale.coordinate(values[1]);
          return Number.isFinite(x) && Number.isFinite(y) ? [x, y] : null;
        };

        return {
          frame: createCoordinateFrame('lift-cell', ['x', 'y'], projectRoles, {
            roleScales: { x: xScale, y: yScale },
            projectCell: (cell, options) => {
              const lift = typeof options?.params?.lift === 'number' ? options.params.lift : 0;
              const points = densifyCellContour(cell, (x, y) => [x, y - lift]);
              const position = calculateContourAabbCenter(points);
              return position === null ? null : { position, shape: { type: 'contour', params: { points } } };
            },
          }),
          plotArea: { x: 0, y: 0, width: ctx.width, height: ctx.height },
        };
      },
    });

    const options: PlotsLoweringOptions = {
      layout: { width: WIDTH, height: HEIGHT },
      definitions: { coordinates: [liftCoordinate] },
    };
    const rows = [
      { x: 'A', y: 4, extra: 0 },
      { x: 'B', y: 4, extra: 25 },
    ];
    const spec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      scales: [],
      coordinate: { type: 'lift-cell' },
      marks: [
        {
          type: 'interval',
          encodings: {
            position: { x: { field: 'x' }, y: { field: 'y' } },
            channels: { 'lift.amount': 'extra' },
          },
          properties: { projection: { lift: 10 } },
        },
      ],
    });

    const nodes = nodesOf(firstLayer(spec, { d: rows }, options));
    expect(nodes).toHaveLength(2);
    const posA = nodes[0].position as [number, number];
    const posB = nodes[1].position as [number, number];
    expect(posA[1] - posB[1]).toBeCloseTo(25, 6);

    const invalidProjection = PlotSchema.parse({
      ...spec,
      marks: [
        {
          type: 'interval',
          encodings: { position: { x: { field: 'x' }, y: { field: 'y' } } },
          properties: { projection: { lift: -5 } },
        },
      ],
    });
    expect(() => firstLayer(invalidProjection, { d: rows }, options)).toThrow(/invalid cell projection.*lift-cell/i);

    const wrongCoordinateChannel = PlotSchema.parse({
      ...cartesianBarSpec(),
      marks: [
        {
          type: 'interval',
          encodings: {
            position: { x: { field: 'x' }, y: { field: 'y' } },
            channels: { 'lift.amount': 'extra' },
          },
        },
      ],
    });
    expect(() => firstLayer(wrongCoordinateChannel, { d: rows }, options)).toThrow(/lift\.amount.*lift-cell/i);

    const wrongMarkChannel = PlotSchema.parse({
      ...spec,
      marks: [
        {
          type: 'point',
          encodings: {
            position: { x: { field: 'x' }, y: { field: 'y' } },
            channels: { 'lift.amount': 'extra' },
          },
        },
      ],
    });
    expect(() => firstLayer(wrongMarkChannel, { d: rows }, options)).toThrow(/lift\.amount.*interval/i);
  });
});
