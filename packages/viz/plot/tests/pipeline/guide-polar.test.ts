import type { IRChild, IRNode, IRPath, IRScope, IRStep } from '@retikz/core';
import type { Position } from '@retikz/math';
import { pointAtArcAngle } from '@retikz/math';
import { describe, expect, it } from 'vitest';

import type { CoordinateAxisLayoutContext, CoordinateFrame, PositionScale, TickSet } from '../../src/contract';
import { RetikzPlotError } from '../../src/error';
import type { PlotLowerOptions } from '../../src/pipeline';
import { lowerPlotCandidate } from '../../src/pipeline/lower';
import { emitCoordinateAxisLayers, emitCoordinateGridLayers } from '../../src/pipeline/lower';
import type { PolarCoordinateFrame } from '../../src/providers';
import {
  assembleAxisLayout,
  buildPolarFixedRadiusCurve,
  resolveCoordinateRegistry,
  resolvePlotScaleRegistry,
} from '../../src/providers';
import { buildPolarAxisGeometry } from '../../src/providers/coordinate/polar/axis';
import { resolveCoordinateFrame } from '../../src/resolve';
import type { IRPlot, IRPlotAxisGuide } from '../../src/schemas';
import { PlotSchema } from '../../src/schemas';
import { measureLabel } from '../helpers/text-measurement';

type Datasets = Record<string, Array<Record<string, unknown>>>;

const expandOf = (spec: IRPlot, datasets: Datasets, options?: PlotLowerOptions): IRScope =>
  lowerPlotCandidate(spec, datasets, { ...options, textMeasurer: measureLabel }).child as IRScope;

const opts: PlotLowerOptions = { layout: { width: 480, height: 300 } };

const isPath = (child: IRChild): child is IRPath => child.type === 'path';

const isNode = (child: IRChild): child is IRNode => child.type === 'node';

const isScope = (child: IRChild): child is IRScope => child.type === 'scope';

const pathsOf = (layer: IRScope): Array<IRPath> => layer.children.filter(isPath);

const nodesOf = (layer: IRScope): Array<IRNode> => layer.children.filter(isNode);

const nodeByText = (layer: IRScope, text: string): IRNode => {
  const node = nodesOf(layer).find(child => child.text === text);

  expect(node).toBeDefined();
  return node as IRNode;
};

const stepKinds = (path: IRPath): Array<IRStep['kind']> => path.children.map(step => step.kind);

const allKinds = (layer: IRScope): Array<IRStep['kind']> => pathsOf(layer).flatMap(stepKinds);

const stepTo = (step: IRStep): [number, number] => (step as { to: [number, number] }).to;

const segmentsOfAxis = (axisLayer: IRScope): Array<[[number, number], [number, number]]> => {
  const steps = pathsOf(axisLayer).flatMap(p => p.children);
  const segments: Array<[[number, number], [number, number]]> = [];

  for (let i = 0; i + 1 < steps.length; i += 2) segments.push([stepTo(steps[i]), stepTo(steps[i + 1])]);

  return segments;
};

const layersOf = (outer: IRScope): { children: Array<IRChild>; markIndex: number } => {
  const children = outer.children;
  const markIndex = children.findIndex(
    child =>
      isScope(child) &&
      (child.defaults?.node?.shape !== undefined || child.defaults?.path?.style?.strokeWidth !== undefined),
  );

  return { children, markIndex };
};

const polarSpec = (guides: Array<Record<string, unknown>>, extra: Record<string, unknown> = {}): IRPlot =>
  PlotSchema.parse({
    namespace: 'plot',
    type: 'plot',
    data: { reference: 'd' },
    scales: [
      { type: 'band', name: 'a' },
      { type: 'linear', name: 'r', domain: [0, 10] },
    ],
    coordinate: { type: 'polar2D', x: 'a', y: 'r', ...extra },
    marks: [
      {
        type: 'path',
        encodings: { position: { x: { field: 'cat' }, y: { field: 'value' } } },
        properties: { closed: true },
      },
    ],
    guides,
  });

const ROWS = [
  { cat: 'A', value: 8 },
  { cat: 'B', value: 5 },
  { cat: 'C', value: 9 },
  { cat: 'D', value: 6 },
];

const fakeScale = (
  map: (value: number) => number,
  domain: ReadonlyArray<number> = [0, 1],
  scaleRange: readonly [number, number] = [0, 0],
): PositionScale => ({
  map: value => map(value as number),
  domain,
  bandwidth: 0,
  step: 0,
  continuity: 'continuous',
  ticks: () => ({ values: [], labels: [] }),
  range: [scaleRange[0], scaleRange[1]],
});

const fakePolarRoleCapability = (scale: PositionScale): Required<CoordinateFrame['roles']['x']> => ({
  scale,
  cyclic: false,
  tangentAt: () => [1, 0],
  boundaryNormalAt: () => [1, 0] as const,
  screenExtentToRoleUnits: (_mappedValues, screenExtent) => screenExtent,
});

type PolarGuideInput = {
  guideContext: Pick<CoordinateAxisLayoutContext, 'textMeasurer' | 'fontSize'> & {
    angularTicks: TickSet;
    radialTicks: TickSet;
  };
  frame: PolarCoordinateFrame;
};

const lowerGuide = (guide: IRPlotAxisGuide, input: PolarGuideInput) => {
  const isAngular = guide.dimension === 'x';
  const layout = assembleAxisLayout(
    guide,
    isAngular ? input.guideContext.angularTicks : input.guideContext.radialTicks,
    isAngular ? input.frame.roles.x.scale : input.frame.roles.y.scale,
    buildPolarAxisGeometry(guide, input.frame),
    input.guideContext,
  );
  const gridLayers = emitCoordinateGridLayers(
    input.frame,
    {
      projectGridLine: ({ role, mappedValue }) => {
        if (!Number.isFinite(mappedValue)) return null;
        if (role === 'x') {
          const start = input.frame.projectPoint([mappedValue, input.frame.innerRadius]);
          const end = input.frame.projectPoint([mappedValue, input.frame.outerRadius]);
          return start !== null && end !== null
            ? [
                { kind: 'move', to: start },
                { kind: 'line', to: end },
              ]
            : null;
        }
        if (role === 'y') {
          if (mappedValue <= 0) return null;
          return buildPolarFixedRadiusCurve(input.frame, mappedValue);
        }
        return null;
      },
    },
    {
      guides: [guide],
      axisTicksByRole: { x: input.guideContext.angularTicks, y: input.guideContext.radialTicks },
    },
  );
  return {
    axisLayer: emitCoordinateAxisLayers([guide], [layout], { fontSize: input.guideContext.fontSize })[0] ?? null,
    gridLayer: gridLayers[0] ?? null,
  };
};

const createPolarGuideContext = ({
  center = [100, 100],
  innerRadius = 20,
  outerRadius = 80,
  startAngle = 0,
  endAngle = 180,
  fontSize = 11,
  angularScale = fakeScale(value => value),
  radialScale = fakeScale(value => value),
  angularTicks = { values: [], labels: [] },
  radialTicks = { values: [], labels: [] },
  projectPoint,
}: {
  center?: [number, number];
  innerRadius?: number;
  outerRadius?: number;
  startAngle?: number;
  endAngle?: number;
  fontSize?: number;
  angularScale?: PositionScale;
  radialScale?: PositionScale;
  angularTicks?: { values: Array<number>; labels: Array<string> };
  radialTicks?: { values: Array<number>; labels: Array<string> };
  projectPoint?: (mapped: ReadonlyArray<number>) => [number, number] | null;
} = {}): PolarGuideInput => ({
  guideContext: {
    textMeasurer: measureLabel,
    fontSize,
    angularTicks,
    radialTicks,
  },
  frame: {
    type: 'polar2D',
    roles: {
      x: fakePolarRoleCapability(angularScale),
      y: fakePolarRoleCapability(radialScale),
    },
    center,
    innerRadius,
    outerRadius,
    startAngle,
    endAngle,
    interpolation: 'polar',
    angularSkeleton: [0, 90, 180, 270],
    mapRoles: () => null,
    projectPoint:
      projectPoint ??
      (([angle, radius]) =>
        Number.isFinite(angle) && Number.isFinite(radius) ? pointAtArcAngle(center, radius, angle) : null),
    projectPolar: (angle, radius) =>
      Number.isFinite(angle) && Number.isFinite(radius) ? pointAtArcAngle(center, radius, angle) : null,
    projectCell: () => ({
      position: center,
      shape: {
        type: 'sector',
        params: {
          innerRadius: 0,
          outerRadius: 1,
          startAngle: 0,
          endAngle: 1,
        },
      },
    }),
  },
});

const polarAngularGuideContext = (values: Array<number>, labels: Array<string>): PolarGuideInput =>
  createPolarGuideContext({
    center: [200, 200],
    innerRadius: 0,
    outerRadius: 100,
    startAngle: 0,
    endAngle: 360,
    fontSize: 10,
    angularScale: fakeScale(value => value, values, [0, 360]),
    angularTicks: { values, labels },
  });

describe('极轴下沉 — 角度轴、径向轴与网格（契约）', () => {
  it('离散角度轴默认使用闭合弦边界并按类别生成刻度和标签', () => {
    const outer = expandOf(polarSpec([{ type: 'axis', dimension: 'x' }]), { d: ROWS }, opts);
    const { children, markIndex } = layersOf(outer);
    const axisLayer = children.slice(markIndex + 1).find(isScope) as IRScope;

    expect(axisLayer).toBeDefined();
    expect(allKinds(axisLayer)).toContain('line');
    expect(allKinds(axisLayer)).toContain('cycle');
    expect(allKinds(axisLayer)).not.toContain('arc');

    const tickSegments = pathsOf(axisLayer)
      .flatMap(p => p.children)
      .filter(step => step.kind === 'line');
    expect(tickSegments.length).toBeGreaterThanOrEqual(4);

    const labels = nodesOf(axisLayer);
    expect(labels).toHaveLength(4);
    expect(labels.map(n => n.text).sort()).toEqual(['A', 'B', 'C', 'D']);
  });

  it('部分离散角轴连接每个结构方向无闭合', () => {
    const outer = expandOf(
      polarSpec([{ type: 'axis', dimension: 'x' }], { startAngle: 0, endAngle: 180 }),
      { d: ROWS.slice(0, 3) },
      opts,
    );
    const { children, markIndex } = layersOf(outer);
    const axisLayer = children.slice(markIndex + 1).find(isScope) as IRScope;
    const boundary = pathsOf(axisLayer)[0];

    expect(stepKinds(boundary)).toEqual(['move', 'line', 'line']);
  });

  it('polar 插值使离散角度轴保留圆形轴线且半径接近外半径', () => {
    const outer = expandOf(
      polarSpec([{ type: 'axis', dimension: 'x' }], { interpolation: 'polar' }),
      { d: ROWS },
      opts,
    );
    const { children, markIndex } = layersOf(outer);
    const axisLayer = children.slice(markIndex + 1).find(isScope) as IRScope;
    const circleStep = pathsOf(axisLayer)
      .flatMap(p => p.children)
      .find(step => step.kind === 'circlePath') as { radius?: number } | undefined;

    expect(circleStep).toBeDefined();
    expect(circleStep?.radius).toBeGreaterThan(0);
    expect(circleStep?.radius).toBeLessThanOrEqual(150);
  });

  it('角度标签保留手写文本布局且 tickLabels:false 保留闭合轴线', () => {
    const withLayout = expandOf(
      polarSpec([{ type: 'axis', dimension: 'x', tickLabels: { lineHeight: 24, maxTextWidth: 80, layout: false } }], {
        interpolation: 'polar',
      }),
      { d: ROWS },
      opts,
    );
    const { children: layoutChildren, markIndex: layoutMarkIndex } = layersOf(withLayout);
    const layoutLabels = nodesOf(layoutChildren.slice(layoutMarkIndex + 1).find(isScope) as IRScope);

    expect(layoutLabels).toHaveLength(4);
    for (const label of layoutLabels) {
      expect(label.layout).toMatchObject({ lineHeight: 24, maxTextWidth: 80 });
      expect(label.layout?.textAlign).toBeDefined();
    }

    const withoutLabels = expandOf(polarSpec([{ type: 'axis', dimension: 'x', tickLabels: false }]), { d: ROWS }, opts);
    const { children: noLabelChildren, markIndex: noLabelMarkIndex } = layersOf(withoutLabels);
    const noLabelAxis = noLabelChildren.slice(noLabelMarkIndex + 1).find(isScope) as IRScope;

    expect(nodesOf(noLabelAxis)).toHaveLength(0);
    expect(allKinds(noLabelAxis)).toContain('cycle');
    expect(allKinds(noLabelAxis)).not.toContain('arc');
  });

  it('径向轴沿起始角生成直线辐条、垂直且不越界的刻度与刻度标签', () => {
    const radialSpec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      scales: [
        { type: 'linear', name: 'a', domain: [0, 360] },
        { type: 'linear', name: 'r', domain: [0, 10] },
      ],
      coordinate: { type: 'polar2D', x: 'a', y: 'r' },
      marks: [{ type: 'point', encodings: { position: { x: { field: 'theta' }, y: { field: 'value' } } } }],
      guides: [{ type: 'axis', dimension: 'y' }],
    });
    const radialRows = [
      { theta: 0, value: 0 },
      { theta: 90, value: 5 },
      { theta: 180, value: 10 },
    ];
    const outer = expandOf(radialSpec, { d: radialRows }, opts);
    const { children, markIndex } = layersOf(outer);
    const axisLayer = children.slice(markIndex + 1).find(isScope) as IRScope;

    expect(axisLayer).toBeDefined();
    expect(allKinds(axisLayer)).toContain('line');
    expect(allKinds(axisLayer)).not.toContain('arc');

    const [axisLine, ...tickSegments] = segmentsOfAxis(axisLayer);
    const [from, to] = axisLine;
    expect(Math.abs(to[1] - from[1])).toBeLessThan(1);
    expect(Math.abs(to[0] - from[0])).toBeGreaterThan(0);

    const innerX = Math.min(from[0], to[0]);
    const outerX = Math.max(from[0], to[0]);
    const eps = 1e-6;
    expect(tickSegments.length).toBeGreaterThan(0);
    for (const [tFrom, tTo] of tickSegments) {
      expect(Math.abs(tTo[0] - tFrom[0])).toBeLessThan(eps);
      expect(Math.abs(tTo[1] - tFrom[1])).toBeGreaterThan(0);
      for (const point of [tFrom, tTo]) {
        expect(point[0]).toBeGreaterThanOrEqual(innerX - eps);
        expect(point[0]).toBeLessThanOrEqual(outerX + eps);
      }
    }

    expect(nodesOf(axisLayer).length).toBeGreaterThan(0);
    expect(nodesOf(axisLayer).every(n => typeof n.text === 'string')).toBe(true);
  });

  it('半径网格与角度网格分别生成同心圆、多边形环与径向辐条，并按 grid → mark → axis 排序', () => {
    const radiusGridSpec: IRPlot = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      scales: [
        { type: 'linear', name: 'a', domain: [0, 360] },
        { type: 'linear', name: 'r', domain: [0, 10] },
      ],
      coordinate: { type: 'polar2D', x: 'a', y: 'r' },
      marks: [{ type: 'point', encodings: { position: { x: { field: 'theta' }, y: { field: 'value' } } } }],
      guides: [{ type: 'axis', dimension: 'y', grid: true }],
    });
    const radiusOuter = expandOf(radiusGridSpec, { d: [{ theta: 0, value: 5 }] }, opts);
    const { children: rChildren, markIndex: rMarkIndex } = layersOf(radiusOuter);
    const radiusGridLayer = rChildren.slice(0, rMarkIndex).find(isScope) as IRScope;
    const circles = pathsOf(radiusGridLayer)
      .flatMap(p => p.children)
      .filter(step => step.kind === 'circlePath') as Array<{ radius?: number }>;
    const radii = circles.map(circle => circle.radius ?? 0).filter(radius => radius > 0);

    expect(radii.length).toBeGreaterThanOrEqual(1);
    expect(new Set(radii.map(r => r.toFixed(3))).size).toBe(radii.length);

    const polygonGridOuter = expandOf(polarSpec([{ type: 'axis', dimension: 'y', grid: true }]), { d: ROWS }, opts);
    const { children: pChildren, markIndex: pMarkIndex } = layersOf(polygonGridOuter);
    const polygonGrid = pChildren.slice(0, pMarkIndex).find(isScope) as IRScope;
    expect(allKinds(polygonGrid)).toContain('line');
    expect(allKinds(polygonGrid)).toContain('cycle');
    expect(allKinds(polygonGrid)).not.toContain('arc');

    const angleGridOuter = expandOf(polarSpec([{ type: 'axis', dimension: 'x', grid: true }]), { d: ROWS }, opts);
    const { children: aChildren, markIndex: aMarkIndex } = layersOf(angleGridOuter);
    const angleGrid = aChildren.slice(0, aMarkIndex).find(isScope) as IRScope;
    expect(allKinds(angleGrid)).not.toContain('arc');
    expect(
      pathsOf(angleGrid)
        .flatMap(p => p.children)
        .filter(step => step.kind === 'line'),
    ).toHaveLength(6);

    const layeredOuter = expandOf(
      polarSpec([
        { type: 'axis', dimension: 'x' },
        { type: 'axis', dimension: 'y', grid: true },
      ]),
      { d: ROWS },
      opts,
    );
    const { children: lChildren, markIndex: lMarkIndex } = layersOf(layeredOuter);
    expect(lMarkIndex).toBeGreaterThan(0);
    expect(lChildren.slice(0, lMarkIndex).length).toBeGreaterThanOrEqual(1);
    expect(lChildren.slice(lMarkIndex + 1).length).toBeGreaterThanOrEqual(1);
    expect(
      lChildren.slice(0, lMarkIndex).every(child => isScope(child) && child.defaults?.node?.shape === undefined),
    ).toBe(true);
  });

  it('重复极坐标角度轴抛出 duplicate axis 与 x:auto 错误', () => {
    const spec = polarSpec([
      { type: 'axis', dimension: 'x' },
      { type: 'axis', dimension: 'x' },
    ]);

    expect(() => expandOf(spec, { d: ROWS }, opts)).toThrow(/duplicate axis.*x:auto/i);
  });
});

describe('离散角向的径向轴投影与原生 edge/offset 放置', () => {
  it('角向边界网格止于多边形边，不延伸到外接圆', () => {
    const outer = expandOf(
      polarSpec([{ type: 'axis', dimension: 'x', grid: { includeDomain: true } }]),
      { d: [...ROWS, { cat: 'E', value: 7 }] },
      opts,
    );
    const { children, markIndex } = layersOf(outer);
    const grid = children.slice(0, markIndex).find(isScope)!;
    const axis = children.slice(markIndex + 1).find(isScope)!;
    const vertices = pathsOf(axis)[0]
      .children.filter(step => step.kind === 'move' || step.kind === 'line')
      .map(stepTo);
    const first = vertices[0],
      last = vertices.at(-1)!;
    const expected = [(first[0] + last[0]) / 2, (first[1] + last[1]) / 2];
    const spokes = segmentsOfAxis(grid);
    expect(spokes).toHaveLength(7);
    for (const segment of spokes.slice(-2)) {
      expect(segment[1][0]).toBeCloseTo(expected[0], 6);
      expect(segment[1][1]).toBeCloseTo(expected[1], 6);
    }
  });

  it.each([
    { startAngle: 0, sweep: 360 },
    { startAngle: 30, sweep: 360 },
    { startAngle: -45, sweep: 360 },
    { startAngle: 30, sweep: -360 },
  ])('起始角 $startAngle、跨度 $sweep 的轴、刻度和标题与多边形边对齐', ({ startAngle, sweep }) => {
    const rows = [...ROWS, { cat: 'E', value: 7 }];
    const outer = expandOf(
      polarSpec(
        [
          {
            type: 'axis',
            dimension: 'y',
            grid: { includeDomain: false },
            ticks: { values: [5, 10] },
            tickLabels: { layout: false },
            title: { text: 'radius', placement: 1 },
          },
        ],
        { startAngle, endAngle: startAngle + sweep },
      ),
      { d: rows },
      opts,
    );
    const scopes = outer.children.filter(isScope);
    const grid = scopes.find(layer => allKinds(layer).includes('cycle'))!;
    const axis = scopes.find(layer => nodesOf(layer).some(node => node.text === 'radius'))!;
    const segments = segmentsOfAxis(axis);
    const direction = [Math.cos((startAngle * Math.PI) / 180), Math.sin((startAngle * Math.PI) / 180)];
    const along = (point: readonly [number, number]) => point[0] * direction[0] + point[1] * direction[1];
    const rings = pathsOf(grid);
    expect(rings).toHaveLength(2);
    for (let index = 0; index < rings.length; index++) {
      const vertices = rings[index].children.filter(step => step.kind === 'move' || step.kind === 'line').map(stepTo);
      const first = vertices[0],
        last = vertices.at(-1)!;
      const expected: [number, number] = [(first[0] + last[0]) / 2, (first[1] + last[1]) / 2];
      const tick = segments[index + 1];
      expect(tick[0][0]).toBeCloseTo(expected[0], 6);
      expect(tick[0][1]).toBeCloseTo(expected[1], 6);
      expect(along(tick[1])).toBeCloseTo(along(tick[0]), 6);
      const label = nodesOf(axis).find(node => String(node.text) === String((index + 1) * 5))!;
      const labelPos = label.position as [number, number];
      // 近轴端点对齐：近轴水平端（start 取左端、end 取右端、middle 取中心）落于刻度法向延长线上
      const labelFontSize = typeof label.style?.font?.size === 'number' ? label.style.font.size : 12;
      const measured = measureLabel({ text: String(label.text), font: { size: labelFontSize } });
      const nearEndX =
        label.layout?.textAlign === 'start'
          ? labelPos[0] - measured.width / 2
          : label.layout?.textAlign === 'end'
            ? labelPos[0] + measured.width / 2
            : labelPos[0];
      expect(along([nearEndX, labelPos[1]])).toBeCloseTo(along(expected), 6);
      if (index === 1) {
        expect(segments[0][1][0]).toBeCloseTo(expected[0], 6);
        expect(segments[0][1][1]).toBeCloseTo(expected[1], 6);
        const title = nodesOf(axis).find(node => node.text === 'radius')!;
        expect(along(title.position as [number, number])).toBeCloseTo(along(expected), 6);
      }
    }
  });

  it('inner 角轴标签/标题向内偏移，径向 end 轴向扇区外偏移，且支持原生 edge/offset 并拒绝不支持的放置与交叉配置', () => {
    const collectNodes = (child: IRChild): Array<IRNode> =>
      child.type === 'node'
        ? [child as IRNode]
        : child.type === 'scope'
          ? (child as IRScope).children.flatMap(collectNodes)
          : [];
    const innerSpec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      scales: [
        { type: 'linear', name: 'a', domain: [0, 100], domainPadding: 0 },
        { type: 'linear', name: 'r', domain: [0, 100], domainPadding: 0 },
      ],
      coordinate: { type: 'polar2D', x: 'a', y: 'r', innerRadius: 0.6 },
      marks: [{ type: 'point', encodings: { position: { x: { field: 'a' }, y: { field: 'r' } } } }],
      guides: [{ type: 'axis', dimension: 'x', title: 'InnerTitle', placement: { kind: 'edge', edge: 'inner' } }],
    });
    const innerLowered = lowerPlotCandidate(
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
    const allInnerNodes = collectNodes(innerLowered.child);
    const innerRingRadius = Math.min(
      ...allInnerNodes
        .filter(node => node.text === undefined && Array.isArray(node.position))
        .map(node =>
          Math.hypot(
            (node.position as [number, number])[0] - center[0],
            (node.position as [number, number])[1] - center[1],
          ),
        ),
    );
    const labelNodes = allInnerNodes.filter(node => node.text !== undefined);
    expect(labelNodes.length).toBeGreaterThan(0);
    for (const label of labelNodes) {
      if (Array.isArray(label.position)) {
        expect(Math.hypot(label.position[0] - center[0], label.position[1] - center[1])).toBeLessThan(innerRingRadius);
      }
    }

    const radialEndSpec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      scales: [
        { type: 'linear', name: 'a', domain: [0, 10], domainPadding: 0 },
        { type: 'linear', name: 'r', domain: [0, 10], domainPadding: 0 },
      ],
      coordinate: { type: 'polar2D', x: 'a', y: 'r', startAngle: 0, endAngle: 90 },
      marks: [{ type: 'point', encodings: { position: { x: { field: 'a' }, y: { field: 'r' } } } }],
      guides: [{ type: 'axis', dimension: 'y', placement: { kind: 'edge', edge: 'end', offset: 12 } }],
    });
    const radialLabels = collectNodes(
      lowerPlotCandidate(
        radialEndSpec,
        { d: [{ a: 5, r: 5 }] },
        { layout: { width: 300, height: 300 }, textMeasurer: measureLabel },
      ).child,
    ).filter(node => node.text !== undefined);
    expect(radialLabels.length).toBeGreaterThan(0);
    for (const label of radialLabels) {
      if (Array.isArray(label.position)) expect(label.position[0]).toBeLessThan(center[0]);
    }

    const polarBase = {
      namespace: 'plot' as const,
      type: 'plot' as const,
      data: { reference: 'd' },
      scales: [
        { type: 'linear' as const, name: 'a', domain: [0, 360], domainPadding: 0 },
        { type: 'linear' as const, name: 'r', domain: [0, 10], domainPadding: 0 },
      ],
      coordinate: { type: 'polar2D' as const, x: 'a', y: 'r', innerRadius: 0.3 },
      marks: [{ type: 'point' as const, encodings: { position: { x: { field: 'a' }, y: { field: 'r' } } } }],
    };
    const run = (guides: Array<Record<string, unknown>>) =>
      lowerPlotCandidate(
        PlotSchema.parse({ ...polarBase, guides }),
        { d: [{ a: 45, r: 5 }] },
        { layout: { width: 300, height: 300 }, textMeasurer: measureLabel },
      );

    expect(() =>
      run([{ type: 'axis', dimension: 'x', placement: { kind: 'edge', edge: 'outer', offset: 15 } }]),
    ).not.toThrow();
    expect(() => run([{ type: 'axis', dimension: 'x', placement: { kind: 'edge', edge: 'bogus' } }])).toThrow(
      /unsupported polar angular axis edge/i,
    );
    expect(() => run([{ type: 'axis', dimension: 'x', placement: { kind: 'side', side: 'bottom' } }])).toThrow(
      /side axis placement/i,
    );
    expect(() => run([{ type: 'axis', dimension: 'x', crossing: { value: 0, tick: 'hide' } }])).toThrow(/crossing/i);
    expect(() => run([{ type: 'axis', dimension: 'x', ticks: { endpoint: { distance: 10 } } }])).toThrow(
      /ticks\.endpoint/i,
    );
  });
});

describe('lowerGuide 极坐标单元测试', () => {
  it('角轴标题按各标签自身的法向预留宽度，标签只测量一次', () => {
    const input = createPolarGuideContext({ angularTicks: { values: [0, 90], labels: ['Wide', 'Short'] } });
    const measured: Array<unknown> = [];
    const { axisLayer } = lowerGuide(
      {
        type: 'axis',
        dimension: 'x',
        ticks: { length: 4 },
        tickLabels: { gap: 3, layout: false },
        title: { text: 'Theta', placement: 0.5, padding: 2 },
      },
      {
        ...input,
        guideContext: {
          ...input.guideContext,
          textMeasurer: ({ text }) => {
            measured.push(text);
            return { width: text === 'Wide' ? 40 : 10, height: 10 };
          },
        },
      },
    );
    expect(measured).toEqual(['Wide', 'Short', 'Theta']);
    // 标题在 90°，0° 的宽标签决定外延，不能按标题自己的法向只计算标签高度
    expect((nodeByText(axisLayer, 'Theta').position as [number, number])[1]).toBeCloseTo(100 + 80 + 4 + 3 + 40 + 2 + 5);
  });

  it('极坐标角度轴标题放置沿角度范围采样，且 axis 朝向沿圆弧切线', () => {
    const context = createPolarGuideContext({ angularTicks: { values: [], labels: [] } });
    const atEnd = nodeByText(
      lowerGuide({ type: 'axis', dimension: 'x', title: { text: 'theta', placement: 'at-end' } }, context).axisLayer,
      'theta',
    );
    const tangent = nodeByText(
      lowerGuide(
        { type: 'axis', dimension: 'x', title: { text: 'theta', placement: 'at-end', orientation: 'axis' } },
        context,
      ).axisLayer,
      'theta',
    );

    expect((atEnd.position as [number, number])[0]).toBeLessThan(40);
    expect(tangent.rotate).toBeCloseTo(-90, 6);
  });

  it('极坐标角度刻度标签随角度向外延伸并支持显式对齐覆盖', () => {
    const values = [0, 30, 90, 180, 270];
    const labels = ['Right', 'Diagonal label', 'Bottom', 'Left', 'Top'];
    const { axisLayer } = lowerGuide({ type: 'axis', dimension: 'x' }, polarAngularGuideContext(values, labels));

    const right = nodeByText(axisLayer, 'Right');
    const diagonal = nodeByText(axisLayer, 'Diagonal label');
    const bottom = nodeByText(axisLayer, 'Bottom');
    const left = nodeByText(axisLayer, 'Left');
    const top = nodeByText(axisLayer, 'Top');

    expect(right.layout?.textAlign).toBe('start');
    expect(right.position).toEqual([310 + measureLabel({ text: right.text!, font: { size: 10 } }).width / 2, 200]);
    expect(diagonal.layout?.textAlign).toBe('start');
    const { width, height } = measureLabel({ text: diagonal.text!, font: { size: 10 } });
    const diagonalRadius = 110 + (Math.cos(Math.PI / 6) * width + Math.sin(Math.PI / 6) * height) / 2;
    expect((diagonal.position as [number, number])[0]).toBeCloseTo(200 + Math.cos(Math.PI / 6) * diagonalRadius, 6);
    expect((diagonal.position as [number, number])[1]).toBeCloseTo(200 + Math.sin(Math.PI / 6) * diagonalRadius, 6);
    expect(bottom.layout?.textAlign).toBe('middle');
    expect(bottom.position).toEqual([200, 316]);
    expect(left.layout?.textAlign).toBe('end');
    expect(left.position).toEqual([90 - measureLabel({ text: left.text!, font: { size: 10 } }).width / 2, 200]);
    expect(top.layout?.textAlign).toBe('middle');
    expect(top.position).toEqual([200, 84]);

    const overridden = lowerGuide(
      { type: 'axis', dimension: 'x', tickLabels: { textAlign: 'middle' } },
      polarAngularGuideContext([0], ['Right']),
    ).axisLayer;
    expect(nodeByText(overridden, 'Right').layout?.textAlign).toBe('middle');
  });

  it('极坐标角度刻度标签中心跨越主方位角时连续移动', () => {
    const atCardinal = nodeByText(
      lowerGuide({ type: 'axis', dimension: 'x' }, polarAngularGuideContext([90], ['Waseca'])).axisLayer,
      'Waseca',
    );
    const pastCardinal = nodeByText(
      lowerGuide({ type: 'axis', dimension: 'x' }, polarAngularGuideContext([91.5], ['Waseca'])).axisLayer,
      'Waseca',
    );
    const [cardinalX, cardinalY] = atCardinal.position as [number, number];
    const [pastX, pastY] = pastCardinal.position as [number, number];

    expect(Math.hypot(pastX - cardinalX, pastY - cardinalY)).toBeLessThan(4);
  });

  it('极坐标半径轴标题放置沿半径范围采样', () => {
    const { axisLayer } = lowerGuide(
      { type: 'axis', dimension: 'y', title: { text: 'radius', placement: 'at-end' } },
      createPolarGuideContext({
        radialTicks: { values: [], labels: [] },
        projectPoint: ([angle, radius]) => pointAtArcAngle([100, 100], radius, angle),
      }),
    );
    const title = nodeByText(axisLayer, 'radius');

    expect((title.position as [number, number])[0]).toBeCloseTo(180, 6);
  });

  it('极坐标角度网格的 source、minor 与周期定义域端点去重保留辐射路径', () => {
    const { gridLayer } = lowerGuide(
      {
        type: 'axis',
        dimension: 'x',
        grid: { ticks: { values: [0, 90] }, minor: { ticks: { values: [0, 45, 90] }, dashPattern: [2, 2] } },
      },
      createPolarGuideContext({ angularTicks: { values: [], labels: [] } }),
    );
    const [majorGrid, minorGrid] = gridLayer.children as Array<IRPath>;

    expect(majorGrid.children).toHaveLength(4);
    expect(majorGrid.children.every(step => step.kind !== 'arc')).toBe(true);
    expect(minorGrid.children).toHaveLength(2);
    expect(minorGrid.style?.dashPattern).toEqual([2, 2]);

    // 真实 Plot linear 比例尺与 [0, 360] 极坐标整圆下的 includeDomain 网格端点全部为有限有效辐条
    const realCyclicSpec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      scales: [
        { type: 'linear', name: 'ang', domain: [0, 360], domainPadding: 0 },
        { type: 'linear', name: 'rad', domain: [0, 10], domainPadding: 0 },
      ],
      coordinate: { type: 'polar2D', x: 'ang', y: 'rad', startAngle: 0, endAngle: 360 },
      marks: [
        {
          type: 'point',
          properties: { autoPadding: false },
          encodings: { position: { x: { field: 'a' }, y: { field: 'r' } } },
        },
      ],
      guides: [{ type: 'axis', dimension: 'x', grid: { ticks: { values: [90] }, includeDomain: true } }],
    });
    const realCyclicScope = expandOf(
      realCyclicSpec,
      {
        d: [
          { a: 0, r: 2 },
          { a: 360, r: 8 },
        ],
      },
      { ...opts, provenance: true },
    );
    const realCyclicGrid = realCyclicScope.children.find(
      (child): child is IRScope => isScope(child) && child.meta?.layer === 'grid',
    )!;
    const realCyclicSpokes = segmentsOfAxis(realCyclicGrid);
    expect(realCyclicSpokes).toHaveLength(3);
    for (const [start, end] of realCyclicSpokes) {
      expect(Number.isFinite(start[0]) && Number.isFinite(start[1])).toBe(true);
      expect(Number.isFinite(end[0]) && Number.isFinite(end[1])).toBe(true);
    }
  });

  it('支持带符号局部圆弧、chord 闭合与非有限弧角跳过，以及 polar1D 抽稀后保持完整角向骨架', () => {
    // 1. 正向与负向带符号局部圆弧
    for (const [startAngle, endAngle] of [
      [0, 120],
      [120, 0],
    ] as const) {
      const radialGrid = lowerGuide(
        { type: 'axis', dimension: 'y', grid: { ticks: { values: [50] } } },
        createPolarGuideContext({ startAngle, endAngle, radialScale: fakeScale(v => v, [0, 80], [20, 80]) }),
      ).gridLayer;
      const arcStep = pathsOf(radialGrid)[0].children[1];
      expect(arcStep.kind).toBe('arc');
      if (arcStep.kind === 'arc') {
        expect(arcStep.startAngle).toBe(startAngle);
        expect(arcStep.endAngle).toBe(endAngle);
      }
    }

    // 2. chord 闭合多边形环与非有限弧角跳过
    const chordContext = createPolarGuideContext({ startAngle: 0, endAngle: 360 });
    chordContext.frame.interpolation = 'chord';
    const chordCurve = buildPolarFixedRadiusCurve(chordContext.frame, 50);
    expect(chordCurve).not.toBeNull();
    expect(chordCurve![0].kind).toBe('move');
    expect(chordCurve!.at(-1)?.kind).toBe('close');
    expect(chordCurve!.slice(1, -1).every(command => command.kind === 'line')).toBe(true);
    expect(chordCurve!.length).toBeGreaterThanOrEqual(4);
    expect(buildPolarFixedRadiusCurve(chordContext.frame, 50, 'polar', [0, Number.NaN])).toBeNull();
    expect(buildPolarFixedRadiusCurve(chordContext.frame, 0, 'polar', [0, 180])).toBeNull();

    // 3. polar1D 在 density 抽稀刻度后，网格辐条仍投影到未抽稀的完整角向骨架
    const polar1DSpec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      scales: [{ type: 'band', name: 'a' }],
      coordinate: { type: 'polar1D', x: 'a' },
      marks: [{ type: 'point', properties: { autoPadding: false }, encodings: { position: { x: { field: 'cat' } } } }],
      guides: [
        {
          type: 'axis',
          dimension: 'x',
          ticks: { density: { kind: 'sample', maxCount: 2 } },
          grid: { includeDomain: true },
        },
      ],
    });
    const polar1DScope = expandOf(polar1DSpec, { d: [...ROWS, { cat: 'E', value: 7 }] }, { ...opts, provenance: true });
    const polar1DGrid = polar1DScope.children.find(
      (child): child is IRScope => isScope(child) && child.meta?.layer === 'grid',
    );
    expect(polar1DGrid).toBeDefined();
    const polar1DSpokes = segmentsOfAxis(polar1DGrid!);
    expect(polar1DSpokes.length).toBeGreaterThanOrEqual(3);
    for (const [start, end] of polar1DSpokes) {
      expect(Number.isFinite(start[0]) && Number.isFinite(start[1])).toBe(true);
      expect(Number.isFinite(end[0]) && Number.isFinite(end[1])).toBe(true);
    }
  });

  it('极轴拒绝结构线箭头几何', () => {
    expect(() =>
      lowerGuide(
        { type: 'axis', dimension: 'x', line: { arrow: { positive: true } } },
        createPolarGuideContext({ startAngle: 0, endAngle: 360 }),
      ),
    ).toThrow(/axis line/);
  });

  it('T03/T05/T07/T09/T10/T11: 极坐标闭合/开弧/多圈拓扑、径向轴默认旋转与 bounds、内侧错行截断与 polar1D radius:0.5 试算', () => {
    // 1. 0°→360° 闭合角轴：preserveEnds 仅锚定首项并拦截末项环回冲突；parity 不强锁末项
    const closedContext = createPolarGuideContext({
      startAngle: 0,
      endAngle: 360,
      outerRadius: 50,
      angularScale: fakeScale(v => v, [0, 360], [0, 360]),
      angularTicks: { values: [0, 180, 355], labels: ['StartLabel', 'MidLabel', 'EndLabel'] },
    });
    const closedGreedy = lowerGuide(
      {
        type: 'axis',
        dimension: 'x',
        tickLabels: { layout: { avoid: [{ kind: 'hide', strategy: 'greedy', preserveEnds: true }] } },
      },
      closedContext,
    ).axisLayer;
    expect(nodesOf(closedGreedy).map(node => node.text)).toEqual(['StartLabel', 'MidLabel']);

    const closedParity = lowerGuide(
      {
        type: 'axis',
        dimension: 'x',
        tickLabels: { layout: { avoid: [{ kind: 'hide', strategy: 'parity', preserveEnds: true }] } },
      },
      closedContext,
    ).axisLayer;
    expect(nodesOf(closedParity).map(node => node.text)).toEqual(['StartLabel', 'MidLabel']);

    // 2. 0°→450° 多圈开弧按开放轴处理，跨圈冲突交 hide 兜底
    const multiTurnContext = createPolarGuideContext({
      startAngle: 0,
      endAngle: 450,
      outerRadius: 50,
      angularScale: fakeScale(v => v, [0, 450], [0, 450]),
      angularTicks: { values: [0, 180, 360, 450], labels: ['A0', 'A180', 'A360', 'A450'] },
    });
    const multiTurn = lowerGuide(
      {
        type: 'axis',
        dimension: 'x',
        tickLabels: { layout: { avoid: [{ kind: 'wrap', separation: 4 }, { kind: 'hide' }] } },
      },
      multiTurnContext,
    ).axisLayer;
    const multiTexts = nodesOf(multiTurn).map(node => node.text);
    expect(multiTexts).toContain('A0');
    expect(multiTexts).not.toContain('A360');
    expect(multiTexts).toContain('A450');

    // 3. 近水平径向轴（startAngle=0）自动获得默认 [rotate, hide] 与 bounds: flush，且 -90° 无穿轴
    const radialContext = createPolarGuideContext({
      startAngle: 0,
      endAngle: 360,
      outerRadius: 80,
      radialScale: fakeScale(v => v, [0, 80], [0, 80]),
      radialTicks: { values: [0, 20, 40, 60, 80], labels: ['10000', '20000', '30000', '40000', '50000'] },
    });
    const radialAuto = lowerGuide({ type: 'axis', dimension: 'y' }, radialContext).axisLayer;
    const radialNodes = nodesOf(radialAuto);
    expect(radialNodes.length).toBeGreaterThan(0);
    expect(radialNodes.some(node => (node.rotate ?? 0) !== 0)).toBe(true);

    // 4. 内侧角轴在 stagger 错行时截断至圆心 r >= 0 且不消耗外半径
    const innerStaggerContext = createPolarGuideContext({
      startAngle: 0,
      endAngle: 360,
      innerRadius: 15,
      outerRadius: 80,
      angularScale: fakeScale(v => v, [0, 360], [0, 360]),
      angularTicks: { values: [0, 10, 20], labels: ['InnerA', 'InnerB', 'InnerC'] },
    });
    const innerStagger = lowerGuide(
      {
        type: 'axis',
        dimension: 'x',
        placement: { kind: 'edge', edge: 'inner' },
        tickLabels: { layout: { avoid: [{ kind: 'stagger', rows: 3, gap: 20 }] } },
      },
      innerStaggerContext,
    ).axisLayer;
    for (const node of nodesOf(innerStagger)) {
      const [nx, ny] = node.position as [number, number];
      // 内侧标签不能越过圆心到反方向（角度 0..20° 均位于 x >= centerX, y >= centerY）
      expect(nx).toBeGreaterThanOrEqual(innerStaggerContext.frame.center[0] - 1e-6);
      expect(ny).toBeGreaterThanOrEqual(innerStaggerContext.frame.center[1] - 1e-6);
    }

    // 5. T11 (PG-9): polar1D radius: 0.5 首轮外侧标签四角已全落入 plotArea 时外半径不缩小
    const polar1DHalf = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      width: 200,
      height: 200,
      data: { reference: 'd' },
      scales: [{ type: 'linear', name: 'a', domain: [0, 360], domainPadding: 0 }],
      coordinate: { type: 'polar1D', x: 'a', radius: 0.5, startAngle: 0, endAngle: 360 },
      marks: [{ type: 'point', properties: { autoPadding: false }, encodings: { position: { x: { field: 'a' } } } }],
      guides: [{ type: 'axis', dimension: 'x', ticks: { values: [0, 90, 180, 270] } }],
    });
    const halfPlan = lowerPlotCandidate(
      polar1DHalf,
      { d: [{ a: 0 }, { a: 90 }] },
      { layout: { width: 200, height: 200 }, textMeasurer: () => ({ width: 20, height: 10 }) },
    ).plan;
    // plotArea 200×200 → 初始 outerRadius=100，polar1D 实际半径 50；点位距圆心应仍精确等于 50（外半径保持 100 未误缩）
    const halfFrame = halfPlan.mode.kind === 'root' ? halfPlan.mode.root.scopedFrames[0]?.frame : undefined;
    const projectedAt0 = halfFrame?.projectPoint([0]) as [number, number];
    expect(projectedAt0[0] - 100).toBeCloseTo(50, 6);

    // 6. T11: plotAreaOverride 保持外半径不变，外半径耗尽抛 RetikzPlotError
    const polar2DExhaust = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      width: 60,
      height: 60,
      data: { reference: 'd' },
      scales: [
        { type: 'linear', name: 'a', domain: [0, 360], domainPadding: 0 },
        { type: 'linear', name: 'r', domain: [0, 10], domainPadding: 0 },
      ],
      coordinate: { type: 'polar2D', x: 'a', y: 'r' },
      marks: [
        {
          type: 'point',
          properties: { autoPadding: false },
          encodings: { position: { x: { field: 'a' }, y: { field: 'r' } } },
        },
      ],
      guides: [{ type: 'axis', dimension: 'x', ticks: { values: [0, 180] } }],
    });
    expect(() =>
      lowerPlotCandidate(
        polar2DExhaust,
        { d: [{ a: 0, r: 10 }] },
        { layout: { width: 60, height: 60 }, textMeasurer: () => ({ width: 80, height: 12 }) },
      ),
    ).toThrow(/polar label reserve|no radius/i);

    // 7. T11: roleRanges 裁弧前后闭合 vs 开放拓扑切换（0°→360° 闭合拦截首尾 vs roleRanges: { x: [0, 180] } 开放保留首尾）
    const croppedSpec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      width: 240,
      height: 240,
      data: { reference: 'd' },
      scales: [
        { type: 'linear', name: 'a', domain: [0, 2], domainPadding: 0 },
        { type: 'linear', name: 'r', domain: [0, 10], domainPadding: 0 },
      ],
      coordinate: { type: 'polar2D', x: 'a', y: 'r', startAngle: 0, endAngle: 360 },
      marks: [
        {
          type: 'point',
          properties: { autoPadding: false },
          encodings: { position: { x: { field: 'a' }, y: { field: 'r' } } },
        },
      ],
      guides: [
        {
          type: 'axis',
          dimension: 'x',
          ticks: { values: [0, 1, 2] },
          tickLabels: { layout: { avoid: [{ kind: 'hide', strategy: 'greedy', preserveEnds: true }] } },
        },
      ],
    });
    const fullCircleRes = resolveCoordinateFrame(croppedSpec, {
      rows: [
        { a: 0, r: 5 },
        { a: 2, r: 10 },
      ],
      model: [
        { name: 'a', type: 'continuous' },
        { name: 'r', type: 'continuous' },
      ],
      width: 240,
      height: 240,
      fontSize: 12,
      textMeasurer: () => ({ width: 24, height: 12 }),
      registries: { coordinates: resolveCoordinateRegistry(), scales: resolvePlotScaleRegistry() },
    });
    const croppedArcRes = resolveCoordinateFrame(croppedSpec, {
      rows: [
        { a: 0, r: 5 },
        { a: 2, r: 10 },
      ],
      model: [
        { name: 'a', type: 'continuous' },
        { name: 'r', type: 'continuous' },
      ],
      width: 240,
      height: 240,
      fontSize: 12,
      roleRangeOverrides: { x: [0, 180] },
      guideRoleRanges: { x: [0, 180] },
      textMeasurer: () => ({ width: 24, height: 12 }),
      registries: { coordinates: resolveCoordinateRegistry(), scales: resolvePlotScaleRegistry() },
    });
    // 0°→360° 闭合时 tick 0(0°) 与 tick 2(360°) 重合，仅保留 ['0', '1']；裁弧 [0, 180] 为开放轴，0°/90°/180° 均保留
    expect(fullCircleRes.axisLayouts[0]?.tickLabels.map(item => item.text)).toEqual(['0', '1']);
    expect(croppedArcRes.axisLayouts[0]?.tickLabels.map(item => item.text)).toEqual(['0', '1', '2']);

    // 8. R1 B1/W2/T10/T11 回归：固定径向 range [0, 5] 不被画布大半径试算误杀、极坐标偏移标题不报错、plotAreaOverride 保半径与 RetikzPlotError 类型
    const fixedRadiusSpec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      width: 100,
      height: 100,
      data: { reference: 'd' },
      scales: [
        { type: 'linear', name: 'a', domain: [0, 360], domainPadding: 0 },
        { type: 'linear', name: 'r', domain: [0, 10], range: [0, 5], domainPadding: 0 },
      ],
      coordinate: { type: 'polar2D', x: 'a', y: 'r', startAngle: 0, endAngle: 360 },
      marks: [
        {
          type: 'point',
          properties: { autoPadding: false },
          encodings: { position: { x: { field: 'a' }, y: { field: 'r' } } },
        },
      ],
      guides: [{ type: 'axis', dimension: 'x', ticks: { values: [0, 20] } }],
    });
    const fixedRadiusResult = lowerPlotCandidate(
      fixedRadiusSpec,
      {
        d: [
          { a: 0, r: 0 },
          { a: 20, r: 10 },
        ],
      },
      {
        layout: { width: 100, height: 100 },
        provenance: true,
        textMeasurer: input => (input.text === '0' ? { width: 8, height: 25 } : { width: 80, height: 25 }),
      },
    );
    const fixedAxisScope = (fixedRadiusResult.child as IRScope).children.find(
      (child): child is IRScope => isScope(child) && child.meta?.layer === 'axis',
    )!;
    const fixedLabels = nodesOf(fixedAxisScope);
    expect(fixedLabels.map(node => node.text)).toEqual(['0']);
    const [fixedX] = fixedLabels[0].position as Position;
    expect(fixedX).toBeGreaterThanOrEqual(65);
    expect(fixedX).toBeLessThanOrEqual(73);

    // 偏移极坐标标题不触发外半径耗尽报错
    const shiftedPolarTitle = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      width: 100,
      height: 100,
      data: { reference: 'd' },
      scales: [
        { type: 'linear', name: 'a', domain: [0, 360], domainPadding: 0 },
        { type: 'linear', name: 'r', domain: [0, 10], domainPadding: 0 },
      ],
      coordinate: { type: 'polar2D', x: 'a', y: 'r', startAngle: 0, endAngle: 360 },
      marks: [
        {
          type: 'point',
          properties: { autoPadding: false },
          encodings: { position: { x: { field: 'a' }, y: { field: 'r' } } },
        },
      ],
      guides: [
        {
          type: 'axis',
          dimension: 'x',
          ticks: { values: [0], mark: false },
          tickLabels: false,
          title: { text: 'Angle', placement: 0, shift: { tangent: 70 } },
        },
      ],
    });
    expect(() =>
      lowerPlotCandidate(
        shiftedPolarTitle,
        { d: [{ a: 0, r: 5 }] },
        { layout: { width: 100, height: 100 }, textMeasurer: measureLabel },
      ),
    ).not.toThrow();

    // plotAreaOverride 保持外半径不变；外半径耗尽抛出 RetikzPlotError 实例
    const overrideRes = resolveCoordinateFrame(polar2DExhaust, {
      rows: [{ a: 0, r: 10 }],
      model: [
        { name: 'a', type: 'continuous' },
        { name: 'r', type: 'continuous' },
      ],
      width: 60,
      height: 60,
      fontSize: 12,
      plotAreaOverride: { x: 0, y: 0, width: 60, height: 60 },
      textMeasurer: () => ({ width: 80, height: 12 }),
      registries: { coordinates: resolveCoordinateRegistry(), scales: resolvePlotScaleRegistry() },
    });
    expect(overrideRes.plotArea).toEqual({ x: 0, y: 0, width: 60, height: 60 });
    expect((overrideRes.frame as PolarCoordinateFrame).outerRadius).toBe(30);
    expect(() =>
      lowerPlotCandidate(
        polar2DExhaust,
        { d: [{ a: 0, r: 10 }] },
        { layout: { width: 60, height: 60 }, textMeasurer: () => ({ width: 80, height: 12 }) },
      ),
    ).toThrow(RetikzPlotError);

    // T10: 径向轴 bounds: flush 相对 allow 收缩轴端越界标签，bounds: hide 按 tolerance 判定
    const radialFlush = lowerGuide(
      {
        type: 'axis',
        dimension: 'y',
        tickLabels: { layout: { avoid: false, bounds: { overflow: 'flush' } } },
      },
      radialContext,
    ).axisLayer;
    const radialAllow = lowerGuide(
      {
        type: 'axis',
        dimension: 'y',
        tickLabels: { layout: { avoid: false, bounds: { overflow: 'allow' } } },
      },
      radialContext,
    ).axisLayer;
    expect((nodesOf(radialFlush)[0].position as Position)[0]).toBeGreaterThan(
      (nodesOf(radialAllow)[0].position as Position)[0],
    );
    const radialHideTight = lowerGuide(
      {
        type: 'axis',
        dimension: 'y',
        tickLabels: { layout: { avoid: false, bounds: { overflow: 'hide', tolerance: 0 } } },
      },
      radialContext,
    ).axisLayer;
    const radialHideLoose = lowerGuide(
      {
        type: 'axis',
        dimension: 'y',
        tickLabels: { layout: { avoid: false, bounds: { overflow: 'hide', tolerance: 100 } } },
      },
      radialContext,
    ).axisLayer;
    expect(nodesOf(radialHideTight).length).toBeLessThan(nodesOf(radialHideLoose).length);
  });
});
