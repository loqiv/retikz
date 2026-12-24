import type { IRChild, IRNode, IRPath, IRScope } from '@retikz/core';
import { defineScale } from '@retikz/data';
import { applyAffine, boundsOf, cornersOfBounds, DEG_TO_RAD } from '@retikz/math';
import type { AffineMatrix } from '@retikz/math';
import { describe, expect, it } from 'vitest';
import { strictObject } from 'zod';

import type { PlotsLoweringOptions } from '../../../src/pipeline/expand';
import { lowerPlotWithDataArtifact } from '../../../src/pipeline/expand/lower';
import { lowerGuide } from '../../../src/pipeline/guide';
import { CARTESIAN_COORDINATES, resolvePlotScaleRegistry } from '../../../src/providers';
import { resolveGuideTicks, sampleVisibleGuideTicks } from '../../../src/resolve';
import { resolvePositionScale } from '../../../src/resolve/scale';
import type { IRPlot } from '../../../src/schemas';
import { PlotSchema } from '../../../src/schemas';
import { nodeTextMeasurementOf } from '../../../src/shared';
import { measureLabel } from '../../helpers/text-measurement';

/**
 * 一维坐标系族 lowering 契约测试：cartesian1D（任意方向居中直线）+ polar1D（圆周）。
 * 经公开 lowerPlotWithDataArtifact 断言 core IR node position、轴法向、edge 翻转与紧凑画布零越界：
 *   cartesian1D 单维投影落居中内接直线 + direction；polar1D 角向投影落固定半径圆周 + radius / 半环；
 *   mark 矩阵 point/path 为主（interval fail-loud）；缺单维通道 / 非法维度 / 非法放置 fail-loud；1D×color 仍工作
 */

type Datasets = Record<string, Array<Record<string, unknown>>>;

const expandOf = (spec: IRPlot, datasets: Datasets, options?: PlotsLoweringOptions): IRScope =>
  lowerPlotWithDataArtifact(spec, datasets, { ...options, textMeasurer: measureLabel }).child as IRScope;

const firstLayer = (spec: IRPlot, datasets: Datasets, options?: PlotsLoweringOptions): IRScope =>
  expandOf(spec, datasets, options).children[0] as IRScope;

const positionsOf = (layer: IRScope): Array<[number, number]> =>
  layer.children.map(child => (child as IRNode).position as [number, number]);

const isScope = (child: IRChild): child is IRScope => child.type === 'scope';

const layersByMeta = (scope: IRScope, layerName: string): Array<IRScope> =>
  scope.children.flatMap(child => {
    if (!isScope(child)) return [];
    const nested = layersByMeta(child, layerName);
    return child.meta?.source === 'plot' && child.meta.layer === layerName ? [child, ...nested] : nested;
  });

const gridLayersOf = (scope: IRScope): Array<IRScope> => layersByMeta(scope, 'grid');

const axisLayersOf = (scope: IRScope): Array<IRScope> => layersByMeta(scope, 'axis');

const textNodesOf = (scope: IRScope): Array<IRNode> =>
  scope.children.flatMap(child => {
    if ('namespace' in child) return [];
    if (child.type === 'node') return child.text !== undefined ? [child] : [];
    if (child.type === 'scope') return textNodesOf(child);
    return [];
  });

const pathsOf = (scope: IRScope): Array<IRPath> =>
  scope.children.flatMap(child => {
    if ('namespace' in child) return [];
    if (child.type === 'path' && Array.isArray(child.children)) return [child as IRPath];
    if (child.type === 'scope') return pathsOf(child);
    return [];
  });

const assertAllAxisTextWithinCanvas = (scope: IRScope, width: number, height: number, fontSize = 11): void => {
  const axes = axisLayersOf(scope);
  const nodes = axes.flatMap(textNodesOf);
  expect(nodes.length).toBeGreaterThan(0);

  for (const node of nodes) {
    const [x, y] = node.position as [number, number];
    const measurement = nodeTextMeasurementOf(node, fontSize);
    expect(measurement).toBeDefined();
    const { width: textWidth, height: textHeight } = measureLabel(measurement!);
    const localMinX =
      node.layout?.textAlign === 'start' ? 0 : node.layout?.textAlign === 'end' ? -textWidth : -textWidth / 2;
    const localMaxX =
      node.layout?.textAlign === 'start' ? textWidth : node.layout?.textAlign === 'end' ? 0 : textWidth / 2;
    const angle = (node.rotate ?? 0) * DEG_TO_RAD;
    const cosine = Math.cos(angle);
    const sine = Math.sin(angle);
    const transform: AffineMatrix = [cosine, sine, -sine, cosine, x, y];
    const box = boundsOf(
      cornersOfBounds({ minX: localMinX, minY: -textHeight / 2, maxX: localMaxX, maxY: textHeight / 2 }).map(corner =>
        applyAffine(transform, corner),
      ),
    )!;

    expect(box.minX).toBeGreaterThanOrEqual(-1e-3);
    expect(box.minY).toBeGreaterThanOrEqual(-1e-3);
    expect(box.maxX).toBeLessThanOrEqual(width + 1e-3);
    expect(box.maxY).toBeLessThanOrEqual(height + 1e-3);
  }
};

const opts: PlotsLoweringOptions = { layout: { width: 480, height: 300 } };

const dist = (a: [number, number], b: [number, number]): number => Math.hypot(a[0] - b[0], a[1] - b[1]);

describe('cartesian1D 直线坐标系 (contract)', () => {
  const rugSpec = (extra: Record<string, unknown> = {}): IRPlot =>
    PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      scales: [{ type: 'linear', name: 'xs', domain: [0, 10] }],
      coordinate: { type: 'cartesian1D', x: 'xs', ...extra },
      marks: [{ type: 'point', properties: { autoPadding: false }, encodings: { position: { x: { field: 'v' } } } }],
    });

  // C04：水平居中内接与 180° 反向（右→左）
  it('水平居中内接（省略 / horizontal / 0 / 360）与 180° 反向', () => {
    const rows = [{ v: 0 }, { v: 5 }, { v: 10 }];
    for (const extra of [{}, { direction: 'horizontal' }, { direction: 0 }, { direction: 360 }]) {
      const positions = positionsOf(firstLayer(rugSpec(extra), { d: rows }, opts));
      expect(positions[0][0]).toBeCloseTo(0, 6);
      expect(positions[0][1]).toBeCloseTo(150, 6);
      expect(positions[1][0]).toBeCloseTo(240, 6);
      expect(positions[1][1]).toBeCloseTo(150, 6);
      expect(positions[2][0]).toBeCloseTo(480, 6);
      expect(positions[2][1]).toBeCloseTo(150, 6);
    }

    const reversed = positionsOf(firstLayer(rugSpec({ direction: 180 }), { d: rows }, opts));
    expect(reversed[0][0]).toBeCloseTo(480, 6);
    expect(reversed[0][1]).toBeCloseTo(150, 6);
    expect(reversed[1][0]).toBeCloseTo(240, 6);
    expect(reversed[1][1]).toBeCloseTo(150, 6);
    expect(reversed[2][0]).toBeCloseTo(0, 6);
    expect(reversed[2][1]).toBeCloseTo(150, 6);
  });

  // C05：竖直居中内接（vertical / -90 / 270 上向 vs 90 下向）
  it('竖直居中内接：vertical / -90 / 270 下→上等价，90 上→下', () => {
    const rows = [{ v: 0 }, { v: 10 }];
    for (const direction of ['vertical', -90, 270] as const) {
      const positions = positionsOf(firstLayer(rugSpec({ direction }), { d: rows }, opts));
      expect(positions[0][0]).toBeCloseTo(240, 6);
      expect(positions[0][1]).toBeCloseTo(300, 6);
      expect(positions[1][0]).toBeCloseTo(240, 6);
      expect(positions[1][1]).toBeCloseTo(0, 6);
    }

    const downward = positionsOf(firstLayer(rugSpec({ direction: 90 }), { d: rows }, opts));
    expect(downward[0][0]).toBeCloseTo(240, 6);
    expect(downward[0][1]).toBeCloseTo(0, 6);
    expect(downward[1][0]).toBeCloseTo(240, 6);
    expect(downward[1][1]).toBeCloseTo(300, 6);
  });

  // C06：斜角与周期等价角（45° / 405° 与 -30°）
  it('斜角居中内接：45° / 405° 等价且两端点恰触矩形边', () => {
    const rows = [{ v: 0 }, { v: 5 }, { v: 10 }];
    const pos45 = positionsOf(firstLayer(rugSpec({ direction: 45 }), { d: rows }, opts));
    const pos405 = positionsOf(firstLayer(rugSpec({ direction: 405 }), { d: rows }, opts));

    // 480×300 中 halfH = 150 限制 45° 半长 = 150 / sin(45°) = 150*sqrt(2)，水平半跨度 150
    expect(pos45[1][0]).toBeCloseTo(240, 6);
    expect(pos45[1][1]).toBeCloseTo(150, 6);
    expect(pos45[0][0]).toBeCloseTo(90, 6);
    expect(pos45[0][1]).toBeCloseTo(0, 6);
    expect(pos45[2][0]).toBeCloseTo(390, 6);
    expect(pos45[2][1]).toBeCloseTo(300, 6);

    for (let i = 0; i < pos45.length; i += 1) {
      expect(pos405[i][0]).toBeCloseTo(pos45[i][0], 6);
      expect(pos405[i][1]).toBeCloseTo(pos45[i][1], 6);
    }

    const posNeg30 = positionsOf(firstLayer(rugSpec({ direction: -30 }), { d: rows }, opts));
    const halfLen = Math.min(240 / Math.cos(30 * DEG_TO_RAD), 150 / Math.sin(30 * DEG_TO_RAD));
    expect(posNeg30[1][0]).toBeCloseTo(240, 6);
    expect(posNeg30[1][1]).toBeCloseTo(150, 6);
    expect(posNeg30[0][0]).toBeCloseTo(240 - halfLen * Math.cos(-30 * DEG_TO_RAD), 6);
    expect(posNeg30[0][1]).toBeCloseTo(150 - halfLen * Math.sin(-30 * DEG_TO_RAD), 6);
    expect(posNeg30[2][0]).toBeCloseTo(240 + halfLen * Math.cos(-30 * DEG_TO_RAD), 6);
    expect(posNeg30[2][1]).toBeCloseTo(150 + halfLen * Math.sin(-30 * DEG_TO_RAD), 6);
  });

  // C08：斜角 1D 上 PointMark 坐标相对方向、label 与 jitter 闭环
  it('斜角 cartesian1D 支持 PointMark 坐标切向对齐与 jitter', () => {
    const spec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      scales: [{ type: 'linear', name: 'xs', domain: [0, 10] }],
      coordinate: { type: 'cartesian1D', x: 'xs', direction: 30 },
      marks: [
        {
          type: 'point',
          properties: { autoPadding: false, orientation: { kind: 'coordinate', role: 'x', align: 'tangent' } },
          encodings: { position: { x: { field: 'v' } } },
        },
      ],
    });
    const root = expandOf(spec, { d: [{ v: 0 }, { v: 10 }] }, opts);
    const pointNodes = (root.children[0] as IRScope).children as Array<IRNode>;
    expect(pointNodes).toHaveLength(2);
    expect(pointNodes[0].rotate).toBeCloseTo(30, 6);
    expect(pointNodes[1].rotate).toBeCloseTo(30, 6);

    // 离散角色上 jitter 仍沿 30° 直线展开
    const jitterSpec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      scales: [{ type: 'band', name: 'xs' }],
      coordinate: { type: 'cartesian1D', x: 'xs', direction: 30 },
      marks: [
        {
          type: 'point',
          properties: {
            autoPadding: false,
            placement: { adjustments: [{ kind: 'jitter', role: 'x', span: { kind: 'ratio', value: 0.4 }, seed: 7 }] },
          },
          encodings: { position: { x: { field: 'g' } } },
        },
      ],
    });
    const jittered = positionsOf(firstLayer(jitterSpec, { d: [{ g: 'A' }, { g: 'A' }, { g: 'B' }] }, opts));
    const dx = Math.cos(30 * DEG_TO_RAD);
    const dy = Math.sin(30 * DEG_TO_RAD);
    for (const [px, py] of jittered) {
      // 所有点都落在过中心 [240, 150]、方向 (dx, dy) 的直线上
      const cross = (px - 240) * dy - (py - 150) * dx;
      expect(Math.abs(cross)).toBeLessThan(1e-4);
    }
  });

  // 边界：单数据点不崩
  it('单点确定', () => {
    expect(positionsOf(firstLayer(rugSpec(), { d: [{ v: 4 }] }, opts))).toHaveLength(1);
  });

  // 交互：1D × categorical color → 分色子 Scope（非位置通道仍工作）
  it('笛卡尔 1d，将颜色分组到子范围中', () => {
    const spec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      scales: [
        { type: 'linear', name: 'xs', domain: [0, 10] },
        { type: 'ordinal', name: 'col', range: ['#aa', '#bb'] },
      ],
      coordinate: { type: 'cartesian1D', x: 'xs' },
      marks: [
        {
          type: 'point',
          properties: { autoPadding: false },
          encodings: { color: { field: 'g', scale: 'col' }, position: { x: { field: 'v' } } },
        },
      ],
    });
    const layer = firstLayer(
      spec,
      {
        d: [
          { v: 1, g: 'X' },
          { v: 9, g: 'Y' },
        ],
      },
      opts,
    );

    expect(layer.children).toHaveLength(2);
  });

  // 错误路径：interval（柱）在 cartesian1D 无几何意义 → fail-loud
  it('笛卡尔 1d 间隔明确报错', () => {
    const spec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      scales: [{ type: 'band', name: 'xs' }],
      coordinate: { type: 'cartesian1D', x: 'xs' },
      marks: [{ type: 'interval', encodings: { position: { x: { field: 'cat' }, y: { field: 'v' } } } }],
    });

    expect(() => expandOf(spec, { d: [{ cat: 'A', v: 3 }] }, opts)).toThrow(/cartesian1D|not supported|interval/i);
  });

  // 错误路径：缺单维通道 → fail-loud（contract 必填角色校验）
  it('cartesian1d 缺少 x 时明确报错', () => {
    expect(() =>
      PlotSchema.parse({
        namespace: 'plot',
        type: 'plot',
        data: { reference: 'd' },
        scales: [{ type: 'linear', name: 'xs' }],
        coordinate: { type: 'cartesian1D', x: 'xs' },
        marks: [{ type: 'point', properties: { color: '#333' } }],
      }),
    ).toThrow();
  });

  // 错误路径：非法维度（cartesian1D 合法集 {x}）→ fail-loud
  it('cartesian1d 的坐标定义角色拒绝 angle 维度', () => {
    const spec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      scales: [{ type: 'linear', name: 'xs', domain: [0, 10] }],
      coordinate: { type: 'cartesian1D', x: 'xs' },
      marks: [{ type: 'point', properties: { autoPadding: false }, encodings: { position: { x: { field: 'v' } } } }],
      guides: [{ type: 'axis', dimension: 'angle' }],
    });

    expect(() => expandOf(spec, { d: [{ v: 1 }] }, opts)).toThrow(/does not support axis dimension "angle"/);
  });

  // 交互：1D 直线轴 guide 下沉（dimension x 合法、产出轴层）
  it('下沉 cartesian1d 坐标轴辅助元素', () => {
    const spec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      scales: [{ type: 'linear', name: 'xs', domain: [0, 10] }],
      coordinate: { type: 'cartesian1D', x: 'xs' },
      marks: [{ type: 'point', properties: { autoPadding: false }, encodings: { position: { x: { field: 'v' } } } }],
      guides: [{ type: 'axis', dimension: 'x' }],
    });
    const root = expandOf(spec, { d: [{ v: 1 }, { v: 9 }] }, opts);

    // 轴层在 mark 之后（压顶）；至少有 mark 层 + 轴层两个 children
    expect(root.children.length).toBeGreaterThanOrEqual(2);
  });

  it('cartesian1d 不会发出没有绘图区域的网格', () => {
    const spec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      scales: [{ type: 'linear', name: 'xs', domain: [0, 10] }],
      coordinate: { type: 'cartesian1D', x: 'xs' },
      marks: [{ type: 'point', properties: { autoPadding: false }, encodings: { position: { x: { field: 'v' } } } }],
      guides: [{ type: 'axis', dimension: 'x', grid: true }],
    });

    expect(gridLayersOf(expandOf(spec, { d: [{ v: 1 }, { v: 9 }] }, { ...opts, provenance: true }))).toHaveLength(0);
  });

  // C09：1D 轴默认右手法向 (-sin θ, cos θ)
  it('cartesian1D 轴默认沿连续右手法向放置刻度与标签', () => {
    const checkSide = (direction: 'horizontal' | 'vertical' | number, expectedNormal: [number, number]): void => {
      const spec = PlotSchema.parse({
        namespace: 'plot',
        type: 'plot',
        data: { reference: 'd' },
        scales: [{ type: 'linear', name: 'xs', domain: [0, 10] }],
        coordinate: { type: 'cartesian1D', x: 'xs', direction },
        marks: [{ type: 'point', properties: { autoPadding: false }, encodings: { position: { x: { field: 'v' } } } }],
        guides: [{ type: 'axis', dimension: 'x', ticks: { values: [0, 5, 10] } }],
      });
      const root = expandOf(spec, { d: [{ v: 0 }, { v: 5 }, { v: 10 }] }, { ...opts, provenance: true });
      const markPoints = positionsOf(root.children[0] as IRScope);
      const axisNodes = textNodesOf(axisLayersOf(root)[0]);
      expect(axisNodes.length).toBe(3);
      const midPoint = markPoints[1];
      const midLabel = axisNodes[1].position as [number, number];
      const dot = (midLabel[0] - midPoint[0]) * expectedNormal[0] + (midLabel[1] - midPoint[1]) * expectedNormal[1];
      expect(dot).toBeGreaterThan(5);
    };

    checkSide(0, [0, 1]); // 向下
    checkSide('vertical', [1, 0]); // -90° 右手法向朝右
    checkSide(90, [-1, 0]); // 90° 右手法向朝左
    checkSide(45, [-Math.SQRT1_2, Math.SQRT1_2]); // 45° 右手法向朝左下
  });

  // C10：edge: 'negative' / 'positive' 翻转、双侧轴与 offset 不移动 mark 点位
  it('cartesian1D 支持 edge positive/negative 翻转、同图双侧轴与 offset 平移', () => {
    const baseSpec = (guides: IRPlot['guides']): IRPlot =>
      PlotSchema.parse({
        namespace: 'plot',
        type: 'plot',
        data: { reference: 'd' },
        scales: [{ type: 'linear', name: 'xs', domain: [0, 10] }],
        coordinate: { type: 'cartesian1D', x: 'xs', direction: -90 },
        marks: [{ type: 'point', properties: { autoPadding: false }, encodings: { position: { x: { field: 'v' } } } }],
        guides,
      });

    const single = expandOf(
      baseSpec([
        { type: 'axis', dimension: 'x', ticks: { values: [5] }, placement: { kind: 'edge', edge: 'negative' } },
      ]),
      { d: [{ v: 5 }] },
      { ...opts, provenance: true },
    );
    const shifted = expandOf(
      baseSpec([
        {
          type: 'axis',
          dimension: 'x',
          ticks: { values: [5] },
          placement: { kind: 'edge', edge: 'negative', offset: 12 },
        },
      ]),
      { d: [{ v: 5 }] },
      { ...opts, provenance: true },
    );
    const pSingle = positionsOf(single.children[0] as IRScope)[0];
    const pShifted = positionsOf(shifted.children[0] as IRScope)[0];
    const labelSingle = textNodesOf(axisLayersOf(single)[0])[0].position as [number, number];
    const labelShifted = textNodesOf(axisLayersOf(shifted)[0])[0].position as [number, number];

    // -90° negative 法向朝左 (-1, 0)
    expect(labelSingle[0]).toBeLessThan(pSingle[0]);
    // 偏移仅平移轴线而不移动 mark 点位（画布充裕无溢出时点位不变，标签再向左偏移 12）
    expect(pShifted[0]).toBeCloseTo(pSingle[0], 6);
    expect(labelShifted[0]).toBeCloseTo(labelSingle[0] - 12, 6);

    // 同图同时声明 positive 与 negative 双侧轴
    const dual = expandOf(
      baseSpec([
        { type: 'axis', dimension: 'x', ticks: { values: [5] }, placement: { kind: 'edge', edge: 'positive' } },
        { type: 'axis', dimension: 'x', ticks: { values: [5] }, placement: { kind: 'edge', edge: 'negative' } },
      ]),
      { d: [{ v: 5 }] },
      { ...opts, provenance: true },
    );
    const dualAxes = axisLayersOf(dual);
    expect(dualAxes).toHaveLength(2);
    const dualPoint = positionsOf(dual.children[0] as IRScope)[0];
    const posLabel = textNodesOf(dualAxes[0])[0].position as [number, number];
    const negLabel = textNodesOf(dualAxes[1])[0].position as [number, number];
    expect(posLabel[0]).toBeGreaterThan(dualPoint[0]);
    expect(negLabel[0]).toBeLessThan(dualPoint[0]);
  });

  // C11：1D 轴非法放置 fail-loud
  it('cartesian1D 拒绝 side、origin 与非法 edge 放置并明确报错', () => {
    const makeSpec = (placement: unknown): IRPlot =>
      PlotSchema.parse({
        namespace: 'plot',
        type: 'plot',
        data: { reference: 'd' },
        scales: [{ type: 'linear', name: 'xs', domain: [0, 10] }],
        coordinate: { type: 'cartesian1D', x: 'xs', direction: 30 },
        marks: [{ type: 'point', properties: { autoPadding: false }, encodings: { position: { x: { field: 'v' } } } }],
        guides: [{ type: 'axis', dimension: 'x', placement }],
      });

    expect(() => expandOf(makeSpec({ kind: 'side', side: 'bottom' }), { d: [{ v: 5 }] }, opts)).toThrow(
      /cartesian1D.*auto.*positive.*negative/i,
    );
    expect(() => expandOf(makeSpec({ kind: 'origin', origin: 0 }), { d: [{ v: 5 }] }, opts)).toThrow(
      /cartesian1D.*origin|auto.*positive.*negative/i,
    );
    expect(() => expandOf(makeSpec({ kind: 'edge', edge: 'left' }), { d: [{ v: 5 }] }, opts)).toThrow(
      /positive.*negative/i,
    );
  });

  // C12：斜角 1D 轴 line.extent 与 line.arrow
  it('斜角 cartesian1D 支持 line.arrow 及端点刻度避让', () => {
    const spec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      scales: [{ type: 'linear', name: 'xs', domain: [0, 10], domainPadding: 0 }],
      coordinate: { type: 'cartesian1D', x: 'xs', direction: 30 },
      marks: [{ type: 'point', properties: { autoPadding: false }, encodings: { position: { x: { field: 'v' } } } }],
      guides: [
        {
          type: 'axis',
          dimension: 'x',
          ticks: { values: [0, 5, 10] },
          line: { arrow: { positive: true } },
        },
      ],
    });
    const root = expandOf(spec, { d: [{ v: 0 }, { v: 5 }, { v: 10 }] }, { ...opts, provenance: true });
    const markPts = positionsOf(root.children[0] as IRScope);
    const axisPaths = pathsOf(axisLayersOf(root)[0]);
    const axisLine = axisPaths.find(path => path.arrow !== undefined);
    expect(axisLine).toBeDefined();
    expect(axisLine?.arrow?.end).toBeDefined();
    // 轴线端点精确落在 v=0 和 v=10 对应的斜线点上
    const steps = axisLine?.children ?? [];
    const fromStep = steps[0] as { to: [number, number] };
    const toStep = steps[1] as { to: [number, number] };
    expect(fromStep.to[0]).toBeCloseTo(markPts[0][0], 5);
    expect(fromStep.to[1]).toBeCloseTo(markPts[0][1], 5);
    expect(toStep.to[0]).toBeCloseTo(markPts[2][0], 5);
    expect(toStep.to[1]).toBeCloseTo(markPts[2][1], 5);
    // 靠近正端箭头的 v=10 刻度短线被隐藏，剩余 2 条刻度短线（每条 2 step = 4 steps）
    const tickPath = axisPaths.find(path => path.arrow === undefined);
    expect(tickPath?.children.length).toBe(4);
  });

  // C13：紧凑画布（含长刻度标签与轴标题）零越界收敛 + 空间不足 fail-loud
  it.each([
    { label: '紧凑水平 480×60', width: 480, height: 60, direction: 0 as const, title: 'Long Axis Title' },
    { label: '紧凑竖直 80×300（短标题）', width: 80, height: 300, direction: 'vertical' as const, title: 'Axis' },
    {
      label: '紧凑竖直 160×300（长标题）',
      width: 160,
      height: 300,
      direction: 'vertical' as const,
      title: 'Long Axis Title',
    },
    { label: '紧凑斜角 200×200 (45°)', width: 200, height: 200, direction: 45 as const, title: 'Long Axis Title' },
  ])('cartesian1D 轴在 $label 带长标签与标题时零越界收敛', ({ width, height, direction, title }) => {
    const spec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      scales: [{ type: 'linear', name: 'xs', domain: [1000, 9000] }],
      coordinate: { type: 'cartesian1D', x: 'xs', direction },
      marks: [{ type: 'point', properties: { autoPadding: false }, encodings: { position: { x: { field: 'v' } } } }],
      guides: [
        {
          type: 'axis',
          dimension: 'x',
          ticks: { values: [1000, 5000, 9000] },
          title,
        },
      ],
    });
    const root = expandOf(spec, { d: [{ v: 1000 }, { v: 9000 }] }, { layout: { width, height }, provenance: true });
    assertAllAxisTextWithinCanvas(root, width, height);
  });

  it('cartesian1D 可用空间被 margin / 留白或超宽轴文本耗尽时明确报错', () => {
    const spec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      scales: [{ type: 'linear', name: 'xs', domain: [0, 10] }],
      coordinate: { type: 'cartesian1D', x: 'xs' },
      marks: [{ type: 'point', properties: { autoPadding: false }, encodings: { position: { x: { field: 'v' } } } }],
      guides: [{ type: 'axis', dimension: 'x' }],
    });
    expect(() =>
      expandOf(spec, { d: [{ v: 1 }] }, { layout: { width: 100, height: 60, margin: { left: 60, right: 60 } } }),
    ).toThrow(/margin|plot area|exceed/i);

    const crampedVertical = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      scales: [{ type: 'linear', name: 'xs', domain: [1000, 9000] }],
      coordinate: { type: 'cartesian1D', x: 'xs', direction: 'vertical' },
      marks: [{ type: 'point', properties: { autoPadding: false }, encodings: { position: { x: { field: 'v' } } } }],
      guides: [{ type: 'axis', dimension: 'x', ticks: { values: [1000, 9000] }, title: 'Long Axis Title' }],
    });
    expect(() => expandOf(crampedVertical, { d: [{ v: 1000 }] }, { layout: { width: 80, height: 300 } })).toThrow(
      /margin|plot area|exceed/i,
    );
  });

  // B1 回归：窄水平画布配旋转竖排长刻度标签时，初始端标签预留必须按旋转后包围盒计算，不误报溢出
  it('窄水平画布上竖排旋转长刻度标签按旋转后包围盒预留且零越界收敛', () => {
    const spec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      scales: [{ type: 'band', name: 'xs' }],
      coordinate: { type: 'cartesian1D', x: 'xs', direction: 'horizontal' },
      marks: [{ type: 'point', properties: { autoPadding: false }, encodings: { position: { x: { field: 'cat' } } } }],
      guides: [{ type: 'axis', dimension: 'x', tickLabels: { orientation: 'vertical' } }],
    });
    const rows = [{ cat: 'VeryLongCategoryLabelA' }, { cat: 'VeryLongCategoryLabelB' }];
    const root = expandOf(spec, { d: rows }, { layout: { width: 100, height: 300 }, provenance: true });
    assertAllAxisTextWithinCanvas(root, 100, 300);
  });

  // C07 补充：roleRangeOverrides.x 与 guideRoleRangeOverrides.x 分别控制投影点范围与轴线跨度
  it('cartesian1D 消费 roleRangeOverrides.x 与 guideRoleRangeOverrides.x', () => {
    const definition = CARTESIAN_COORDINATES.find(item => item.type === 'cartesian1D')!;
    const scaleRegistry = resolvePlotScaleRegistry();
    const axisGuide = { type: 'axis' as const, dimension: 'x', ticks: { values: [0, 10] } };
    const resolution = definition.resolve({ type: 'cartesian1D', x: 'xs', direction: 0 } as never, {
      width: 480,
      height: 200,
      fontSize: 11,
      legendReserve: { top: 0, right: 0, bottom: 0, left: 0 },
      textMeasurer: measureLabel,
      rows: [{ v: 0 }, { v: 10 }],
      marks: [],
      axisGuides: [axisGuide],
      collectRoleValues: () => [0, 10],
      collectPositionValues: () => [0, 10],
      collectAxisTicks: () => undefined,
      resolveScaleForRole: () => ({ type: 'linear', name: 'xs', domain: [0, 10] }),
      resolvePositionScaleContinuity: () => 'continuous',
      assertBaselineScaleCompatible: () => {},
      buildPositionScale: (scaleDef, values, range) =>
        resolvePositionScale(scaleDef, values, range, { registry: scaleRegistry }),
      resolveGuideTicks,
      sampleVisibleGuideTicks,
      lowerGuide,
      lowerCustomAxis: () => ({ gridLayer: null, axisLayer: null }),
      roleRangeOverrides: { x: [40, 200] },
      guideRoleRangeOverrides: { x: [10, 300] },
    });

    const p0 = resolution.frame.projectRoles([0])!;
    const p10 = resolution.frame.projectRoles([10])!;
    // 投影点跨度等于 roleRangeOverrides.x（200 - 40 = 160）
    expect(p10[0] - p0[0]).toBeCloseTo(160, 5);
    const axisPath = pathsOf(resolution.axisLayers[0])[0];
    const startStep = axisPath.children[0] as { to: [number, number] };
    const endStep = axisPath.children[1] as { to: [number, number] };
    // 轴线跨度等于 guideRoleRangeOverrides.x（300 - 10 = 290）
    expect(endStep.to[0] - startStep.to[0]).toBeCloseTo(290, 5);
  });
});

describe('polar1D 圆周坐标系 (contract)', () => {
  // 布局：480×300、无角向轴 → 圆形区域在可用区域居中，圆心 [240,150]、outerRadius 150
  const CENTER: [number, number] = [240, 150];

  const ringSpec = (extra: Record<string, unknown> = {}): IRPlot =>
    PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      scales: [{ type: 'linear', name: 'a', domain: [0, 360] }],
      coordinate: { type: 'polar1D', angle: 'a', ...extra },
      marks: [{ type: 'point', properties: { autoPadding: false }, encodings: { position: { x: { field: 'deg' } } } }],
    });

  // Happy path：角向投影落半径 R=150 圆周（angle 0 → 圆心右、angle 90 → 圆心下）
  it('圆上的极坐标点', () => {
    const positions = positionsOf(firstLayer(ringSpec(), { d: [{ deg: 0 }, { deg: 90 }] }, opts));

    expect(positions[0][0]).toBeCloseTo(390, 4); // [240+150, 150]
    expect(positions[0][1]).toBeCloseTo(150, 4);
    expect(positions[1][0]).toBeCloseTo(240, 4); // [240, 150+150]
    expect(positions[1][1]).toBeCloseTo(300, 4);

    for (const p of positions) expect(dist(p, CENTER)).toBeCloseTo(150, 4);
  });

  // 边界：radius 占比 0.5 → 落半径一半（75）的圈
  it('polar1d 的半径比例将圆半径减半', () => {
    const [p] = positionsOf(firstLayer(ringSpec({ radius: 0.5 }), { d: [{ deg: 0 }] }, opts));

    expect(dist(p, CENTER)).toBeCloseTo(75, 4);
    expect(p[0]).toBeCloseTo(315, 4); // 240 + 75
  });

  // 边界：半环 startAngle/endAngle — 角向 range 缩到 [0,180]
  it('polar1d 半圆弧按比例调整角度范围', () => {
    // domain[0,360] range[0,180]：deg=360 → θ=180° → 圆心左侧
    const [p] = positionsOf(firstLayer(ringSpec({ startAngle: 0, endAngle: 180 }), { d: [{ deg: 360 }] }, opts));

    expect(p[0]).toBeLessThan(CENTER[0]);
    expect(p[1]).toBeCloseTo(CENTER[1], 3);
    expect(dist(p, CENTER)).toBeCloseTo(150, 4);
  });

  // 交互：polar1D 复用 angle（x 别名）+ 角向轴 guide 下沉
  it('下沉 polar1d 角度轴辅助元素', () => {
    const spec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      scales: [{ type: 'linear', name: 'a', domain: [0, 360] }],
      coordinate: { type: 'polar1D', angle: 'a' },
      marks: [{ type: 'point', properties: { autoPadding: false }, encodings: { position: { x: { field: 'deg' } } } }],
      guides: [{ type: 'axis', dimension: 'x' }],
    });
    const root = expandOf(spec, { d: [{ deg: 0 }, { deg: 120 }, { deg: 240 }] }, opts);

    expect(root.children.length).toBeGreaterThanOrEqual(2);
  });

  it('polar1D 显式开启角向网格时输出辐条网格层，关闭时不输出', () => {
    const enabled = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      scales: [{ type: 'linear', name: 'a', domain: [0, 360] }],
      coordinate: { type: 'polar1D', angle: 'a' },
      marks: [{ type: 'point', properties: { autoPadding: false }, encodings: { position: { x: { field: 'deg' } } } }],
      guides: [{ type: 'axis', dimension: 'x', grid: true }],
    });
    const disabled = PlotSchema.parse({
      ...enabled,
      guides: [{ type: 'axis', dimension: 'x', grid: false }],
    });

    expect(
      gridLayersOf(expandOf(enabled, { d: [{ deg: 0 }, { deg: 180 }] }, { ...opts, provenance: true })),
    ).toHaveLength(1);
    expect(
      gridLayersOf(expandOf(disabled, { d: [{ deg: 0 }, { deg: 180 }] }, { ...opts, provenance: true })),
    ).toHaveLength(0);
  });

  // 错误路径：sector 在 polar1D 无几何意义 → fail-loud
  it('polar1d 扇区失败声音很大', () => {
    const spec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      scales: [{ type: 'linear', name: 'a' }],
      coordinate: { type: 'polar1D', angle: 'a' },
      marks: [
        {
          type: 'interval',
          encodings: {
            bounds: {
              x: { from: { field: 'y0' }, to: { field: 'y1' } },
              y: { from: { edge: 'start' }, to: { edge: 'end' } },
            },
            color: 'label',
          },
        },
      ],
    });

    expect(() => expandOf(spec, { d: [{ label: 'A', v: 1, y0: 0, y1: 1 }] }, opts)).toThrow(
      /polar1D|not supported|interval/i,
    );
  });

  // 错误路径：非法维度（polar1D 合法集 {angle, x}）→ fail-loud
  it('polar1d 的坐标定义角色拒绝 radius 维度', () => {
    const spec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      scales: [{ type: 'linear', name: 'a', domain: [0, 360] }],
      coordinate: { type: 'polar1D', angle: 'a' },
      marks: [{ type: 'point', properties: { autoPadding: false }, encodings: { position: { x: { field: 'deg' } } } }],
      guides: [{ type: 'axis', dimension: 'radius' }],
    });

    expect(() => expandOf(spec, { d: [{ deg: 0 }] }, opts)).toThrow(/does not support axis dimension "radius"/);
  });

  it('cartesian1D 保留显式连续 range 并支持 mark domainPadding', () => {
    const explicitRangePlot: IRPlot = {
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      coordinate: { type: 'cartesian1D', x: 'x' },
      scales: [{ type: 'linear', name: 'x', domain: [0, 10], range: [20, 120] }],
      marks: [
        {
          type: 'point',
          encodings: { position: { x: { field: 'x' } } },
          properties: { autoPadding: false, size: 4 },
        },
      ],
    };
    const rangeScope = expandOf(
      explicitRangePlot,
      { d: [{ x: 0 }, { x: 10 }] },
      { layout: { width: 400, height: 100 } },
    );
    const rangeNodes = (rangeScope.children[0] as IRScope).children as Array<IRNode>;
    expect(
      (rangeNodes[1].position as [number, number])[0] - (rangeNodes[0].position as [number, number])[0],
    ).toBeCloseTo(100, 4);

    const paddedPlot: IRPlot = {
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      coordinate: { type: 'cartesian1D', x: 'x' },
      scales: [{ type: 'linear', name: 'x', domain: [0, 10], domainPadding: { kind: 'mark', marks: ['pts'] } }],
      marks: [
        {
          type: 'point',
          id: 'pts',
          encodings: { position: { x: { field: 'x' } } },
          properties: { size: 10 },
        },
      ],
    };
    const paddedScope = expandOf(paddedPlot, { d: [{ x: 0 }, { x: 10 }] }, { layout: { width: 200, height: 80 } });
    const paddedNodes = (paddedScope.children[0] as IRScope).children as Array<IRNode>;
    expect((paddedNodes[0].position as [number, number])[0]).toBeGreaterThanOrEqual(9.9);
    expect((paddedNodes[1].position as [number, number])[0]).toBeLessThanOrEqual(190.1);
  });

  it('polar1D 支持自定义连续策略、开弧 mark domainPadding 并跳过整圆周期留白', () => {
    const customLinearScale = defineScale({
      kind: 'custom-linear',
      paramsSchema: strictObject({}),
      isFieldCompatible: () => true,
      resolve: operation => {
        const rawDomain = (operation.domain as [number, number] | undefined) ?? [0, 10];
        const rawRange = (operation.range as [number, number] | undefined) ?? [0, 100];
        const build = (domain: [number, number], range: [number, number]) => ({
          domain,
          range,
          map: (value: unknown) => {
            const n = Number(value);
            if (!Number.isFinite(n)) return undefined;
            const t = domain[1] === domain[0] ? 0 : (n - domain[0]) / (domain[1] - domain[0]);
            return range[0] + t * (range[1] - range[0]);
          },
          invert: (out: number) => {
            const t = range[1] === range[0] ? 0 : (out - range[0]) / (range[1] - range[0]);
            return domain[0] + t * (domain[1] - domain[0]);
          },
          ticks: () => [domain[0], (domain[0] + domain[1]) / 2, domain[1]],
          rebuild: (changes: { domain?: ReadonlyArray<unknown>; range?: ReadonlyArray<unknown> }) =>
            build(
              (changes.domain as [number, number] | undefined) ?? domain,
              (changes.range as [number, number] | undefined) ?? range,
            ),
        });
        return build(rawDomain, rawRange);
      },
    });
    const customSpec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      scales: [{ type: 'custom-linear', name: 'ca', domain: [0, 10] }],
      coordinate: { type: 'polar1D', angle: 'ca' },
      marks: [{ type: 'point', properties: { autoPadding: false }, encodings: { position: { x: { field: 'x' } } } }],
    });
    const customScope = expandOf(
      customSpec,
      { d: [{ x: 0 }, { x: 5 }] },
      {
        layout: { width: 300, height: 300 },
        definitions: {
          scales: [customLinearScale],
          positionScalePolicies: { 'custom-linear': { continuity: 'continuous', allowsBaseline: true } },
        },
      },
    );
    expect((customScope.children[0] as IRScope).children).toHaveLength(2);

    const openArcPlot: IRPlot = {
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      coordinate: { type: 'polar1D', angle: 'a', startAngle: 0, endAngle: 180 },
      scales: [{ type: 'linear', name: 'a', domain: [0, 10], domainPadding: { kind: 'mark', marks: ['pts'] } }],
      marks: [{ type: 'point', id: 'pts', encodings: { position: { x: { field: 'a' } } }, properties: { size: 8 } }],
    };
    const openNodes = (
      expandOf(openArcPlot, { d: [{ a: 0 }, { a: 10 }] }, { layout: { width: 200, height: 200 } })
        .children[0] as IRScope
    ).children as Array<IRNode>;
    const unpaddedNodes = (
      expandOf(
        { ...openArcPlot, scales: [{ type: 'linear', name: 'a', domain: [0, 10], domainPadding: 0 }] },
        { d: [{ a: 0 }, { a: 10 }] },
        { layout: { width: 200, height: 200 } },
      ).children[0] as IRScope
    ).children as Array<IRNode>;
    expect(openNodes).toHaveLength(2);
    expect((openNodes[0].position as [number, number])[0]).not.toBeCloseTo(
      (unpaddedNodes[0].position as [number, number])[0],
      2,
    );

    const fullCircleScope = expandOf(
      { ...openArcPlot, coordinate: { type: 'polar1D', angle: 'a', startAngle: 0, endAngle: 360 } },
      { d: [{ a: 0 }, { a: 10 }] },
      { layout: { width: 200, height: 200 } },
    );
    expect((fullCircleScope.children[0] as IRScope).children).toHaveLength(2);
  });
});
