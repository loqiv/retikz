import type { IRChild, IRNode, IRPath, IRScope } from '@retikz/core';
import { defineScale } from '@retikz/data';
import { describe, expect, it } from 'vitest';
import { literal, strictObject, string } from 'zod';

import { ChannelDefinitionKind, defineCoordinate, defineNodeChannel } from '../../src/contract';
import type { PositionChannelDefinition } from '../../src/contract';
import { createCoordinateFrame } from '../../src/contract/coordinate/define';
import { lowerPlotWithDataArtifact } from '../../src/pipeline/expand/lower';
import { PathMarkSchema, PlotLayerZIndex, PlotSchema, TrackArrangementSchema } from '../../src/schemas';
import { measureLabel } from '../helpers/text-measurement';

const collectNodes = (child: IRChild): Array<IRNode> => {
  if (child.type === 'node') return [child as IRNode];
  if (child.type !== 'scope') return [];
  return (child as IRScope).children.flatMap(collectNodes);
};

const collectPaths = (child: IRChild): Array<IRPath> => {
  if (child.type === 'path') return [child as IRPath];
  if (child.type !== 'scope') return [];
  return (child as IRScope).children.flatMap(collectPaths);
};

const collectScopes = (child: IRChild): Array<IRScope> => {
  if (child.type !== 'scope') return [];
  const scope = child as IRScope;
  return [scope, ...scope.children.flatMap(collectScopes)];
};

describe('Batch 3 复审回归（B3-01 至 B3-14）', () => {
  it('B3-01: Scaffold 级共享轴在 outer 策略下分发到正确外轨，且极坐标角度分轨 start/end 各自匹配首尾角', () => {
    // 1. 两条纵向轨道（第一条在下方），在第一条上声明 side: 'top' 的共享 x 轴不应消失，而应落到上方外轨
    const topAxisSpec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      scales: [
        { type: 'linear', name: 'x', domain: [0, 10], domainPadding: 0 },
        { type: 'linear', name: 'y1', domain: [0, 10], domainPadding: 0 },
        { type: 'linear', name: 'y2', domain: [0, 10], domainPadding: 0 },
      ],
      view: {
        defaultView: 'bottomTrack',
        arrangements: [
          {
            kind: 'tracks',
            id: 'stack',
            coordinate: { type: 'cartesian2D', x: 'x', y: 'y1' },
            sharedRoles: ['x'],
            resolve: { axis: { x: 'outer' } },
            tracks: [
              // Cartesian y range 是 [bottom, top]，start=0..0.45 位于屏幕下方，start=0.55..1 位于屏幕上方
              { id: 'bottomTrack', view: 'bottomTrack', band: { role: 'y', start: 0, end: 0.45 } },
              {
                id: 'topTrack',
                view: 'topTrack',
                coordinate: { type: 'cartesian2D', x: 'x', y: 'y2' },
                band: { role: 'y', start: 0.55, end: 1 },
              },
            ],
          },
        ],
      },
      marks: [
        {
          type: 'point',
          coordinateView: 'bottomTrack',
          encodings: { position: { x: { field: 'x' }, y: { field: 'y' } } },
        },
        {
          type: 'point',
          coordinateView: 'topTrack',
          encodings: { position: { x: { field: 'x' }, y: { field: 'y' } } },
        },
      ],
      guides: [
        { type: 'axis', coordinateView: 'bottomTrack', dimension: 'x', placement: { kind: 'side', side: 'top' } },
      ],
    });
    const topLowered = lowerPlotWithDataArtifact(
      topAxisSpec,
      {
        d: [
          { x: 2, y: 5 },
          { x: 8, y: 5 },
        ],
      },
      { layout: { width: 320, height: 240 }, textMeasurer: measureLabel },
    );
    const axisScopes = collectScopes(topLowered.child).filter(
      scope =>
        (scope.meta as Record<string, unknown> | undefined)?.track === 'topTrack' && collectPaths(scope).length > 0,
    );
    expect(axisScopes.length).toBeGreaterThan(0);

    // 2. 极坐标角度分轨（正扫 0→180 与反扫 180→0）：start/end 径向轴分别落到对应首/尾角轨道
    for (const [startAngle, endAngle] of [
      [0, 180],
      [180, 0],
    ] as const) {
      const polarTrackSpec = PlotSchema.parse({
        namespace: 'plot',
        type: 'plot',
        data: { reference: 'd' },
        scales: [
          { type: 'linear', name: 'a', domain: [0, 10], domainPadding: 0 },
          { type: 'linear', name: 'r', domain: [0, 10], domainPadding: 0 },
        ],
        view: {
          defaultView: 'first',
          arrangements: [
            {
              kind: 'tracks',
              id: 'arcs',
              coordinate: { type: 'polar2D', angle: 'a', radius: 'r', startAngle, endAngle },
              sharedRoles: ['y'],
              resolve: { axis: { y: 'outer' } },
              tracks: [
                { id: 'first', view: 'first', band: { role: 'x', start: 0, end: 0.45 } },
                { id: 'second', view: 'second', band: { role: 'x', start: 0.55, end: 1 } },
              ],
            },
          ],
        },
        marks: [
          { type: 'point', coordinateView: 'first', encodings: { position: { x: { field: 'a' }, y: { field: 'r' } } } },
          {
            type: 'point',
            coordinateView: 'second',
            encodings: { position: { x: { field: 'a' }, y: { field: 'r' } } },
          },
        ],
        guides: [
          { type: 'axis', dimension: 'y', placement: { kind: 'edge', edge: 'start' } },
          { type: 'axis', dimension: 'y', placement: { kind: 'edge', edge: 'end' } },
        ],
      });
      const polarLowered = lowerPlotWithDataArtifact(
        polarTrackSpec,
        { d: [{ a: 5, r: 5 }] },
        { layout: { width: 320, height: 240 }, textMeasurer: measureLabel },
      );
      const firstAxes = collectScopes(polarLowered.child).filter(
        scope =>
          (scope.meta as Record<string, unknown> | undefined)?.track === 'first' && collectPaths(scope).length > 0,
      );
      const secondAxes = collectScopes(polarLowered.child).filter(
        scope =>
          (scope.meta as Record<string, unknown> | undefined)?.track === 'second' && collectPaths(scope).length > 0,
      );
      expect(firstAxes.length).toBeGreaterThan(0);
      expect(secondAxes.length).toBeGreaterThan(0);
    }
  });

  it('B3-02: tracks resolve.scale 对冲突具名比例尺与未知角色显式报错', () => {
    const conflictSpec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      scales: [
        { type: 'linear', name: 'x', domain: [0, 10] },
        { type: 'linear', name: 'yA', domain: [0, 10] },
        { type: 'linear', name: 'yB', domain: [0, 100] },
      ],
      view: {
        defaultView: 't1',
        arrangements: [
          {
            kind: 'tracks',
            id: 'tr',
            coordinate: { type: 'cartesian2D', x: 'x', y: 'yA' },
            sharedRoles: ['x'],
            resolve: { scale: { y: 'shared' } },
            tracks: [
              {
                id: 't1',
                view: 't1',
                coordinate: { type: 'cartesian2D', x: 'x', y: 'yA' },
                band: { role: 'y', start: 0, end: 0.45 },
              },
              {
                id: 't2',
                view: 't2',
                coordinate: { type: 'cartesian2D', x: 'x', y: 'yB' },
                band: { role: 'y', start: 0.55, end: 1 },
              },
            ],
          },
        ],
      },
      marks: [
        { type: 'point', coordinateView: 't1', encodings: { position: { x: { field: 'x' }, y: { field: 'y' } } } },
        { type: 'point', coordinateView: 't2', encodings: { position: { x: { field: 'x' }, y: { field: 'y' } } } },
      ],
    });
    expect(() =>
      lowerPlotWithDataArtifact(
        conflictSpec,
        { d: [{ x: 1, y: 5 }] },
        { layout: { width: 300, height: 200 }, textMeasurer: measureLabel },
      ),
    ).toThrow(/conflicting scale bindings/);

    const unknownRoleSpec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      scales: [{ type: 'linear', name: 'x', domain: [0, 10] }],
      view: {
        defaultView: 't1',
        arrangements: [
          {
            kind: 'tracks',
            id: 'tr',
            coordinate: { type: 'cartesian2D', x: 'x' },
            sharedRoles: ['x'],
            resolve: { scale: { ghost: 'shared' } },
            tracks: [{ id: 't1', view: 't1', band: { role: 'y', start: 0, end: 1 } }],
          },
        ],
      },
      marks: [
        { type: 'point', coordinateView: 't1', encodings: { position: { x: { field: 'x' }, y: { field: 'y' } } } },
      ],
    });
    expect(() =>
      lowerPlotWithDataArtifact(
        unknownRoleSpec,
        { d: [{ x: 1, y: 5 }] },
        { layout: { width: 300, height: 200 }, textMeasurer: measureLabel },
      ),
    ).toThrow(/unknown coordinate role "ghost"/);
  });

  it('B3-03: Polar1D 分面独立辐条网格复用已解析帧半径，不因长标签再次缩圈', () => {
    const spec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      scales: [{ type: 'band', name: 'angle' }],
      view: {
        defaultView: 'panel',
        views: [{ id: 'panel', coordinate: { type: 'polar1D', angle: 'angle', radius: 0.9 } }],
        arrangements: [
          {
            kind: 'facet',
            id: 'f',
            view: 'panel',
            column: { field: 'panel' },
          },
        ],
      },
      marks: [
        {
          type: 'point',
          coordinateView: 'panel',
          encodings: { position: { x: { field: 'cat' } } },
        },
      ],
      guides: [
        {
          type: 'axis',
          coordinateView: 'panel',
          dimension: 'x',
          grid: { applyTo: 'all' },
        },
      ],
    });
    const lowered = lowerPlotWithDataArtifact(
      spec,
      {
        d: [
          { panel: 'P1', cat: 'VeryLongCategoryLabelAlpha' },
          { panel: 'P1', cat: 'VeryLongCategoryLabelBeta' },
          { panel: 'P2', cat: 'VeryLongCategoryLabelAlpha' },
          { panel: 'P2', cat: 'VeryLongCategoryLabelBeta' },
        ],
      },
      { layout: { width: 480, height: 240 }, textMeasurer: measureLabel },
    );
    const pointNodes = collectNodes(lowered.child).filter(
      node => node.text === undefined && node.position !== undefined,
    );
    const gridScopes = collectScopes(lowered.child).filter(scope => scope.zIndex === PlotLayerZIndex.Grid);
    const gridPaths = gridScopes.flatMap(collectPaths);
    expect(pointNodes.length).toBe(4);
    expect(gridScopes.length).toBe(2);
    expect(gridPaths.length).toBe(2);
    // 每条辐条的终点距圆心距离应与对应面板的点半径一致
    for (const path of gridPaths) {
      const move = path.children.at(0);
      const line = path.children.at(1);
      if (move?.kind === 'move' && line?.kind === 'line') {
        const moveTo = move.to;
        const lineTo = line.to;
        if (Array.isArray(moveTo) && Array.isArray(lineTo)) {
          const spokeRadius = Math.hypot(lineTo[0] - moveTo[0], lineTo[1] - moveTo[1]);
          const matchingPoint = pointNodes.find(
            node =>
              Array.isArray(node.position) &&
              Math.abs(Math.hypot(node.position[0] - moveTo[0], node.position[1] - moveTo[1]) - spokeRadius) < 1e-4,
          );
          expect(matchingPoint).toBeDefined();
        }
      }
    }
  });

  it('B3-04: 默认 max-radius 留白计入 dx/dy 且逐点留白按方向法向投影不跨轴挤占', () => {
    // 1. 默认 max-radius（未设 domainPadding）下，dx: 30 的高端点仍留在绘图区内
    const defaultSpec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      scales: [
        { type: 'linear', name: 'x', domain: [0, 10] },
        { type: 'linear', name: 'y', domain: [0, 10] },
      ],
      coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
      marks: [
        {
          type: 'point',
          encodings: { position: { x: { field: 'x' }, y: { field: 'y' } } },
          properties: { dx: 30, size: 5 },
        },
      ],
    });
    const defaultLowered = lowerPlotWithDataArtifact(
      defaultSpec,
      {
        d: [
          { x: 0, y: 5 },
          { x: 10, y: 5 },
        ],
      },
      { layout: { width: 200, height: 120 }, textMeasurer: measureLabel },
    );
    const points = collectNodes(defaultLowered.child);
    const maxPointX = Math.max(...points.map(node => (Array.isArray(node.position) ? node.position[0] : -Infinity)));
    // x 上界节点中心 + 半径 5 不得越过画布右边界 200
    expect(maxPointX + 5).toBeLessThanOrEqual(200 + 1e-6);

    // 2. 窄画布上纯 dy: 45 的 point-aware 留白不挤占 x 轴（不会误报无解）
    const narrowSpec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      scales: [
        { type: 'linear', name: 'x', domain: [0, 10] },
        { type: 'linear', name: 'y', domain: [0, 10] },
      ],
      coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
      marks: [
        {
          type: 'point',
          encodings: { position: { x: { field: 'x' }, y: { field: 'y' } } },
          properties: { dy: 45, size: 4, autoPadding: 'point-aware' },
        },
      ],
    });
    expect(() =>
      lowerPlotWithDataArtifact(
        narrowSpec,
        {
          d: [
            { x: 0, y: 5 },
            { x: 10, y: 5 },
          ],
        },
        { layout: { width: 80, height: 220 }, textMeasurer: measureLabel },
      ),
    ).not.toThrow();
  });

  it('B3-05: 极坐标 inner 角轴标签/标题向圆心内侧偏移，径向 start/end 在正反扫角下均向扇区外侧偏移', () => {
    // 1. inner 角轴标签与标题位于 innerRadius 内侧
    const innerSpec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      scales: [
        { type: 'linear', name: 'a', domain: [0, 100], domainPadding: 0 },
        { type: 'linear', name: 'r', domain: [0, 100], domainPadding: 0 },
      ],
      coordinate: { type: 'polar2D', angle: 'a', radius: 'r', innerRadius: 0.6 },
      marks: [{ type: 'point', encodings: { position: { x: { field: 'a' }, y: { field: 'r' } } } }],
      guides: [
        {
          type: 'axis',
          dimension: 'x',
          title: 'InnerTitle',
          placement: { kind: 'edge', edge: 'inner' },
        },
      ],
    });
    const innerLowered = lowerPlotWithDataArtifact(
      innerSpec,
      {
        d: [
          { a: 0, r: 0 },
          { a: 50, r: 100 },
        ],
      },
      { layout: { width: 300, height: 300 }, textMeasurer: measureLabel },
    );
    const center = [150, 150];
    const dataPoints = collectNodes(innerLowered.child).filter(node => node.text === undefined);
    const innerRingRadius = Math.min(
      ...dataPoints.map(node =>
        Array.isArray(node.position)
          ? Math.hypot(node.position[0] - center[0], node.position[1] - center[1])
          : Infinity,
      ),
    );
    const labelNodes = collectNodes(innerLowered.child).filter(node => node.text !== undefined);
    expect(labelNodes.length).toBeGreaterThan(0);
    for (const label of labelNodes) {
      if (Array.isArray(label.position)) {
        const dist = Math.hypot(label.position[0] - center[0], label.position[1] - center[1]);
        expect(dist).toBeLessThan(innerRingRadius);
      }
    }

    // 2. 径向 end 轴在正向扇区 0→90°（扇区位于第一象限 x>0,y>0，90° 在正下方）时，外法向应向左（x < centerX）
    const radialEndSpec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      scales: [
        { type: 'linear', name: 'a', domain: [0, 10], domainPadding: 0 },
        { type: 'linear', name: 'r', domain: [0, 10], domainPadding: 0 },
      ],
      coordinate: { type: 'polar2D', angle: 'a', radius: 'r', startAngle: 0, endAngle: 90 },
      marks: [{ type: 'point', encodings: { position: { x: { field: 'a' }, y: { field: 'r' } } } }],
      guides: [
        {
          type: 'axis',
          dimension: 'y',
          placement: { kind: 'edge', edge: 'end', offset: 12 },
        },
      ],
    });
    const radialEndLowered = lowerPlotWithDataArtifact(
      radialEndSpec,
      { d: [{ a: 5, r: 5 }] },
      { layout: { width: 300, height: 300 }, textMeasurer: measureLabel },
    );
    const radialLabels = collectNodes(radialEndLowered.child).filter(node => node.text !== undefined);
    expect(radialLabels.length).toBeGreaterThan(0);
    for (const label of radialLabels) {
      if (Array.isArray(label.position)) {
        expect(label.position[0]).toBeLessThan(center[0]);
      }
    }
  });

  it('B3-06 & B3-07: 自定义留白拒绝非数值 range 与域外反演失败；自定义色尺按中点探测连续性且显式 range 优先于 params.scheme', () => {
    const customPosX: PositionChannelDefinition = {
      kind: ChannelDefinitionKind.Position,
      channel: 'custom-b3-x',
      role: 'x',
      scales: {
        'clamped-invert': { continuity: 'continuous', allowsBaseline: true },
        'bad-range': { continuity: 'continuous', allowsBaseline: true },
      },
      pick: () => undefined,
    };
    const clampedInvertScale = defineScale({
      kind: 'clamped-invert',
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
          // 仅支持区间内 [0, 1] 反演，域外返回 undefined
          invert: (out: number) => (out < 0 || out > 1 ? undefined : d[0] + out * (d[1] - d[0])),
          rebuild: (changes: { domain?: ReadonlyArray<unknown>; range?: ReadonlyArray<unknown> }) =>
            build(
              (changes.domain as [number, number] | undefined) ?? d,
              (changes.range as [number, number] | undefined) ?? r,
            ),
        });
        return build(domain, range);
      },
    });
    const badRangeScale = defineScale({
      kind: 'bad-range',
      paramsSchema: strictObject({}),
      isFieldCompatible: () => true,
      resolve: operation => {
        const range = (operation.range as ReadonlyArray<string | number> | undefined) ?? ['not-a-number', 'still-bad'];
        const build = (r: ReadonlyArray<string | number>) => ({
          domain: [0, 10],
          range: r,
          map: (v: unknown) => Number(v),
          invert: (out: number) => out * 10,
          rebuild: (changes: { range?: ReadonlyArray<unknown> }) =>
            build((changes.range as ReadonlyArray<string | number> | undefined) ?? r),
        });
        return build(range);
      },
    });

    const specBase = (scaleType: string) =>
      PlotSchema.parse({
        namespace: 'plot',
        type: 'plot',
        data: { reference: 'd' },
        scales: [
          { type: scaleType, name: 'x', domain: [0, 10], domainPadding: { kind: 'ratio', lower: 0.1, upper: 0.1 } },
          { type: 'linear', name: 'y', domain: [0, 10], domainPadding: 0 },
        ],
        coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
        marks: [{ type: 'point', encodings: { position: { x: { field: 'x' }, y: { field: 'y' } } } }],
      });

    // clamped-invert 与 sqrt 契约一致：域外反演返回 undefined 时保留原域 [0, 10] 并内缩绘制位置
    const clampedLowered = lowerPlotWithDataArtifact(
      specBase('clamped-invert'),
      {
        d: [
          { x: 0, y: 5 },
          { x: 10, y: 5 },
        ],
      },
      {
        layout: { width: 200, height: 150 },
        definitions: { scales: [clampedInvertScale], channels: [customPosX] },
        textMeasurer: measureLabel,
      },
    );
    const clampedXs = collectNodes(clampedLowered.child)
      .map(node => (Array.isArray(node.position) ? node.position[0] : NaN))
      .filter(Number.isFinite);
    expect(Math.min(...clampedXs)).toBeGreaterThan(0);
    expect(Math.max(...clampedXs)).toBeLessThan(200);

    expect(() =>
      lowerPlotWithDataArtifact(
        specBase('bad-range'),
        {
          d: [
            { x: 0, y: 5 },
            { x: 10, y: 5 },
          ],
        },
        {
          layout: { width: 200, height: 150 },
          definitions: { scales: [badRangeScale], channels: [customPosX] },
          textMeasurer: measureLabel,
        },
      ),
    ).toThrow(/numeric range/);

    // B3-07: 无 ticks 的自定义连续色尺仍识别为 ramp，且显式 range 优先于未知 params.scheme
    const noTicksColorScale = defineScale({
      kind: 'custom-ramp-no-ticks',
      paramsSchema: strictObject({ scheme: string().optional() }),
      isFieldCompatible: () => true,
      resolve: operation => {
        const range = (operation.range as ReadonlyArray<string> | undefined) ?? ['#000000', '#ffffff'];
        return {
          domain: [0, 100],
          range,
          map: (value: unknown) => {
            const n = Number(value);
            if (!Number.isFinite(n)) return undefined;
            const c = Math.round(Math.max(0, Math.min(1, n / 100)) * 255);
            return `rgb(${c}, ${c}, ${c})`;
          },
        };
      },
    });
    const colorSpec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      scales: [
        { type: 'linear', name: 'x', domain: [0, 10], domainPadding: 0 },
        { type: 'linear', name: 'y', domain: [0, 10], domainPadding: 0 },
        {
          type: 'custom-ramp-no-ticks',
          name: 'c',
          range: ['#112233', '#ddeeff'],
          params: { scheme: 'nonexistent-scheme-ignored-when-range-explicit' },
        },
      ],
      coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
      marks: [
        {
          type: 'point',
          encodings: { position: { x: { field: 'x' }, y: { field: 'y' } }, color: { field: 'v', scale: 'c' } },
        },
      ],
      guides: [{ type: 'legend', channel: 'color' }],
    });
    const colorLowered = lowerPlotWithDataArtifact(
      colorSpec,
      {
        d: [
          { x: 2, y: 5, v: 20 },
          { x: 8, y: 5, v: 80 },
        ],
      },
      { layout: { width: 320, height: 200 }, definitions: { scales: [noTicksColorScale] }, textMeasurer: measureLabel },
    );
    // 连续色带图例应包含 ramp 内容，而非离散 swatch items
    const legendScopes = collectScopes(colorLowered.child).filter(
      scope => (scope.meta as Record<string, unknown> | undefined)?.channel === 'color',
    );
    expect(legendScopes.length).toBeGreaterThan(0);
    expect(JSON.stringify(legendScopes)).toContain('"kind":"ramp"');
  });

  it('B3-09, B3-10, B3-11, B3-12, B3-14: 数值分类自定义轴不退化；自定义轴拒绝显式 grid；色带缺样报错；独立轨道冲突拒绝；桥接默认虚线一致', () => {
    // B3-09 & B3-10: 自定义坐标系绑定数值分类 band 域 [10, 20]，刻度线长非零；开启 grid: true 报错
    const customCoord = defineCoordinate({
      type: 'b3-custom-coord',
      schema: strictObject({
        type: literal('b3-custom-coord'),
        x: string().optional(),
        y: string().optional(),
      }),
      roles: ['x', 'y'],
      resolve: (coord, ctx) => {
        const xValues = ctx.collectPositionValues('x');
        const yValues = ctx.collectPositionValues('y');
        const xScale = ctx.buildPositionScale(ctx.resolveScaleForRole('x', coord.x, xValues), xValues, [40, 260]);
        const yScale = ctx.buildPositionScale(ctx.resolveScaleForRole('y', coord.y, yValues), yValues, [180, 20]);
        const mapRoles = (values: ReadonlyArray<unknown>): ReadonlyArray<number> | null => {
          const x = xScale.coordinate(values[0]);
          const y = yScale.coordinate(values[1]);
          return Number.isFinite(x) && Number.isFinite(y) ? [x, y] : null;
        };
        const projectMappedRoles = (mapped: ReadonlyArray<number>): [number, number] => [mapped[0], mapped[1]];
        const frame = createCoordinateFrame(
          'b3-custom-coord',
          ['x', 'y'],
          values => {
            const mapped = mapRoles(values);
            return mapped === null ? null : projectMappedRoles(mapped);
          },
          {
            roleScales: { x: xScale, y: yScale },
            mapRoles,
            projectMappedRoles,
          },
        );
        const axes = ctx.axisGuides.map(guide => ctx.lowerCustomAxis(frame, guide, ctx.fontSize, ctx.provenance));
        return {
          frame,
          plotArea: { x: 40, y: 20, width: 220, height: 160 },
          gridLayers: [],
          axisLayers: axes.flatMap(a => (a.axisLayer ? [a.axisLayer] : [])),
        };
      },
    });
    const numericBandSpec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      scales: [
        { type: 'band', name: 'x', domain: [10, 20] },
        { type: 'linear', name: 'y', domain: [0, 10], domainPadding: 0 },
      ],
      coordinate: { type: 'b3-custom-coord', x: 'x', y: 'y' },
      marks: [{ type: 'point', encodings: { position: { x: { field: 'x' }, y: { field: 'y' } } } }],
      guides: [{ type: 'axis', dimension: 'x' }],
    });
    const customLowered = lowerPlotWithDataArtifact(
      numericBandSpec,
      {
        d: [
          { x: 10, y: 3 },
          { x: 20, y: 7 },
        ],
      },
      { layout: { width: 300, height: 220 }, definitions: { coordinates: [customCoord] }, textMeasurer: measureLabel },
    );
    const axisPaths = collectPaths(customLowered.child);
    // 刻度线段必须有非零长度（不能因 10 ± ε 不在类别域而退化为零向量）
    const tickPath = axisPaths.find(path => path.children.length >= 4);
    expect(tickPath).toBeDefined();
    if (tickPath) {
      const m = tickPath.children.at(0);
      const l = tickPath.children.at(1);
      if (m?.kind === 'move' && l?.kind === 'line' && Array.isArray(m.to) && Array.isArray(l.to)) {
        expect(Math.hypot(l.to[0] - m.to[0], l.to[1] - m.to[1])).toBeGreaterThan(1);
      }
    }

    // B3-10: 自定义轴开启 grid: true 时显式报错
    const customGridSpec = PlotSchema.parse({
      ...numericBandSpec,
      guides: [{ type: 'axis', dimension: 'x', grid: true }],
    });
    expect(() =>
      lowerPlotWithDataArtifact(
        customGridSpec,
        {
          d: [
            { x: 10, y: 3 },
            { x: 20, y: 7 },
          ],
        },
        {
          layout: { width: 300, height: 220 },
          definitions: { coordinates: [customCoord] },
          textMeasurer: measureLabel,
        },
      ),
    ).toThrow(/does not render grid lines/);

    // B3-11: 自定义色带域内缺样直接报错，不伪造颜色
    const gappedColorScale = defineScale({
      kind: 'gapped-color',
      paramsSchema: strictObject({}),
      isFieldCompatible: () => true,
      resolve: () => ({
        domain: [0, 100],
        range: ['#000000', '#ffffff'],
        map: (value: unknown) => {
          const n = Number(value);
          // 中间 40..60 返回 undefined 模拟域内缺样，其余返回有效色
          if (!Number.isFinite(n) || (n > 30 && n < 70)) return undefined;
          return n <= 30 ? '#000000' : '#ffffff';
        },
        ticks: () => [0, 50, 100],
      }),
    });
    const customColorChannel = defineNodeChannel({
      channel: 'heat',
      output: { outputKind: 'color' },
      legend: 'ramp',
      resolve: (context, mark) => {
        const binding = (mark.encodings as Record<string, unknown>).heat;
        if (typeof binding !== 'object' || binding === null || !('field' in binding) || !('scale' in binding)) {
          return undefined;
        }
        const scale = context.resolveScaleMapping(
          { type: 'gapped-color', name: String(binding.scale) },
          { values: [0, 100] },
        );
        return {
          resolver: row => scale.map(Number(row[String(binding.field)])) as string | undefined,
          descriptor: {
            channel: 'heat',
            scaleName: String(binding.scale),
            scaleType: 'gapped-color',
            field: String(binding.field),
            domain: [0, 100],
            range: ['#000000', '#ffffff'],
            mapping: scale,
          },
        };
      },
      deliver: () => {},
    });
    const gappedSpec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      scales: [
        { type: 'linear', name: 'x', domain: [0, 10], domainPadding: 0 },
        { type: 'linear', name: 'y', domain: [0, 10], domainPadding: 0 },
        { type: 'gapped-color', name: 'g' },
      ],
      coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
      marks: [
        {
          type: 'point',
          encodings: { position: { x: { field: 'x' }, y: { field: 'y' } }, heat: { field: 'v', scale: 'g' } },
        },
      ],
      guides: [{ type: 'legend', channel: 'heat' }],
    });
    expect(() =>
      lowerPlotWithDataArtifact(
        gappedSpec,
        {
          d: [
            { x: 1, y: 1, v: 0 },
            { x: 9, y: 9, v: 100 },
          ],
        },
        {
          layout: { width: 320, height: 200 },
          definitions: { scales: [gappedColorScale], channels: [customColorChannel] },
          textMeasurer: measureLabel,
        },
      ),
    ).toThrow(/invalid ramp color/);

    // B3-12: 独立 TrackArrangementSchema 拒绝同排列内派生视图 ID 冲突
    expect(
      TrackArrangementSchema.safeParse({
        kind: 'tracks',
        id: 't',
        coordinate: { type: 'cartesian2D', x: 'x' },
        sharedRoles: ['x'],
        tracks: [
          { id: 'a', view: 'same', band: { role: 'y', start: 0, end: 0.45 } },
          { id: 'b', view: 'same', band: { role: 'y', start: 0.55, end: 1 } },
        ],
      }).success,
    ).toBe(false);
    expect(
      TrackArrangementSchema.safeParse({
        kind: 'tracks',
        id: 't',
        coordinate: { type: 'cartesian2D', x: 'x' },
        sharedRoles: ['x'],
        viewIdTemplate: 'fixed-view',
        tracks: [
          { id: 'a', band: { role: 'y', start: 0, end: 0.45 } },
          { id: 'b', band: { role: 'y', start: 0.55, end: 1 } },
        ],
      }).success,
    ).toBe(false);

    // B3-14: connectNulls 布尔 true、空对象 {} 与显式覆盖共享同一默认虚线模式
    const parsedEmptyObj = PathMarkSchema.parse({
      type: 'path',
      encodings: { position: { x: { field: 'x' }, y: { field: 'y' } } },
      properties: { connectNulls: {} },
    });
    expect(parsedEmptyObj.properties?.kind !== 'ribbon' ? parsedEmptyObj.properties?.connectNulls : undefined).toEqual({
      dashPattern: [6, 4],
    });
  });
});
