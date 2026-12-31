import type { IRChild, IRNode, IRPath, IRScope } from '@retikz/core';
import { defineScale } from '@retikz/data';
import type { AffineMatrix } from '@retikz/math';
import { applyAffine, boundsOf, cornersOfBounds, DEG_TO_RAD } from '@retikz/math';
import { describe, expect, it } from 'vitest';
import { strictObject } from 'zod';

import type { PlotLowerOptions } from '../../src/pipeline';
import { lowerPlotCandidate } from '../../src/pipeline/lower';
import { resolveCoordinateRegistry, resolvePlotScaleRegistry } from '../../src/providers';
import { resolveCoordinateAxisDescriptors, resolveCoordinateFrame } from '../../src/resolve';
import type { IRPlot } from '../../src/schemas';
import { PlotSchema } from '../../src/schemas';
import { measureLabel, measureNodeText } from '../helpers/text-measurement';

type Datasets = Record<string, Array<Record<string, unknown>>>;

const expandOf = (spec: IRPlot, datasets: Datasets, options?: PlotLowerOptions): IRScope =>
  lowerPlotCandidate(spec, datasets, { ...options, textMeasurer: measureLabel }).child as IRScope;

const firstLayer = (spec: IRPlot, datasets: Datasets, options?: PlotLowerOptions): IRScope =>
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
    const measured = measureNodeText(node, fontSize);
    expect(measured).toBeDefined();
    const { width: textWidth, height: textHeight } = measured!;
    // Core 节点 position 始终为居中文本块中心，textAlign 仅控制块内行对齐
    const localMinX = -textWidth / 2;
    const localMaxX = textWidth / 2;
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

const opts: PlotLowerOptions = { layout: { width: 480, height: 300 } };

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

  it('斜角居中内接：45° / 405° 等价且两端点恰触矩形边', () => {
    const rows = [{ v: 0 }, { v: 5 }, { v: 10 }];
    const pos45 = positionsOf(firstLayer(rugSpec({ direction: 45 }), { d: rows }, opts));
    const pos405 = positionsOf(firstLayer(rugSpec({ direction: 405 }), { d: rows }, opts));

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
          properties: { autoPadding: false, orientation: { role: 'x', align: 'tangent' } },
          encodings: { position: { x: { field: 'v' } } },
        },
      ],
    });
    const root = expandOf(spec, { d: [{ v: 0 }, { v: 10 }] }, opts);
    const pointNodes = (root.children[0] as IRScope).children as Array<IRNode>;
    expect(pointNodes).toHaveLength(2);
    expect(pointNodes[0].rotate).toBeCloseTo(30, 6);
    expect(pointNodes[1].rotate).toBeCloseTo(30, 6);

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
      const cross = (px - 240) * dy - (py - 150) * dx;
      expect(Math.abs(cross)).toBeLessThan(1e-4);
    }
  });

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

    checkSide(0, [0, 1]);
    checkSide('vertical', [1, 0]);
    checkSide(90, [-1, 0]);
    checkSide(45, [-Math.SQRT1_2, Math.SQRT1_2]);
  });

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

    expect(labelSingle[0]).toBeLessThan(pSingle[0]);
    expect(pShifted[0]).toBeCloseTo(pSingle[0], 6);
    expect(labelShifted[0]).toBeCloseTo(labelSingle[0] - 12, 6);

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
    const steps = axisLine?.children ?? [];
    const fromStep = steps[0] as { to: [number, number] };
    const toStep = steps[1] as { to: [number, number] };
    expect(fromStep.to[0]).toBeCloseTo(markPts[0][0], 5);
    expect(fromStep.to[1]).toBeCloseTo(markPts[0][1], 5);
    expect(toStep.to[0]).toBeCloseTo(markPts[2][0], 5);
    expect(toStep.to[1]).toBeCloseTo(markPts[2][1], 5);
    const tickPath = axisPaths.find(path => path.arrow === undefined);
    expect(tickPath?.children.length).toBe(4);
  });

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

  it('cartesian1D 消费 roleRangeOverrides.x 与 guides.projectAxis 的二态 roleRanges', () => {
    const axisGuide = { type: 'axis' as const, dimension: 'x', ticks: { values: [0, 10] } };
    const spec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      scales: [{ type: 'linear', name: 'xs', domain: [0, 10], domainPadding: 0 }],
      coordinate: { type: 'cartesian1D', x: 'xs', direction: 0 },
      marks: [{ type: 'point', properties: { autoPadding: false }, encodings: { position: { x: { field: 'x' } } } }],
      guides: [axisGuide],
    });
    const resolution = resolveCoordinateFrame(spec, {
      rows: [{ x: 0 }, { x: 10 }],
      model: [{ name: 'x', type: 'continuous' }],
      width: 480,
      height: 200,
      fontSize: 11,
      textMeasurer: measureLabel,
      roleRangeOverrides: { x: [40, 200] },
      registries: {
        coordinates: resolveCoordinateRegistry(),
        scales: resolvePlotScaleRegistry(),
      },
    });

    const p0 = resolution.frame.projectPoint(resolution.frame.mapRoles([0])!)!;
    const p10 = resolution.frame.projectPoint(resolution.frame.mapRoles([10])!)!;
    expect(p10[0] - p0[0]).toBeCloseTo(160, 5);

    const axisDescriptors = resolveCoordinateAxisDescriptors(
      { x: resolution.frame.roles.x.scale },
      [axisGuide],
      resolution.axisTicksByRole,
    );

    // 显式 roleRanges.x 覆盖轴线视觉跨度
    const explicitLayout = resolution.guides!.projectAxis!({
      axis: axisDescriptors[0],
      logicalRanges: resolution.logicalRanges,
      roleRanges: { x: [10, 300] },
    })!;
    const explicitCommands = explicitLayout.baseline;
    expect(explicitCommands?.[0]?.kind).toBe('move');
    expect(explicitCommands?.[1]?.kind).toBe('line');
    if (explicitCommands?.[0]?.kind === 'move' && explicitCommands[1]?.kind === 'line') {
      expect(explicitCommands[1].to[0] - explicitCommands[0].to[0]).toBeCloseTo(290, 5);
    }

    // 省略 roleRanges 与传入 {} 等价，均沿用布局范围而非 containment 收窄后的 [40, 200]
    const omittedLayout = resolution.guides!.projectAxis!({
      axis: axisDescriptors[0],
      logicalRanges: resolution.logicalRanges,
    })!;
    const emptyLayout = resolution.guides!.projectAxis!({
      axis: axisDescriptors[0],
      logicalRanges: resolution.logicalRanges,
      roleRanges: {},
    })!;
    expect(omittedLayout.baseline).toEqual(emptyLayout.baseline);
    const omittedCommands = omittedLayout.baseline;
    if (omittedCommands?.[0]?.kind === 'move' && omittedCommands[1]?.kind === 'line') {
      expect(omittedCommands[1].to[0] - omittedCommands[0].to[0]).toBeGreaterThan(160);
    }
  });

  it('cartesian1D 斜轴标题在限制边与非限制边发生溢出时均收敛至画布内', () => {
    const buildTiltedTitleSpec = (width: number, height: number, title: string): IRPlot =>
      PlotSchema.parse({
        namespace: 'plot',
        type: 'plot',
        width,
        height,
        data: { reference: 'd' },
        scales: [{ type: 'linear', name: 'xs', domain: [0, 10], domainPadding: 0 }],
        coordinate: { type: 'cartesian1D', x: 'xs', direction: 35 },
        marks: [{ type: 'point', properties: { autoPadding: false }, encodings: { position: { x: { field: 'x' } } } }],
        guides: [
          {
            type: 'axis',
            dimension: 'x',
            ticks: { values: [0, 5, 10] },
            title: { text: title, placement: 'at-end' },
          },
        ],
      });

    // 窄画布（x 为限制边，y 为非限制边）与扁画布（y 为限制边，x 为非限制边）均应收敛至画布边界内
    const narrowRoot = expandOf(
      buildTiltedTitleSpec(180, 320, 'Tilted Title X'),
      { d: [{ x: 0 }, { x: 10 }] },
      { layout: { width: 180, height: 320 }, provenance: true },
    );
    assertAllAxisTextWithinCanvas(narrowRoot, 180, 320);

    const flatRoot = expandOf(
      buildTiltedTitleSpec(360, 140, 'Tilted Title Y'),
      { d: [{ x: 0 }, { x: 10 }] },
      { layout: { width: 360, height: 140 }, provenance: true },
    );
    assertAllAxisTextWithinCanvas(flatRoot, 360, 140);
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

  it('cartesian1D 显式声明无网格能力（projectGridLine: null），在刻度解析前静默跳过高密网格间隔', () => {
    const spec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      scales: [{ type: 'linear', name: 'x', domain: [0, 10000], domainPadding: 0 }],
      coordinate: { type: 'cartesian1D', x: 'x' },
      marks: [{ type: 'point', properties: { autoPadding: false }, encodings: { position: { x: { field: 'x' } } } }],
      guides: [{ type: 'axis', dimension: 'x', grid: { ticks: { interval: { kind: 'continuous', step: 1 } } } }],
    });

    const root = expandOf(spec, { d: [{ x: 0 }, { x: 10000 }] }, { ...opts, provenance: true });
    expect(gridLayersOf(root)).toHaveLength(0);
  });
});

describe('polar1D 圆周坐标系 (contract)', () => {
  const CENTER: [number, number] = [240, 150];

  const ringSpec = (extra: Record<string, unknown> = {}): IRPlot =>
    PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      scales: [{ type: 'linear', name: 'a', domain: [0, 360] }],
      coordinate: { type: 'polar1D', x: 'a', ...extra },
      marks: [{ type: 'point', properties: { autoPadding: false }, encodings: { position: { x: { field: 'deg' } } } }],
    });

  it('圆上的极坐标点', () => {
    const positions = positionsOf(firstLayer(ringSpec(), { d: [{ deg: 0 }, { deg: 90 }] }, opts));

    expect(positions[0][0]).toBeCloseTo(390, 4);
    expect(positions[0][1]).toBeCloseTo(150, 4);
    expect(positions[1][0]).toBeCloseTo(240, 4);
    expect(positions[1][1]).toBeCloseTo(300, 4);

    for (const p of positions) expect(dist(p, CENTER)).toBeCloseTo(150, 4);
  });

  it('polar1d 的半径比例将圆半径减半', () => {
    const [p] = positionsOf(firstLayer(ringSpec({ radius: 0.5 }), { d: [{ deg: 0 }] }, opts));

    expect(dist(p, CENTER)).toBeCloseTo(75, 4);
    expect(p[0]).toBeCloseTo(315, 4);
  });

  it('polar1d 半圆弧按比例调整角度范围', () => {
    const [p] = positionsOf(firstLayer(ringSpec({ startAngle: 0, endAngle: 180 }), { d: [{ deg: 360 }] }, opts));

    expect(p[0]).toBeLessThan(CENTER[0]);
    expect(p[1]).toBeCloseTo(CENTER[1], 3);
    expect(dist(p, CENTER)).toBeCloseTo(150, 4);
  });

  it('下沉 polar1d 角度轴辅助元素并输出刻度标签', () => {
    const spec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      scales: [{ type: 'linear', name: 'a', domain: [0, 360] }],
      coordinate: { type: 'polar1D', x: 'a' },
      marks: [{ type: 'point', properties: { autoPadding: false }, encodings: { position: { x: { field: 'deg' } } } }],
      guides: [{ type: 'axis', dimension: 'x', ticks: { values: [0, 120, 240] } }],
    });
    const root = expandOf(spec, { d: [{ deg: 0 }, { deg: 120 }, { deg: 240 }] }, { ...opts, provenance: true });
    const axes = axisLayersOf(root);

    expect(axes).toHaveLength(1);
    expect(textNodesOf(axes[0]).map(node => node.text)).toEqual(['0', '120', '240']);
  });

  it('polar1D 显式开启角向网格时输出辐条网格层，关闭时不输出', () => {
    const enabled = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      scales: [{ type: 'linear', name: 'a', domain: [0, 360] }],
      coordinate: { type: 'polar1D', x: 'a' },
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

  it('polar1d 扇区失败声音很大', () => {
    const spec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      scales: [{ type: 'linear', name: 'a' }],
      coordinate: { type: 'polar1D', x: 'a' },
      marks: [
        {
          type: 'interval',
          encodings: {
            bounds: {
              x: { from: { field: 'y0' }, to: { field: 'y1' } },
              y: { from: { fraction: 'start' }, to: { fraction: 'end' } },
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

  it('polar1d 的坐标定义角色拒绝 radius 维度', () => {
    const spec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      scales: [{ type: 'linear', name: 'a', domain: [0, 360] }],
      coordinate: { type: 'polar1D', x: 'a' },
      marks: [{ type: 'point', properties: { autoPadding: false }, encodings: { position: { x: { field: 'deg' } } } }],
      guides: [{ type: 'axis', dimension: 'radius' }],
    });

    expect(() => expandOf(spec, { d: [{ deg: 0 }] }, opts)).toThrow(/does not support axis dimension "radius"/);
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
      coordinate: { type: 'polar1D', x: 'ca' },
      marks: [{ type: 'point', properties: { autoPadding: false }, encodings: { position: { x: { field: 'x' } } } }],
    });
    const customScope = expandOf(
      customSpec,
      { d: [{ x: 0 }, { x: 5 }] },
      {
        layout: { width: 300, height: 300 },
        definitions: {
          scales: [customLinearScale],
          positionScaleDescriptors: { 'custom-linear': { continuity: 'continuous', allowsBaseline: true } },
        },
      },
    );
    expect((customScope.children[0] as IRScope).children).toHaveLength(2);

    const openArcPlot: IRPlot = {
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      coordinate: { type: 'polar1D', x: 'a', startAngle: 0, endAngle: 180 },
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
      { ...openArcPlot, coordinate: { type: 'polar1D', x: 'a', startAngle: 0, endAngle: 360 } },
      { d: [{ a: 0 }, { a: 10 }] },
      { layout: { width: 200, height: 200 } },
    );
    expect((fullCircleScope.children[0] as IRScope).children).toHaveLength(2);
  });

  it('polar1D 支持显式 interpolation（轴基线、link 线段投影、局部覆写与离散中间点投影）', () => {
    const hasCurvedStep = (path: IRPath): boolean =>
      path.children.some(step => step.kind === 'arc' || step.kind === 'circlePath');
    const provOpts: PlotLowerOptions = { ...opts, provenance: true };
    const markPathsOf = (root: IRScope): Array<IRPath> =>
      root.children.flatMap(child => (isScope(child) && child.meta?.layer !== 'axis' ? pathsOf(child) : []));

    const discreteSpec = (
      interpolation?: 'polar' | 'chord',
      linkProjectionOptions?: { interpolation: 'polar' | 'chord' },
    ): IRPlot =>
      PlotSchema.parse({
        namespace: 'plot',
        type: 'plot',
        data: { reference: 'd' },
        scales: [{ type: 'point', name: 'day', domain: ['Mon', 'Tue', 'Wed', 'Thu'] }],
        coordinate: {
          type: 'polar1D',
          x: 'day',
          ...(interpolation === undefined ? {} : { interpolation }),
        },
        marks: [
          {
            type: 'link',
            encodings: { from: { x: { field: 'src' } }, to: { x: { field: 'dst' } } },
            ...(linkProjectionOptions === undefined
              ? {}
              : { properties: { projectionOptions: linkProjectionOptions } }),
          },
        ],
        guides: [{ type: 'axis', dimension: 'x' }],
      });
    const discreteRows = { d: [{ src: 'Mon', dst: 'Wed' }] };

    // 1. 离散比例尺省略 interpolation 默认走 chord：轴基线与 link 均为直弦折线
    const defaultDiscrete = expandOf(discreteSpec(), discreteRows, provOpts);
    expect(pathsOf(axisLayersOf(defaultDiscrete)[0]).some(hasCurvedStep)).toBe(false);
    expect(markPathsOf(defaultDiscrete).length).toBeGreaterThan(0);
    expect(markPathsOf(defaultDiscrete).some(hasCurvedStep)).toBe(false);

    // 2. 离散比例尺显式 interpolation: 'polar'：轴基线（整圆 circlePath）与 link（圆弧 arc）均切回曲线
    const explicitPolar = expandOf(discreteSpec('polar'), discreteRows, provOpts);
    expect(pathsOf(axisLayersOf(explicitPolar)[0]).some(hasCurvedStep)).toBe(true);
    expect(markPathsOf(explicitPolar).some(hasCurvedStep)).toBe(true);

    // 3. link 局部 projectionOptions.interpolation 仅覆写自身线段，不改变轴基线
    const overriddenLink = expandOf(discreteSpec('chord', { interpolation: 'polar' }), discreteRows, provOpts);
    expect(pathsOf(axisLayersOf(overriddenLink)[0]).some(hasCurvedStep)).toBe(false);
    expect(markPathsOf(overriddenLink).some(hasCurvedStep)).toBe(true);

    // 4. 连续比例尺显式 interpolation: 'chord'：轴基线与 link 走多边形弦折线
    const continuousChord = expandOf(
      PlotSchema.parse({
        namespace: 'plot',
        type: 'plot',
        data: { reference: 'd' },
        scales: [{ type: 'linear', name: 'deg', domain: [0, 360] }],
        coordinate: { type: 'polar1D', x: 'deg', interpolation: 'chord' },
        marks: [{ type: 'link', encodings: { from: { x: { field: 'a' } }, to: { x: { field: 'b' } } } }],
        guides: [{ type: 'axis', dimension: 'x' }],
      }),
      { d: [{ a: 0, b: 180 }] },
      provOpts,
    );
    expect(pathsOf(axisLayersOf(continuousChord)[0]).some(hasCurvedStep)).toBe(false);
    expect(markPathsOf(continuousChord).length).toBeGreaterThan(0);
    expect(markPathsOf(continuousChord).some(hasCurvedStep)).toBe(false);

    // 5. 离散角轴带 jitter 落在类别之间时：chord 落到弦边（到圆心距离 < 半径），polar 留在圆周（到圆心距离 == 半径）
    const makeJitterSpec = (interpolation: 'polar' | 'chord'): IRPlot =>
      PlotSchema.parse({
        namespace: 'plot',
        type: 'plot',
        data: { reference: 'd' },
        scales: [{ type: 'point', name: 'q', domain: ['A', 'B', 'C', 'D'] }],
        coordinate: { type: 'polar1D', x: 'q', radius: 1, interpolation },
        marks: [
          {
            type: 'point',
            properties: {
              autoPadding: false,
              placement: {
                adjustments: [{ kind: 'jitter', role: 'x', span: { kind: 'ratio', value: 0.8 }, seed: 42 }],
              },
            },
            encodings: { position: { x: { field: 'q' } } },
          },
        ],
      });
    const jitterData = {
      d: [{ q: 'A' }, { q: 'A' }, { q: 'B' }, { q: 'C' }, { q: 'D' }],
    };
    const squareOpts: PlotLowerOptions = { layout: { width: 200, height: 200 } };
    const center: [number, number] = [100, 100];
    const polarPts = positionsOf(firstLayer(makeJitterSpec('polar'), jitterData, squareOpts));
    const chordPts = positionsOf(firstLayer(makeJitterSpec('chord'), jitterData, squareOpts));
    expect(polarPts.every(p => Math.abs(dist(p, center) - 100) < 1e-3)).toBe(true);
    expect(chordPts.some(p => dist(p, center) < 99)).toBe(true);
  });

  it('T05/T10/T12: 斜角 30° 1D 轴支持 bounds: flush 切向内推、水平 1D 自动获得默认旋转，且首段消费 roleRanges.x', () => {
    // 1. 水平 1D 轴（|u.x| > |u.y|）省略 avoid 时默认走 [rotate, hide]
    const horizAutoSpec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      width: 160,
      height: 160,
      data: { reference: 'd' },
      scales: [{ type: 'band', name: 'xs' }],
      coordinate: { type: 'cartesian1D', x: 'xs', direction: 0 },
      marks: [{ type: 'point', properties: { autoPadding: false }, encodings: { position: { x: { field: 'cat' } } } }],
      guides: [{ type: 'axis', dimension: 'x' }],
    });
    const horizNodes = textNodesOf(
      axisLayersOf(
        expandOf(
          horizAutoSpec,
          { d: [{ cat: 'CategoryOne' }, { cat: 'CategoryTwo' }, { cat: 'CategoryThree' }, { cat: 'CategoryFour' }] },
          { layout: { width: 160, height: 160 }, provenance: true },
        ),
      )[0],
    );
    expect(horizNodes.some(node => (node.rotate ?? 0) !== 0)).toBe(true);

    // 2. 30° 斜轴：bounds: flush 相对 bounds: allow 将首端超界标签沿弦方向推入轴跨度内
    const makeSlant = (overflow: 'flush' | 'allow') =>
      PlotSchema.parse({
        namespace: 'plot',
        type: 'plot',
        width: 240,
        height: 200,
        data: { reference: 'd' },
        scales: [{ type: 'linear', name: 'xs', domain: [0, 10], domainPadding: 0 }],
        coordinate: { type: 'cartesian1D', x: 'xs', direction: 30 },
        marks: [{ type: 'point', properties: { autoPadding: false }, encodings: { position: { x: { field: 'v' } } } }],
        guides: [
          {
            type: 'axis',
            dimension: 'x',
            ticks: { values: [0, 10] },
            tickLabels: { layout: { avoid: false, bounds: { overflow } } },
          },
        ],
      });
    const flushRes = resolveCoordinateFrame(makeSlant('flush'), {
      rows: [{ v: 0 }, { v: 10 }],
      model: [{ name: 'v', type: 'continuous' }],
      width: 240,
      height: 200,
      fontSize: 12,
      plotAreaOverride: { x: 40, y: 40, width: 160, height: 120 },
      textMeasurer: () => ({ width: 50, height: 12 }),
      registries: { coordinates: resolveCoordinateRegistry(), scales: resolvePlotScaleRegistry() },
    });
    const allowRes = resolveCoordinateFrame(makeSlant('allow'), {
      rows: [{ v: 0 }, { v: 10 }],
      model: [{ name: 'v', type: 'continuous' }],
      width: 240,
      height: 200,
      fontSize: 12,
      plotAreaOverride: { x: 40, y: 40, width: 160, height: 120 },
      textMeasurer: () => ({ width: 50, height: 12 }),
      registries: { coordinates: resolveCoordinateRegistry(), scales: resolvePlotScaleRegistry() },
    });
    // 沿 30° 弦向量正方向，flush 将首标签（v=0）推向内部（x 更大），末标签（v=10）推回内部（x 更小）
    expect(flushRes.axisLayouts[0]!.tickLabels[0].position[0]).toBeGreaterThan(
      allowRes.axisLayouts[0]!.tickLabels[0].position[0],
    );
    expect(flushRes.axisLayouts[0]!.tickLabels[1].position[0]).toBeLessThan(
      allowRes.axisLayouts[0]!.tickLabels[1].position[0],
    );

    // 3. T12: 无 plotAreaOverride 时首段消费 guideRoleRanges.x 对齐 1D 轴跨度（不按全宽误判右溢）
    const cropped1D = resolveCoordinateFrame(makeSlant('allow'), {
      rows: [{ v: 0 }, { v: 10 }],
      model: [{ name: 'v', type: 'continuous' }],
      width: 240,
      height: 200,
      fontSize: 12,
      guideRoleRanges: { x: [20, 80] },
      textMeasurer: () => ({ width: 30, height: 12 }),
      registries: { coordinates: resolveCoordinateRegistry(), scales: resolvePlotScaleRegistry() },
    });
    expect(cropped1D.plotArea.width).toBeGreaterThan(0);
    expect(cropped1D.plotArea.height).toBeGreaterThan(0);
  });
});
