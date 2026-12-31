import type { Position } from '@retikz/math';
import { describe, expect, it } from 'vitest';

import type { CoordinateFrame, MarkChannels, PositionScale } from '../../src/contract';
import { createCoordinateFrame } from '../../src/contract';
import type { InputPolarCoordinate } from '../../src/providers';
import {
  createCartesian1DCoordinate,
  createCartesianCoordinate,
  createPolar1DCoordinate,
  createPolarCoordinate,
  MARK_REGISTRY,
  resolvePlotScaleRegistry,
} from '../../src/providers';
import { resolveMarkInstances, resolveMarkOperation } from '../../src/resolve/mark';
import { resolvePositionScale } from '../../src/resolve/scale';
import type { IRPlotMark } from '../../src/schemas';
import { IntervalMarkSchema, LinkMarkSchema } from '../../src/schemas';
import { compileAndLowerMark } from '../helpers/mark';

const stubScale: PositionScale = {
  map: value => Number(value),
  domain: [0, 60, 120, 180, 240, 300],
  bandwidth: 60,
  step: 60,
  continuity: 'discrete',
  range: [0, 360],
  ticks: () => ({ values: [], labels: [] }),
};

const polar = (interpolation: 'polar' | 'chord' = 'chord') =>
  createPolarCoordinate({
    center: [0, 0],
    innerRadius: 0,
    outerRadius: 100,
    startAngle: 0,
    endAngle: 360,
    interpolation,
    angularSkeleton: [0, 60, 120, 180, 240, 300],
    primary: stubScale,
    secondary: stubScale,
  });

const area = (points: Array<Position>) =>
  Math.abs(
    points.reduce((sum, point, index) => {
      const next = points[(index + 1) % points.length];
      return sum + point[0] * next[1] - next[0] * point[1];
    }, 0),
  ) / 2;

const lowerGeometry = (mark: IRPlotMark, frame: CoordinateFrame, channels: MarkChannels) => {
  const resolution = resolveMarkOperation(mark, { registry: MARK_REGISTRY });
  return compileAndLowerMark(resolution.operation, resolveMarkInstances(resolution.operation, []), frame, channels);
};

describe('坐标连接几何体', () => {
  it('在中间类别处插入映射半径并反转相同的路径', () => {
    const frame = polar();
    const commands = frame.projectSegment!({ from: [0, 20], to: [120, 80] })!;
    const points = commands
      .filter(
        (cmd): cmd is Extract<typeof cmd, { kind: 'move' | 'line' }> => cmd.kind === 'move' || cmd.kind === 'line',
      )
      .map(cmd => cmd.to);
    expect(points).toHaveLength(3);
    expect(points[1][0]).toBeCloseTo(25);
    expect(points[1][1]).toBeCloseTo(50 * Math.sin(Math.PI / 3));
    const reversedCommands = frame.projectSegment!({ from: [120, 80], to: [0, 20] })!;
    const reversedPoints = reversedCommands
      .filter(
        (cmd): cmd is Extract<typeof cmd, { kind: 'move' | 'line' }> => cmd.kind === 'move' || cmd.kind === 'line',
      )
      .map(cmd => cmd.to);
    expect(reversedPoints).toEqual([...points].reverse());
    const full = frame.projectSegment!({ from: [0, 50], to: [360, 50] })!;
    const fullPoints = full
      .filter(
        (cmd): cmd is Extract<typeof cmd, { kind: 'move' | 'line' }> => cmd.kind === 'move' || cmd.kind === 'line',
      )
      .map(cmd => cmd.to);
    expect(fullPoints).toHaveLength(7);
    expect(fullPoints.at(-1)![0]).toBeCloseTo(fullPoints[0][0]);
    expect(fullPoints.at(-1)![1]).toBeCloseTo(fullPoints[0][1]);
  });

  it('将类别范围保留为一个区域，而显式直角可能会折叠', () => {
    const frame = polar();
    const cell = { x: [60, 240] as [number, number], y: [20, 80] as [number, number] };
    const coordinate = frame.projectCell(cell, { mode: 'coordinate' });
    const screen = frame.projectCell(cell, { mode: 'screen' });
    const coordShape = coordinate?.shape as { type?: string; params?: { points?: Array<Position> } } | undefined;
    const screenShape = screen?.shape as { type?: string; params?: { points?: Array<Position> } } | undefined;
    expect(coordShape?.type).toBe('contour');
    expect(screenShape?.type).toBe('contour');
    if (coordShape?.params?.points && screenShape?.params?.points) {
      expect(coordShape.params.points).toHaveLength(8);
      expect(area(coordShape.params.points)).toBeGreaterThan(1000);
      expect(screenShape.params.points).toHaveLength(4);
      expect(area(screenShape.params.points)).toBeCloseTo(0);
    }
    const full = frame.projectCell({ x: [0, 360], y: [20, 80] });
    const fullShape = full?.shape as { type?: string; params?: { points?: Array<Position> } } | undefined;
    expect(fullShape?.type).toBe('contour');
    if (fullShape?.params?.points) expect(area(fullShape.params.points)).toBeGreaterThan(10000);
  });

  it('保留连续的极弧（闭式 arc）和扇形，螺旋段拟合为 cubic，同时允许直线单元边界', () => {
    const frame = polar('polar');
    const arcCommands = frame.projectSegment!({ from: [0, 50], to: [120, 50] })!;
    expect(arcCommands).toEqual([
      { kind: 'move', to: [50, 0] },
      { kind: 'arc', center: [0, 0], radius: 50, startAngle: 0, endAngle: 120 },
    ]);
    const spiralCommands = frame.projectSegment!({ from: [0, 20], to: [120, 80] })!;
    expect(spiralCommands[0]).toEqual({ kind: 'move', to: [20, 0] });
    expect(spiralCommands.some(cmd => cmd.kind === 'cubic')).toBe(true);
    const cell = { x: [0, 120] as [number, number], y: [20, 80] as [number, number] };
    expect((frame.projectCell(cell)?.shape as { type?: string } | undefined)?.type).toBe('sector');
    expect((frame.projectCell(cell, { mode: 'screen' })?.shape as { type?: string } | undefined)?.type).toBe('contour');
  });

  it('使用自定义坐标功能、默认采样兜底及 projectSegment: null 显式退出', () => {
    const frame = createCoordinateFrame(
      'curved',
      { x: { scale: stubScale }, y: { scale: stubScale } },
      {
        mapRoles: values => [stubScale.map(values[0]), stubScale.map(values[1])],
        projectPoint: values => [values[0], values[1]],
        projectSegment: ({ from, to }) => [
          { kind: 'move', to: [from[0], from[1]] },
          { kind: 'line', to: [50, 90] },
          { kind: 'line', to: [to[0], to[1]] },
        ],
        projectCell: (_cell, options) => ({
          position: [50, 50],
          shape: {
            type: 'contour',
            params: {
              points:
                options?.mode === 'screen'
                  ? [
                      [0, 0],
                      [100, 0],
                      [100, 100],
                      [0, 100],
                    ]
                  : [
                      [0, 0],
                      [50, -30],
                      [100, 0],
                      [100, 100],
                      [0, 100],
                    ],
            },
          },
        }),
      },
    );
    const link = LinkMarkSchema.parse({
      type: 'link',
      encodings: { from: { x: { value: 0 }, y: { value: 0 } }, to: { x: { value: 100 }, y: { value: 0 } } },
      properties: {},
      contributeToDomain: false,
    });
    const output = lowerGeometry(link, frame, {});
    expect(output).toMatchObject({ children: [{ children: [{ to: [0, 0] }, { to: [50, 90] }, { to: [100, 0] }] }] });
    // 未提供 projectSegment 时默认基于 projectPoint 自动采样折叠为直线段
    const { projectSegment: _segment, ...defaultFallbackFrame } = frame;
    expect(lowerGeometry(link, defaultFallbackFrame, {})).toMatchObject({
      children: [{ children: [{ to: [0, 0] }, { to: [100, 0] }] }],
    });
    // 显式 projectSegment: null 时禁止 coordinate 投影并 fail-loud，screen 仍可用
    const disabledSegmentFrame: CoordinateFrame = { ...defaultFallbackFrame, projectSegment: null };
    expect(() => lowerGeometry(link, disabledSegmentFrame, {})).toThrow(/does not support coordinate projection/);
    expect(
      lowerGeometry({ ...link, properties: { ...link.properties, projection: 'screen' } }, disabledSegmentFrame, {}),
    ).toMatchObject({
      children: [{ children: [{ to: [0, 0] }, { to: [100, 0] }] }],
    });
    const interval = IntervalMarkSchema.parse({
      type: 'interval',
      encodings: {
        bounds: { x: { from: { value: 0 }, to: { value: 100 } }, y: { from: { value: 0 }, to: { value: 100 } } },
      },
      properties: { projection: 'screen' },
      contributeToDomain: false,
    });
    expect(lowerGeometry(interval, frame, {})).toMatchObject({
      children: [
        {
          shape: {
            params: {
              points: [
                [0, 0],
                [100, 0],
                [100, 100],
                [0, 100],
              ],
            },
          },
        },
      ],
    });
  });
});

describe('映射角色局部切线', () => {
  const registry = resolvePlotScaleRegistry();
  const scale = resolvePositionScale({ type: 'linear', name: 'x', domain: [0, 360] }, [0, 360], [0, 360], { registry });
  const polarInput: InputPolarCoordinate = {
    center: [0, 0],
    innerRadius: 0,
    outerRadius: 100,
    startAngle: 0,
    endAngle: 360,
    interpolation: 'chord',
    angularSkeleton: [0, 90, 180, 270],
    primary: { ...scale, step: 90 },
    secondary: scale,
  };

  it('直角坐标方向来自映射后参数，与数据 scale 顺序无关', () => {
    const reversed = resolvePositionScale({ type: 'linear', name: 'r', domain: [0, 360] }, [0, 360], [360, 0], {
      registry,
    });
    expect(createCartesianCoordinate(reversed, scale).roles.x.tangentAt([90, 50])).toEqual([1, 0]);
    const horizontal = createCartesian1DCoordinate(scale, 0, [0, 0]);
    expect(horizontal.angle).toBe(0);
    expect(horizontal.origin).toEqual([0, 0]);
    expect(horizontal.roles.x.tangentAt([20])?.[0]).toBeCloseTo(1);
    expect(horizontal.roles.x.tangentAt([20])?.[1]).toBeCloseTo(0);

    const verticalUp = createCartesian1DCoordinate(scale, -90, [10, 100]);
    expect(verticalUp.angle).toBe(-90);
    expect(verticalUp.origin).toEqual([10, 100]);
    expect(verticalUp.projectPoint([0])).toEqual([10, 100]);
    expect(verticalUp.roles.x.tangentAt([20])?.[0]).toBeCloseTo(0);
    expect(verticalUp.roles.x.tangentAt([20])?.[1]).toBeCloseTo(-1);

    const slanted = createCartesian1DCoordinate(scale, 30, [5, 5]);
    expect(slanted.roles.x.tangentAt([20])?.[0]).toBeCloseTo(Math.cos(Math.PI / 6));
    expect(slanted.roles.x.tangentAt([20])?.[1]).toBeCloseTo(Math.sin(Math.PI / 6));
    expect(slanted.roles.x.boundaryNormalAt([20])?.[0]).toBeCloseTo(Math.cos(Math.PI / 6));
    expect(slanted.roles.x.boundaryNormalAt([20])?.[1]).toBeCloseTo(Math.sin(Math.PI / 6));

    const reversed1D = createCartesian1DCoordinate(scale, 180, [100, 0]);
    expect(reversed1D.roles.x.tangentAt([20])?.[0]).toBeCloseTo(-1);
    expect(reversed1D.roles.x.tangentAt([20])?.[1]).toBeCloseTo(0);
  });

  it('一维极坐标与二维圆弧及直弦方向一致，圆心角向无定义', () => {
    const frame = createPolar1DCoordinate({
      center: [0, 0],
      radius: 10,
      startAngle: 0,
      endAngle: 360,
      interpolation: 'polar',
      angularSkeleton: [],
      primary: scale,
    });
    expect(frame.roles.x.tangentAt([90])?.[0]).toBeCloseTo(-10);
    expect(frame.roles.x.tangentAt([90])?.[1]).toBeCloseTo(0);

    const chordFrame = createPolar1DCoordinate({
      center: [0, 0],
      radius: 50,
      startAngle: 0,
      endAngle: 360,
      interpolation: 'chord',
      angularSkeleton: [0, 90, 180, 270],
      primary: polarInput.primary,
    });
    const chordPoint = chordFrame.projectPoint([45]);
    expect(chordPoint?.[0]).toBeCloseTo(25);
    expect(chordPoint?.[1]).toBeCloseTo(25);
    const chordTangent = chordFrame.roles.x.tangentAt([30]);
    expect(chordTangent?.[0]).toBeCloseTo(-Math.SQRT1_2);
    expect(chordTangent?.[1]).toBeCloseTo(Math.SQRT1_2);
    expect(chordFrame.roles.x.tangentAt([90])).toBeNull();

    expect(createPolarCoordinate({ ...polarInput, interpolation: 'polar' }).roles.x.tangentAt([90, 0])).toBeNull();
  });

  it('chord 段内使用弦切向，顶点与闭合接缝不冒充圆弧方向', () => {
    const frame = createPolarCoordinate(polarInput);
    const tangent = frame.roles.x.tangentAt([30, 50]);
    expect(tangent?.[0]).toBeCloseTo(-Math.SQRT1_2);
    expect(tangent?.[1]).toBeCloseTo(Math.SQRT1_2);
    expect(frame.roles.x.tangentAt([90, 50])).toBeNull();
    expect(frame.roles.x.tangentAt([0, 50])).toBeNull();
    const radial = frame.roles.y.tangentAt([30, 50]);
    expect(radial?.[0]).toBeCloseTo(2 / 3);
    expect(radial?.[1]).toBeCloseTo(1 / 3);
  });

  it('反向 sweep 仍按映射后角参数递增定义方向', () => {
    const frame = createPolarCoordinate({
      ...polarInput,
      startAngle: 360,
      endAngle: 0,
      angularSkeleton: [360, 270, 180, 90],
    });
    expect(frame.roles.x.tangentAt([30, 50])?.[0]).toBeCloseTo(-Math.SQRT1_2);
    expect(frame.roles.x.tangentAt([30, 50])?.[1]).toBeCloseTo(Math.SQRT1_2);
  });
});
