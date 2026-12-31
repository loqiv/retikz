import type { IRPath, IRScope, IRStep } from '@retikz/core';
import { describe, expect, it } from 'vitest';
import { literal, strictObject } from 'zod';

import { createCoordinateFrame, defineCoordinate } from '../../src/contract';
import { DEFAULT_CURVE_SAMPLES } from '../../src/geometry';
import type { PlotLowerOptions } from '../../src/pipeline';
import { createPlotCompositeDefinitions } from '../../src/pipeline';
import { pointsToCompiledPathCurve } from '../../src/pipeline/compile';
import { compiledPathCurveToSteps, lowerPlotCandidate } from '../../src/pipeline/lower';
import type { IRPlot, IRPlotPathMark } from '../../src/schemas';
import { PathCurve, PlotSchema } from '../../src/schemas';
import { compileTestResult } from '../helpers/compilation';
import { measureLabel } from '../helpers/text-measurement';

const pointsToCurveSteps = (points: ReadonlyArray<[number, number]>, closed: boolean, curve?: PathCurve) => {
  const compiled = pointsToCompiledPathCurve(points, closed, curve);
  return compiled === null ? null : compiledPathCurveToSteps(compiled);
};

const cartOpts: PlotLowerOptions = { layout: { width: 480, height: 300 } };

const polarOpts: PlotLowerOptions = { layout: { width: 400, height: 400 } };

const expandOf = (
  spec: IRPlot,
  datasets: Record<string, Array<Record<string, unknown>>>,
  options: PlotLowerOptions,
): IRScope => lowerPlotCandidate(spec, datasets, { ...options, textMeasurer: measureLabel }).child as IRScope;

const firstLayer = (
  spec: IRPlot,
  datasets: Record<string, Array<Record<string, unknown>>>,
  options: PlotLowerOptions,
): IRScope => expandOf(spec, datasets, options).children[0] as IRScope;

const collectPaths = (layer: IRScope): Array<IRPath> => {
  const out: Array<IRPath> = [];

  const walk = (children: ReadonlyArray<unknown>): void => {
    for (const child of children) {
      const node = child as { type?: string; children?: ReadonlyArray<unknown> };
      if (node.type === 'path') out.push(child as IRPath);
      else if (node.type === 'scope' && node.children) walk(node.children);
    }
  };

  walk(layer.children);

  return out;
};

const stepPoint = (step: IRStep): [number, number] => (step as { to: [number, number] }).to;

const isClosedSteps = (steps: ReadonlyArray<IRStep>): boolean => {
  if (steps.some(s => s.kind === 'cycle')) return true;

  const withTo = steps.filter(s => s.kind === 'move' || s.kind === 'line');
  if (withTo.length < 2) return false;

  const first = stepPoint(withTo[0]);
  const last = stepPoint(withTo[withTo.length - 1]);

  return Math.abs(first[0] - last[0]) < 1e-6 && Math.abs(first[1] - last[1]) < 1e-6;
};

describe('pointsToCurveSteps basis 样条', () => {
  it('两点退化为直线段', () => {
    expect(
      pointsToCurveSteps(
        [
          [0, 0],
          [10, 20],
        ],
        false,
        PathCurve.Basis,
      ),
    ).toEqual([
      { type: 'step', kind: 'move', to: [0, 0] },
      { type: 'step', kind: 'line', to: [10, 20] },
    ]);
  });

  it('三点生成完整首尾衔接且无重复段的 B 样条', () => {
    expect(
      pointsToCurveSteps(
        [
          [0, 0],
          [6, 12],
          [12, 0],
        ],
        false,
        PathCurve.Basis,
      ),
    ).toEqual([
      { type: 'step', kind: 'move', to: [0, 0] },
      { type: 'step', kind: 'line', to: [1, 2] },
      { type: 'step', kind: 'cubic', control1: [2, 4], control2: [4, 8], to: [6, 8] },
      { type: 'step', kind: 'cubic', control1: [8, 8], control2: [10, 4], to: [11, 2] },
      { type: 'step', kind: 'line', to: [12, 0] },
    ]);
  });

  it('四点与五点推进所有内部控制点且首段不重复', () => {
    const four = pointsToCurveSteps(
      [
        [0, 0],
        [6, 12],
        [12, 12],
        [18, 0],
      ],
      false,
      PathCurve.Basis,
    );

    expect(four).toEqual([
      { type: 'step', kind: 'move', to: [0, 0] },
      { type: 'step', kind: 'line', to: [1, 2] },
      { type: 'step', kind: 'cubic', control1: [2, 4], control2: [4, 8], to: [6, 10] },
      { type: 'step', kind: 'cubic', control1: [8, 12], control2: [10, 12], to: [12, 10] },
      { type: 'step', kind: 'cubic', control1: [14, 8], control2: [16, 4], to: [17, 2] },
      { type: 'step', kind: 'line', to: [18, 0] },
    ]);

    const five = pointsToCurveSteps(
      [
        [0, 0],
        [6, 6],
        [12, 12],
        [18, 6],
        [24, 0],
      ],
      false,
      PathCurve.Basis,
    );
    const cubics = five?.filter(step => step.kind === 'cubic') ?? [];
    expect(cubics).toHaveLength(4);
    expect(cubics[0]?.to).toEqual([6, 6]);
    expect(cubics[1]?.to).toEqual([12, 10]);
    expect(cubics[2]?.to).toEqual([18, 6]);
    expect(cubics[3]?.to).toEqual([23, 1]);
  });
});

describe('PathMark 笛卡尔面积路径', () => {
  const SALES = [
    { month: 0, revenue: 10 },
    { month: 1, revenue: 14 },
    { month: 2, revenue: 9 },
  ];
  const areaSpec = (extra: Partial<IRPlotPathMark> = {}): IRPlot =>
    PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'sales' },
      scales: [
        { type: 'linear', name: 'x', domainPadding: 0 },
        { type: 'linear', name: 'y', domainPadding: 0 },
      ],
      coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
      marks: [
        {
          type: 'path',
          ...extra,
          encodings: {
            position: { x: { field: 'month' }, y: { field: 'revenue' } },
            baseline: { y: { value: 0 } },
            ...extra.encodings,
          },
          ...(extra.properties === undefined ? {} : { properties: extra.properties }),
        },
      ],
    });

  it('区域闭合默认未填充，显式启用填充时以 move 开始并闭合', () => {
    const plainLayer = firstLayer(
      areaSpec({ encodings: { position: { x: { field: 'month' }, y: { field: 'revenue' } }, order: 'month' } }),
      { sales: SALES },
      cartOpts,
    );
    const plainPath = collectPaths(plainLayer)[0];
    expect(plainPath.style?.fill ?? plainLayer.defaults?.path?.style?.fill).toBeUndefined();

    const filledLayer = firstLayer(
      areaSpec({
        encodings: { position: { x: { field: 'month' }, y: { field: 'revenue' } }, order: 'month' },
        properties: { fill: 'rgba(14, 165, 233, 0.22)' },
      }),
      { sales: SALES },
      cartOpts,
    );
    const filledPath = collectPaths(filledLayer)[0];
    expect(filledPath.style?.fill ?? filledLayer.defaults?.path?.style?.fill).toBe('rgba(14, 165, 233, 0.22)');
    expect(filledPath.children[0].kind).toBe('move');
    expect(isClosedSteps(filledPath.children)).toBe(true);
  });

  it('面积上轮廓与数值投影一致，基线回到零沿或值域边缘', () => {
    const upperPath = collectPaths(
      firstLayer(
        areaSpec({ encodings: { position: { x: { field: 'month' }, y: { field: 'revenue' } }, order: 'month' } }),
        { sales: SALES },
        cartOpts,
      ),
    )[0];
    const first = stepPoint(upperPath.children[0]);
    expect(first[0]).toBeCloseTo(0, 6);
    expect(first[1]).toBeGreaterThan(0);
    expect(first[1]).toBeLessThan(300);

    const zeroBasePath = collectPaths(
      firstLayer(
        areaSpec({
          encodings: {
            position: { x: { field: 'month' }, y: { field: 'revenue' } },
            order: 'month',
            baseline: { y: { value: 0 } },
          },
        }),
        { sales: SALES },
        cartOpts,
      ),
    )[0];
    const zeroBaseYs = zeroBasePath.children
      .filter(s => s.kind === 'move' || s.kind === 'line')
      .map(s => stepPoint(s)[1]);
    expect(Math.max(...zeroBaseYs)).toBeCloseTo(300, 6);

    const edgeBaseSpec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'sales' },
      scales: [
        { type: 'linear', name: 'x', domainPadding: 0 },
        { type: 'linear', name: 'y', domain: [30, 70], domainPadding: 0 },
      ],
      coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
      marks: [
        {
          type: 'path',
          encodings: {
            order: 'month',
            position: { x: { field: 'month' }, y: { field: 'revenue' } },
            baseline: { y: { fraction: 'start' } },
          },
        },
      ],
    });
    const edgeBasePath = collectPaths(
      firstLayer(
        edgeBaseSpec,
        {
          sales: [
            { month: 0, revenue: 40 },
            { month: 1, revenue: 60 },
            { month: 2, revenue: 50 },
          ],
        },
        cartOpts,
      ),
    )[0];
    const edgeYs = edgeBasePath.children.filter(s => s.kind === 'move' || s.kind === 'line').map(s => stepPoint(s)[1]);
    expect(Math.max(...edgeYs)).toBeCloseTo(300, 6);
  });

  it.each([
    ['空数据', []],
    ['单点数据', [{ month: 1, revenue: 5 }]],
  ])('面积%s时不生成图层', (_label, rows) => {
    expect(expandOf(areaSpec(), { sales: rows }, cartOpts).children).toHaveLength(0);
  });

  it('区域非有限点跳过', () => {
    const rows = [
      { month: 0, revenue: 10 },
      { month: 'oops', revenue: 14 },
      { month: 2, revenue: 9 },
    ];
    const path = collectPaths(
      firstLayer(
        areaSpec({ encodings: { position: { x: { field: 'month' }, y: { field: 'revenue' } }, order: 'month' } }),
        { sales: rows },
        cartOpts,
      ),
    )[0];

    expect(path.type).toBe('path');
  });
});

describe('PathMark 笛卡尔折线、connectNulls 与闭合策略', () => {
  const SALES = [
    { month: 0, revenue: 10 },
    { month: 1, revenue: 14 },
    { month: 2, revenue: 9 },
  ];
  const lineSpec = (extra: Partial<IRPlotPathMark> = {}): IRPlot =>
    PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'sales' },
      scales: [
        { type: 'linear', name: 'x', domainPadding: 0 },
        { type: 'linear', name: 'y', domainPadding: 0 },
      ],
      coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
      marks: [
        {
          type: 'path',
          ...extra,
          encodings: {
            order: 'month',
            position: { x: { field: 'month' }, y: { field: 'revenue' } },
            ...extra.encodings,
          },
        },
      ],
    });

  it('闭合线返回至第一个点，缺失点默认分割成多个核心路径', () => {
    const closedPath = collectPaths(
      firstLayer(lineSpec({ properties: { closed: true } }), { sales: SALES }, cartOpts),
    )[0];
    expect(isClosedSteps(closedPath.children)).toBe(true);

    const splitRows = [
      { month: 0, revenue: 10 },
      { month: 1, revenue: 12 },
      { month: 2, revenue: null },
      { month: 3, revenue: 9 },
      { month: 4, revenue: 11 },
    ];
    const splitPaths = collectPaths(firstLayer(lineSpec(), { sales: splitRows }, cartOpts));
    expect(splitPaths).toHaveLength(2);
    expect(splitPaths.map(path => path.children.filter(step => step.kind === 'move').length)).toEqual([1, 1]);
    expect(splitPaths.map(path => path.children.filter(step => step.kind === 'line').length)).toEqual([1, 1]);
  });

  it.each([true, {}])('开线 connectNulls %j 仅对桥接段应用虚线样式', connectNulls => {
    const rows = [
      { month: 0, revenue: 10 },
      { month: 1, revenue: 12 },
      { month: 2, revenue: null },
      { month: 3, revenue: 9 },
      { month: 4, revenue: 11 },
    ];
    const paths = collectPaths(firstLayer(lineSpec({ properties: { connectNulls } }), { sales: rows }, cartOpts));

    expect(paths).toHaveLength(3);
    expect(paths.map(path => path.children.filter(step => step.kind === 'line').length)).toEqual([1, 1, 1]);
    expect(paths.map(path => path.style?.dashPattern)).toEqual([undefined, [6, 4], undefined]);
  });

  it.each([0, 0.4])('connectNulls 覆盖桥不透明度 %s，而不更改正常运行或外推端点', opacity => {
    const rows = [
      { month: -1, revenue: null },
      { month: 0, revenue: 10 },
      { month: 1, revenue: 12 },
      { month: 2, revenue: null },
      { month: 3, revenue: null },
      { month: 4, revenue: 9 },
      { month: 5, revenue: 11 },
      { month: 6, revenue: null },
    ];
    const paths = collectPaths(
      firstLayer(
        lineSpec({
          properties: {
            strokeWidth: 2,
            connectNulls: { stroke: '#ff0000', strokeWidth: 4, opacity, dashPattern: [2, 3] },
          },
        }),
        { sales: rows },
        cartOpts,
      ),
    );

    expect(paths).toHaveLength(3);
    expect(paths[1].style).toMatchObject({
      stroke: '#ff0000',
      strokeWidth: 4,
      opacity: { overall: opacity },
      dashPattern: [2, 3],
    });
    expect(paths[0].style?.strokeWidth).toBe(2);
    expect(paths[2].style?.strokeWidth).toBe(2);
    expect(paths[0].style?.dashPattern).toBeUndefined();
    expect(
      compileTestResult({ type: 'scene', version: 1, children: [paths[1]] }).scene.primitives.length,
    ).toBeGreaterThan(0);
    expect(
      firstLayer(lineSpec({ properties: { connectNulls: true } }), { sales: [{ month: 0, revenue: null }] }, cartOpts),
    ).toBeUndefined();
  });

  it.each([
    { properties: { closed: true } },
    { encodings: { baseline: { y: { value: 0 } } } },
    { properties: { fill: '#ff0000' as const } },
  ])('闭合或填充路径保留布尔行为并拒绝桥样式：%j', extra => {
    const rows = [
      { month: 0, revenue: 10 },
      { month: 1, revenue: null },
      { month: 2, revenue: 12 },
    ];
    const markExtra = (connectNulls: true | Record<string, never>): Partial<IRPlotPathMark> => ({
      ...(extra.encodings === undefined
        ? {}
        : {
            encodings: {
              position: { x: { field: 'month' }, y: { field: 'revenue' } },
              ...extra.encodings,
            },
          }),
      properties: { ...extra.properties, connectNulls },
    });

    expect(collectPaths(firstLayer(lineSpec(markExtra(true)), { sales: rows }, cartOpts))).toHaveLength(1);
    expect(() => firstLayer(lineSpec(markExtra({})), { sales: rows }, cartOpts)).toThrow('open unfilled path');
  });

  const SERIES = [
    { x: 0, y: 10, y0: 0, y1: 3 },
    { x: 1, y: 14, y0: 1, y1: 4 },
    { x: 2, y: 12, y0: 2, y1: 6 },
  ];
  const pathSpec = (extra: Partial<IRPlotPathMark> = {}): IRPlot =>
    PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'series' },
      scales: [
        { type: 'linear', name: 'x', domainPadding: 0 },
        { type: 'linear', name: 'y', domainPadding: 0 },
      ],
      coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
      marks: [
        {
          type: 'path',
          ...extra,
          encodings: { order: 'x', position: { x: { field: 'x' }, y: { field: 'y' } }, ...extra.encodings },
        },
      ],
    });

  it('baseline 路径闭合可禁用描边、保留上轮廓曲线并在缺失点处分割填充', () => {
    const noStrokeLayer = firstLayer(
      pathSpec({
        encodings: { baseline: { y: { value: 8 } }, position: { x: { field: 'x' }, y: { field: 'y' } } },
        properties: { stroke: 'none' },
      }),
      { series: SERIES },
      cartOpts,
    );
    const noStrokePath = collectPaths(noStrokeLayer)[0];
    expect(noStrokePath.style?.stroke ?? noStrokeLayer.defaults?.path?.style?.stroke).toBe('none');
    expect(isClosedSteps(noStrokePath.children)).toBe(true);

    const curvedPath = collectPaths(
      firstLayer(
        pathSpec({
          encodings: { baseline: { y: { value: 8 } }, position: { x: { field: 'x' }, y: { field: 'y' } } },
          properties: { curve: 'monotoneX' },
        }),
        { series: SERIES },
        cartOpts,
      ),
    )[0];
    expect(curvedPath.children.some(step => step.kind === 'cubic')).toBe(true);
    expect(curvedPath.children[curvedPath.children.length - 1].kind).toBe('cycle');

    const splitLayer = firstLayer(
      pathSpec({
        encodings: { baseline: { y: { value: 8 } }, position: { x: { field: 'x' }, y: { field: 'y' } } },
        properties: { fill: 'rgba(14, 165, 233, 0.22)', stroke: 'none' },
      }),
      {
        series: [
          { x: 0, y: 10 },
          { x: 1, y: 12 },
          { x: 2, y: null },
          { x: 3, y: 9 },
          { x: 4, y: 11 },
        ],
      },
      cartOpts,
    );
    const splitPaths = collectPaths(splitLayer);
    expect(splitPaths).toHaveLength(2);
    expect(splitPaths.every(path => isClosedSteps(path.children))).toBe(true);
    expect(
      splitPaths.every(
        path => (path.style?.fill ?? splitLayer.defaults?.path?.style?.fill) === 'rgba(14, 165, 233, 0.22)',
      ),
    ).toBe(true);
  });

  it('路径闭合堆叠使用每行基线字段并将曲线应用于返回边缘，同时支持水平 x 基线', () => {
    const linearStackPath = collectPaths(
      firstLayer(
        pathSpec({
          encodings: { baseline: { y: { field: 'y0' } }, position: { x: { field: 'x' }, y: { field: 'y1' } } },
        }),
        { series: SERIES },
        cartOpts,
      ),
    )[0];
    expect(isClosedSteps(linearStackPath.children)).toBe(true);
    const linePoints = linearStackPath.children.filter(s => s.kind === 'move' || s.kind === 'line').map(stepPoint);
    expect(linePoints.find(([x, y]) => Math.abs(x - 480) < 1e-6 && y > 100)?.[1]).toBeCloseTo(200, 6);
    expect(linePoints.find(([x, y]) => Math.abs(x) < 1e-6 && y > 250)?.[1]).toBeCloseTo(300, 6);

    const curvedStackPath = collectPaths(
      firstLayer(
        pathSpec({
          encodings: { baseline: { y: { field: 'y0' } }, position: { x: { field: 'x' }, y: { field: 'y1' } } },
          properties: { curve: 'cardinal' },
        }),
        { series: SERIES },
        cartOpts,
      ),
    )[0];
    expect(curvedStackPath.children.filter(step => step.kind === 'cubic')).toHaveLength(4);

    // 水平面积图：沿 x 轴闭合到常量 0 与范围起点 fraction
    const horizontalSpec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'h' },
      scales: [
        { type: 'linear', name: 'x', domain: [0, 10], domainPadding: 0 },
        { type: 'linear', name: 'y', domain: [0, 2], domainPadding: 0 },
      ],
      coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
      marks: [
        {
          type: 'path',
          encodings: {
            order: 'y',
            position: { x: { field: 'val' }, y: { field: 'y' } },
            baseline: { x: { value: 0 } },
          },
          properties: { fill: '#38bdf8' },
        },
      ],
    });
    const horizontalPath = collectPaths(
      firstLayer(
        horizontalSpec,
        {
          h: [
            { y: 0, val: 4 },
            { y: 1, val: 8 },
            { y: 2, val: 6 },
          ],
        },
        cartOpts,
      ),
    )[0];
    expect(isClosedSteps(horizontalPath.children)).toBe(true);
    const horizontalXs = horizontalPath.children
      .filter(s => s.kind === 'move' || s.kind === 'line')
      .map(s => stepPoint(s)[0]);
    expect(Math.min(...horizontalXs)).toBeCloseTo(0, 6);
    expect(Math.max(...horizontalXs)).toBeCloseTo(384, 6);

    // 不可映射的静态 baseline 必须 fail-loud，不静默丢弃整条路径
    const badStaticBaselineSpec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'cat' },
      scales: [
        { type: 'band', name: 'x', domain: ['a', 'b'] },
        { type: 'linear', name: 'y', domain: [0, 10], domainPadding: 0 },
      ],
      coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
      marks: [
        {
          type: 'path',
          encodings: {
            position: { x: { field: 'cat' }, y: { field: 'y' } },
            baseline: { x: { value: 'missing' } },
          },
        },
      ],
    });
    expect(() =>
      firstLayer(
        badStaticBaselineSpec,
        {
          cat: [
            { cat: 'a', y: 4 },
            { cat: 'b', y: 8 },
          ],
        },
        cartOpts,
      ),
    ).toThrow(/encodings\.baseline\.x.*cannot be mapped/);

    // 屏幕投影分支下 stepAfter 堆叠基线保持正向转折后再反转（不发生 stepBefore/stepAfter 错位）
    const screenStepStackPath = collectPaths(
      firstLayer(
        pathSpec({
          encodings: { baseline: { y: { field: 'y0' } }, position: { x: { field: 'x' }, y: { field: 'y1' } } },
          properties: { curve: 'stepAfter', projection: 'screen' },
        }),
        { series: SERIES },
        cartOpts,
      ),
    )[0];
    const coordStepStackPath = collectPaths(
      firstLayer(
        pathSpec({
          encodings: { baseline: { y: { field: 'y0' } }, position: { x: { field: 'x' }, y: { field: 'y1' } } },
          properties: { curve: 'stepAfter', projection: 'coordinate' },
        }),
        { series: SERIES },
        cartOpts,
      ),
    )[0];
    expect(screenStepStackPath.children).toEqual(coordStepStackPath.children);

    // 屏幕样条（catmullRom）+ 极坐标非整圈坍缩圆心：经单条 line 回连圆心，不生成退化 smooth 返程
    const polarSmoothOpenSpec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      coordinate: { type: 'polar2D', x: 'a', y: 'r', startAngle: 0, endAngle: 180 },
      scales: [
        { type: 'linear', name: 'a', domain: [0, 180], domainPadding: 0 },
        { type: 'linear', name: 'r', domain: [0, 10], domainPadding: 0 },
      ],
      marks: [
        {
          type: 'path',
          encodings: { position: { x: { field: 'a' }, y: { field: 'r' } }, baseline: { y: { value: 0 } } },
          properties: { closed: false, curve: 'catmullRom' },
        },
      ],
    });
    const polarSmoothOpenPath = collectPaths(
      firstLayer(
        polarSmoothOpenSpec,
        {
          d: [
            { a: 0, r: 6 },
            { a: 90, r: 8 },
            { a: 180, r: 6 },
          ],
        },
        polarOpts,
      ),
    )[0];
    expect(polarSmoothOpenPath.children.map(step => step.kind)).toEqual(['move', 'smooth', 'line', 'cycle']);
  });
});

describe('PathMark 极坐标折线采样、雷达与极坐标面积', () => {
  const POLAR = [
    { a: 0, r: 5 },
    { a: 9, r: 10 },
  ];
  const polarLineSpec = (extra: Partial<IRPlotPathMark> = {}): IRPlot =>
    PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      coordinate: { type: 'polar2D', x: 'a', y: 'r' },
      scales: [
        { type: 'linear', name: 'a', domainPadding: 0 },
        { type: 'linear', name: 'r', domainPadding: 0 },
      ],
      marks: [
        {
          type: 'path',
          ...extra,
          encodings: { order: 'a', position: { x: { field: 'a' }, y: { field: 'r' } }, ...extra.encodings },
        },
      ],
    });

  it('极坐标整圆路径默认闭合、非闭合扇角默认开放，单调曲线直接作用于投影屏幕点', () => {
    const defaultPath = collectPaths(firstLayer(polarLineSpec(), { d: POLAR }, polarOpts))[0];
    expect(isClosedSteps(defaultPath.children)).toBe(true);

    const partialArcSpec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      coordinate: { type: 'polar2D', x: 'a', y: 'r', startAngle: 0, endAngle: 180 },
      scales: [
        { type: 'linear', name: 'a', domainPadding: 0 },
        { type: 'linear', name: 'r', domainPadding: 0 },
      ],
      marks: [
        {
          type: 'path',
          encodings: { order: 'a', position: { x: { field: 'a' }, y: { field: 'r' } } },
        },
      ],
    });
    const partialArcPath = collectPaths(firstLayer(partialArcSpec, { d: POLAR }, polarOpts))[0];
    expect(isClosedSteps(partialArcPath.children)).toBe(false);

    const curvedPolarData = [
      { a: 0, r: 5 },
      { a: 4, r: 9 },
      { a: 9, r: 6 },
    ];
    const linearPath = collectPaths(
      firstLayer(polarLineSpec({ properties: { curve: 'linear', closed: false } }), { d: curvedPolarData }, polarOpts),
    )[0];
    const monotoneYPath = collectPaths(
      firstLayer(
        polarLineSpec({ properties: { curve: 'monotoneY', closed: false } }),
        { d: curvedPolarData },
        polarOpts,
      ),
    )[0];
    const monotoneXPath = collectPaths(
      firstLayer(
        polarLineSpec({ properties: { curve: 'monotoneX', closed: false } }),
        { d: curvedPolarData },
        polarOpts,
      ),
    )[0];
    expect(monotoneXPath.children.some(step => step.kind === 'cubic')).toBe(true);
    expect(monotoneYPath.children.some(step => step.kind === 'cubic')).toBe(true);
    expect(monotoneXPath.children).not.toEqual(linearPath.children);
    expect(monotoneYPath.children).not.toEqual(linearPath.children);
  });

  it('极坐标连续轴拟合曲线段且节点位于投影螺线上，band 轴沿弦线不采样', () => {
    const openPath = collectPaths(
      firstLayer(polarLineSpec({ properties: { closed: false } }), { d: POLAR }, polarOpts),
    )[0];
    const center = [200, 200];
    expect(openPath.children.some(s => s.kind === 'cubic')).toBe(true);
    const radii = openPath.children
      .filter(s => s.kind === 'move' || s.kind === 'line' || s.kind === 'cubic')
      .map(s => {
        const [x, y] = stepPoint(s);
        return Math.hypot(x - center[0], y - center[1]);
      });

    expect(radii.length).toBeGreaterThan(2);
    expect(radii[0]).toBeCloseTo(0, 6);
    expect(radii[radii.length - 1]).toBeCloseTo(200, 6);
    for (let i = 1; i < radii.length; i += 1) {
      expect(radii[i]).toBeGreaterThanOrEqual(radii[i - 1] - 1e-6);
    }

    const catSpec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      coordinate: { type: 'polar2D', x: 'a', y: 'r' },
      scales: [
        { type: 'band', name: 'a' },
        { type: 'linear', name: 'r', domainPadding: 0 },
      ],
      marks: [{ type: 'path', encodings: { position: { x: { field: 'dim' }, y: { field: 'v' } } } }],
    });
    const catPath = collectPaths(
      firstLayer(
        catSpec,
        {
          d: [
            { dim: 'A', v: 5 },
            { dim: 'B', v: 8 },
            { dim: 'C', v: 6 },
          ],
        },
        polarOpts,
      ),
    )[0];
    expect(catPath.children.filter(s => s.kind === 'move' || s.kind === 'line')).toHaveLength(3);
  });

  it('极坐标闭合线加密接缝，chord/polar 标记覆盖优先于坐标配置并展开整圈接缝', () => {
    const closedPath = collectPaths(
      firstLayer(polarLineSpec({ properties: { closed: true } }), { d: POLAR }, polarOpts),
    )[0];
    expect(isClosedSteps(closedPath.children)).toBe(true);
    expect(
      closedPath.children.filter(s => s.kind === 'move' || s.kind === 'line' || s.kind === 'cubic').length,
    ).toBeGreaterThan(2 + DEFAULT_CURVE_SAMPLES);

    const chordOverride = collectPaths(
      firstLayer(
        polarLineSpec({ properties: { closed: true, projectionOptions: { interpolation: 'chord' } } }),
        { d: POLAR },
        polarOpts,
      ),
    )[0];
    expect(isClosedSteps(chordOverride.children)).toBe(true);
    expect(chordOverride.children.filter(step => step.kind === 'move' || step.kind === 'line')).toHaveLength(2);

    const polarOverrideSpec = PlotSchema.parse({
      ...polarLineSpec({ properties: { closed: false, projectionOptions: { interpolation: 'polar' } } }),
      coordinate: { type: 'polar2D', x: 'a', y: 'r', interpolation: 'chord' },
    });
    const polarOverride = collectPaths(firstLayer(polarOverrideSpec, { d: POLAR }, polarOpts))[0];
    expect(
      polarOverride.children.filter(step => step.kind === 'move' || step.kind === 'line' || step.kind === 'cubic')
        .length,
    ).toBeGreaterThan(2);

    const seamSpec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      coordinate: { type: 'polar2D', x: 'a', y: 'r', interpolation: 'polar' },
      scales: [
        { type: 'linear', name: 'a', domain: [0, 360], domainPadding: 0 },
        { type: 'linear', name: 'r', domain: [0, 10], domainPadding: 0 },
      ],
      marks: [
        {
          type: 'path',
          encodings: { position: { x: { field: 'a' }, y: { field: 'r' } } },
          properties: { closed: true },
        },
      ],
    });
    const seamPath = collectPaths(
      firstLayer(
        seamSpec,
        {
          d: [
            { a: 0, r: 8 },
            { a: 90, r: 8 },
            { a: 270, r: 8 },
          ],
        },
        polarOpts,
      ),
    )[0];
    const seamArcs = seamPath.children.filter((step): step is Extract<IRStep, { kind: 'arc' }> => step.kind === 'arc');
    expect(seamArcs).toHaveLength(3);
    const closingArc = seamArcs[seamArcs.length - 1];
    expect(closingArc.startAngle).toBeCloseTo(270, 6);
    expect(closingArc.endAngle).toBeCloseTo(360, 6);
    const midRad = (((closingArc.startAngle + closingArc.endAngle) / 2) * Math.PI) / 180;
    const radius = typeof closingArc.radius === 'number' ? closingArc.radius : closingArc.radius.x;
    expect(200 + radius * Math.cos(midRad)).toBeGreaterThan(200);
    expect(200 + radius * Math.sin(midRad)).toBeLessThan(200);
  });

  it('笛卡尔路径与 from/to 链接拒绝 projectionOptions 覆盖，polar2D 下 from/to 遵循标记插值覆盖', () => {
    const cartPath: IRPlot = {
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'series' },
      coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
      scales: [
        { type: 'linear', name: 'x', domainPadding: 0 },
        { type: 'linear', name: 'y', domainPadding: 0 },
      ],
      marks: [
        {
          type: 'path',
          encodings: { position: { x: { field: 'x' }, y: { field: 'y1' } } },
          properties: { projectionOptions: { interpolation: 'polar' } },
        },
      ],
    };
    expect(PlotSchema.safeParse(cartPath).success).toBe(false);
    expect(() =>
      firstLayer(
        cartPath,
        {
          series: [
            { x: 0, y1: 1 },
            { x: 1, y1: 2 },
          ],
        },
        cartOpts,
      ),
    ).toThrow(/projection.*not supported|cartesian2D/i);

    const cartLink: IRPlot = {
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
      scales: [
        { type: 'linear', name: 'x', domain: [0, 10], domainPadding: 0 },
        { type: 'linear', name: 'y', domain: [0, 10], domainPadding: 0 },
      ],
      marks: [
        {
          type: 'link',
          encodings: {
            from: { x: { field: 'x0' }, y: { field: 'y0' } },
            to: { x: { field: 'x1' }, y: { field: 'y1' } },
          },
          properties: { projectionOptions: { interpolation: 'chord' } },
        },
      ],
    };
    const rows = [{ x0: 0, y0: 5, x1: 9, y1: 10 }];
    expect(PlotSchema.safeParse(cartLink).success).toBe(false);
    expect(() => firstLayer(cartLink, { d: rows }, cartOpts)).toThrow(/projection.*not supported|cartesian2D/i);

    const makePolarLink = (coordInterpolation: 'polar' | 'chord', markInterpolation?: 'polar' | 'chord') =>
      PlotSchema.parse({
        namespace: 'plot',
        type: 'plot',
        data: { reference: 'd' },
        coordinate: { type: 'polar2D', x: 'a', y: 'r', interpolation: coordInterpolation },
        scales: [
          { type: 'linear', name: 'a', domain: [0, 10], domainPadding: 0 },
          { type: 'linear', name: 'r', domain: [0, 10], domainPadding: 0 },
        ],
        marks: [
          {
            type: 'link',
            encodings: {
              from: { x: { field: 'x0' }, y: { field: 'y0' } },
              to: { x: { field: 'x1' }, y: { field: 'y1' } },
            },
            ...(markInterpolation === undefined
              ? {}
              : { properties: { projectionOptions: { interpolation: markInterpolation } } }),
          },
        ],
      });

    const polarOverride = collectPaths(firstLayer(makePolarLink('chord', 'polar'), { d: rows }, polarOpts))[0];
    const polarBaseline = collectPaths(firstLayer(makePolarLink('polar'), { d: rows }, polarOpts))[0];
    const chordOverride = collectPaths(firstLayer(makePolarLink('polar', 'chord'), { d: rows }, polarOpts))[0];
    const chordBaseline = collectPaths(firstLayer(makePolarLink('chord'), { d: rows }, polarOpts))[0];

    expect(polarOverride.children).toEqual(polarBaseline.children);
    expect(chordOverride.children).toEqual(chordBaseline.children);
    expect(polarOverride.children.length).toBeGreaterThan(chordOverride.children.length);
  });

  it('雷达图生成分布在多角度轴的闭合多边形并编译到场景', () => {
    const METRICS = [
      { dim: 'speed', value: 3 },
      { dim: 'power', value: 5 },
      { dim: 'range', value: 2 },
      { dim: 'cost', value: 4 },
    ];
    const radarSpec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'm' },
      coordinate: { type: 'polar2D', x: 'a', y: 'r' },
      scales: [
        { type: 'point', name: 'a' },
        { type: 'linear', name: 'r', domainPadding: 0 },
      ],
      marks: [
        {
          type: 'path',
          encodings: { position: { x: { field: 'dim' }, y: { field: 'value' } } },
          properties: { closed: true },
        },
      ],
    });
    const path = collectPaths(firstLayer(radarSpec, { m: METRICS }, polarOpts))[0];
    const center = [200, 200];
    const angles = path.children
      .filter(s => s.kind === 'move' || s.kind === 'line')
      .map(s => {
        const [x, y] = stepPoint(s);
        return Math.round(Math.atan2(y - center[1], x - center[0]) * 1e4);
      });

    expect(isClosedSteps(path.children)).toBe(true);
    expect(new Set(angles).size).toBeGreaterThanOrEqual(4);

    const scene = compileTestResult(
      { version: 1, type: 'scene', children: [radarSpec] },
      { composites: createPlotCompositeDefinitions({ m: METRICS }, polarOpts) },
    ).scene;
    expect(scene.primitives.length).toBeGreaterThan(0);
  });

  it('极坐标面积与堆叠面积正确处理基线回边、单调回退与 closed:false', () => {
    const METRICS = [
      { dim: 'a', value: 4 },
      { dim: 'b', value: 8 },
      { dim: 'c', value: 6 },
    ];
    const STACK = [
      { dim: 'a', y0: 0, y1: 4 },
      { dim: 'b', y0: 0, y1: 8 },
      { dim: 'c', y0: 0, y1: 6 },
    ];
    const polarAreaSpec = (extra: Partial<IRPlotPathMark> = {}): IRPlot =>
      PlotSchema.parse({
        namespace: 'plot',
        type: 'plot',
        data: { reference: 'm' },
        coordinate: { type: 'polar2D', x: 'a', y: 'r' },
        scales: [
          { type: 'point', name: 'a' },
          { type: 'linear', name: 'r', domainPadding: 0 },
        ],
        marks: [
          {
            type: 'path',
            ...extra,
            encodings: {
              position: { x: { field: 'dim' }, y: { field: 'value' } },
              baseline: { y: { value: 0 } },
              ...extra.encodings,
            },
            ...(extra.properties === undefined ? {} : { properties: extra.properties }),
          },
        ],
      });
    const polarStackSpec = (extra: Partial<IRPlotPathMark> = {}): IRPlot =>
      PlotSchema.parse({
        namespace: 'plot',
        type: 'plot',
        data: { reference: 'm' },
        coordinate: { type: 'polar2D', x: 'a', y: 'r' },
        scales: [
          { type: 'point', name: 'a' },
          { type: 'linear', name: 'r', domainPadding: 0 },
        ],
        marks: [
          {
            type: 'path',
            ...extra,
            encodings: { baseline: { y: { field: 'y0' } }, position: { x: { field: 'dim' }, y: { field: 'y1' } } },
            ...(extra.properties === undefined ? {} : { properties: extra.properties }),
          },
        ],
      });

    const center = [200, 200];
    // 实心极坐标整圈（closed: true, innerRadius = 0）：直接闭环覆盖整圆内容，不多画指向圆心的半径接缝
    const filledLayer = firstLayer(
      polarAreaSpec({ properties: { fill: 'rgba(16, 185, 129, 0.22)' } }),
      { m: METRICS },
      polarOpts,
    );
    const filledPath = collectPaths(filledLayer)[0];
    expect(filledPath.children[0].kind).toBe('move');
    expect(isClosedSteps(filledPath.children)).toBe(true);
    expect(filledPath.style?.fill ?? filledLayer.defaults?.path?.style?.fill).toBe('rgba(16, 185, 129, 0.22)');
    const radii = filledPath.children
      .filter(s => s.kind === 'move' || s.kind === 'line')
      .map(s => Math.hypot(stepPoint(s)[0] - center[0], stepPoint(s)[1] - center[1]));
    expect(Math.min(...radii)).toBeGreaterThan(10);

    // 实心极坐标非整圈（closed: false, innerRadius = 0）：底边坍缩到圆心时经圆心闭合
    const openSolidPath = collectPaths(
      firstLayer(polarAreaSpec({ properties: { closed: false } }), { m: METRICS }, polarOpts),
    )[0];
    const openSolidRadii = openSolidPath.children
      .filter(s => s.kind === 'move' || s.kind === 'line')
      .map(s => Math.hypot(stepPoint(s)[0] - center[0], stepPoint(s)[1] - center[1]));
    expect(Math.min(...openSolidRadii)).toBeCloseTo(0, 6);

    // 空心极坐标（innerRadius = 0.4）+ fraction: 'start'：沿内圆周回程，不包含空心圆
    const hollowBaseSpec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'm' },
      coordinate: { type: 'polar2D', x: 'a', y: 'r', innerRadius: 0.4 },
      scales: [
        { type: 'point', name: 'a' },
        { type: 'linear', name: 'r', domain: [30, 70], domainPadding: 0 },
      ],
      marks: [
        {
          type: 'path',
          encodings: {
            position: { x: { field: 'dim' }, y: { field: 'value' } },
            baseline: { y: { fraction: 'start' } },
          },
          properties: { fill: 'rgba(16, 185, 129, 0.22)' },
        },
      ],
    });
    const hollowRadii = collectPaths(
      firstLayer(
        hollowBaseSpec,
        {
          m: [
            { dim: 'a', value: 40 },
            { dim: 'b', value: 60 },
            { dim: 'c', value: 50 },
          ],
        },
        polarOpts,
      ),
    )[0]
      .children.filter(s => s.kind === 'move' || s.kind === 'line')
      .map(s => Math.hypot(stepPoint(s)[0] - center[0], stepPoint(s)[1] - center[1]));
    expect(Math.min(...hollowRadii)).toBeCloseTo(200 * 0.4, 5);

    const STACK_UPPER = [
      { dim: 'a', y0: 2, y1: 4 },
      { dim: 'b', y0: 3, y1: 8 },
      { dim: 'c', y0: 1, y1: 6 },
    ];
    // 底层堆叠（y0 全部为 0 坍缩至圆心）：整圈直接闭环无多余圆心接缝，非整圈经圆心闭合
    const stackZeroClosed = collectPaths(firstLayer(polarStackSpec(), { m: STACK }, polarOpts))[0];
    expect(isClosedSteps(stackZeroClosed.children)).toBe(true);
    expect(stackZeroClosed.children.filter(s => s.kind === 'move' || s.kind === 'line')).toHaveLength(STACK.length + 1);

    const stackZeroOpen = collectPaths(
      firstLayer(polarStackSpec({ properties: { closed: false } }), { m: STACK }, polarOpts),
    )[0];
    expect(isClosedSteps(stackZeroOpen.children)).toBe(true);
    expect(stackZeroOpen.children.filter(s => s.kind === 'move' || s.kind === 'line')).toHaveLength(STACK.length + 1);

    // 上层堆叠（y0 > 0）：沿外轮廓正向与内堆叠边界反向完整回连
    const stackClosed = collectPaths(firstLayer(polarStackSpec(), { m: STACK_UPPER }, polarOpts))[0];
    expect(isClosedSteps(stackClosed.children)).toBe(true);
    expect(stackClosed.children.filter(s => s.kind === 'move' || s.kind === 'line').length).toBeGreaterThan(
      STACK_UPPER.length * 2,
    );

    const stackMonotone = collectPaths(
      firstLayer(polarStackSpec({ properties: { curve: 'monotoneY' } }), { m: STACK_UPPER }, polarOpts),
    )[0];
    expect(stackMonotone.children.some(step => step.kind === 'cubic')).toBe(true);

    const stackOpen = collectPaths(
      firstLayer(polarStackSpec({ properties: { closed: false } }), { m: STACK_UPPER }, polarOpts),
    )[0];
    expect(isClosedSteps(stackOpen.children)).toBe(true);
    expect(stackOpen.children.filter(s => s.kind === 'move' || s.kind === 'line')).toHaveLength(STACK_UPPER.length * 2);
  });

  it('polar2D chord 帧叠加 polar 覆写在非骨架角走曲线投影，支持反向局部扫角基线闭合、2D step 与屏幕样条独立语义', () => {
    // 1. chord 帧叠加 polar 覆写在非骨架角 (30° -> 150°) 产出精确圆弧而非弦直线
    const chordWithPolarSpec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      coordinate: { type: 'polar2D', x: 'a', y: 'r', interpolation: 'chord' },
      scales: [
        { type: 'linear', name: 'a', domain: [0, 360], domainPadding: 0 },
        { type: 'linear', name: 'r', domain: [0, 10], domainPadding: 0 },
      ],
      marks: [
        {
          type: 'path',
          encodings: { position: { x: { field: 'a' }, y: { field: 'r' } } },
          properties: { closed: false, projectionOptions: { interpolation: 'polar' } },
        },
      ],
    });
    const arcOverridePath = collectPaths(
      firstLayer(
        chordWithPolarSpec,
        {
          d: [
            { a: 30, r: 6 },
            { a: 150, r: 6 },
          ],
        },
        polarOpts,
      ),
    )[0];
    expect(arcOverridePath.children.map(step => step.kind)).toEqual(['move', 'arc']);

    // 2. polar2D 反向局部扫角（startAngle: 90, endAngle: -90）基线闭合与 2D step 沿圆弧 + 径向辐条投影
    const partialSpec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      coordinate: { type: 'polar2D', x: 'a', y: 'r', startAngle: 90, endAngle: -90, interpolation: 'polar' },
      scales: [
        { type: 'linear', name: 'a', domain: [0, 180], domainPadding: 0 },
        { type: 'linear', name: 'r', domain: [0, 10], domainPadding: 0 },
      ],
      marks: [
        {
          type: 'path',
          encodings: { position: { x: { field: 'a' }, y: { field: 'r' } }, baseline: { y: { value: 2 } } },
          properties: { closed: false, curve: 'stepAfter' },
        },
      ],
    });
    const partialPath = collectPaths(
      firstLayer(
        partialSpec,
        {
          d: [
            { a: 0, r: 8 },
            { a: 90, r: 5 },
            { a: 180, r: 7 },
          ],
        },
        polarOpts,
      ),
    )[0];
    expect(isClosedSteps(partialPath.children)).toBe(true);
    expect(partialPath.children.some(step => step.kind === 'arc')).toBe(true);
    const compiledPartial = compileTestResult({
      version: 1,
      type: 'scene',
      children: [{ type: 'path', id: 'polar-partial-step', children: partialPath.children }],
    });
    expect(compiledPartial.scene.primitives.filter(primitive => primitive.type === 'path')).toHaveLength(1);

    // 3. 屏幕样条（catmullRom / cardinal / basis / natural）保持基于投影数据顶点的样条语义不变形
    for (const spline of ['catmullRom', 'cardinal', 'basis', 'natural'] as const) {
      const splineSpec = PlotSchema.parse({
        namespace: 'plot',
        type: 'plot',
        data: { reference: 'd' },
        coordinate: { type: 'polar2D', x: 'a', y: 'r', interpolation: 'polar' },
        scales: [
          { type: 'linear', name: 'a', domain: [0, 360], domainPadding: 0 },
          { type: 'linear', name: 'r', domain: [0, 10], domainPadding: 0 },
        ],
        marks: [
          {
            type: 'path',
            encodings: { position: { x: { field: 'a' }, y: { field: 'r' } } },
            properties: { closed: false, curve: spline },
          },
        ],
      });
      const splinePath = collectPaths(
        firstLayer(
          splineSpec,
          {
            d: [
              { a: 0, r: 8 },
              { a: 90, r: 8 },
              { a: 180, r: 8 },
            ],
          },
          polarOpts,
        ),
      )[0];
      // 3 个数据顶点经屏幕样条产出 smooth/cubic 步骤，不会退化为极坐标等半径 arc
      expect(splinePath.children.some(step => step.kind === 'arc')).toBe(false);
      expect(splinePath.children.some(step => step.kind === 'smooth' || step.kind === 'cubic')).toBe(true);
    }
  });

  it('polar2D 连续角零基线/零堆叠面积不消失、宽扫角 ±450° 不截断、接缝首尾重合不绕多余整圈且极大角 O(1) 终止', () => {
    // 1. 连续角向 polar2D 下 baseline = 0 与 stack baseline = 0 退化至圆心时不丢弃整个面积图元
    const continuousZeroAreaSpec = (withStack: boolean) =>
      PlotSchema.parse({
        namespace: 'plot',
        type: 'plot',
        data: { reference: 'd' },
        coordinate: { type: 'polar2D', x: 'a', y: 'r', startAngle: 0, endAngle: 180, interpolation: 'polar' },
        scales: [
          { type: 'linear', name: 'a', domain: [0, 180], domainPadding: 0 },
          { type: 'linear', name: 'r', domain: [0, 10], domainPadding: 0 },
        ],
        marks: [
          {
            type: 'path',
            encodings: {
              position: { x: { field: 'a' }, y: { field: 'r' } },
              baseline: { y: withStack ? { field: 'b' } : { value: 0 } },
            },
            properties: {
              closed: false,
              fill: 'rgba(14, 165, 233, 0.25)',
            },
          },
        ],
      });
    const zeroAreaRows = [
      { a: 0, r: 6, b: 0 },
      { a: 90, r: 8, b: 0 },
      { a: 180, r: 6, b: 0 },
    ];
    for (const withStack of [false, true]) {
      const areaPaths = collectPaths(firstLayer(continuousZeroAreaSpec(withStack), { d: zeroAreaRows }, polarOpts));
      expect(areaPaths).toHaveLength(1);
      expect(isClosedSteps(areaPaths[0].children)).toBe(true);
      // 必须经圆心 [200, 200] 回连闭合
      const hasCenterLine = areaPaths[0].children.some(
        step =>
          step.kind === 'line' &&
          Array.isArray(step.to) &&
          Math.abs(step.to[0] - 200) < 1e-6 &&
          Math.abs(step.to[1] - 200) < 1e-6,
      );
      expect(hasCenterLine).toBe(true);
    }

    // 2. 宽扫角 ±450° 拆分为多段有向弧，累计扫角保持 ±450° 不截断为 90°
    for (const [startAngle, endAngle, expectedSweep] of [
      [0, 450, 450],
      [450, 0, -450],
    ] as const) {
      const wideSpec = PlotSchema.parse({
        namespace: 'plot',
        type: 'plot',
        data: { reference: 'd' },
        coordinate: { type: 'polar2D', x: 'a', y: 'r', startAngle, endAngle, interpolation: 'polar' },
        scales: [
          { type: 'linear', name: 'a', domain: [0, 1], domainPadding: 0 },
          { type: 'linear', name: 'r', domain: [0, 10], domainPadding: 0 },
        ],
        marks: [
          {
            type: 'path',
            encodings: { position: { x: { field: 'a' }, y: { field: 'r' } } },
            properties: { closed: false },
          },
        ],
      });
      const widePath = collectPaths(
        firstLayer(
          wideSpec,
          {
            d: [
              { a: 0, r: 8 },
              { a: 1, r: 8 },
            ],
          },
          polarOpts,
        ),
      )[0];
      const arcSteps = widePath.children.filter(
        (step): step is Extract<IRStep, { kind: 'arc' }> => step.kind === 'arc',
      );
      const totalSweep = arcSteps.reduce((sum, step) => sum + (step.endAngle - step.startAngle), 0);
      expect(totalSweep).toBeCloseTo(expectedSweep, 6);
    }

    // 3. 首尾已在接缝重合的闭合极坐标环（0° -> 180° -> 360°，含正/反向角域）不再额外绕行 360°
    for (const reverse of [false, true]) {
      const seamMeetSpec = PlotSchema.parse({
        namespace: 'plot',
        type: 'plot',
        data: { reference: 'd' },
        coordinate: { type: 'polar2D', x: 'a', y: 'r', startAngle: 0, endAngle: 360, interpolation: 'polar' },
        scales: [
          { type: 'linear', name: 'a', domain: [0, 360], reverse, domainPadding: 0 },
          { type: 'linear', name: 'r', domain: [0, 10], domainPadding: 0 },
        ],
        marks: [
          {
            type: 'path',
            encodings: { position: { x: { field: 'a' }, y: { field: 'r' } } },
            properties: { closed: true },
          },
        ],
      });
      const loopPath = collectPaths(
        firstLayer(
          seamMeetSpec,
          {
            d: [
              { a: 0, r: 8 },
              { a: 180, r: 8 },
              { a: 360, r: 8 },
            ],
          },
          polarOpts,
        ),
      )[0];
      const arcSteps = loopPath.children.filter(
        (step): step is Extract<IRStep, { kind: 'arc' }> => step.kind === 'arc',
      );
      const totalAbsSweep = arcSteps.reduce((sum, step) => sum + Math.abs(step.endAngle - step.startAngle), 0);
      expect(totalAbsSweep).toBeCloseTo(360, 6);
    }

    // 4. 极大有限角（1e21）下闭合极坐标路径按 O(1) 模运算立即终止而不死循环
    const hugeAngleSpec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      coordinate: { type: 'polar2D', x: 'a', y: 'r', startAngle: 0, endAngle: 360, interpolation: 'polar' },
      scales: [
        { type: 'linear', name: 'a', domain: [0, 1], range: [1e21, 1e21], domainPadding: 0 },
        { type: 'linear', name: 'r', domain: [0, 10], domainPadding: 0 },
      ],
      marks: [
        {
          type: 'path',
          encodings: { position: { x: { field: 'a' }, y: { field: 'r' } } },
          properties: { closed: true },
        },
      ],
    });
    const hugePaths = collectPaths(
      firstLayer(
        hugeAngleSpec,
        {
          d: [
            { a: 0, r: 4 },
            { a: 1, r: 8 },
          ],
        },
        polarOpts,
      ),
    );
    expect(hugePaths).toHaveLength(1);
  });

  it('path projectionOptions 与有效曲线能力联动：monotoneX 在 Schema 与编译期均 fail-loud，projection: screen 走屏幕直连', () => {
    const polarMonotoneWithProjection = PlotSchema.safeParse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      coordinate: { type: 'polar2D', x: 'a', y: 'r', interpolation: 'polar' },
      scales: [
        { type: 'linear', name: 'a', domain: [0, 360], domainPadding: 0 },
        { type: 'linear', name: 'r', domain: [0, 10], domainPadding: 0 },
      ],
      marks: [
        {
          type: 'path',
          encodings: { position: { x: { field: 'a' }, y: { field: 'r' } } },
          properties: { closed: false, curve: 'monotoneX', projectionOptions: { interpolation: 'chord' } },
        },
      ],
    });
    expect(polarMonotoneWithProjection.success).toBe(false);

    // 即使绕过 Schema 校验直传未解析 IR，编译期也会 fail-loud 拒绝屏幕样条上的 projectionOptions
    expect(() =>
      firstLayer(
        {
          namespace: 'plot',
          type: 'plot',
          data: { reference: 'd' },
          coordinate: { type: 'polar2D', x: 'a', y: 'r', interpolation: 'polar' },
          scales: [
            { type: 'linear', name: 'a', domain: [0, 360], domainPadding: 0 },
            { type: 'linear', name: 'r', domain: [0, 10], domainPadding: 0 },
          ],
          marks: [
            {
              type: 'path',
              encodings: { position: { x: { field: 'a' }, y: { field: 'r' } } },
              properties: { closed: false, curve: 'monotoneX', projectionOptions: { interpolation: 'chord' } },
            },
          ],
        },
        {
          d: [
            { a: 30, r: 6 },
            { a: 150, r: 6 },
          ],
        },
        polarOpts,
      ),
    ).toThrow(/path projectionOptions override is not supported with effective curve "monotoneX"/);

    // polar2D 下显式 projection: 'screen' 直接在屏幕空间连接投影后的顶点（不产生极坐标圆弧）
    const polarScreenLine = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      coordinate: { type: 'polar2D', x: 'a', y: 'r', interpolation: 'polar' },
      scales: [
        { type: 'linear', name: 'a', domain: [0, 360], domainPadding: 0 },
        { type: 'linear', name: 'r', domain: [0, 10], domainPadding: 0 },
      ],
      marks: [
        {
          type: 'path',
          encodings: { position: { x: { field: 'a' }, y: { field: 'r' } } },
          properties: { closed: false, curve: 'linear', projection: 'screen' },
        },
      ],
    });
    const screenSteps = collectPaths(
      firstLayer(
        polarScreenLine,
        {
          d: [
            { a: 30, r: 6 },
            { a: 150, r: 6 },
          ],
        },
        polarOpts,
      ),
    )[0].children;
    expect(screenSteps.map(step => step.kind)).toEqual(['move', 'line']);

    const customCoordinate = defineCoordinate({
      type: 'custom-axis-monotone',
      roles: ['x', 'y'],
      schema: strictObject({
        type: literal('custom-axis-monotone'),
        x: literal('x'),
        y: literal('y'),
      }),
      projection: {
        segment: strictObject({ mode: literal('arc') }),
      },
      layout: (_operation, ctx) => ({
        plotArea: { x: 0, y: 0, width: ctx.size.width, height: ctx.size.height },
        ranges: { x: [0, ctx.size.width], y: [ctx.size.height, 0] },
      }),
      createFrame: (operation, _layout, ctx) => {
        const xPos = ctx.scales.x!;
        const yPos = ctx.scales.y!;
        return createCoordinateFrame(
          operation.type,
          { x: { scale: xPos }, y: { scale: yPos } },
          {
            mapRoles: ([x, y]) => {
              const px = xPos.map(x);
              const py = yPos.map(y);
              return Number.isFinite(px) && Number.isFinite(py) ? [px, py] : null;
            },
            projectPoint: ([px, py]) => [px, py],
          },
        );
      },
    });
    const customOpts: PlotLowerOptions = {
      layout: { width: 200, height: 200 },
      definitions: { coordinates: [customCoordinate] },
    };
    const rows = {
      d: [
        { x: 0, y: 1 },
        { x: 1, y: 3 },
        { x: 2, y: 2 },
      ],
    };

    const customLinear = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      coordinate: { type: 'custom-axis-monotone', x: 'x', y: 'y' },
      scales: [
        { type: 'linear', name: 'x', domain: [0, 2], domainPadding: 0 },
        { type: 'linear', name: 'y', domain: [0, 4], domainPadding: 0 },
      ],
      marks: [
        {
          type: 'path',
          encodings: { position: { x: { field: 'x' }, y: { field: 'y' } } },
          properties: { curve: 'linear', projectionOptions: { mode: 'arc' } },
        },
      ],
    });
    expect(collectPaths(firstLayer(customLinear, rows, customOpts))).toHaveLength(1);

    const customMonotone = PlotSchema.safeParse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      coordinate: { type: 'custom-axis-monotone', x: 'x', y: 'y' },
      scales: [
        { type: 'linear', name: 'x', domain: [0, 2], domainPadding: 0 },
        { type: 'linear', name: 'y', domain: [0, 4], domainPadding: 0 },
      ],
      marks: [
        {
          type: 'path',
          encodings: { position: { x: { field: 'x' }, y: { field: 'y' } } },
          properties: { curve: 'monotoneX', projectionOptions: { mode: 'arc' } },
        },
      ],
    });
    expect(customMonotone.success).toBe(false);
  });

  it('T03: connectNulls: true 允许配合闭合/填充，对象型 connectNulls 在动态填充下同样 fail-loud', () => {
    const baseData = {
      d: [
        { x: 0, y: 1, f: 'fillA' },
        { x: 1, y: null, f: 'fillA' },
        { x: 2, y: 3, f: 'fillA' },
      ],
    };

    const closedBoolConnect = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
      scales: [
        { type: 'linear', name: 'x', domain: [0, 2], domainPadding: 0 },
        { type: 'linear', name: 'y', domain: [0, 4], domainPadding: 0 },
      ],
      marks: [
        {
          type: 'path',
          encodings: { position: { x: { field: 'x' }, y: { field: 'y' } } },
          properties: { closed: true, fill: '#336699', connectNulls: true },
        },
      ],
    });
    expect(collectPaths(firstLayer(closedBoolConnect, baseData, cartOpts))).toHaveLength(1);

    const dynamicFillObjectConnect = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
      scales: [
        { type: 'linear', name: 'x', domain: [0, 2], domainPadding: 0 },
        { type: 'linear', name: 'y', domain: [0, 4], domainPadding: 0 },
        { type: 'ordinal', name: 'fc', domain: ['fillA'], range: ['#336699'] },
      ],
      marks: [
        {
          type: 'path',
          encodings: { position: { x: { field: 'x' }, y: { field: 'y' } }, fill: { field: 'f', scale: 'fc' } },
          properties: { connectNulls: { dashPattern: [3, 3] } },
        },
      ],
    });
    expect(() => firstLayer(dynamicFillObjectConnect, baseData, cartOpts)).toThrow(
      /connectNulls stroke configuration requires an open unfilled path/,
    );
  });
});
