import { DEFAULT_CANONICAL_THEME } from '@retikz/core';
import type { IRChild, IRNode, IRScope } from '@retikz/core';
import { NonBlankStringSchema } from '@retikz/foundation';
import { describe, expect, it } from 'vitest';
import { strictObject, literal } from 'zod';

import { defineCoordinate } from '../../src/contract';
import { createCoordinateFrame } from '../../src/contract/coordinate/define';
import { createPlotLocator } from '../../src/pipeline';
import { lowerPlotWithDataArtifact } from '../../src/pipeline/expand/lower';
import { resolvePlotAxisGuideTheme, resolvePlotTheme, mergeAxisGuideDefaults } from '../../src/resolve/theme';
import { PlotSchema } from '../../src/schemas';
import { measureLabel } from '../helpers/text-measurement';

const collectScopes = (child: IRChild): Array<IRScope> => {
  if (child.type !== 'scope') return [];
  const scope = child as IRScope;
  return [scope, ...scope.children.flatMap(collectScopes)];
};

const collectNodes = (child: IRChild): Array<IRNode> => {
  if (child.type === 'node') return [child as IRNode];
  if (child.type !== 'scope') return [];
  return (child as IRScope).children.flatMap(collectNodes);
};

describe('Batch 3a 视图/分面/轨道契约、Polar1D 网格、Shape 顺序、Point 偏移与轴/主题修复', () => {
  it('P-010 & SOL-001: 拒绝多分面和孤立非分面视图；tracks 支持 policy.axis=outer 并与 policy.scale 对齐', () => {
    // 1. 多个 facet arrangement 明确拒绝
    expect(() =>
      PlotSchema.parse({
        namespace: 'plot',
        type: 'plot',
        data: { reference: 'd' },
        scales: [
          { type: 'linear', name: 'x' },
          { type: 'linear', name: 'y' },
        ],
        view: {
          defaultView: 'v1',
          arrangements: [
            {
              kind: 'facet',
              id: 'f1',
              coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
              view: 'v1',
              column: { field: 'g1' },
            },
            {
              kind: 'facet',
              id: 'f2',
              coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
              view: 'v2',
              column: { field: 'g2' },
            },
          ],
        },
        marks: [{ type: 'point', encodings: { position: { x: { field: 'x' }, y: { field: 'y' } } } }],
      }),
    ).toThrow(/at most one facet/i);

    // 2. 分面图中注册未被引用的非分面视图明确拒绝
    expect(() =>
      PlotSchema.parse({
        namespace: 'plot',
        type: 'plot',
        data: { reference: 'd' },
        scales: [
          { type: 'linear', name: 'x' },
          { type: 'linear', name: 'y' },
        ],
        view: {
          defaultView: 'v1',
          views: [{ id: 'orphan', coordinate: { type: 'cartesian2D', x: 'x', y: 'y' } }],
          arrangements: [
            {
              kind: 'facet',
              id: 'f1',
              coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
              view: 'v1',
              column: { field: 'g' },
            },
          ],
        },
        marks: [{ type: 'point', encodings: { position: { x: { field: 'x' }, y: { field: 'y' } } } }],
      }),
    ).toThrow(/non-facet/i);

    // 3. tracks 中 policy.scale 禁止把 sharedRoles 标为 independent
    expect(() =>
      PlotSchema.parse({
        namespace: 'plot',
        type: 'plot',
        data: { reference: 'd' },
        scales: [
          { type: 'linear', name: 'x' },
          { type: 'linear', name: 'y' },
        ],
        view: {
          defaultView: 't1',
          arrangements: [
            {
              kind: 'track',
              id: 'lanes',
              coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
              sharedRoles: ['x'],
              policy: { scale: { x: 'independent' } },
              tracks: [
                { id: 't1', view: 't1', band: { role: 'y', start: 0, end: 0.45 } },
                { id: 't2', view: 't2', band: { role: 'y', start: 0.55, end: 1 } },
              ],
            },
          ],
        },
        marks: [{ type: 'point', encodings: { position: { x: { field: 'x' }, y: { field: 'y' } } } }],
      }),
    ).toThrow(/independent/i);

    // 4. tracks 的 policy.axis.x = 'outer' 只保留底轨外缘轴，'local' 保留两轨轴；policy.scale.y = 'shared' 共享域
    const makeTrackSpec = (axisMode: 'outer' | 'local', yScaleMode: 'shared' | 'independent') =>
      PlotSchema.parse({
        namespace: 'plot',
        type: 'plot',
        id: 'trk',
        data: { reference: 'd' },
        scales: [
          { type: 'linear', name: 'x', domainPadding: 0 },
          { type: 'linear', name: 'y', domainPadding: 0 },
        ],
        view: {
          defaultView: 't1',
          arrangements: [
            {
              kind: 'track',
              id: 'lanes',
              coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
              sharedRoles: ['x'],
              policy: { axis: { x: axisMode }, scale: { y: yScaleMode }, grid: { x: 'local' } },
              tracks: [
                { id: 't1', view: 't1', band: { role: 'y', start: 0, end: 0.45 } },
                { id: 't2', view: 't2', band: { role: 'y', start: 0.55, end: 1 } },
              ],
            },
          ],
        },
        marks: [
          { type: 'point', coordinateView: 't1', encodings: { position: { x: { field: 'x' }, y: { field: 'y1' } } } },
          { type: 'point', coordinateView: 't2', encodings: { position: { x: { field: 'x' }, y: { field: 'y2' } } } },
        ],
        guides: [
          { type: 'axis', dimension: 'x', coordinateView: 't1' },
          { type: 'axis', dimension: 'x', coordinateView: 't2' },
        ],
      });
    const rows = [
      { x: 0, y1: 0, y2: 0 },
      { x: 10, y1: 10, y2: 100 },
    ];
    const outerLowered = lowerPlotWithDataArtifact(
      makeTrackSpec('outer', 'shared'),
      { d: rows },
      { layout: { width: 320, height: 240 }, textMeasurer: measureLabel, provenance: true },
    );
    const localLowered = lowerPlotWithDataArtifact(
      makeTrackSpec('local', 'independent'),
      { d: rows },
      { layout: { width: 320, height: 240 }, textMeasurer: measureLabel, provenance: true },
    );
    const outerXAxes = collectScopes(outerLowered.child).filter(
      scope => scope.meta?.layer === 'axis' && scope.meta.dimension === 'x',
    );
    const localXAxes = collectScopes(localLowered.child).filter(
      scope => scope.meta?.layer === 'axis' && scope.meta.dimension === 'x',
    );
    expect(outerXAxes).toHaveLength(1);
    expect(outerXAxes[0].meta?.track).toBe('t1');
    expect(localXAxes).toHaveLength(2);

    // shared y 域时，t1 轨道中 y1=10 在 [0,100] 中靠底；independent 时 y1=10 在 [0,10] 顶缘
    const sharedT1 = outerLowered.dataArtifact.frameByCoordinateScopeId.get('t1')?.roleScales?.y?.domain();
    const indepT1 = localLowered.dataArtifact.frameByCoordinateScopeId.get('t1')?.roleScales?.y?.domain();
    expect(sharedT1).toEqual([0, 100]);
    expect(indepT1).toEqual([0, 10]);
  });

  it('SOL-002: polar1D 显式开启角向网格时在内联与独立网格路径均输出辐条网格层', () => {
    // 1. 单视图内联路径
    const inlineSpec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      scales: [{ type: 'linear', name: 'a', domain: [0, 360], domainPadding: 0 }],
      coordinate: { type: 'polar1D', angle: 'a' },
      marks: [{ type: 'point', encodings: { position: { x: { field: 'a' } } } }],
      guides: [{ type: 'axis', dimension: 'x', grid: true }],
    });
    const inlineLowered = lowerPlotWithDataArtifact(
      inlineSpec,
      { d: [{ a: 0 }, { a: 90 }, { a: 180 }] },
      { layout: { width: 300, height: 300 }, textMeasurer: measureLabel, provenance: true },
    );
    const inlineGrids = collectScopes(inlineLowered.child).filter(scope => scope.meta?.layer === 'grid');
    expect(inlineGrids).toHaveLength(1);
    expect(inlineGrids[0].children.some(child => child.type === 'path')).toBe(true);

    // 2. 分面独立网格投放路径（走 expand/grid.ts）
    const facetSpec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      scales: [{ type: 'linear', name: 'a', domain: [0, 360], domainPadding: 0 }],
      view: {
        defaultView: 'v',
        arrangements: [
          { kind: 'facet', id: 'f', coordinate: { type: 'polar1D', angle: 'a' }, view: 'v', column: { field: 'g' } },
        ],
      },
      marks: [{ type: 'point', encodings: { position: { x: { field: 'a' } } } }],
      guides: [{ type: 'axis', dimension: 'x', grid: { applyTo: 'all' } }],
    });
    const facetLowered = lowerPlotWithDataArtifact(
      facetSpec,
      {
        d: [
          { g: 'A', a: 0 },
          { g: 'B', a: 90 },
        ],
      },
      { layout: { width: 400, height: 220 }, textMeasurer: measureLabel, provenance: true },
    );
    const facetGrids = collectScopes(facetLowered.child).filter(scope => scope.meta?.layer === 'grid');
    expect(facetGrids).toHaveLength(2);
  });

  it('P-051: shape 通道按 data.model 字段分类顺序解析 domain，同时保持显式 scale.domain 优先', () => {
    const spec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: {
        reference: 'd',
        model: [
          { name: 'x', type: 'continuous' },
          { name: 'y', type: 'continuous' },
          { name: 'k', type: 'categorical', order: ['C', 'B', 'A'] },
        ],
      },
      scales: [
        { type: 'linear', name: 'x', domain: [0, 10], domainPadding: 0 },
        { type: 'linear', name: 'y', domain: [0, 10], domainPadding: 0 },
      ],
      coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
      marks: [{ type: 'point', encodings: { position: { x: { field: 'x' }, y: { field: 'y' } }, shape: 'k' } }],
    });
    const rows = [
      { x: 1, y: 1, k: 'A' },
      { x: 5, y: 5, k: 'B' },
      { x: 9, y: 9, k: 'C' },
    ];
    const lowered = lowerPlotWithDataArtifact(
      spec,
      { d: rows },
      { layout: { width: 300, height: 200 }, textMeasurer: measureLabel },
    );
    const nodes = collectNodes(lowered.child);
    expect(nodes).toHaveLength(3);
    // C 排第一应拿调色板首位形状（与 A/B 顺序反转）
    const orderedSpec = PlotSchema.parse({
      ...spec,
      data: {
        reference: 'd',
        model: [
          { name: 'x', type: 'continuous' },
          { name: 'y', type: 'continuous' },
          { name: 'k', type: 'categorical', order: ['A', 'B', 'C'] },
        ],
      },
    });
    const ascNodes = collectNodes(
      lowerPlotWithDataArtifact(
        orderedSpec,
        { d: rows },
        { layout: { width: 300, height: 200 }, textMeasurer: measureLabel },
      ).child,
    );
    expect(nodes[2].shape).toEqual(ascNodes[0].shape);
    expect(nodes[0].shape).toEqual(ascNodes[2].shape);
  });

  it('P-052: 符号点图元生效 dx/dy 偏移并同步反映在定位器锚点与自动留白中', () => {
    const baseSpec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      scales: [
        { type: 'linear', name: 'x', domain: [0, 10], domainPadding: 0 },
        { type: 'linear', name: 'y', domain: [0, 10], domainPadding: 0 },
      ],
      coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
      marks: [{ type: 'point', encodings: { position: { x: { field: 'x' }, y: { field: 'y' } } } }],
    });
    const shiftedSpec = PlotSchema.parse({
      ...baseSpec,
      marks: [
        {
          type: 'point',
          encodings: { position: { x: { field: 'x' }, y: { field: 'y' } } },
          properties: { dx: 12, dy: -7 },
        },
      ],
    });
    const rows = [{ x: 5, y: 5 }];
    const baseNode = collectNodes(
      lowerPlotWithDataArtifact(
        baseSpec,
        { d: rows },
        { layout: { width: 300, height: 200 }, textMeasurer: measureLabel },
      ).child,
    )[0];
    const shiftedNode = collectNodes(
      lowerPlotWithDataArtifact(
        shiftedSpec,
        { d: rows },
        { layout: { width: 300, height: 200 }, textMeasurer: measureLabel },
      ).child,
    )[0];
    const [bx, by] = baseNode.position as [number, number];
    const [sx, sy] = shiftedNode.position as [number, number];
    expect(sx).toBeCloseTo(bx + 12, 6);
    expect(sy).toBeCloseTo(by - 7, 6);

    const locator = createPlotLocator(
      shiftedSpec,
      { d: rows },
      { layout: { width: 300, height: 200 }, environment: {} },
    );
    expect(locator.datum(0)?.position).toEqual([sx, sy]);
  });

  it('P-053: 极坐标支持原生 edge/offset 并拒绝 side/crossing/ticks.endpoint；自定义坐标系拒绝非 auto 放置与 crossing/endpoint', () => {
    const polarBase = {
      namespace: 'plot' as const,
      type: 'plot' as const,
      data: { reference: 'd' },
      scales: [
        { type: 'linear' as const, name: 'a', domain: [0, 360], domainPadding: 0 },
        { type: 'linear' as const, name: 'r', domain: [0, 10], domainPadding: 0 },
      ],
      coordinate: { type: 'polar2D' as const, angle: 'a', radius: 'r', innerRadius: 0.3 },
      marks: [{ type: 'point' as const, encodings: { position: { x: { field: 'a' }, y: { field: 'r' } } } }],
    };
    const rows = [{ a: 45, r: 5 }];
    const run = (spec: unknown, extraDefs?: Parameters<typeof lowerPlotWithDataArtifact>[2]['definitions']) =>
      lowerPlotWithDataArtifact(
        PlotSchema.parse(spec),
        { d: rows },
        { layout: { width: 300, height: 300 }, textMeasurer: measureLabel, definitions: extraDefs },
      );

    // 合法 polar edge + offset 成功下沉
    const outerOffset = run({
      ...polarBase,
      guides: [{ type: 'axis', dimension: 'x', placement: { kind: 'edge', edge: 'outer', offset: 15 } }],
    });
    expect(collectScopes(outerOffset.child).length).toBeGreaterThan(0);

    // 非法 polar edge / side / crossing / ticks.endpoint 明确报错
    expect(() =>
      run({ ...polarBase, guides: [{ type: 'axis', dimension: 'x', placement: { kind: 'edge', edge: 'bogus' } }] }),
    ).toThrow(/unsupported polar angular axis edge/i);
    expect(() =>
      run({ ...polarBase, guides: [{ type: 'axis', dimension: 'x', placement: { kind: 'side', side: 'bottom' } }] }),
    ).toThrow(/side axis placement/i);
    expect(() =>
      run({ ...polarBase, guides: [{ type: 'axis', dimension: 'x', crossing: { value: 0, tick: 'hide' } }] }),
    ).toThrow(/crossing/i);
    expect(() =>
      run({ ...polarBase, guides: [{ type: 'axis', dimension: 'x', ticks: { endpoint: { distance: 10 } } }] }),
    ).toThrow(/ticks\.endpoint/i);

    // 自定义坐标系拒绝非 auto placement
    const customCoord = defineCoordinate({
      type: 'custom-axis-test',
      roles: ['x', 'y'],
      schema: strictObject({ type: literal('custom-axis-test'), x: NonBlankStringSchema, y: NonBlankStringSchema }),
      resolve: (_coord, ctx) => {
        const frame = createCoordinateFrame('custom-axis-test', ['x', 'y'], ([x, y]) => [Number(x), Number(y)], {
          roleScales: {
            x: ctx.buildPositionScale(ctx.resolveScaleForRole('x', 'a', [0, 360]), [0, 360], [0, ctx.width]),
            y: ctx.buildPositionScale(ctx.resolveScaleForRole('y', 'r', [0, 10]), [0, 10], [0, ctx.height]),
          },
        });
        const axisLayers = ctx.axisGuides.flatMap(guide => {
          const lowered = ctx.lowerCustomAxis(frame, guide, ctx.fontSize, ctx.provenance);
          return lowered.axisLayer ? [lowered.axisLayer] : [];
        });
        return {
          frame,
          plotArea: { x: 0, y: 0, width: ctx.width, height: ctx.height },
          gridLayers: [],
          axisLayers,
        };
      },
    });
    expect(() =>
      run(
        {
          ...polarBase,
          coordinate: { type: 'custom-axis-test', x: 'a', y: 'r' },
          guides: [{ type: 'axis', dimension: 'x', placement: { kind: 'side', side: 'bottom' } }],
        },
        { coordinates: [customCoord] },
      ),
    ).toThrow(/not supported for custom axes/i);
  });

  it('P-058: 主题关闭 axis.title / tickLabels 后，局部显式重启仍继承 theme.typography 基线', () => {
    const themeRes = resolvePlotTheme(DEFAULT_CANONICAL_THEME, {
      defaultPlot: {
        typography: { font: { family: 'Georgia', size: 15 }, textColor: '#123456' },
        axis: { title: false, tickLabels: false },
      },
    });
    const axisTheme = resolvePlotAxisGuideTheme(themeRes, 'x');
    const merged = mergeAxisGuideDefaults(axisTheme, {
      type: 'axis',
      dimension: 'x',
      title: 'Score',
      tickLabels: { format: '.1f' },
    });
    expect(merged.title).toMatchObject({
      text: 'Score',
      font: { family: 'Georgia', size: 15 },
      textColor: '#123456',
    });
    expect(merged.tickLabels).toMatchObject({
      format: '.1f',
      font: { family: 'Georgia', size: 15 },
      textColor: '#123456',
    });

    // 未局部重启时仍保持 false
    const hidden = mergeAxisGuideDefaults(axisTheme, { type: 'axis', dimension: 'x' });
    expect(hidden.tickLabels).toBe(false);
    expect(hidden.title).toBeUndefined();
  });
});
