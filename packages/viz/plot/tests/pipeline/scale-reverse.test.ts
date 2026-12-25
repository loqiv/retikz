import type { IRChild, IRNode, IRPath, IRScope } from '@retikz/core';
import { describe, expect, it } from 'vitest';

import { lowerPlotWithDataArtifact } from '../../src/pipeline/expand/lower';
import { PlotLayerZIndex } from '../../src/pipeline/layer';
import type { PolarCoordinateFrame } from '../../src/providers/coordinate/features/polar/types';
import { buildDataScaleOperation } from '../../src/resolve/scale';
import type { IRPlot, IRPlotScaleOperation } from '../../src/schemas';
import { PlotScaleOperationSchema, PlotSchema } from '../../src/schemas';
import { measureLabel } from '../helpers/text-measurement';

const lowerOf = (spec: unknown, datasets: Record<string, Array<Record<string, unknown>>>) => {
  const parsed: IRPlot = PlotSchema.parse(spec);
  return lowerPlotWithDataArtifact(parsed, datasets, { textMeasurer: measureLabel });
};

const collectNodes = (child: IRChild): Array<IRNode> => {
  if ('namespace' in child) return [];
  if (child.type === 'node') return [child];
  if (child.type === 'scope') return child.children.flatMap(collectNodes);
  return [];
};

const collectPaths = (child: IRChild): Array<IRPath> => {
  if ('namespace' in child) return [];
  if (child.type === 'path' && child.children !== undefined) return [child as IRPath];
  if (child.type === 'scope') return child.children.flatMap(collectPaths);
  return [];
};

const findScope = (child: IRChild, predicate: (scope: IRScope) => boolean): IRScope | undefined => {
  if ('namespace' in child || child.type !== 'scope') return undefined;
  if (predicate(child)) return child;
  for (const nested of child.children) {
    const found = findScope(nested, predicate);
    if (found !== undefined) return found;
  }
  return undefined;
};

describe('Plot 比例尺方向反转行为契约', () => {
  it('P-01: 全部 15 种内置比例尺与 CustomScaleSchema 均接受布尔 reverse 并透传到 buildDataScaleOperation', () => {
    const operations: Array<IRPlotScaleOperation> = [
      { type: 'linear', name: 's1', reverse: true },
      { type: 'log', name: 's2', reverse: true },
      { type: 'pow', name: 's3', reverse: true },
      { type: 'sqrt', name: 's4', reverse: true },
      { type: 'symlog', name: 's5', reverse: true },
      { type: 'radial', name: 's6', reverse: true },
      { type: 'time', name: 's7', reverse: true },
      { type: 'band', name: 's8', reverse: true },
      { type: 'point', name: 's9', reverse: true },
      { type: 'ordinal', name: 's10', reverse: true },
      { type: 'sequential', name: 's11', reverse: true },
      { type: 'diverging', name: 's12', reverse: true },
      { type: 'quantize', name: 's13', reverse: true },
      { type: 'quantile', name: 's14', reverse: true },
      { type: 'threshold', name: 's15', breakpoints: [10], reverse: true },
      { type: 'custom-scale', name: 's16', reverse: true },
    ];

    for (const op of operations) {
      const parsed = PlotScaleOperationSchema.parse(op);
      expect(parsed.reverse).toBe(true);
      expect(buildDataScaleOperation(parsed).reverse).toBe(true);
    }
  });

  it('P-02 & P-03: Cartesian2D Y 轴降序（深度图）与 X 轴降序（对称条形图）在布局收敛后保持反转', () => {
    const rows = [
      { x: 0, y: 0 },
      { x: 100, y: 100 },
    ];
    const reversedY = lowerOf(
      {
        namespace: 'plot',
        type: 'plot',
        data: { reference: 'd' },
        scales: [
          { type: 'linear', name: 'xs', domain: [0, 100], domainPadding: 0 },
          { type: 'linear', name: 'ys', domain: [0, 100], domainPadding: 0, reverse: true },
        ],
        coordinate: { type: 'cartesian2D', x: 'xs', y: 'ys' },
        marks: [{ type: 'point', encodings: { position: { x: { field: 'x' }, y: { field: 'y' } } } }],
        guides: [
          { type: 'axis', dimension: 'x' },
          { type: 'axis', dimension: 'y' },
        ],
      },
      { d: rows },
    );
    const frameY = reversedY.dataArtifact.frameByCoordinateScopeId.get('default')!;
    const yScale = frameY.roleScales!.y!;
    const [yStart, yEnd] = yScale.range();
    expect(yStart).toBeLessThan(yEnd);
    expect(yScale.coordinate(0)).toBeCloseTo(yStart);
    expect(yScale.coordinate(100)).toBeCloseTo(yEnd);

    const reversedX = lowerOf(
      {
        namespace: 'plot',
        type: 'plot',
        data: { reference: 'd' },
        scales: [
          { type: 'linear', name: 'xs', domain: [0, 100], domainPadding: 0, reverse: true },
          { type: 'linear', name: 'ys', domain: [0, 100], domainPadding: 0 },
        ],
        coordinate: { type: 'cartesian2D', x: 'xs', y: 'ys' },
        marks: [{ type: 'point', encodings: { position: { x: { field: 'x' }, y: { field: 'y' } } } }],
        guides: [{ type: 'axis', dimension: 'x' }],
      },
      { d: rows },
    );
    const xScale = reversedX.dataArtifact.frameByCoordinateScopeId.get('default')!.roleScales!.x!;
    const [xStart, xEnd] = xScale.range();
    expect(xStart).toBeGreaterThan(xEnd);
    expect(xScale.coordinate(0)).toBeCloseTo(xStart);
    expect(xScale.coordinate(100)).toBeCloseTo(xEnd);
  });

  it('P-04: Cartesian2D 显式连续 range + reverse 不被坐标系覆盖且遵循异或语义', () => {
    const rows = [
      { x: 0, y: 0 },
      { x: 10, y: 10 },
    ];
    const singleFlip = lowerOf(
      {
        namespace: 'plot',
        type: 'plot',
        data: { reference: 'd' },
        scales: [
          { type: 'linear', name: 'xs', domain: [0, 10], range: [20, 300], reverse: true, domainPadding: 0 },
          { type: 'linear', name: 'ys', domain: [0, 10], domainPadding: 0 },
        ],
        coordinate: { type: 'cartesian2D', x: 'xs', y: 'ys' },
        marks: [{ type: 'point', encodings: { position: { x: { field: 'x' }, y: { field: 'y' } } } }],
      },
      { d: rows },
    );
    expect(singleFlip.dataArtifact.frameByCoordinateScopeId.get('default')!.roleScales!.x!.range()).toEqual([300, 20]);

    const doubleFlip = lowerOf(
      {
        namespace: 'plot',
        type: 'plot',
        data: { reference: 'd' },
        scales: [
          { type: 'linear', name: 'xs', domain: [0, 10], range: [300, 20], reverse: true, domainPadding: 0 },
          { type: 'linear', name: 'ys', domain: [0, 10], domainPadding: 0 },
        ],
        coordinate: { type: 'cartesian2D', x: 'xs', y: 'ys' },
        marks: [{ type: 'point', encodings: { position: { x: { field: 'x' }, y: { field: 'y' } } } }],
      },
      { d: rows },
    );
    expect(doubleFlip.dataArtifact.frameByCoordinateScopeId.get('default')!.roleScales!.x!.range()).toEqual([20, 300]);
  });

  it('P-05: Cartesian1D 任意方向 + reverse 保持倒序 range 且端标签不越界', () => {
    for (const direction of ['horizontal', 'vertical', -30] as const) {
      const result = lowerOf(
        {
          namespace: 'plot',
          type: 'plot',
          data: { reference: 'd' },
          scales: [{ type: 'linear', name: 'xs', domain: [0, 100], reverse: true, domainPadding: 0 }],
          coordinate: { type: 'cartesian1D', x: 'xs', direction },
          marks: [{ type: 'point', encodings: { position: { x: { field: 'v' } } } }],
          guides: [{ type: 'axis', dimension: 'x', ticks: { values: [0, 100] } }],
        },
        { d: [{ v: 0 }, { v: 100 }] },
      );
      const scale = result.dataArtifact.frameByCoordinateScopeId.get('default')!.roleScales!.x!;
      const [start, end] = scale.range();
      expect(start).toBeGreaterThan(end);
      expect(end).toBeCloseTo(0);
    }

    // 非对称端标签：长标签位于 0（反转后落于右端），验证预留后全部刻度标签留在画布 [0, 320] 内不越界
    const asym = lowerPlotWithDataArtifact(
      PlotSchema.parse({
        namespace: 'plot',
        type: 'plot',
        data: { reference: 'd' },
        scales: [{ type: 'band', name: 'xs', domain: ['VeryLongStartCategoryLabel', 'Z'], reverse: true }],
        coordinate: { type: 'cartesian1D', x: 'xs', direction: 'horizontal' },
        marks: [{ type: 'point', encodings: { position: { x: { field: 'c' } } } }],
        guides: [{ type: 'axis', dimension: 'x' }],
      }),
      { d: [{ c: 'VeryLongStartCategoryLabel' }, { c: 'Z' }] },
      { layout: { width: 320, height: 120 }, textMeasurer: measureLabel },
    );
    const asymLabels = collectNodes(asym.child).filter(n => typeof n.text === 'string');
    const longLabel = asymLabels.find(n => n.text === 'VeryLongStartCategoryLabel')!;
    const shortLabel = asymLabels.find(n => n.text === 'Z')!;
    expect((longLabel.position as [number, number])[0]).toBeGreaterThan((shortLabel.position as [number, number])[0]);
    for (const label of asymLabels) {
      const halfWidth = measureLabel({ text: label.text as string, font: { size: 10 } }).width / 2;
      const x = (label.position as [number, number])[0];
      expect(x - halfWidth).toBeGreaterThanOrEqual(-1e-3);
      expect(x + halfWidth).toBeLessThanOrEqual(320 + 1e-3);
    }
  });

  it('P-06: Polar2D & Polar1D 角向反转与径向降序保持物理内外半径非负', () => {
    const polar2D = lowerOf(
      {
        namespace: 'plot',
        type: 'plot',
        data: { reference: 'd' },
        scales: [
          { type: 'linear', name: 'ang', domain: [0, 100], reverse: true, domainPadding: 0 },
          { type: 'linear', name: 'rad', domain: [0, 100], reverse: true, domainPadding: 0 },
        ],
        coordinate: { type: 'polar2D', x: 'ang', y: 'rad', innerRadius: 0.2, startAngle: 0, endAngle: 360 },
        marks: [{ type: 'point', encodings: { position: { x: { field: 'a' }, y: { field: 'r' } } } }],
      },
      {
        d: [
          { a: 0, r: 0 },
          { a: 100, r: 100 },
        ],
      },
    );
    const frame = polar2D.dataArtifact.frameByCoordinateScopeId.get('default') as PolarCoordinateFrame;
    expect(frame.innerRadius).toBeLessThan(frame.outerRadius);
    expect(frame.primary.coordinate(0)).toBeGreaterThan(frame.primary.coordinate(100));
    expect(frame.secondary.coordinate(0)).toBeCloseTo(frame.outerRadius);
    expect(frame.secondary.coordinate(100)).toBeCloseTo(frame.innerRadius);

    const polar1D = lowerOf(
      {
        namespace: 'plot',
        type: 'plot',
        data: { reference: 'd' },
        scales: [{ type: 'linear', name: 'ang', domain: [0, 100], reverse: true, domainPadding: 0 }],
        coordinate: { type: 'polar1D', x: 'ang', startAngle: 0, endAngle: 180 },
        marks: [{ type: 'point', encodings: { position: { x: { field: 'a' } } } }],
      },
      { d: [{ a: 0 }, { a: 100 }] },
    );
    const p1Scale = polar1D.dataArtifact.frameByCoordinateScopeId.get('default')!.roleScales!.x!;
    expect(p1Scale.range()).toEqual([180, 0]);
  });

  it('P-07: band / point 反转保持非负 bandwidth/step，兼容 jitter 与 bandPosition 网格', () => {
    const result = lowerOf(
      {
        namespace: 'plot',
        type: 'plot',
        data: { reference: 'd' },
        scales: [
          { type: 'band', name: 'cats', domain: ['A', 'B', 'C'], reverse: true },
          { type: 'linear', name: 'vals', domain: [0, 100], domainPadding: 0 },
        ],
        coordinate: { type: 'cartesian2D', x: 'cats', y: 'vals' },
        marks: [
          {
            type: 'point',
            encodings: { position: { x: { field: 'c' }, y: { field: 'v' } } },
            properties: { placement: { adjustments: [{ kind: 'jitter', seed: 7 }] } },
          },
        ],
        guides: [{ type: 'axis', dimension: 'x', grid: { bandPosition: 0 } }],
      },
      {
        d: [
          { c: 'A', v: 20 },
          { c: 'B', v: 50 },
          { c: 'C', v: 80 },
        ],
      },
    );
    const bandScale = result.dataArtifact.frameByCoordinateScopeId.get('default')!.roleScales!.x!;
    expect(bandScale.bandwidth).toBeGreaterThan(0);
    expect(bandScale.step).toBeGreaterThan(0);
    expect(bandScale.coordinate('A')).toBeGreaterThan(bandScale.coordinate('B'));
    expect(bandScale.coordinate('B')).toBeGreaterThan(bandScale.coordinate('C'));
    expect(collectNodes(result.child).length).toBeGreaterThanOrEqual(3);
    const gridScope = findScope(result.child, s => s.zIndex === PlotLayerZIndex.Grid)!;
    const gridXs = collectPaths(gridScope)
      .flatMap(path => path.children)
      .filter((step): step is { type: 'step'; kind: 'move'; to: [number, number] } => step.kind === 'move')
      .map(step => step.to[0]);
    expect(gridXs[0]).toBeCloseTo(bandScale.coordinate('A') - bandScale.bandwidth / 2);

    // point 比例尺 + Cartesian2D Y 分类 band + Polar2D 分类 band 均支持反转且保持正 step
    const pointAndYBand = lowerOf(
      {
        namespace: 'plot',
        type: 'plot',
        data: { reference: 'd' },
        scales: [
          { type: 'point', name: 'px', domain: ['P1', 'P2', 'P3'], reverse: true },
          { type: 'band', name: 'by', domain: ['R1', 'R2'], reverse: true },
        ],
        coordinate: { type: 'cartesian2D', x: 'px', y: 'by' },
        marks: [{ type: 'point', encodings: { position: { x: { field: 'x' }, y: { field: 'y' } } } }],
      },
      {
        d: [
          { x: 'P1', y: 'R1' },
          { x: 'P3', y: 'R2' },
        ],
      },
    );
    const pyFrame = pointAndYBand.dataArtifact.frameByCoordinateScopeId.get('default')!;
    expect(pyFrame.roleScales!.x!.step).toBeGreaterThan(0);
    expect(pyFrame.roleScales!.x!.coordinate('P1')).toBeGreaterThan(pyFrame.roleScales!.x!.coordinate('P3'));
    expect(pyFrame.roleScales!.y!.bandwidth).toBeGreaterThan(0);
    expect(pyFrame.roleScales!.y!.step).toBeGreaterThan(0);
    // Cartesian2D y 反转：R1 在上方（较小 y），R2 在下方（较大 y）
    expect(pyFrame.roleScales!.y!.coordinate('R1')).toBeLessThan(pyFrame.roleScales!.y!.coordinate('R2'));

    const polarBand = lowerOf(
      {
        namespace: 'plot',
        type: 'plot',
        data: { reference: 'd' },
        scales: [
          { type: 'band', name: 'pa', domain: ['A', 'B', 'C'], reverse: true },
          { type: 'linear', name: 'pr', domain: [0, 10], domainPadding: 0 },
        ],
        coordinate: { type: 'polar2D', x: 'pa', y: 'pr', startAngle: 0, endAngle: 360 },
        marks: [{ type: 'point', encodings: { position: { x: { field: 'c' }, y: { field: 'v' } } } }],
      },
      {
        d: [
          { c: 'A', v: 5 },
          { c: 'C', v: 5 },
        ],
      },
    );
    const paScale = polarBand.dataArtifact.frameByCoordinateScopeId.get('default')!.roleScales!.x!;
    expect(paScale.step).toBeGreaterThan(0);
    expect(paScale.coordinate('A')).toBeGreaterThan(paScale.coordinate('C'));
  });

  it('P-08: IntervalMark 基准方向（Y 倒挂 / X 向左 / 极坐标向心 sector & chord / 极坐标角向反转饼图）', () => {
    // 1. Y 轴反转：柱体从顶部 y=0 向下生长
    const hanging = lowerOf(
      {
        namespace: 'plot',
        type: 'plot',
        data: { reference: 'd' },
        scales: [
          { type: 'band', name: 'x', domain: ['A'] },
          { type: 'linear', name: 'y', domain: [0, 100], reverse: true, domainPadding: 0 },
        ],
        coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
        marks: [{ type: 'interval', id: 'bars', encodings: { position: { x: { field: 'c' }, y: { field: 'v' } } } }],
      },
      { d: [{ c: 'A', v: 40 }] },
    );
    const hangingFrame = hanging.dataArtifact.frameByCoordinateScopeId.get('default')!;
    const y0 = hangingFrame.roleScales!.y!.coordinate(0);
    const y40 = hangingFrame.roleScales!.y!.coordinate(40);
    const barNode = collectNodes(hanging.child).find(n => n.layout?.minimumSize !== undefined)!;
    expect((barNode.position as [number, number])[1]).toBeCloseTo((y0 + y40) / 2);
    const barSize = barNode.layout?.minimumSize as { height: number } | undefined;
    expect(barSize?.height).toBeCloseTo(y40 - y0);

    // 2. X 轴反转（对称水平条形图）：柱体从右侧 x=0 向左生长
    const leftBar = lowerOf(
      {
        namespace: 'plot',
        type: 'plot',
        data: { reference: 'd' },
        scales: [
          { type: 'linear', name: 'x', domain: [0, 100], reverse: true, domainPadding: 0 },
          { type: 'band', name: 'y', domain: ['A'] },
        ],
        coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
        marks: [
          {
            type: 'interval',
            id: 'hbars',
            encodings: { position: { x: { field: 'v' }, y: { field: 'c' } } },
          },
        ],
      },
      { d: [{ c: 'A', v: 40 }] },
    );
    const hFrame = leftBar.dataArtifact.frameByCoordinateScopeId.get('default')!;
    const x0 = hFrame.roleScales!.x!.coordinate(0);
    const x40 = hFrame.roleScales!.x!.coordinate(40);
    const hNode = collectNodes(leftBar.child).find(n => n.layout?.minimumSize !== undefined)!;
    expect(x0).toBeGreaterThan(x40);
    expect((hNode.position as [number, number])[0]).toBeCloseTo((x0 + x40) / 2);
    const hSize = hNode.layout?.minimumSize as { width: number } | undefined;
    expect(hSize?.width).toBeCloseTo(x0 - x40);

    // 3. Polar2D 径向反转：polar sector 与 chord contour 均归一化径向区间
    const polarRadialSector = lowerOf(
      {
        namespace: 'plot',
        type: 'plot',
        data: { reference: 'd' },
        scales: [
          { type: 'band', name: 'a', domain: ['A', 'B', 'C'] },
          { type: 'linear', name: 'r', domain: [0, 100], reverse: true, domainPadding: 0 },
        ],
        coordinate: { type: 'polar2D', x: 'a', y: 'r', interpolation: 'polar' },
        marks: [{ type: 'interval', id: 'rose', encodings: { position: { x: { field: 'c' }, y: { field: 'v' } } } }],
      },
      {
        d: [
          { c: 'A', v: 50 },
          { c: 'B', v: 100 },
          { c: 'C', v: 25 },
        ],
      },
    );
    const roseFrame = polarRadialSector.dataArtifact.frameByCoordinateScopeId.get('default') as PolarCoordinateFrame;
    const roseNodes = collectNodes(polarRadialSector.child).filter(
      n => typeof n.shape === 'object' && n.shape.type === 'sector',
    );
    expect(roseNodes.length).toBe(3);
    for (const node of roseNodes) {
      const shape = node.shape as { type: string; params: { innerRadius: number; outerRadius: number } };
      expect(shape.type).toBe('sector');
      expect(shape.params.innerRadius).toBeLessThan(shape.params.outerRadius);
      expect(shape.params.outerRadius).toBeCloseTo(roseFrame.outerRadius);
    }

    const polarRadialChord = lowerOf(
      {
        namespace: 'plot',
        type: 'plot',
        data: { reference: 'd' },
        scales: [
          { type: 'band', name: 'a', domain: ['A', 'B', 'C'] },
          { type: 'linear', name: 'r', domain: [0, 100], reverse: true, domainPadding: 0 },
        ],
        coordinate: { type: 'polar2D', x: 'a', y: 'r', interpolation: 'chord' },
        marks: [{ type: 'interval', id: 'chord', encodings: { position: { x: { field: 'c' }, y: { field: 'v' } } } }],
      },
      {
        d: [
          { c: 'A', v: 100 },
          { c: 'B', v: 50 },
          { c: 'C', v: 50 },
        ],
      },
    );
    const chordNodes = collectNodes(polarRadialChord.child).filter(
      n => typeof n.shape === 'object' && n.shape.type === 'contour',
    );
    expect(chordNodes.length).toBe(3);
    const fullToCenter = chordNodes[0].shape as { type: string; params: { points: Array<[number, number]> } };
    expect(fullToCenter.type).toBe('contour');
    // r=100 到达圆心 (0) 时 collapsedInnerBoundary 生效：仅含 1 个圆心顶点，不会出现重复圆心点
    const centerPoints = fullToCenter.params.points.filter(
      pt => Math.hypot(pt[0] - roseFrame.center[0], pt[1] - roseFrame.center[1]) < 1e-3,
    );
    expect(centerPoints.length).toBe(1);

    // 4. Polar2D 角向反转累积饼图：sector startAngle < endAngle 且跨度为真实 90°（非 270° 补角）
    const reversedPie = lowerOf(
      {
        namespace: 'plot',
        type: 'plot',
        data: { reference: 'd' },
        transform: [{ operation: { kind: 'stack', params: { y: 'w', startField: 'x0', endField: 'x1' } } }],
        scales: [
          { type: 'linear', name: 'a', reverse: true, domainPadding: 0 },
          { type: 'linear', name: 'r', domain: [0, 1], domainPadding: 0 },
        ],
        coordinate: { type: 'polar2D', x: 'a', y: 'r', startAngle: 0, endAngle: 360, interpolation: 'polar' },
        marks: [
          {
            type: 'interval',
            id: 'pie',
            encodings: {
              bounds: {
                x: { from: { field: 'x0' }, to: { field: 'x1' } },
                y: { from: { edge: 'start' }, to: { edge: 'end' } },
              },
            },
          },
        ],
      },
      { d: [{ w: 1 }, { w: 3 }] },
    );
    const pieNodes = collectNodes(reversedPie.child).filter(
      n => typeof n.shape === 'object' && n.shape.type === 'sector',
    );
    expect(pieNodes.length).toBe(2);
    const slice1 = pieNodes[0].shape as { type: string; params: { startAngle: number; endAngle: number } };
    const slice2 = pieNodes[1].shape as { type: string; params: { startAngle: number; endAngle: number } };
    expect(slice1.params.startAngle).toBeLessThan(slice1.params.endAngle);
    expect(slice1.params.endAngle - slice1.params.startAngle).toBeCloseTo(90);
    expect(slice2.params.startAngle).toBeLessThan(slice2.params.endAngle);
    expect(slice2.params.endAngle - slice2.params.startAngle).toBeCloseTo(270);
  });

  it('P-09: PathMark 基线闭合与 Polar2D 闭合路径跟随反转方向', () => {
    const area = lowerOf(
      {
        namespace: 'plot',
        type: 'plot',
        data: { reference: 'd' },
        scales: [
          { type: 'linear', name: 'x', domain: [0, 2], domainPadding: 0 },
          { type: 'linear', name: 'y', domain: [0, 100], reverse: true, domainPadding: 0 },
        ],
        coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
        marks: [
          {
            type: 'path',
            id: 'area',
            encodings: { order: 'x', position: { x: { field: 'x' }, y: { field: 'y' } } },
            properties: { closure: { kind: 'baseline' } },
          },
        ],
      },
      {
        d: [
          { x: 0, y: 20 },
          { x: 2, y: 80 },
        ],
      },
    );
    const yZero = area.dataArtifact.frameByCoordinateScopeId.get('default')!.roleScales!.y!.coordinate(0);
    const areaPath = collectPaths(area.child)[0];
    const points = areaPath.children
      .filter((step): step is { type: 'step'; kind: 'move' | 'line'; to: [number, number] } => 'to' in step)
      .map(step => step.to);
    expect(points.some(pt => Math.abs(pt[1] - yZero) < 1e-6)).toBe(true);

    // Polar2D 闭合路径 + 角向反转：末段从 90° 递减到 0°（经过 45°），而不是反向绕行 270°（经过 225°）
    const polarClosed = lowerOf(
      {
        namespace: 'plot',
        type: 'plot',
        data: { reference: 'd' },
        scales: [
          { type: 'linear', name: 'a', domain: [0, 360], reverse: true, domainPadding: 0 },
          { type: 'linear', name: 'r', domain: [0, 100], domainPadding: 0 },
        ],
        coordinate: { type: 'polar2D', x: 'a', y: 'r', startAngle: 0, endAngle: 360, interpolation: 'polar' },
        marks: [
          {
            type: 'path',
            id: 'loop',
            encodings: { order: 'a', position: { x: { field: 'a' }, y: { field: 'r' } } },
            properties: { closure: { kind: 'cycle' } },
          },
        ],
      },
      {
        d: [
          { a: 0, r: 80 },
          { a: 90, r: 80 },
          { a: 180, r: 80 },
          { a: 270, r: 80 },
        ],
      },
    );
    const pFrame = polarClosed.dataArtifact.frameByCoordinateScopeId.get('default') as PolarCoordinateFrame;
    const loopPath = collectPaths(polarClosed.child)[0];
    const arcSteps = loopPath.children.filter(
      (step): step is Extract<(typeof loopPath.children)[number], { kind: 'arc' }> => step.kind === 'arc',
    );
    expect(arcSteps).toHaveLength(4);
    // 末段闭合圆弧从 90° 递减到 0°（经过 45°，落在第一象限 x>cx, y>cy），而不是反向绕行 270°（经过 225°）
    const closingArc = arcSteps[arcSteps.length - 1];
    expect(closingArc.startAngle).toBeCloseTo(90, 6);
    expect(closingArc.endAngle).toBeCloseTo(0, 6);
    const midAngleRad = (((closingArc.startAngle + closingArc.endAngle) / 2) * Math.PI) / 180;
    const radius = typeof closingArc.radius === 'number' ? closingArc.radius : closingArc.radius.x;
    const midX = pFrame.center[0] + radius * Math.cos(midAngleRad);
    const midY = pFrame.center[1] + radius * Math.sin(midAngleRad);
    expect(midX).toBeGreaterThan(pFrame.center[0] + 1);
    expect(midY).toBeGreaterThan(pFrame.center[1] + 1);
  });

  it('P-10: domainPadding（range/radial/band/mark）与 PointMark 方向性 autoPadding（含 Polar2D finishLayout）', () => {
    // 1. 反转 radial + range 单位 domainPadding 精确像素留白
    const radialPad = lowerOf(
      {
        namespace: 'plot',
        type: 'plot',
        data: { reference: 'd' },
        scales: [
          { type: 'linear', name: 'x', domain: [0, 10], domainPadding: 0 },
          {
            type: 'radial',
            name: 'y',
            domain: [50, 100],
            range: [0, 100],
            reverse: true,
            domainPadding: { kind: 'range', lower: 10, upper: 10 },
          },
        ],
        coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
        marks: [{ type: 'point', encodings: { position: { x: { field: 'x' }, y: { field: 'y' } } } }],
      },
      {
        d: [
          { x: 0, y: 50 },
          { x: 10, y: 100 },
        ],
      },
    );
    const radialScale = radialPad.dataArtifact.frameByCoordinateScopeId.get('default')!.roleScales!.y!;
    expect(radialScale.range()).toEqual([100, 0]);
    expect(radialScale.coordinate(50)).toBeCloseTo(90, 4);
    expect(radialScale.coordinate(100)).toBeCloseTo(10, 4);

    // 2. 反转 Y 轴 + PointMark 方向性 clearance: { top: 20, bottom: 2 } -> top 落在低端 (y=0), bottom 落在高端 (y=100)
    const dirAutoPad = lowerOf(
      {
        namespace: 'plot',
        type: 'plot',
        data: { reference: 'd' },
        scales: [
          { type: 'linear', name: 'x', domain: [0, 10], domainPadding: 0 },
          { type: 'linear', name: 'y', domain: [0, 100], reverse: true },
        ],
        coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
        marks: [
          {
            type: 'point',
            encodings: { position: { x: { field: 'x' }, y: { field: 'y' } } },
            properties: { size: 4, autoPadding: { kind: 'max-radius', clearance: { top: 24, bottom: 2 } } },
          },
        ],
      },
      {
        d: [
          { x: 0, y: 0 },
          { x: 10, y: 100 },
        ],
      },
    );
    const yAutoScale = dirAutoPad.dataArtifact.frameByCoordinateScopeId.get('default')!.roleScales!.y!;
    const [topEdge, bottomEdge] = yAutoScale.range();
    expect(topEdge).toBeLessThan(bottomEdge);
    const topGap = yAutoScale.coordinate(0) - topEdge;
    const bottomGap = bottomEdge - yAutoScale.coordinate(100);
    expect(topGap).toBeCloseTo(28, 1);
    expect(bottomGap).toBeCloseTo(6, 1);

    // 3. Polar2D 径向反转 + PointMark autoPadding（finishLayout 延迟重建不取消反转）
    const polarAutoPad = lowerOf(
      {
        namespace: 'plot',
        type: 'plot',
        data: { reference: 'd' },
        scales: [
          { type: 'linear', name: 'a', domain: [0, 360], domainPadding: 0 },
          { type: 'linear', name: 'r', domain: [0, 100], reverse: true },
        ],
        coordinate: { type: 'polar2D', x: 'a', y: 'r', innerRadius: 0.2 },
        marks: [
          {
            type: 'point',
            encodings: { position: { x: { field: 'a' }, y: { field: 'r' } } },
            properties: { size: 6, autoPadding: 'point-aware' },
          },
        ],
      },
      {
        d: [
          { a: 0, r: 0 },
          { a: 180, r: 100 },
        ],
      },
    );
    const prScale = polarAutoPad.dataArtifact.frameByCoordinateScopeId.get('default')!.roleScales!.y!;
    const [pr0, pr1] = prScale.range();
    expect(pr0).toBeGreaterThan(pr1);
    expect(prScale.coordinate(0)).toBeGreaterThan(prScale.coordinate(100));
    expect(pr0 - prScale.coordinate(0)).toBeGreaterThanOrEqual(5.9);

    // 4. ratio / 分类 band / 显式 mark domainPadding 与反转 X 轴方向性 clearance (left/right)
    const ratioAndBandPad = lowerOf(
      {
        namespace: 'plot',
        type: 'plot',
        data: { reference: 'd' },
        scales: [
          {
            type: 'band',
            name: 'xb',
            domain: ['A', 'B'],
            reverse: true,
            domainPadding: { kind: 'range', lower: 20, upper: 5 },
          },
          {
            type: 'linear',
            name: 'yr',
            domain: [0, 100],
            reverse: true,
            domainPadding: { kind: 'ratio', lower: 0.2, upper: 0.1 },
          },
        ],
        coordinate: { type: 'cartesian2D', x: 'xb', y: 'yr' },
        marks: [{ type: 'point', encodings: { position: { x: { field: 'c' }, y: { field: 'v' } } } }],
      },
      {
        d: [
          { c: 'A', v: 0 },
          { c: 'B', v: 100 },
        ],
      },
    );
    const rbFrame = ratioAndBandPad.dataArtifact.frameByCoordinateScopeId.get('default')!;
    expect(rbFrame.roleScales!.x!.coordinate('A')).toBeGreaterThan(rbFrame.roleScales!.x!.coordinate('B'));
    expect(rbFrame.roleScales!.y!.domain()).toEqual([-20, 110]);
    expect(rbFrame.roleScales!.y!.coordinate(0)).toBeLessThan(rbFrame.roleScales!.y!.coordinate(100));

    const explicitMarkAndXClearance = lowerOf(
      {
        namespace: 'plot',
        type: 'plot',
        data: { reference: 'd' },
        scales: [
          { type: 'linear', name: 'x', domain: [0, 100], reverse: true },
          {
            type: 'linear',
            name: 'y',
            domain: [0, 100],
            reverse: true,
            domainPadding: { kind: 'mark', marks: ['dots'], clearance: 6 },
          },
        ],
        coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
        marks: [
          {
            type: 'point',
            id: 'dots',
            encodings: { position: { x: { field: 'x' }, y: { field: 'y' } } },
            properties: { size: 4, autoPadding: { kind: 'max-radius', clearance: { left: 2, right: 24 } } },
          },
        ],
      },
      {
        d: [
          { x: 0, y: 0 },
          { x: 100, y: 100 },
        ],
      },
    );
    const xmFrame = explicitMarkAndXClearance.dataArtifact.frameByCoordinateScopeId.get('default')!;
    const [xrRight, xrLeft] = xmFrame.roleScales!.x!.range();
    expect(xrRight).toBeGreaterThan(xrLeft);
    // 反转 X 轴：0 在右侧、100 在左侧；clearance.right(24) 落在低端(右侧)、clearance.left(2) 落在高端(左侧)
    expect(xrRight - xmFrame.roleScales!.x!.coordinate(0)).toBeCloseTo(28, 1);
    expect(xmFrame.roleScales!.x!.coordinate(100) - xrLeft).toBeCloseTo(6, 1);
    const [yrTop, yrBottom] = xmFrame.roleScales!.y!.range();
    expect(yrTop).toBeLessThan(yrBottom);
    expect(xmFrame.roleScales!.y!.coordinate(0) - yrTop).toBeGreaterThanOrEqual(9.9);
  });

  it('P-11: scaffold/track（含共享反转与带轴反转）及 placement 约束（含分面与 Cartesian1D）均不双翻', () => {
    const scaffoldSpec = lowerOf(
      {
        namespace: 'plot',
        type: 'plot',
        data: { reference: 'd' },
        scales: [
          { type: 'linear', name: 'sharedX', domain: [0, 100], reverse: true, domainPadding: 0 },
          { type: 'linear', name: 'scaffoldY', domain: [0, 1], reverse: true, domainPadding: 0 },
          { type: 'linear', name: 'track1Y', domain: [0, 10], domainPadding: 0 },
          { type: 'linear', name: 'track2Y', domain: [0, 10], reverse: true, domainPadding: 0 },
        ],
        view: {
          defaultView: 't1',
          arrangements: [
            {
              kind: 'track',
              id: 's',
              coordinate: { type: 'cartesian2D', x: 'sharedX', y: 'scaffoldY' },
              sharedRoles: ['x'],
              tracks: [
                {
                  id: 't1',
                  view: 't1',
                  band: { role: 'y', start: 0, end: 0.5 },
                  coordinate: { type: 'cartesian2D', x: 'sharedX', y: 'track1Y' },
                },
                {
                  id: 't2',
                  view: 't2',
                  band: { role: 'y', start: 0.5, end: 1 },
                  coordinate: { type: 'cartesian2D', x: 'sharedX', y: 'track2Y' },
                },
              ],
            },
          ],
        },
        marks: [
          {
            type: 'point',
            coordinateView: 't1',
            encodings: { position: { x: { field: 'x' }, y: { field: 'y' } } },
          },
          {
            type: 'point',
            coordinateView: 't2',
            encodings: { position: { x: { field: 'x' }, y: { field: 'y' } } },
          },
        ],
      },
      {
        d: [
          { x: 0, y: 0 },
          { x: 100, y: 10 },
        ],
      },
    );
    const t1Frame = scaffoldSpec.dataArtifact.frameByCoordinateScopeId.get('t1')!;
    const t2Frame = scaffoldSpec.dataArtifact.frameByCoordinateScopeId.get('t2')!;
    // 共享 x 轴保持反转不双翻
    expect(t1Frame.roleScales!.x!.coordinate(0)).toBeGreaterThan(t1Frame.roleScales!.x!.coordinate(100));
    expect(t2Frame.roleScales!.x!.coordinate(0)).toBeGreaterThan(t2Frame.roleScales!.x!.coordinate(100));
    // t1 y 未反转（下→上，coordinate(0) > coordinate(10)），t2 y 独立反转（上→下，coordinate(0) < coordinate(10)）
    expect(t1Frame.roleScales!.y!.coordinate(0)).toBeGreaterThan(t1Frame.roleScales!.y!.coordinate(10));
    expect(t2Frame.roleScales!.y!.coordinate(0)).toBeLessThan(t2Frame.roleScales!.y!.coordinate(10));

    // 分面面板 + placement jitter + reverse 收敛且保持反转
    const facetPlacement = lowerOf(
      {
        namespace: 'plot',
        type: 'plot',
        data: { reference: 'd' },
        scales: [
          { type: 'band', name: 'x', domain: ['A', 'B'], reverse: true },
          { type: 'linear', name: 'y', domain: [0, 10], reverse: true, domainPadding: 0 },
        ],
        view: {
          defaultView: 'root',
          arrangements: [
            {
              kind: 'facet',
              id: 'f',
              coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
              view: 'root',
              column: { field: 'g' },
            },
          ],
        },
        marks: [
          {
            type: 'point',
            encodings: { position: { x: { field: 'c' }, y: { field: 'v' } } },
            properties: { placement: { adjustments: [{ kind: 'jitter', seed: 1 }] } },
          },
        ],
      },
      {
        d: [
          { g: 'G1', c: 'A', v: 1 },
          { g: 'G1', c: 'B', v: 9 },
          { g: 'G2', c: 'A', v: 2 },
          { g: 'G2', c: 'B', v: 8 },
        ],
      },
    );
    const facetNodes = collectNodes(facetPlacement.child).filter(
      n => Array.isArray(n.position) && n.text === undefined,
    );
    expect(facetNodes.length).toBe(4);
    // 每个面板内 A(v=1/2) 在右侧上方，B(v=9/8) 在左侧下方
    expect((facetNodes[0].position as [number, number])[0]).toBeGreaterThan(
      (facetNodes[1].position as [number, number])[0],
    );
    expect((facetNodes[0].position as [number, number])[1]).toBeLessThan(
      (facetNodes[1].position as [number, number])[1],
    );

    // Cartesian1D + jitter placement + reverse
    const c1dPlacement = lowerOf(
      {
        namespace: 'plot',
        type: 'plot',
        data: { reference: 'd' },
        scales: [{ type: 'band', name: 'x', domain: ['A', 'B'], reverse: true }],
        coordinate: { type: 'cartesian1D', x: 'x' },
        marks: [
          {
            type: 'point',
            encodings: { position: { x: { field: 'c' } } },
            properties: { placement: { adjustments: [{ kind: 'jitter', seed: 3 }] } },
          },
        ],
      },
      { d: [{ c: 'A' }, { c: 'B' }] },
    );
    const c1dScale = c1dPlacement.dataArtifact.frameByCoordinateScopeId.get('default')!.roleScales!.x!;
    expect(c1dScale.coordinate('A')).toBeGreaterThan(c1dScale.coordinate('B'));
  });

  it('P-12: Cartesian2D / Cartesian1D / Polar2D 反转轴线方向、箭头与标题正立保护', () => {
    const c2d = lowerOf(
      {
        namespace: 'plot',
        type: 'plot',
        data: { reference: 'd' },
        scales: [
          { type: 'linear', name: 'x', domain: [0, 100], reverse: true, domainPadding: 0 },
          { type: 'linear', name: 'y', domain: [0, 100], reverse: true, domainPadding: 0 },
        ],
        coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
        marks: [{ type: 'point', encodings: { position: { x: { field: 'x' }, y: { field: 'y' } } } }],
        guides: [
          {
            type: 'axis',
            id: 'xAxis',
            dimension: 'x',
            line: { arrow: { positive: true, negative: true } },
            tickLabels: { orientation: 'axis' },
            title: { text: 'XTitle', placement: 'at-end', anchor: 'end', orientation: 'axis', shift: { along: 10 } },
          },
          {
            type: 'axis',
            id: 'yAxis',
            dimension: 'y',
            line: { arrow: { positive: true } },
            title: { text: 'YTitle', placement: 'at-end' },
          },
        ],
      },
      {
        d: [
          { x: 0, y: 0 },
          { x: 100, y: 100 },
        ],
      },
    );
    const frame = c2d.dataArtifact.frameByCoordinateScopeId.get('default')!;
    const [xHigh, xLow] = frame.roleScales!.x!.range(); // xHigh > xLow
    const [yTop, yBottom] = frame.roleScales!.y!.range(); // yTop < yBottom

    const xScope = findScope(c2d.child, s => s.id === 'xAxis')!;
    const xLine = collectPaths(xScope).find(p => p.arrow !== undefined)!;
    const xLineFrom = (xLine.children[0] as { to: [number, number] }).to;
    const xLineTo = (xLine.children[1] as { to: [number, number] }).to;
    expect(xLineFrom[0]).toBeCloseTo(xHigh);
    expect(xLineTo[0]).toBeCloseTo(xLow);
    // ticks.endpoint 默认箭头避让：反转 X 轴两端均有箭头，位于 0(右端) 与 100(左端) 的刻度短线应被隐藏
    const xTickPath = collectPaths(xScope).find(p => p.arrow === undefined)!;
    const xTickPositions = xTickPath.children
      .filter((step): step is { type: 'step'; kind: 'move'; to: [number, number] } => step.kind === 'move')
      .map(step => step.to[0]);
    expect(xTickPositions.every(px => Math.abs(px - xHigh) > 1 && Math.abs(px - xLow) > 1)).toBe(true);
    const xTitle = collectNodes(xScope).find(n => n.text === 'XTitle')!;
    expect(xTitle.rotate ?? 0).toBe(0); // 不倒置为 180°
    expect((xTitle.position as [number, number])[0]).toBeCloseTo(xLow - 10);
    expect(xTitle.layout?.textAlign).toBe('start'); // 左端向内对齐
    for (const tickLabel of collectNodes(xScope).filter(n => n.text !== 'XTitle')) {
      expect(tickLabel.rotate ?? 0).toBe(0);
    }

    const yScope = findScope(c2d.child, s => s.id === 'yAxis')!;
    const yLine = collectPaths(yScope).find(p => p.arrow !== undefined)!;
    const yLineFrom = (yLine.children[0] as { to: [number, number] }).to;
    const yLineTo = (yLine.children[1] as { to: [number, number] }).to;
    expect(yLineFrom[1]).toBeCloseTo(yTop);
    expect(yLineTo[1]).toBeCloseTo(yBottom);
    const yTitle = collectNodes(yScope).find(n => n.text === 'YTitle')!;
    expect((yTitle.position as [number, number])[1]).toBeCloseTo(yBottom);

    // Cartesian2D origin placement + reverse: 0 轴线落在反转后的 0 位且主线从数据低端到高端递减
    const originAxis = lowerOf(
      {
        namespace: 'plot',
        type: 'plot',
        data: { reference: 'd' },
        scales: [
          { type: 'linear', name: 'x', domain: [-10, 10], reverse: true, domainPadding: 0 },
          { type: 'linear', name: 'y', domain: [-10, 10], reverse: true, domainPadding: 0 },
        ],
        coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
        marks: [{ type: 'point', encodings: { position: { x: { field: 'x' }, y: { field: 'y' } } } }],
        guides: [
          {
            type: 'axis',
            id: 'ox',
            dimension: 'x',
            placement: { kind: 'origin', origin: 0 },
            line: { arrow: { positive: true } },
          },
        ],
      },
      {
        d: [
          { x: -10, y: -10 },
          { x: 10, y: 10 },
        ],
      },
    );
    const oxFrame = originAxis.dataArtifact.frameByCoordinateScopeId.get('default')!;
    const oxScope = findScope(originAxis.child, s => s.id === 'ox')!;
    const oxLine = collectPaths(oxScope).find(p => p.arrow !== undefined)!;
    const oxFrom = (oxLine.children[0] as { to: [number, number] }).to;
    const oxTo = (oxLine.children[1] as { to: [number, number] }).to;
    expect(oxFrom[1]).toBeCloseTo(oxFrame.roleScales!.y!.coordinate(0));
    expect(oxFrom[0]).toBeCloseTo(oxFrame.roleScales!.x!.coordinate(-10));
    expect(oxTo[0]).toBeCloseTo(oxFrame.roleScales!.x!.coordinate(10));
    expect(oxFrom[0]).toBeGreaterThan(oxTo[0]);

    // Cartesian1D 反转轴：atEnd 在左端，shift.along 沿数据递增方向（向左）偏移
    const c1d = lowerOf(
      {
        namespace: 'plot',
        type: 'plot',
        data: { reference: 'd' },
        scales: [{ type: 'linear', name: 'x', domain: [0, 100], reverse: true, domainPadding: 0 }],
        coordinate: { type: 'cartesian1D', x: 'x', direction: 'horizontal' },
        marks: [{ type: 'point', encodings: { position: { x: { field: 'x' } } } }],
        guides: [
          {
            type: 'axis',
            id: 'c1dAxis',
            dimension: 'x',
            title: { text: '1DTitle', placement: 'at-end', anchor: 'end', shift: { along: 12 } },
          },
        ],
      },
      { d: [{ x: 0 }, { x: 100 }] },
    );
    const c1dScope = findScope(c1d.child, s => s.id === 'c1dAxis')!;
    const c1dTitle = collectNodes(c1dScope).find(n => n.text === '1DTitle')!;
    const c1dAxisLine = collectPaths(c1dScope)[0];
    const c1dEndX = (c1dAxisLine.children[1] as { to: [number, number] }).to[0];
    expect(c1dTitle.layout?.textAlign).toBe('start');
    expect((c1dTitle.position as [number, number])[0]).toBeCloseTo(c1dEndX - 12);

    // Polar2D 径向反转：atStart 在外圆，atEnd 在内圆
    const polarAxis = lowerOf(
      {
        namespace: 'plot',
        type: 'plot',
        data: { reference: 'd' },
        scales: [
          { type: 'linear', name: 'a', domain: [0, 180], reverse: true, domainPadding: 0 },
          { type: 'linear', name: 'r', domain: [0, 100], reverse: true, domainPadding: 0 },
        ],
        coordinate: { type: 'polar2D', x: 'a', y: 'r', startAngle: 0, endAngle: 180, innerRadius: 0.2 },
        marks: [{ type: 'point', encodings: { position: { x: { field: 'a' }, y: { field: 'r' } } } }],
        guides: [
          { type: 'axis', id: 'radAxis', dimension: 'y', title: { text: 'RadEnd', placement: 'at-end' } },
          { type: 'axis', id: 'angAxis', dimension: 'x', title: { text: 'AngStart', placement: 'at-start' } },
        ],
      },
      {
        d: [
          { a: 0, r: 0 },
          { a: 180, r: 100 },
        ],
      },
    );
    const pAxisFrame = polarAxis.dataArtifact.frameByCoordinateScopeId.get('default') as PolarCoordinateFrame;
    const radTitle = collectNodes(findScope(polarAxis.child, s => s.id === 'radAxis')!).find(n => n.text === 'RadEnd')!;
    // 沿 startAngle=0° 向右，atEnd 靠近 innerRadius（较小 x）而非 outerRadius（较大 x）
    expect((radTitle.position as [number, number])[0]).toBeLessThan(
      pAxisFrame.center[0] + (pAxisFrame.innerRadius + pAxisFrame.outerRadius) / 2,
    );
    // 角向范围反转 [180, 0]，atStart 在 180°（圆心左侧 x < center.x）
    const angTitle = collectNodes(findScope(polarAxis.child, s => s.id === 'angAxis')!).find(
      n => n.text === 'AngStart',
    )!;
    expect((angTitle.position as [number, number])[0]).toBeLessThan(pAxisFrame.center[0]);
  });

  it('P-13: 视觉通道（sequential/diverging/threshold/ordinal/size/opacity）与图例同源反转', () => {
    const seq = lowerOf(
      {
        namespace: 'plot',
        type: 'plot',
        data: { reference: 'd' },
        scales: [
          { type: 'linear', name: 'x', domain: [0, 10], domainPadding: 0 },
          { type: 'linear', name: 'y', domain: [0, 10], domainPadding: 0 },
          { type: 'sequential', name: 'c', domain: [0, 10], range: ['#000000', '#ffffff'], reverse: true },
          { type: 'sqrt', name: 'sz', domain: [0, 10], range: [4, 20], reverse: true },
          { type: 'linear', name: 'op', domain: [0, 10], range: [0.2, 1], reverse: true },
        ],
        coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
        marks: [
          {
            type: 'point',
            id: 'pts',
            encodings: {
              position: { x: { field: 'x' }, y: { field: 'y' } },
              color: { field: 'v', scale: 'c' },
              size: { field: 'v', scale: 'sz' },
              opacity: { overall: { field: 'v', scale: 'op' } },
            },
          },
        ],
        guides: [{ type: 'legend', channel: 'color' }],
      },
      {
        d: [
          { x: 0, y: 0, v: 0 },
          { x: 10, y: 10, v: 10 },
        ],
      },
    );
    const ptNodes = collectNodes(seq.child).filter(n => typeof n.layout?.minimumSize === 'number');
    expect(ptNodes.length).toBe(2);
    expect((ptNodes[0].layout?.minimumSize as number) > (ptNodes[1].layout?.minimumSize as number)).toBe(true);
    const opacity0 = (ptNodes[0].style?.opacity as { overall?: number } | undefined)?.overall ?? 0;
    const opacity1 = (ptNodes[1].style?.opacity as { overall?: number } | undefined)?.overall ?? 0;
    expect(opacity0).toBeGreaterThan(opacity1);
    const legendScope = findScope(seq.child, s => s.meta?.layer === 'legend')!;
    const legendComposite = legendScope.children[0] as unknown as {
      content: { kind: string; sample: IRNode };
    };
    const stops = (legendComposite.content.sample.style!.fill as { stops: Array<{ color: string }> }).stops;
    expect(stops[0].color).toBe('#ffffff');
    expect(stops[stops.length - 1].color).toBe('#000000');

    // 分箱 threshold + ordinal 反转后图例与实绘色一致
    const binned = lowerOf(
      {
        namespace: 'plot',
        type: 'plot',
        data: { reference: 'd' },
        scales: [
          { type: 'linear', name: 'x', domain: [0, 10], domainPadding: 0 },
          { type: 'linear', name: 'y', domain: [0, 10], domainPadding: 0 },
          {
            type: 'threshold',
            name: 't',
            breakpoints: [5],
            range: ['#111111', '#eeeeee'],
            reverse: true,
          },
        ],
        coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
        marks: [
          {
            type: 'point',
            encodings: {
              position: { x: { field: 'x' }, y: { field: 'y' } },
              color: { field: 'v', scale: 't' },
            },
          },
        ],
        guides: [{ type: 'legend', channel: 'color' }],
      },
      {
        d: [
          { x: 1, y: 1, v: 1 },
          { x: 9, y: 9, v: 9 },
        ],
      },
    );
    const binnedLegend = findScope(binned.child, s => s.meta?.layer === 'legend')!;
    const binnedComposite = binnedLegend.children[0] as unknown as {
      content: { kind: string; items: Array<{ sample: IRNode }> };
    };
    expect(binnedComposite.content.items.map(item => item.sample.style?.fill)).toEqual(['#eeeeee', '#111111']);

    // ordinal 反转后图例与实绘色同源
    const ordinalReversed = lowerOf(
      {
        namespace: 'plot',
        type: 'plot',
        data: { reference: 'd' },
        scales: [
          { type: 'linear', name: 'x', domain: [0, 10], domainPadding: 0 },
          { type: 'linear', name: 'y', domain: [0, 10], domainPadding: 0 },
          { type: 'ordinal', name: 'ord', domain: ['A', 'B'], range: ['#123456', '#abcdef'], reverse: true },
        ],
        coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
        marks: [
          {
            type: 'point',
            encodings: {
              position: { x: { field: 'x' }, y: { field: 'y' } },
              color: { field: 'c', scale: 'ord' },
            },
          },
        ],
        guides: [{ type: 'legend', channel: 'color' }],
      },
      {
        d: [
          { x: 1, y: 1, c: 'A' },
          { x: 9, y: 9, c: 'B' },
        ],
      },
    );
    const ordLegend = findScope(ordinalReversed.child, s => s.meta?.layer === 'legend')!;
    const ordComposite = ordLegend.children[0] as unknown as {
      content: { kind: string; items: Array<{ label: IRNode; sample: IRNode }> };
    };
    expect(ordComposite.content.items.map(item => item.sample.style?.fill)).toEqual(['#abcdef', '#123456']);

    // diverging ramp、quantize / quantile 分箱图例与 size / opacity / shape 图例同源反转
    const divAndMulti = lowerOf(
      {
        namespace: 'plot',
        type: 'plot',
        data: { reference: 'd' },
        scales: [
          { type: 'linear', name: 'x', domain: [0, 10], domainPadding: 0 },
          { type: 'linear', name: 'y', domain: [0, 10], domainPadding: 0 },
          {
            type: 'diverging',
            name: 'div',
            domain: [0, 2, 10],
            range: ['#ff0000', '#ffffff', '#0000ff'],
            reverse: true,
          },
          { type: 'sqrt', name: 'sz', domain: [1, 10], range: [4, 16], reverse: true },
          { type: 'linear', name: 'op', domain: [0, 10], range: [0.2, 1], reverse: true },
          { type: 'ordinal', name: 'sh', domain: ['A', 'B'], range: ['circle', 'diamond'], reverse: true },
        ],
        coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
        marks: [
          {
            type: 'point',
            encodings: {
              position: { x: { field: 'x' }, y: { field: 'y' } },
              color: { field: 'v', scale: 'div' },
              size: { field: 's', scale: 'sz' },
              opacity: { overall: { field: 'v', scale: 'op' } },
              shape: { field: 'c', scale: 'sh' },
            },
          },
        ],
        guides: [
          { type: 'legend', channel: 'color' },
          { type: 'legend', channel: 'size' },
          { type: 'legend', channel: 'opacity' },
          { type: 'legend', channel: 'shape' },
        ],
      },
      {
        d: [
          { x: 1, y: 1, v: 0, s: 1, c: 'A' },
          { x: 5, y: 5, v: 2, s: 5, c: 'B' },
          { x: 9, y: 9, v: 10, s: 10, c: 'A' },
        ],
      },
    );
    const divColorLegend = findScope(divAndMulti.child, s => s.meta?.layer === 'legend' && s.meta.channel === 'color')!
      .children[0] as unknown as { content: { sample: IRNode } };
    const divStops = (divColorLegend.content.sample.style!.fill as { stops: Array<{ color: string }> }).stops;
    expect(divStops[0].color).toBe('#0000ff');
    expect(divStops[divStops.length - 1].color).toBe('#ff0000');

    const sizeLegend = findScope(divAndMulti.child, s => s.meta?.layer === 'legend' && s.meta.channel === 'size')!
      .children[0] as unknown as { content: { items: Array<{ sample: IRNode }> } };
    const sizeDims = sizeLegend.content.items.map(
      item => (item.sample.layout?.minimumSize as { width?: number } | undefined)?.width ?? 0,
    );
    expect(sizeDims[0]).toBeGreaterThan(sizeDims[sizeDims.length - 1]);

    const opLegend = findScope(divAndMulti.child, s => s.meta?.layer === 'legend' && s.meta.channel === 'opacity')!
      .children[0] as unknown as { content: { sample: IRNode } };
    const opStops = (opLegend.content.sample.style!.fill as { stops: Array<{ opacity?: number }> }).stops;
    expect(opStops[0].opacity!).toBeGreaterThan(opStops[opStops.length - 1].opacity!);

    const shapeLegend = findScope(divAndMulti.child, s => s.meta?.layer === 'legend' && s.meta.channel === 'shape')!
      .children[0] as unknown as { content: { items: Array<{ sample: IRNode }> } };
    expect(shapeLegend.content.items.map(item => item.sample.shape)).toEqual(['diamond', 'circle']);

    const quantizeAndQuantile = (type: 'quantize' | 'quantile') => {
      const lowered = lowerOf(
        {
          namespace: 'plot',
          type: 'plot',
          data: { reference: 'd' },
          scales: [
            { type: 'linear', name: 'x', domain: [0, 10], domainPadding: 0 },
            { type: 'linear', name: 'y', domain: [0, 10], domainPadding: 0 },
            { type, name: 'q', range: ['#101010', '#808080', '#f0f0f0'], reverse: true },
          ],
          coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
          marks: [
            {
              type: 'point',
              encodings: { position: { x: { field: 'x' }, y: { field: 'y' } }, color: { field: 'v', scale: 'q' } },
            },
          ],
          guides: [{ type: 'legend', channel: 'color' }],
        },
        {
          d: [
            { x: 1, y: 1, v: 1 },
            { x: 5, y: 5, v: 5 },
            { x: 9, y: 9, v: 9 },
          ],
        },
      );
      const comp = findScope(lowered.child, s => s.meta?.layer === 'legend')!.children[0] as unknown as {
        content: { items: Array<{ sample: IRNode }> };
      };
      return comp.content.items.map(item => item.sample.style?.fill);
    };
    expect(quantizeAndQuantile('quantize')).toEqual(['#f0f0f0', '#808080', '#101010']);
    expect(quantizeAndQuantile('quantile')).toEqual(['#f0f0f0', '#808080', '#101010']);
  });
});
