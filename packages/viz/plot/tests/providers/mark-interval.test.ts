import type { IRNode, IRScope } from '@retikz/core';
import type { DataRecord } from '@retikz/data';
import { describe, expect, it } from 'vitest';

import type { CoordinateCell, CoordinateFrame, IntervalContext, PositionScale } from '../../src/contract';
import { createCartesianCoordinate } from '../../src/geometry';
import type { PlotsLoweringOptions } from '../../src/pipeline/expand';
import { lowerPlotWithDataArtifact } from '../../src/pipeline/expand/lower';
import { lowerMark as lowerMarkDefinition } from '../../src/pipeline/mark';
import { buildIntervalContext, buildMarkCell, MARK_REGISTRY } from '../../src/providers';
import { resolveDatumAnchor, resolveMarkOperation } from '../../src/resolve/mark';
import type { IRPlot, IRPlotIntervalMark } from '../../src/schemas';
import { PlotSchema } from '../../src/schemas';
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

const WIDTH = 400;

const HEIGHT = 400;

const cartOpts: PlotsLoweringOptions = { layout: { width: WIDTH, height: HEIGHT } };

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

const nodeWidth = (node: IRNode): number => {
  const size = node.layout?.minimumSize;
  if (typeof size === 'number') return size;
  return size?.width ?? size?.default ?? 0;
};

const nodeHeight = (node: IRNode): number => {
  const size = node.layout?.minimumSize;
  if (typeof size === 'number') return size;
  return size?.height ?? size?.default ?? 0;
};

const bandStub = (categories: Array<string>, range: [number, number]): PositionScale => {
  const [r0, r1] = range;
  const step = (r1 - r0) / categories.length;
  const index = new Map(categories.map((cat, i) => [cat, i] as const));

  return {
    coordinate: (value: unknown) => {
      const i = typeof value === 'string' ? index.get(value) : undefined;
      return i === undefined ? NaN : r0 + step * (i + 0.5);
    },
    domain: () => categories,
    get bandwidth() {
      return Math.abs(step);
    },
    get step() {
      return Math.abs(step);
    },
    ticks: () => ({ ticks: [], labels: [] }) as unknown as ReturnType<PositionScale['ticks']>,
    range: () => [r0, r1],
    setRange: () => undefined,
  };
};

const linearStub = (domain: [number, number], range: [number, number]): PositionScale => {
  const [d0, d1] = domain;
  const [r0, r1] = range;

  return {
    coordinate: (value: unknown) =>
      typeof value === 'number' && Number.isFinite(value) ? r0 + ((value - d0) / (d1 - d0)) * (r1 - r0) : NaN,
    domain: () => [d0, d1],
    get bandwidth() {
      return 0;
    },
    get step() {
      return 0;
    },
    ticks: () => ({ ticks: [], labels: [] }) as unknown as ReturnType<PositionScale['ticks']>,
    range: () => [r0, r1],
    setRange: () => undefined,
  };
};

const rectMark = (color?: string): IRPlotIntervalMark => ({
  type: 'interval',
  encodings: {
    position: { x: { field: 'rk' }, y: { field: 'ck' } },
    ...(color ? { color: { field: color, scale: 'heat' } } : {}),
  },
});

const heatmapSpec = (color?: string): IRPlot =>
  PlotSchema.parse({
    namespace: 'plot',
    type: 'plot',
    data: { reference: 'd' },
    coordinate: { type: 'cartesian2D', x: 'rk', y: 'ck' },
    scales: [
      { type: 'band', name: 'rk' },
      { type: 'band', name: 'ck' },
      ...(color ? [{ type: 'sequential', name: 'heat' }] : []),
    ],
    marks: [rectMark(color)],
  });

describe('IntervalMark 笛卡尔双 band cell 与自动跨度推导', () => {
  it('直角笛卡尔单元几何', () => {
    const frame = createCartesianCoordinate(bandStub(['r0', 'r1'], [0, 200]), bandStub(['c0', 'c1'], [200, 0]));
    const mark = rectMark();
    const ctx = buildIntervalContext(mark, frame, [{ rk: 'r0', ck: 'c0' }]);
    expect(ctx).toBeUndefined();

    const cell = buildMarkCell(mark, { rk: 'r0', ck: 'c0' }, frame, ctx);
    expect(cell).not.toBeNull();

    const geometry = frame.projectCell(cell as CoordinateCell);
    expect(geometry).toEqual({
      position: [50, 150],
      shape: 'rectangle',
      minimumSize: { width: 100, height: 100 },
    });
  });

  it('矩形单元节点通过 lowerMark 下沉并支持单单元与缺类别跳过', () => {
    const frame = createCartesianCoordinate(bandStub(['r0', 'r1'], [0, 200]), bandStub(['c0', 'c1'], [200, 0]));
    const nodes = nodesOf(
      lowerMark(
        rectMark(),
        [
          { rk: 'r0', ck: 'c0' },
          { rk: 'ZZZ', ck: 'c1' },
          { rk: 'r1', ck: 'c1' },
        ],
        frame,
      ) as IRScope,
    );

    expect(nodes).toHaveLength(2);
    for (const node of nodes) {
      expect(node.shape).toBeUndefined();
      expect(nodeWidth(node)).toBe(100);
      expect(nodeHeight(node)).toBe(100);
    }

    const singleFrame = createCartesianCoordinate(bandStub(['r0'], [0, 120]), bandStub(['c0'], [120, 0]));
    const singleNodes = nodesOf(lowerMark(rectMark(), [{ rk: 'r0', ck: 'c0' }], singleFrame) as IRScope);
    expect(singleNodes).toHaveLength(1);
    expect(nodeWidth(singleNodes[0])).toBe(120);
    expect(nodeHeight(singleNodes[0])).toBe(120);
  });

  it('矩形基准锚点匹配节点位置', () => {
    const frame = createCartesianCoordinate(bandStub(['r0', 'r1'], [0, 200]), bandStub(['c0', 'c1'], [200, 0]));
    const rows = [{ rk: 'r1', ck: 'c0' }];
    const node = nodesOf(lowerMark(rectMark(), rows, frame) as IRScope)[0];
    const mark = rectMark();
    const ctx = buildIntervalContext(mark, frame, rows);
    const anchor = resolveTestDatumAnchor(mark, rows[0], frame, ctx);

    expect(anchor).not.toBeNull();
    const position = node.position as [number, number];
    expect(anchor![0]).toBeCloseTo(position[0], 9);
    expect(anchor![1]).toBeCloseTo(position[1], 9);
  });

  it('值到连续颜色按色分组 Scope，等值共享填充且缺颜色回退单层默认填充', () => {
    const rows = [
      { rk: 'r0', ck: 'c0', v: 1 },
      { rk: 'r0', ck: 'c1', v: 5 },
      { rk: 'r1', ck: 'c0', v: 9 },
      { rk: 'r1', ck: 'c1', v: 5 },
    ];
    const spec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: {
        reference: 'd',
        model: [
          { name: 'rk', type: 'categorical' },
          { name: 'ck', type: 'categorical' },
          { name: 'v', type: 'continuous' },
        ],
      },
      coordinate: { type: 'cartesian2D', x: 'rk', y: 'ck' },
      scales: [
        { type: 'band', name: 'rk' },
        { type: 'band', name: 'ck' },
        { type: 'sequential', name: 'heat', domain: [0, 9] },
      ],
      marks: [
        {
          type: 'interval',
          encodings: { color: { field: 'v', scale: 'heat' }, position: { x: { field: 'rk' }, y: { field: 'ck' } } },
        },
      ],
    });
    const colorLayer = firstLayer(spec, { d: rows }, cartOpts);
    const colorScopes = (
      colorLayer.children as Array<{
        type?: string;
        children?: Array<unknown>;
        defaults?: { node?: { style?: { fill?: string } } };
      }>
    ).filter(c => c.type === 'scope');

    expect(nodesOf(colorLayer)).toHaveLength(4);
    expect(colorScopes).toHaveLength(3);
    expect(new Set(colorScopes.map(s => s.defaults?.node?.style?.fill)).size).toBe(3);
    expect(colorScopes.map(s => s.children?.length ?? 0).sort()).toEqual([1, 1, 2]);

    const plainLayer = firstLayer(heatmapSpec(), { d: rows.slice(0, 2) }, cartOpts);
    expect(plainLayer.defaults?.node?.shape).toBe('rectangle');
    expect(plainLayer.defaults?.node?.style?.fill).toBeTruthy();
    expect((plainLayer.children as Array<{ type?: string }>).every(c => c.type === 'node')).toBe(true);
  });

  it('单值位置按比例尺连续性自动推导垂直/水平柱，paddingInner=1 退化 band 不误判为 span', () => {
    const verticalFrame = createCartesianCoordinate(bandStub(['r0', 'r1'], [0, 200]), linearStub([0, 10], [200, 0]));
    const verticalNodes = nodesOf(lowerMark(rectMark(), [{ rk: 'r0', ck: 5 }], verticalFrame) as IRScope);
    expect(verticalNodes).toHaveLength(1);
    expect(nodeWidth(verticalNodes[0])).toBeCloseTo(100, 6);
    expect(nodeHeight(verticalNodes[0])).toBeCloseTo(100, 6);

    const horizontalFrame = createCartesianCoordinate(linearStub([0, 10], [0, 200]), bandStub(['c0', 'c1'], [200, 0]));
    const horizontalNodes = nodesOf(lowerMark(rectMark(), [{ rk: 5, ck: 'c0' }], horizontalFrame) as IRScope);
    expect(horizontalNodes).toHaveLength(1);
    expect(nodeWidth(horizontalNodes[0])).toBeCloseTo(100, 6);
    expect(nodeHeight(horizontalNodes[0])).toBeCloseTo(100, 6);

    const degenerateBandSpec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      coordinate: { type: 'cartesian2D', x: 'rk', y: 'ck' },
      scales: [
        { type: 'band', name: 'rk' },
        { type: 'band', name: 'ck', paddingInner: 1, domainPadding: { kind: 'range', lower: 4, upper: 4 } },
      ],
      marks: [{ type: 'interval', encodings: { position: { x: { field: 'rk' }, y: { field: 'ck' } } } }],
    });
    const degenerateNodes = nodesOf(
      firstLayer(
        degenerateBandSpec,
        {
          d: [
            { rk: 'r0', ck: 'c0' },
            { rk: 'r1', ck: 'c1' },
          ],
        },
        cartOpts,
      ),
    );
    expect(degenerateNodes).toHaveLength(2);
    expect(nodeHeight(degenerateNodes[0])).toBe(0);
  });

  it('显式与隐式区间双 interval 共存互不串扰', () => {
    const spec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      coordinate: { type: 'cartesian2D', x: 'rk', y: 'ck' },
      scales: [
        { type: 'band', name: 'rk' },
        { type: 'linear', name: 'ck', domainPadding: 0 },
      ],
      marks: [
        {
          type: 'interval',
          encodings: {
            position: { x: { field: 'rk' } },
            bounds: { y: { from: { value: 0 }, to: { value: 10 } } },
          },
        },
        { type: 'interval', encodings: { position: { x: { field: 'rk' }, y: { field: 'v' } } } },
      ],
    });
    const expanded = expandOf(
      spec,
      {
        d: [
          { rk: 'r0', v: 3 },
          { rk: 'r1', v: 6 },
        ],
      },
      cartOpts,
    );

    const rectNodes = nodesOf(expanded.children[0] as IRScope);
    const intervalNodes = nodesOf(expanded.children[1] as IRScope);

    expect(rectNodes).toHaveLength(2);
    expect(intervalNodes).toHaveLength(2);
    expect(nodeHeight(rectNodes[0])).toBeCloseTo(nodeHeight(rectNodes[1]), 6);
    expect(nodeHeight(intervalNodes[0])).not.toBe(nodeHeight(intervalNodes[1]));
  });

  it('Interval 透传 Core 宿主外观与实例属性', () => {
    const animations = [
      {
        property: 'opacity',
        duration: 200,
        keyframes: [
          { at: 0, value: 0 },
          { at: 1, value: 1 },
        ],
      },
    ] as const;
    const spec = PlotSchema.parse({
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
          type: 'interval',
          encodings: {
            bounds: { x: { from: { field: 'x' }, to: { value: 9 } }, y: { from: { value: 0 }, to: { field: 'y' } } },
          },
          properties: {
            fillRule: 'evenodd',
            rotate: 15,
            zIndex: 7,
            animations: [...animations],
            paintOnly: true,
            pointerEvents: 'none',
          },
        },
      ],
    });
    const rows = [
      { x: 2, y: 3 },
      { x: 8, y: 7 },
    ];
    const intervalNodes = nodesOf(expandOf(spec, { d: rows }, cartOpts)).filter(node => node.zIndex === 7);

    expect(intervalNodes).toHaveLength(rows.length);
    for (const node of intervalNodes) {
      expect(node).toMatchObject({
        rotate: 15,
        zIndex: 7,
        animations,
        paintOnly: true,
        pointerEvents: 'none',
        style: { fillRule: 'evenodd' },
      });
    }
  });
});

describe('IntervalMark 连续 x 区间柱（histogram）', () => {
  const histogramMark = (): IRPlotIntervalMark => ({
    type: 'interval',
    encodings: {
      bounds: { x: { from: { field: 'binStart' }, to: { field: 'binEnd' } } },
      position: { y: { field: 'binCount' } },
    },
  });

  it('连续 x 区间柱按显式箱边紧贴排列并跟随不等宽 bin', () => {
    const frame = createCartesianCoordinate(linearStub([0, 10], [0, 200]), linearStub([0, 10], [200, 0]));
    const equalNodes = nodesOf(
      lowerMark(
        histogramMark(),
        [
          { binStart: 0, binEnd: 2, binCount: 5 },
          { binStart: 2, binEnd: 4, binCount: 3 },
        ],
        frame,
      ) as IRScope,
    );

    expect(equalNodes).toHaveLength(2);
    expect(nodeWidth(equalNodes[0])).toBeCloseTo(40, 9);
    expect(nodeWidth(equalNodes[1])).toBeCloseTo(40, 9);
    expect((equalNodes[0].position as [number, number])[0]).toBeCloseTo(20, 9);
    expect((equalNodes[1].position as [number, number])[0]).toBeCloseTo(60, 9);
    expect(nodeHeight(equalNodes[0])).toBeCloseTo(100, 9);
    expect(nodeHeight(equalNodes[1])).toBeCloseTo(60, 9);

    const unequalNodes = nodesOf(
      lowerMark(
        histogramMark(),
        [
          { binStart: 0, binEnd: 1, binCount: 2 },
          { binStart: 1, binEnd: 5, binCount: 4 },
        ],
        frame,
      ) as IRScope,
    );
    expect(nodeWidth(unequalNodes[0])).toBeCloseTo(20, 9);
    expect(nodeWidth(unequalNodes[1])).toBeCloseTo(80, 9);
  });

  it('bin 变换与 interval bounds.x 端到端渲染连续直方柱并编译', () => {
    const spec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      transform: [{ operation: { kind: 'bin', params: { field: 'm', step: 2 } } }],
      coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
      scales: [
        { type: 'linear', name: 'x' },
        { type: 'linear', name: 'y' },
      ],
      marks: [
        {
          type: 'interval',
          encodings: {
            bounds: { x: { from: { field: 'binStart' }, to: { field: 'binEnd' } } },
            position: { y: { field: 'binCount' } },
          },
        },
      ],
    });
    const layer = firstLayer(spec, { d: [{ m: 0 }, { m: 1 }, { m: 3 }, { m: 5 }] }, cartOpts);

    expect(nodesOf(layer).length).toBeGreaterThanOrEqual(1);
    expect(() => compileTestResult({ version: 1, type: 'scene', children: [layer] }).scene).not.toThrow();
  });

  it('bounds.<role>.group 绑定无带宽比例尺（linear / point）时显式报错', () => {
    for (const scaleType of ['linear', 'point'] as const) {
      const spec = PlotSchema.parse({
        namespace: 'plot',
        type: 'plot',
        data: { reference: 'd' },
        coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
        scales: [
          { type: scaleType, name: 'x' },
          { type: 'linear', name: 'y' },
        ],
        marks: [
          {
            type: 'interval',
            encodings: {
              position: { x: { field: 'x' }, y: { field: 'y' } },
              bounds: { x: { group: 'g' } },
            },
          },
        ],
      });
      const rows =
        scaleType === 'linear'
          ? [
              { x: 1, y: 10, g: 'a' },
              { x: 2, y: 20, g: 'b' },
            ]
          : [
              { x: 'c1', y: 10, g: 'a' },
              { x: 'c2', y: 20, g: 'b' },
            ];
      expect(() => firstLayer(spec, { d: rows }, cartOpts)).toThrow(/bounds\.x\.group/);
    }
  });
});
