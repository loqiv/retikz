import type { IRNode, IRScope } from '@retikz/core';
import type { DataRecord } from '@retikz/data';
import { describe, expect, it } from 'vitest';

import type { CoordinateFrame, IntervalContext, PositionScale } from '../../../src/contract';
import type { CoordinateCell } from '../../../src/contract';
import type { PlotsLoweringOptions } from '../../../src/pipeline/expand';
import { lowerMark as lowerMarkDefinition } from '../../../src/pipeline/expand';
import { lowerPlotWithDataArtifact } from '../../../src/pipeline/expand/lower';
import {
  buildIntervalContext,
  createCartesianCoordinate,
  createPolarCoordinate,
  markCell,
  MARK_REGISTRY,
} from '../../../src/providers';
import { datumAnchor as resolveDatumAnchor, resolveMarkOperation } from '../../../src/resolve/mark';
import type { IRPlot, IRPlotIntervalMark } from '../../../src/schemas';
import { PlotSchema } from '../../../src/schemas';
import { compileTestResult } from '../../helpers/compilation';
import { measureLabel } from '../../helpers/text-measurement';

/**
 * Rect mark（heatmap 双 band 正交 cell）下沉契约测试。
 * 验证 cartesian 双 band cell 几何（复用 contract projectCell rect 快路）、值→color 分子 Scope、
 * 缺 color 回退默认填充、y 非 band fail-loud、polar / 1D 下 fail-loud、rect + interval 共存
 */

type Datasets = Record<string, Array<Record<string, unknown>>>;

const markRegistry = MARK_REGISTRY;

const lowerMark = (mark: IRPlotIntervalMark, rows: Array<DataRecord>, frame: CoordinateFrame) =>
  lowerMarkDefinition(resolveMarkOperation(mark, { registry: markRegistry }), { kind: 'rows', rows }, frame);

const datumAnchor = (mark: IRPlotIntervalMark, row: DataRecord, frame: CoordinateFrame, context?: IntervalContext) =>
  resolveDatumAnchor(mark, { kind: 'row', row, transformedIndex: 0 }, frame, { registry: markRegistry }, context);

const WIDTH = 400;

const HEIGHT = 400;

const cartOpts: PlotsLoweringOptions = { layout: { width: WIDTH, height: HEIGHT } };

const expandOf = (spec: IRPlot, datasets: Datasets, options: PlotsLoweringOptions): IRScope =>
  lowerPlotWithDataArtifact(spec, datasets, { ...options, textMeasurer: measureLabel }).child as IRScope;

const firstLayer = (spec: IRPlot, datasets: Datasets, options: PlotsLoweringOptions): IRScope =>
  expandOf(spec, datasets, options).children[0] as IRScope;

/** 深度收集图层内所有 node（无 color → 直接子；有 color → 藏在分色子 Scope 里） */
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

/** band PositionScale 桩：每类别一个等宽 band，coordinate = band 中心、bandwidth 固定 */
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

/** 连续 linear PositionScale 桩（bandwidth = 0），用于 y 非 band fail-loud */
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

// ── happy path：cartesian 双 band cell 几何 ────────────────────────────────────────────
describe('rect cartesian 双 band cell 几何（projectCell rect 快路）', () => {
  it('直角笛卡尔单元几何', () => {
    // 2 行类 × 2 列类 band 帧：bw_x = 200/2 = 100、bw_y = 200/2 = 100
    const frame = createCartesianCoordinate(bandStub(['r0', 'r1'], [0, 200]), bandStub(['c0', 'c1'], [200, 0]));
    const mark = rectMark();
    const ctx = buildIntervalContext(mark, frame, [{ rk: 'r0', ck: 'c0' }]);
    if (ctx === undefined) throw new Error('expected interval context');

    const cell = markCell(mark, { rk: 'r0', ck: 'c0' }, frame, ctx);

    expect(cell).not.toBeNull();

    const geometry = frame.projectCell(cell as CoordinateCell);

    expect(geometry.kind).toBe('rect');

    if (geometry.kind === 'rect') {
      // r0 中心 = 50、c0 中心 = 150（y 倒置）；格 100×100
      expect(geometry.position).toEqual([50, 150]);
      expect(geometry.width).toBe(100);
      expect(geometry.height).toBe(100);
    }
  });

  it('矩形单元节点通过下标记', () => {
    const frame = createCartesianCoordinate(bandStub(['r0', 'r1'], [0, 200]), bandStub(['c0', 'c1'], [200, 0]));
    const rows = [
      { rk: 'r0', ck: 'c0' },
      { rk: 'r1', ck: 'c1' },
    ];
    const nodes = nodesOf(lowerMark(rectMark(), rows, frame) as IRScope);

    expect(nodes).toHaveLength(2);

    for (const node of nodes) {
      expect(node.shape).toBeUndefined(); // barStyle 在 nodeDefault 给 rectangle
      expect(nodeWidth(node)).toBe(100);
      expect(nodeHeight(node)).toBe(100);
    }
  });

  it('矩形单电池', () => {
    const frame = createCartesianCoordinate(bandStub(['r0'], [0, 120]), bandStub(['c0'], [120, 0]));
    const nodes = nodesOf(lowerMark(rectMark(), [{ rk: 'r0', ck: 'c0' }], frame) as IRScope);

    expect(nodes).toHaveLength(1);
    expect(nodeWidth(nodes[0])).toBe(120);
    expect(nodeHeight(nodes[0])).toBe(120);
  });

  it('直接缺失类别跳过', () => {
    const frame = createCartesianCoordinate(bandStub(['r0', 'r1'], [0, 200]), bandStub(['c0', 'c1'], [200, 0]));
    const rows = [
      { rk: 'r0', ck: 'c0' },
      { rk: 'ZZZ', ck: 'c1' }, // 缺类别 → coordinate NaN → 跳过
    ];
    const nodes = nodesOf(lowerMark(rectMark(), rows, frame) as IRScope);

    expect(nodes).toHaveLength(1);
  });

  it('矩形基准锚点匹配节点位置', () => {
    const frame = createCartesianCoordinate(bandStub(['r0', 'r1'], [0, 200]), bandStub(['c0', 'c1'], [200, 0]));
    const rows = [{ rk: 'r1', ck: 'c0' }];
    const node = nodesOf(lowerMark(rectMark(), rows, frame) as IRScope)[0];
    const mark = rectMark();
    const ctx = buildIntervalContext(mark, frame, rows);
    const anchor = datumAnchor(mark, rows[0], frame, ctx);

    expect(anchor).not.toBeNull();

    const position = node.position as [number, number];

    expect(anchor![0]).toBeCloseTo(position[0], 9);
    expect(anchor![1]).toBeCloseTo(position[1], 9);
  });
});

// ── 值 → color（sequential 色阶 per-datum + 按色分子 Scope）─────────────────────────────
describe('rect 值 → color', () => {
  const rows = [
    { rk: 'r0', ck: 'c0', v: 1 },
    { rk: 'r0', ck: 'c1', v: 5 },
    { rk: 'r1', ck: 'c0', v: 9 },
    { rk: 'r1', ck: 'c1', v: 5 },
  ];

  it('矩形值到颜色', () => {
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
    const layer = firstLayer(spec, { d: rows }, cartOpts);
    const nodes = nodesOf(layer);

    expect(nodes).toHaveLength(4);

    // 按色分子 Scope：每个子 Scope nodeDefault 含 fill；不同值 → 不同 fill 串
    const fills = (layer.children as Array<{ defaults?: { node?: { style?: { fill?: string } } } }>)
      .map(c => c.defaults?.node?.style?.fill)
      .filter((f): f is string => f !== undefined);

    expect(fills.length).toBeGreaterThan(1);
    expect(new Set(fills).size).toBeGreaterThan(1);
  });

  it('矩形颜色分组范围等于值共享填充', () => {
    // v=5 出现两次 → 同色应分到同一子 Scope（按 fill 分组）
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
    const layer = firstLayer(spec, { d: rows }, cartOpts);
    const colorScopes = (layer.children as Array<{ type?: string; children?: Array<unknown> }>).filter(
      c => c.type === 'scope',
    );

    // 3 个不同值（1 / 5 / 9）→ 3 个分色子 Scope；v=5 的两格在同一 Scope（2 子节点）
    expect(colorScopes).toHaveLength(3);

    const sizes = colorScopes.map(s => s.children?.length ?? 0).sort();

    expect(sizes).toEqual([1, 1, 2]);
  });
});

// ── 缺 color → 回退默认填充单图层 ───────────────────────────────────────────────────────
describe('rect 缺 color', () => {
  it('矩形无颜色默认填充', () => {
    const rows = [
      { rk: 'r0', ck: 'c0' },
      { rk: 'r1', ck: 'c1' },
    ];
    const layer = firstLayer(heatmapSpec(), { d: rows }, cartOpts);

    // 单图层：nodeDefault 含 rectangle barStyle + 单一默认填充（图层级，无分色子 Scope）
    expect(layer.defaults?.node).toBeDefined();
    expect((layer.defaults!.node as { shape?: string }).shape).toBe('rectangle');
    expect(layer.defaults?.node?.style?.fill).toBeTruthy();

    // 缺 color → 不分色子 Scope（children 直接是 node，非 scope）
    expect((layer.children as Array<{ type?: string }>).every(c => c.type === 'node')).toBe(true);
    expect(nodesOf(layer)).toHaveLength(2);
  });

  it('直接编译到场景', () => {
    const rows = [{ rk: 'r0', ck: 'c0' }];
    const layer = firstLayer(heatmapSpec(), { d: rows }, cartOpts);

    expect(() => compileTestResult({ version: 1, type: 'scene', children: [layer] }).scene).not.toThrow();
  });
});

// ── 错误路径与比例尺自动推导：1D fail-loud；连续轴自动 span、离散轴自动 band ────────────────
describe('rect 比例尺自动推导与无效时明确报错', () => {
  // 去掉公开 bounds 后，单值位置按比例尺连续性自动推导：band 轴取带宽、linear 轴取 0→value 跨度
  it('x 为 band 且 y 为 linear 时自动推导为垂直柱（y 跨度非 0）', () => {
    const frame = createCartesianCoordinate(bandStub(['r0', 'r1'], [0, 200]), linearStub([0, 10], [200, 0]));
    const nodes = nodesOf(lowerMark(rectMark(), [{ rk: 'r0', ck: 5 }], frame) as IRScope);

    expect(nodes).toHaveLength(1);
    expect(nodeWidth(nodes[0])).toBeCloseTo(100, 6);
    expect(nodeHeight(nodes[0])).toBeCloseTo(100, 6);
  });

  it('x 为 linear 且 y 为 band 时自动推导为水平柱（无需显式 bounds）', () => {
    const frame = createCartesianCoordinate(linearStub([0, 10], [0, 200]), bandStub(['c0', 'c1'], [200, 0]));
    const nodes = nodesOf(lowerMark(rectMark(), [{ rk: 5, ck: 'c0' }], frame) as IRScope);

    expect(nodes).toHaveLength(1);
    expect(nodeWidth(nodes[0])).toBeCloseTo(100, 6);
    expect(nodeHeight(nodes[0])).toBeCloseTo(100, 6);
  });

  it('band 比例尺 paddingInner 为 1 导致 bandwidth 为 0 时仍识别为离散退化 band，不误判为 span（含 domainPadding 包装）', () => {
    const spec = PlotSchema.parse({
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
    const nodes = nodesOf(
      firstLayer(
        spec,
        {
          d: [
            { rk: 'r0', ck: 'c0' },
            { rk: 'r1', ck: 'c1' },
          ],
        },
        cartOpts,
      ),
    );

    expect(nodes).toHaveLength(2);
    expect(nodeHeight(nodes[0])).toBe(0);
  });

  // 重构后 interval（band×band）在 polar2D 下受支持（→ sector），不再 fail-loud
  it('直极支持扇区', () => {
    const frame = createPolarCoordinate({
      center: [200, 200],
      innerRadius: 0,
      outerRadius: 150,
      startAngle: 0,
      endAngle: 360,
      interpolation: 'chord',
      angularSkeleton: [0, 90, 180, 270],
      primary: bandStub(['r0', 'r1'], [0, 360]),
      secondary: bandStub(['c0', 'c1'], [0, 150]),
    });

    expect(() => lowerMark(rectMark(), [{ rk: 'r0', ck: 'c0' }], frame)).not.toThrow();
  });

  it('一维 rect 明确报错', () => {
    const spec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      coordinate: { type: 'cartesian1D', x: 'rk' },
      scales: [{ type: 'band', name: 'rk' }],
      marks: [{ type: 'interval', encodings: { position: { x: { field: 'rk' }, y: { field: 'ck' } } } }],
    });

    expect(() => expandOf(spec, { d: [{ rk: 'r0', ck: 'c0' }] }, cartOpts)).toThrow(/cartesian1D|not supported|rect/i);
  });
});

// ── 交互：双 interval 共存（各自显式/隐式区间互不串扰）──────────────────────────────────
describe('rect + interval 共存', () => {
  it('矩形与间隔共存', () => {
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
        // 固定区间的背景带（y 显式 [0, 10]）
        {
          type: 'interval',
          encodings: {
            position: { x: { field: 'rk' } },
            bounds: { y: { from: { value: 0 }, to: { value: 10 } } },
          },
        },
        // 数值柱（y 连续 span：0→v）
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

    // 两个图层各产物互不串扰
    const rectLayer = expanded.children[0] as IRScope;
    const intervalLayer = expanded.children[1] as IRScope;
    const rectNodes = nodesOf(rectLayer);
    const intervalNodes = nodesOf(intervalLayer);

    expect(rectNodes).toHaveLength(2);
    expect(intervalNodes).toHaveLength(2);

    // 背景带等高；interval 柱高随 value 变（两柱不等高）
    expect(nodeHeight(rectNodes[0])).toBeCloseTo(nodeHeight(rectNodes[1]), 6);
    expect(nodeHeight(intervalNodes[0])).not.toBe(nodeHeight(intervalNodes[1]));
  });
});

// ── schema：rect mark accept / 判别分流 ─────────────────────────────────────────────────
describe('矩形 schema', () => {
  it('矩形 schema 接受带颜色和不带颜色', () => {
    expect(() => PlotSchema.parse(heatmapSpec('v'))).not.toThrow();
    expect(() => PlotSchema.parse(heatmapSpec())).not.toThrow();
  });

  it('矩形 schema 区分', () => {
    const spec = PlotSchema.parse(heatmapSpec());

    expect(spec.marks[0].type).toBe('interval');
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
