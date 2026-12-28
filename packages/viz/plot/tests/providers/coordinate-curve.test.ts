import type { IRStep, PathCommand } from '@retikz/core';
import type { Position } from '@retikz/math';
import { DEG_TO_RAD } from '@retikz/math';
import { describe, expect, it } from 'vitest';

import type { CoordinateFrame, CoordinateGuideCapability, PositionScale } from '../../src/contract';
import { createCoordinateFrame } from '../../src/contract';
import { RetikzPlotError } from '../../src/error';
import {
  assertRibbonCommandsCompatible,
  canProjectGridLine,
  canProjectPolyline,
  canProjectSegment,
  hasDrawablePathCommands,
  isSingleStraightLineCommands,
  materializeOpenPathCommands,
  projectCoordinateCell,
  projectCoordinateGridLine,
  projectCoordinatePolyline,
  projectCoordinateSegment,
  reversePathCommands,
  sampleCurveCommands,
  stitchPathCommands,
} from '../../src/geometry';
import { appendReturnPathSteps, pathCommandsToSteps } from '../../src/pipeline/lower';
import { compileTestResult } from '../helpers/compilation';

const unitVector = (dx: number, dy: number): Position => {
  const len = Math.hypot(dx, dy);
  return len > 0 ? [dx / len, dy / len] : [0, 0];
};

const evalCubic = (p0: Position, c1: Position, c2: Position, p3: Position, u: number): Position => {
  const m = 1 - u;
  const m2 = m * m;
  const u2 = u * u;
  return [
    m2 * m * p0[0] + 3 * m2 * u * c1[0] + 3 * m * u2 * c2[0] + u2 * u * p3[0],
    m2 * m * p0[1] + 3 * m2 * u * c1[1] + 3 * m * u2 * c2[1] + u2 * u * p3[1],
  ];
};

const stubScale = (range: [number, number]): PositionScale => ({
  map: value => (typeof value === 'number' ? value : Number.NaN),
  bandwidth: 0,
  step: 0,
  continuity: 'continuous',
  domain: [0, 10],
  range: [...range],
  ticks: () => ({ values: [0, 5, 10], labels: ['0', '5', '10'] }),
});

describe('ADR-036 统一坐标曲线采样、拟合与下沉契约', () => {
  describe('sampleCurveCommands', () => {
    it('共线单调曲线折叠为单段 [move, line]，回折线与闭环不误折叠，非法 samples 抛 RetikzPlotError', () => {
      const straight = sampleCurveCommands(t => [10 + 90 * t, 20 + 60 * t]);
      expect(straight).toEqual([
        { kind: 'move', to: [10, 20] },
        { kind: 'line', to: [100, 80] },
      ]);
      expect(isSingleStraightLineCommands(straight!)).toBe(true);

      // 回折共线（0 -> 100 -> 0）不得折叠为起止直连
      const foldBack = sampleCurveCommands(t => [4 * t * (1 - t) * 100, 0], { samples: 8 });
      expect(foldBack).not.toBeNull();
      expect(foldBack!.length).toBeGreaterThan(2);

      // 首尾重合闭环不得折叠为直线
      const closedRing = sampleCurveCommands(
        t => [50 + 40 * Math.cos(t * Math.PI * 2), 50 + 40 * Math.sin(t * Math.PI * 2)],
        { samples: 12, closed: true },
      );
      expect(closedRing).not.toBeNull();
      expect(closedRing!.some(command => command.kind === 'cubic')).toBe(true);
      expect(closedRing!.at(-1)?.kind).toBe('close');

      for (const bad of [-1, 1.5, Number.NaN, Number.POSITIVE_INFINITY, 4097, Number.MAX_SAFE_INTEGER]) {
        expect(() => sampleCurveCommands(t => [t * 10, t * 10], { samples: bad })).toThrow(RetikzPlotError);
      }
    });

    it('向心 Catmull-Rom 拟合经过每个采样节点、保持内节点与周期闭合首尾单位切向连续，并支持 polyline 与空洞切分', () => {
      const samples = 8;
      const sampleParabola = (t: number): Position => [t * 200, 120 - 80 * (1 - (2 * t - 1) ** 2)];
      const smooth = sampleCurveCommands(sampleParabola, { samples });
      expect(smooth).not.toBeNull();
      expect(smooth![0]).toEqual({ kind: 'move', to: sampleParabola(0) });

      const cubics = smooth!.slice(1);
      expect(cubics).toHaveLength(samples + 1);
      expect(cubics.every(command => command.kind === 'cubic')).toBe(true);

      // 每段 cubic.to 精确命中对应采样节点，且相邻内节点两侧单位切向一致
      for (let i = 0; i < cubics.length; i += 1) {
        const expected = sampleParabola((i + 1) / (samples + 1));
        const current = cubics[i] as Extract<PathCommand, { kind: 'cubic' }>;
        expect(current.to[0]).toBeCloseTo(expected[0], 6);
        expect(current.to[1]).toBeCloseTo(expected[1], 6);

        if (i + 1 < cubics.length) {
          const next = cubics[i + 1] as Extract<PathCommand, { kind: 'cubic' }>;
          const incoming = unitVector(current.to[0] - current.control2[0], current.to[1] - current.control2[1]);
          const outgoing = unitVector(next.control1[0] - current.to[0], next.control1[1] - current.to[1]);
          expect(Math.hypot(incoming[0] - outgoing[0], incoming[1] - outgoing[1])).toBeLessThan(1e-6);
        }
      }

      // 周期闭合环首尾接缝处单位切向连续
      const closedEllipse = sampleCurveCommands(
        t => [100 + 80 * Math.cos(t * Math.PI * 2), 100 + 40 * Math.sin(t * Math.PI * 2)],
        { samples: 12, closed: true },
      )!;
      expect(closedEllipse[0].kind).toBe('move');
      expect(closedEllipse.at(-1)?.kind).toBe('close');
      const startPoint = (closedEllipse[0] as Extract<PathCommand, { kind: 'move' }>).to;
      const firstCubic = closedEllipse[1] as Extract<PathCommand, { kind: 'cubic' }>;
      const lastCubic = closedEllipse[closedEllipse.length - 2] as Extract<PathCommand, { kind: 'cubic' }>;
      const wrapIn = unitVector(startPoint[0] - lastCubic.control2[0], startPoint[1] - lastCubic.control2[1]);
      const wrapOut = unitVector(firstCubic.control1[0] - startPoint[0], firstCubic.control1[1] - startPoint[1]);
      expect(Math.hypot(wrapIn[0] - wrapOut[0], wrapIn[1] - wrapOut[1])).toBeLessThan(1e-6);

      // fit: 'polyline' 直接输出全部采样点的 line 序列，不对共线点折叠
      const poly = sampleCurveCommands(sampleParabola, { samples: 4, fit: 'polyline' })!;
      expect(poly.map(command => command.kind)).toEqual(['move', 'line', 'line', 'line', 'line', 'line']);
      const collinearPoly = sampleCurveCommands(t => [10 + 90 * t, 20 + 60 * t], { samples: 4, fit: 'polyline' })!;
      expect(collinearPoly.map(command => command.kind)).toEqual(['move', 'line', 'line', 'line', 'line', 'line']);

      // 中间 null / 非有限采样切分为独立开放子路径，且即使 closed: true 也不跨空洞连弦或发 close
      const gapped = sampleCurveCommands(t => (t > 0.4 && t < 0.6 ? null : [t * 200, Math.sin(t * Math.PI) * 50]), {
        samples: 10,
        closed: true,
      });
      expect(gapped).not.toBeNull();
      expect(gapped!.filter(command => command.kind === 'move')).toHaveLength(2);
      expect(gapped!.some(command => command.kind === 'close')).toBe(false);

      // 单点或全空返回 null
      expect(sampleCurveCommands(() => [10, 10], { samples: 4 })).toBeNull();
      expect(sampleCurveCommands(() => null, { samples: 4 })).toBeNull();
      expect(sampleCurveCommands(t => (t === 0.5 ? [10, 20] : [Number.NaN, 0]), { samples: 2 })).toBeNull();
    });
  });

  describe('canProjectSegment / projectCoordinateSegment 与 canProjectPolyline / projectCoordinatePolyline', () => {
    it('任意维度（1D / 2D / 3D）默认参数采样拟合，支持闭式覆写与显式禁用 fail-loud', () => {
      // 1D 曲线帧
      const frame1D = createCoordinateFrame(
        'curve1d',
        { x: {} },
        {
          mapRoles: ([x]) => (typeof x === 'number' ? [x] : null),
          projectPoint: ([u]) => [u, 50 + 30 * Math.sin(u / 30)],
        },
      );
      expect(canProjectSegment(frame1D)).toBe(true);
      expect(canProjectPolyline(frame1D)).toBe(true);
      const seg1D = projectCoordinateSegment(frame1D, { from: [0], to: [120] });
      expect(seg1D).not.toBeNull();
      expect(seg1D!.some(command => command.kind === 'cubic')).toBe(true);

      // 3D 螺旋投影帧（斜投影）
      const frame3D = createCoordinateFrame(
        'helix3d',
        { x: {}, y: {}, z: {} },
        {
          mapRoles: () => null,
          projectPoint: ([u, v, w]) => [u + 0.4 * w + 20 * Math.cos(w / 25), v - 0.3 * w + 15 * Math.sin(w / 25)],
        },
      );
      expect(canProjectSegment(frame3D)).toBe(true);
      const seg3D = projectCoordinateSegment(frame3D, { from: [0, 0, 0], to: [100, 40, 120] });
      expect(seg3D).not.toBeNull();
      expect(seg3D![0].kind).toBe('move');
      expect(seg3D!.some(command => command.kind === 'cubic')).toBe(true);
      const poly3D = projectCoordinatePolyline(
        frame3D,
        [
          [0, 0, 0],
          [50, 20, 60],
          [100, 0, 120],
        ],
        { closed: true },
      );
      expect(poly3D).not.toBeNull();
      expect(poly3D!.filter(command => command.kind === 'move')).toHaveLength(1);
      expect(poly3D!.at(-1)?.kind).toBe('close');

      // 维度不匹配或非有限端点返回 null
      expect(projectCoordinateSegment(frame3D, { from: [0, 0], to: [1, 2, 3] })).toBeNull();
      expect(projectCoordinateSegment(frame3D, { from: [0, Number.NaN, 0], to: [1, 2, 3] })).toBeNull();
      expect(projectCoordinatePolyline(frame3D, [[0, 0, 0]])).toBeNull();

      // 闭式 projectSegment / projectPolyline 优先
      const customSegmentCommands: ReadonlyArray<PathCommand> = [
        { kind: 'move', to: [0, 0] },
        { kind: 'quad', control: [50, 80], to: [100, 0] },
      ];
      const overrideFrame = createCoordinateFrame(
        'override2d',
        { x: {}, y: {} },
        {
          mapRoles: () => null,
          projectPoint: ([u, v]) => [u, v],
          projectSegment: () => customSegmentCommands,
          projectPolyline: () => [
            { kind: 'move', to: [1, 2] },
            { kind: 'line', to: [3, 4] },
          ],
        },
      );
      expect(projectCoordinateSegment(overrideFrame, { from: [0, 0], to: [100, 0] })).toBe(customSegmentCommands);
      expect(
        projectCoordinatePolyline(overrideFrame, [
          [0, 0],
          [1, 1],
        ]),
      ).toEqual([
        { kind: 'move', to: [1, 2] },
        { kind: 'line', to: [3, 4] },
      ]);
      // 顶点不足 2 个时在调用覆写前直接返回 null
      expect(projectCoordinatePolyline(overrideFrame, [[0, 0]])).toBeNull();

      // 连续重复映射顶点自动跳过而不产生假断点或抑制闭合
      const curved2D = createCoordinateFrame(
        'arch2d',
        { x: {}, y: {} },
        {
          mapRoles: () => null,
          projectPoint: ([u, v]) => [u, v - 20 * Math.sin((u / 100) * Math.PI)],
        },
      );
      const dedupedPoly = projectCoordinatePolyline(
        curved2D,
        [
          [0, 50],
          [50, 50],
          [50, 50],
          [100, 50],
        ],
        { closed: true },
      );
      expect(dedupedPoly).not.toBeNull();
      expect(dedupedPoly!.filter(command => command.kind === 'move')).toHaveLength(1);
      expect(dedupedPoly!.at(-1)?.kind).toBe('close');

      // projectSegment: null 显式禁用线段与默认折线投影并报错
      const disabledFrame = createCoordinateFrame(
        'disabled2d',
        { x: {}, y: {} },
        {
          mapRoles: () => null,
          projectPoint: ([u, v]) => [u, v],
          projectSegment: null,
        },
      );
      expect(canProjectSegment(disabledFrame)).toBe(false);
      expect(canProjectPolyline(disabledFrame)).toBe(false);
      expect(() => projectCoordinateSegment(disabledFrame, { from: [0, 0], to: [10, 10] })).toThrow(RetikzPlotError);
      expect(() =>
        projectCoordinatePolyline(disabledFrame, [
          [0, 0],
          [10, 10],
        ]),
      ).toThrow(RetikzPlotError);

      // projectPolyline: null 仅禁用折线投影，不影响单段投影
      const disabledPolylineFrame = createCoordinateFrame(
        'disabledPolyline2d',
        { x: {}, y: {} },
        {
          mapRoles: () => null,
          projectPoint: ([u, v]) => [u, v],
          projectPolyline: null,
        },
      );
      expect(canProjectSegment(disabledPolylineFrame)).toBe(true);
      expect(canProjectPolyline(disabledPolylineFrame)).toBe(false);
      expect(() =>
        projectCoordinatePolyline(disabledPolylineFrame, [
          [0, 0],
          [10, 10],
        ]),
      ).toThrow(RetikzPlotError);

      // 自定义 projectSegment / projectPolyline 回调抛出非 RetikzPlotError 异常时统一包装并保留 cause
      const rawSegBoom = new Error('segment boom');
      const throwingSegFrame = createCoordinateFrame(
        'throwingSeg',
        { x: {}, y: {} },
        {
          mapRoles: () => null,
          projectPoint: () => null,
          projectSegment: () => {
            throw rawSegBoom;
          },
          projectPolyline: () => {
            throw rawSegBoom;
          },
        },
      );
      for (const invoke of [
        () => projectCoordinateSegment(throwingSegFrame, { from: [0, 0], to: [10, 10] }),
        () =>
          projectCoordinatePolyline(throwingSegFrame, [
            [0, 0],
            [10, 10],
          ]),
      ]) {
        let caught: unknown;
        try {
          invoke();
        } catch (error) {
          caught = error;
        }
        expect(caught).toBeInstanceOf(RetikzPlotError);
        expect((caught as Error & { cause?: unknown }).cause).toBe(rawSegBoom);
      }
    });

    it('stitchPathCommands 正确处理重合 move 去重、arc 起笔衔接、close 游标复位与断点抑制 close', () => {
      // 重合 move 去重 + arc 起笔衔接
      const stitched = stitchPathCommands(
        [
          [
            { kind: 'move', to: [10, 0] },
            { kind: 'line', to: [50, 0] },
          ],
          [{ kind: 'arc', center: [0, 0], radius: 50, startAngle: 0, endAngle: 90 }],
          [
            { kind: 'move', to: [0, 50] },
            { kind: 'line', to: [10, 0] },
          ],
        ],
        true,
      );
      expect(stitched).not.toBeNull();
      expect(stitched!.filter(command => command.kind === 'move')).toHaveLength(1);
      expect(stitched!.map(command => command.kind)).toEqual(['move', 'line', 'arc', 'line', 'close']);

      // close 复位游标至子路径起点，下一段若从起点出发则不再重复 move
      const afterClose = stitchPathCommands([
        [
          { kind: 'move', to: [0, 0] },
          { kind: 'line', to: [10, 0] },
          { kind: 'line', to: [10, 10] },
          { kind: 'close' },
        ],
        [
          { kind: 'move', to: [0, 0] },
          { kind: 'line', to: [0, 20] },
        ],
      ]);
      expect(afterClose!.filter(command => command.kind === 'move')).toHaveLength(1);

      // 中间 null 段断开子路径，且即使请求 closed: true 也不补发错误 close
      const broken = stitchPathCommands(
        [
          [
            { kind: 'move', to: [0, 0] },
            { kind: 'line', to: [10, 0] },
          ],
          null,
          [
            { kind: 'move', to: [20, 0] },
            { kind: 'line', to: [30, 0] },
          ],
        ],
        true,
      );
      expect(broken).not.toBeNull();
      expect(broken!.filter(command => command.kind === 'move')).toHaveLength(2);
      expect(broken!.some(command => command.kind === 'close')).toBe(false);

      // 裸 arc 起点与上段终点不重合时开启独立子路径且不桥接、不补 close
      const discontinuousArc = stitchPathCommands(
        [
          [
            { kind: 'move', to: [0, 0] },
            { kind: 'line', to: [20, 0] },
          ],
          [{ kind: 'arc', center: [0, 0], radius: 50, startAngle: 0, endAngle: 90 }],
        ],
        true,
      );
      expect(discontinuousArc).not.toBeNull();
      expect(discontinuousArc!.filter(command => command.kind === 'move')).toHaveLength(2);
      expect(discontinuousArc!.some(command => command.kind === 'close')).toBe(false);

      // 段内显式 move 即使与当前游标重合也必须保留，不得静默合并
      const interiorMove = stitchPathCommands([
        [
          { kind: 'move', to: [0, 0] },
          { kind: 'line', to: [10, 0] },
          { kind: 'move', to: [10, 0] },
          { kind: 'line', to: [20, 0] },
        ],
      ]);
      expect(interiorMove!.filter(command => command.kind === 'move')).toHaveLength(2);

      // 段内含非法命令（负半径弧或非有限点）必须整条判退化返回 null，不得吞错保留前半段
      expect(
        stitchPathCommands([
          [
            { kind: 'move', to: [0, 0] },
            { kind: 'line', to: [10, 0] },
          ],
          [{ kind: 'arc', center: [0, 0], radius: -5, startAngle: 0, endAngle: 90 }],
        ]),
      ).toBeNull();
      expect(
        stitchPathCommands([
          [
            { kind: 'move', to: [0, 0] },
            { kind: 'line', to: [Number.NaN, 0] },
          ],
        ]),
      ).toBeNull();

      // 零扫角弧跨拼接、开放化、反转与发射统一静默跳过，不破坏闭合也不插入额外连线
      const withZeroArc = stitchPathCommands(
        [
          [
            { kind: 'move', to: [0, 0] },
            { kind: 'line', to: [20, 0] },
          ],
          [{ kind: 'arc', center: [100, 100], radius: 10, startAngle: 30, endAngle: 30 }],
          [
            { kind: 'move', to: [20, 0] },
            { kind: 'line', to: [0, 20] },
          ],
        ],
        true,
      );
      expect(withZeroArc).toEqual([
        { kind: 'move', to: [0, 0] },
        { kind: 'line', to: [20, 0] },
        { kind: 'line', to: [0, 20] },
        { kind: 'close' },
      ]);
      const openWithZeroArc = materializeOpenPathCommands([
        { kind: 'move', to: [0, 0] },
        { kind: 'arc', center: [50, 50], radius: 10, startAngle: 0, endAngle: 0 },
        { kind: 'line', to: [10, 0] },
      ]);
      expect(openWithZeroArc).toEqual([
        { kind: 'move', to: [0, 0] },
        { kind: 'line', to: [10, 0] },
      ]);
      const reversedWithZeroArc = reversePathCommands([
        { kind: 'move', to: [0, 0] },
        { kind: 'line', to: [10, 0] },
        { kind: 'arc', center: [50, 50], radius: 10, startAngle: 0, endAngle: 0 },
      ]);
      expect(reversedWithZeroArc).toEqual([
        { kind: 'move', to: [10, 0] },
        { kind: 'line', to: [0, 0] },
      ]);
    });
  });

  describe('pathCommandsToSteps 与闭合返程 / Ribbon 校验', () => {
    it('覆盖全部 7 种 PathCommand、独立整圆/轴对齐整椭圆折叠、相连整圈弧保留解析双弧与游标连线语义', () => {
      // 独立整圆（规范顺时针 0° -> 360°，含末尾 close 不产生冗余 cycle）
      expect(
        pathCommandsToSteps([
          { kind: 'move', to: [150, 100] },
          { kind: 'arc', center: [100, 100], radius: 50, startAngle: 0, endAngle: 360 },
          { kind: 'close' },
        ]),
      ).toEqual([
        { type: 'step', kind: 'move', to: [100, 100] },
        { type: 'step', kind: 'circlePath', radius: 50 },
      ]);

      // 非规范起点或逆时针定向整圈弧不得改写为顺时针 0° circlePath，须保留两段 180° 解析弧与 cycle
      const ccwFullArc = pathCommandsToSteps([
        {
          kind: 'arc',
          center: [100, 100],
          radius: 50,
          startAngle: 45,
          endAngle: -315,
          counterClockwise: true,
        },
        { kind: 'close' },
      ])!;
      expect(ccwFullArc.map(step => step.kind)).toEqual(['move', 'arc', 'arc', 'cycle']);
      expect((ccwFullArc[1] as Extract<IRStep, { kind: 'arc' }>).startAngle).toBeCloseTo(45, 6);
      expect((ccwFullArc[2] as Extract<IRStep, { kind: 'arc' }>).endAngle).toBeCloseTo(-315, 6);

      // 独立轴对齐整椭圆（rotation: 360 等价于 0）
      expect(
        pathCommandsToSteps([
          {
            kind: 'ellipseArc',
            center: [100, 80],
            radiusX: 60,
            radiusY: 30,
            rotation: 360,
            startAngle: 0,
            endAngle: 360,
          },
        ]),
      ).toEqual([
        { type: 'step', kind: 'move', to: [100, 80] },
        { type: 'step', kind: 'ellipsePath', radius: { x: 60, y: 30 } },
      ]);

      // 相连整圈弧保留起点、方向与后续连接点（拆分为两段 180° 解析 arc）
      const connectedFullArc = pathCommandsToSteps([
        { kind: 'move', to: [150, 100] },
        { kind: 'arc', center: [100, 100], radius: 50, startAngle: 0, endAngle: -360, counterClockwise: true },
        { kind: 'line', to: [200, 100] },
      ])!;
      expect(connectedFullArc.map(step => step.kind)).toEqual(['move', 'arc', 'arc', 'line']);
      const firstHalf = connectedFullArc[1] as Extract<IRStep, { kind: 'arc' }>;
      const secondHalf = connectedFullArc[2] as Extract<IRStep, { kind: 'arc' }>;
      expect(firstHalf.startAngle).toBe(0);
      expect(firstHalf.endAngle).toBe(-180);
      expect(secondHalf.startAngle).toBe(-180);
      expect(secondHalf.endAngle).toBe(-360);

      // move(A) 后紧跟起点为 B 的 arc，按 Core 游标语义插入 line(B)
      const bridgedArc = pathCommandsToSteps([
        { kind: 'move', to: [0, 0] },
        { kind: 'arc', center: [50, 0], radius: 20, startAngle: 0, endAngle: 90 },
      ])!;
      expect(bridgedArc.map(step => step.kind)).toEqual(['move', 'line', 'arc']);
      const bridgedTo = (bridgedArc[1] as Extract<IRStep, { kind: 'line' }>).to as Position;
      expect(bridgedTo[0]).toBeCloseTo(70, 6);
      expect(bridgedTo[1]).toBeCloseTo(0, 6);

      // 混合全 7 种命令 + close 经 Core compileScene 编译为合法场景
      const mixedCommands: ReadonlyArray<PathCommand> = [
        { kind: 'move', to: [10, 10] },
        { kind: 'line', to: [60, 10] },
        { kind: 'quad', control: [85, 35], to: [110, 10] },
        { kind: 'cubic', control1: [120, 40], control2: [140, 40], to: [150, 10] },
        { kind: 'arc', center: [150, 40], radius: 30, startAngle: -90, endAngle: 90 },
        { kind: 'ellipseArc', center: [100, 80], radiusX: 40, radiusY: 20, rotation: 30, startAngle: 0, endAngle: 180 },
        { kind: 'close' },
      ];
      const mixedSteps = pathCommandsToSteps(mixedCommands);
      expect(mixedSteps).not.toBeNull();
      const compiled = compileTestResult({
        version: 1,
        type: 'scene',
        children: [{ type: 'path', id: 'mixed-curve', children: mixedSteps! }],
      });
      const compiledPaths = compiled.scene.primitives.filter(primitive => primitive.type === 'path');
      expect(compiledPaths).toHaveLength(1);
      expect(compiledPaths[0].commands.length).toBeGreaterThan(6);

      // 非法或无可绘命令返回 null
      expect(pathCommandsToSteps([])).toBeNull();
      expect(pathCommandsToSteps([{ kind: 'move', to: [0, 0] }])).toBeNull();
      expect(pathCommandsToSteps([{ kind: 'line', to: [10, 10] }])).toBeNull();
      expect(
        pathCommandsToSteps([
          { kind: 'move', to: [Number.NaN, 0] },
          { kind: 'line', to: [1, 1] },
        ]),
      ).toBeNull();
      expect(pathCommandsToSteps([{ kind: 'arc', center: [0, 0], radius: 0, startAngle: 0, endAngle: 90 }])).toBeNull();
    });

    it('旋转 ellipseArc 按分段解析 cubic 下沉，多组半径与正/逆时针扫角的归一化径向误差 < 3e-4 * max(rx, ry)', () => {
      const cases = [
        { center: [100, 100] as Position, rx: 120, ry: 40, rotation: 35, startAngle: 15, endAngle: 260, ccw: false },
        { center: [50, 80] as Position, rx: 30, ry: 90, rotation: -50, startAngle: 300, endAngle: 40, ccw: true },
        { center: [0, 0] as Position, rx: 200, ry: 80, rotation: 125, startAngle: 0, endAngle: 360, ccw: false },
      ];

      for (const spec of cases) {
        const steps = pathCommandsToSteps([
          {
            kind: 'ellipseArc',
            center: spec.center,
            radiusX: spec.rx,
            radiusY: spec.ry,
            rotation: spec.rotation,
            startAngle: spec.startAngle,
            endAngle: spec.endAngle,
            counterClockwise: spec.ccw,
          },
        ])!;
        expect(steps[0].kind).toBe('move');
        const tail = steps.slice(1);
        expect(tail.every(step => step.kind === 'cubic')).toBe(true);
        const cubics = tail as Array<Extract<IRStep, { kind: 'cubic' }>>;

        const cosR = Math.cos(spec.rotation * DEG_TO_RAD);
        const sinR = Math.sin(spec.rotation * DEG_TO_RAD);
        const tolerance = 3e-4 * Math.max(spec.rx, spec.ry);
        let prev = (steps[0] as Extract<IRStep, { kind: 'move' }>).to as Position;

        for (const cubic of cubics) {
          for (let i = 0; i <= 20; i += 1) {
            const pt = evalCubic(prev, cubic.control1, cubic.control2, cubic.to as Position, i / 20);
            const dx = pt[0] - spec.center[0];
            const dy = pt[1] - spec.center[1];
            const lx = dx * cosR + dy * sinR;
            const ly = -dx * sinR + dy * cosR;
            const normalizedRadius = Math.hypot(lx / spec.rx, ly / spec.ry);
            const radialError = Math.abs(normalizedRadius - 1) * Math.max(spec.rx, spec.ry);
            expect(radialError).toBeLessThan(tolerance);
          }
          prev = cubic.to as Position;
        }
      }
    });

    it('闭合面积物化与返程反转保留隐式回连边，且 assertRibbonCommandsCompatible 拒绝多子路径与 close', () => {
      const top: ReadonlyArray<PathCommand> = [
        { kind: 'move', to: [0, 10] },
        { kind: 'line', to: [50, 20] },
        { kind: 'line', to: [100, 10] },
        { kind: 'close' },
      ];
      const bottom: ReadonlyArray<PathCommand> = [
        { kind: 'move', to: [0, 0] },
        { kind: 'line', to: [50, 0] },
        { kind: 'line', to: [100, 0] },
        { kind: 'close' },
      ];
      const topOpen = materializeOpenPathCommands(top)!;
      const bottomRev = reversePathCommands(bottom)!;
      expect(topOpen.at(-1)).toEqual({ kind: 'line', to: [0, 10] });
      expect(bottomRev[0]).toEqual({ kind: 'move', to: [0, 0] });
      expect(bottomRev.at(-1)).toEqual({ kind: 'line', to: [0, 0] });

      const combined = appendReturnPathSteps(
        pathCommandsToSteps(topOpen, { standaloneFullArc: false })!,
        pathCommandsToSteps(bottomRev, { standaloneFullArc: false })!,
      )!;
      expect(combined.at(-1)?.kind).toBe('cycle');
      expect(combined.filter(step => step.kind === 'move' || step.kind === 'line')).toHaveLength(8);

      // Ribbon 合法单开放子路径通过，多 move 或 close 报错
      expect(() =>
        assertRibbonCommandsCompatible([
          { kind: 'move', to: [0, 0] },
          { kind: 'line', to: [10, 10] },
        ]),
      ).not.toThrow();
      expect(() =>
        assertRibbonCommandsCompatible([
          { kind: 'move', to: [0, 0] },
          { kind: 'line', to: [10, 0] },
          { kind: 'move', to: [20, 0] },
          { kind: 'line', to: [30, 0] },
        ]),
      ).toThrow(RetikzPlotError);
      expect(() =>
        assertRibbonCommandsCompatible([
          { kind: 'move', to: [0, 0] },
          { kind: 'line', to: [10, 0] },
          { kind: 'close' },
        ]),
      ).toThrow(RetikzPlotError);
    });
  });

  describe('canProjectGridLine / projectCoordinateGridLine 四级优先级', () => {
    it('按 null > 函数回调 > 二维 canProjectSegment（含 projectSegment 继承与循环正交闭合）> 无能力 四级判定', () => {
      const frame2D = createCoordinateFrame(
        'curved2d',
        {
          x: {
            scale: stubScale([0, 100]),
            cyclic: false,
            boundaryNormalAt: () => [1, 0],
            screenExtentToRoleUnits: () => 1,
          },
          y: {
            scale: stubScale([0, Math.PI * 2]),
            cyclic: true,
            boundaryNormalAt: () => [1, 0],
            screenExtentToRoleUnits: () => 1,
          },
        },
        {
          mapRoles: () => null,
          projectPoint: ([u, v]) => [100 + u * Math.cos(v), 100 + u * Math.sin(v)],
        },
      );

      // 1. projectGridLine: null 显式关闭，优先于二维兜底
      expect(canProjectGridLine(frame2D, { projectGridLine: null })).toBe(false);
      expect(projectCoordinateGridLine(frame2D, { projectGridLine: null }, { role: 'x', mappedValue: 50 })).toBeNull();

      // 2. 自定义函数回调优先于二维兜底
      const customLine: ReadonlyArray<PathCommand> = [
        { kind: 'move', to: [1, 2] },
        { kind: 'line', to: [3, 4] },
      ];
      expect(canProjectGridLine(frame2D, { projectGridLine: () => customLine })).toBe(true);
      expect(
        projectCoordinateGridLine(frame2D, { projectGridLine: () => customLine }, { role: 'x', mappedValue: 50 }),
      ).toBe(customLine);
      expect(
        projectCoordinateGridLine(frame2D, { projectGridLine: () => null }, { role: 'x', mappedValue: 50 }),
      ).toBeNull();

      // 自定义 projectGridLine 抛出原始异常时统一包装为 RetikzPlotError 并保留 cause；已有 RetikzPlotError 原样透传
      const rawGridBoom = new Error('grid callback boom');
      let wrappedErr: unknown;
      try {
        projectCoordinateGridLine(
          frame2D,
          {
            projectGridLine: () => {
              throw rawGridBoom;
            },
          },
          { role: 'x', mappedValue: 50 },
        );
      } catch (error) {
        wrappedErr = error;
      }
      expect(wrappedErr).toBeInstanceOf(RetikzPlotError);
      expect((wrappedErr as Error & { cause?: unknown }).cause).toBe(rawGridBoom);
      const plotErr = new RetikzPlotError('already plot error');
      expect(() =>
        projectCoordinateGridLine(
          frame2D,
          {
            projectGridLine: () => {
              throw plotErr;
            },
          },
          { role: 'x', mappedValue: 50 },
        ),
      ).toThrow(plotErr);

      // 3. 省略时二维坐标系自动兜底：正交角色 y 为循环角色时自动周期闭合，x 为非循环角色时开放直线折叠
      expect(canProjectGridLine(frame2D, undefined)).toBe(true);
      const cyclicRing = projectCoordinateGridLine(frame2D, undefined, { role: 'x', mappedValue: 50 })!;
      expect(cyclicRing.at(-1)?.kind).toBe('close');
      expect(cyclicRing.some(command => command.kind === 'cubic')).toBe(true);
      const radialSpoke = projectCoordinateGridLine(frame2D, undefined, { role: 'y', mappedValue: 0 })!;
      expect(radialSpoke).toEqual([
        { kind: 'move', to: [100, 100] },
        { kind: 'line', to: [200, 100] },
      ]);

      // roleRanges 覆写正交跨度
      const clippedSpoke = projectCoordinateGridLine(frame2D, undefined, {
        role: 'y',
        mappedValue: 0,
        roleRanges: { x: [20, 60] },
      })!;
      expect(clippedSpoke).toEqual([
        { kind: 'move', to: [120, 100] },
        { kind: 'line', to: [160, 100] },
      ]);

      // 二维坐标系存在 projectSegment 时默认网格直接继承之
      const ellipticalSeg: ReadonlyArray<PathCommand> = [
        {
          kind: 'ellipseArc',
          center: [100, 100],
          radiusX: 50,
          radiusY: 30,
          rotation: 20,
          startAngle: 0,
          endAngle: 180,
        },
      ];
      const frameWithSeg = createCoordinateFrame(
        'elliptic',
        { x: { scale: stubScale([0, 100]) }, y: { scale: stubScale([0, 100]) } },
        {
          mapRoles: () => null,
          projectPoint: ([u, v]) => [u, v],
          projectSegment: () => ellipticalSeg,
        },
      );
      expect(projectCoordinateGridLine(frameWithSeg, undefined, { role: 'x', mappedValue: 50 })).toBe(ellipticalSeg);

      // 缺少正交跨度时返回 null
      const missingOtherScale = createCoordinateFrame(
        'noOther',
        { x: { scale: stubScale([0, 100]) }, y: {} },
        {
          mapRoles: () => null,
          projectPoint: ([u, v]) => [u, v],
        },
      );
      expect(projectCoordinateGridLine(missingOtherScale, undefined, { role: 'x', mappedValue: 50 })).toBeNull();

      // 4. 1D / 3D / projectSegment: null 无默认网格能力，调用抛 RetikzPlotError
      const frame1D = createCoordinateFrame(
        'line1d',
        { x: { scale: stubScale([0, 100]) } },
        {
          mapRoles: () => null,
          projectPoint: ([u]) => [u, 0],
        },
      );
      const frame3D = createCoordinateFrame(
        'space3d',
        {
          x: { scale: stubScale([0, 100]) },
          y: { scale: stubScale([0, 100]) },
          z: { scale: stubScale([0, 100]) },
        },
        {
          mapRoles: () => null,
          projectPoint: ([u, v, w]) => [u + w * 0.5, v - w * 0.5],
        },
      );
      expect(canProjectGridLine(frame1D, undefined)).toBe(false);
      expect(canProjectGridLine(frame3D, undefined)).toBe(false);
      expect(() => projectCoordinateGridLine(frame1D, undefined, { role: 'x', mappedValue: 20 })).toThrow(
        RetikzPlotError,
      );
      expect(() => projectCoordinateGridLine(frame3D, undefined, { role: 'x', mappedValue: 20 })).toThrow(
        RetikzPlotError,
      );
    });
  });

  describe('自定义回调接收者保留与折线惰性顶点投影', () => {
    it('对象方法形式的自定义投影回调在异常包装内保留 this 接收者', () => {
      const customCommands: ReadonlyArray<PathCommand> = [
        { kind: 'move', to: [0, 0] },
        { kind: 'line', to: [10, 10] },
      ];
      const frameWithMethods: CoordinateFrame = {
        type: 'bound-methods',
        roles: { x: { scale: stubScale([0, 10]) }, y: { scale: stubScale([0, 10]) } },
        mapRoles: () => [0, 0],
        projectPoint: () => [0, 0],
        projectSegment({ from, to }) {
          if (this.type !== 'bound-methods') throw new Error('lost this on projectSegment');
          return [
            { kind: 'move', to: [from[0], from[1]] },
            { kind: 'line', to: [to[0], to[1]] },
          ];
        },
        projectPolyline() {
          if (this.type !== 'bound-methods') throw new Error('lost this on projectPolyline');
          return customCommands;
        },
        projectCell() {
          if (this.type !== 'bound-methods') throw new Error('lost this on projectCell');
          return { position: [5, 5], shape: 'rectangle' };
        },
      };
      const guidesWithMethod: CoordinateGuideCapability & { tag: string } = {
        tag: 'bound-guides',
        projectGridLine() {
          if (this.tag !== 'bound-guides') throw new Error('lost this on projectGridLine');
          return customCommands;
        },
      };

      expect(projectCoordinateSegment(frameWithMethods, { from: [0, 0], to: [10, 10] })).toEqual(customCommands);
      expect(
        projectCoordinatePolyline(frameWithMethods, [
          [0, 0],
          [10, 10],
        ]),
      ).toBe(customCommands);
      expect(projectCoordinateCell(frameWithMethods, { x: [0, 10], y: [0, 10] })).toEqual({
        position: [5, 5],
        shape: 'rectangle',
      });
      expect(projectCoordinateGridLine(frameWithMethods, guidesWithMethod, { role: 'x', mappedValue: 5 })).toBe(
        customCommands,
      );
      expect(projectCoordinateGridLine(frameWithMethods, undefined, { role: 'x', mappedValue: 5 })).toEqual([
        { kind: 'move', to: [5, 0] },
        { kind: 'line', to: [5, 10] },
      ]);

      const mappedOnlyFrame: CoordinateFrame = {
        type: 'bound-mapped',
        roles: { x: { scale: stubScale([0, 10]) }, y: { scale: stubScale([0, 10]) } },
        mapRoles: () => [0, 0],
        projectPoint(values) {
          if (this.type !== 'bound-mapped') throw new Error('lost this on projectPoint');
          return [values[0], values[1]];
        },
      };
      expect(projectCoordinateSegment(mappedOnlyFrame, { from: [0, 0], to: [10, 10] })).toEqual(customCommands);
      expect(
        projectCoordinatePolyline(mappedOnlyFrame, [
          [0, 0],
          [10, 10],
        ]),
      ).toEqual(customCommands);
      expect(projectCoordinateCell(mappedOnlyFrame, { x: [0, 10], y: [0, 10] })).not.toBeNull();
      expect(projectCoordinateGridLine(mappedOnlyFrame, undefined, { role: 'x', mappedValue: 5 })).toEqual([
        { kind: 'move', to: [5, 0] },
        { kind: 'line', to: [5, 10] },
      ]);
    });

    it('projectCoordinatePolyline 对交替非法顶点和全重合顶点惰性跳过 projectPoint 调用', () => {
      let calls = 0;
      const frame = createCoordinateFrame(
        'lazy-mapped',
        { x: {}, y: {} },
        {
          mapRoles: () => null,
          projectPoint: values => {
            calls += 1;
            return [values[0], values[1]];
          },
        },
      );

      expect(
        projectCoordinatePolyline(frame, [
          [0, 0],
          [Number.NaN, 1],
          [2, 2],
          [Number.NaN, 3],
          [4, 4],
        ]),
      ).toBeNull();
      expect(calls).toBe(0);

      expect(
        projectCoordinatePolyline(
          frame,
          [
            [5, 5],
            [5, 5],
            [5, 5],
          ],
          { closed: true },
        ),
      ).toBeNull();
      expect(calls).toBe(0);
    });

    it('单子路径命令校验统一拒绝连续前置 move，并由 hasDrawablePathCommands 与 Ribbon 校验提前拦截空/仅 move 命令', () => {
      const leadingDoubleMove: ReadonlyArray<PathCommand> = [
        { kind: 'move', to: [0, 0] },
        { kind: 'move', to: [5, 5] },
        { kind: 'line', to: [10, 10] },
      ];
      expect(materializeOpenPathCommands(leadingDoubleMove)).toBeNull();
      expect(reversePathCommands(leadingDoubleMove)).toBeNull();
      expect(() => assertRibbonCommandsCompatible(leadingDoubleMove)).toThrow(/single continuous open centerline/);

      expect(hasDrawablePathCommands([])).toBe(false);
      expect(hasDrawablePathCommands([{ kind: 'move', to: [0, 0] }])).toBe(false);
      expect(
        hasDrawablePathCommands([
          { kind: 'move', to: [0, 0] },
          { kind: 'line', to: [10, 0] },
        ]),
      ).toBe(true);

      expect(() => assertRibbonCommandsCompatible([])).toThrow(/drawable segment/);
      expect(() => assertRibbonCommandsCompatible([{ kind: 'move', to: [0, 0] }])).toThrow(/drawable segment/);
    });
  });
});
