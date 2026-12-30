import type { IRChild, IRNode, IRPath, IRScope } from '@retikz/core';
import { NonBlankStringSchema } from '@retikz/foundation';
import type { BoundsRect } from '@retikz/math';
import { describe, expect, it } from 'vitest';
import { literal, strictObject, string } from 'zod';

import type { CoordinateAxisLayoutContext, PositionScale, TickSet } from '../../src/contract';
import { createCoordinateFrame, defineCoordinate } from '../../src/contract';
import { createPlotCompositeDefinitions } from '../../src/pipeline';
import { lowerPlotCandidate } from '../../src/pipeline/lower';
import { emitCoordinateAxisLayers, emitCoordinateGridLayers } from '../../src/pipeline/lower';
import { assembleAxisLayout, createCartesianCoordinate } from '../../src/providers';
import { buildCartesianAxisGeometry } from '../../src/providers/coordinate/cartesian/axis';
import { resolveCoordinateAxes } from '../../src/resolve';
import type { IRPlot, IRPlotAxisGuide } from '../../src/schemas';
import { PlotSchema } from '../../src/schemas';
import { compileTestResult } from '../helpers/compilation';
import { frameByScopeOf } from '../helpers/plan';
import { measureLabel } from '../helpers/text-measurement';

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

const fakeTickScale = (map: (value: number) => number, values: Array<number>): PositionScale => ({
  map: value => map(value as number),
  domain: [values[0], values[values.length - 1]],
  bandwidth: 0,
  step: 0,
  continuity: 'continuous',
  ticks: () => ({ values, labels: values.map(value => String(value)) }),
  range: [map(values[0]), map(values[values.length - 1])],
});

const fakeBandScale = (
  coordinates: Record<string, number>,
  bandwidth: number,
  scaleRange: readonly [number, number] = [
    Math.min(...Object.values(coordinates)),
    Math.max(...Object.values(coordinates)),
  ],
): PositionScale => ({
  map: value => coordinates[String(value)] ?? Number.NaN,
  domain: Object.keys(coordinates),
  bandwidth,
  step: bandwidth,
  continuity: 'discrete',
  ticks: () => ({ values: Object.keys(coordinates), labels: Object.keys(coordinates) }),
  tickKind: 'categorical',
  range: [scaleRange[0], scaleRange[1]],
});

type CartesianGuideContext = Pick<CoordinateAxisLayoutContext, 'fontSize' | 'labelGap' | 'textMeasurer'> & {
  plotArea: BoundsRect;
  projectX: PositionScale;
  projectY: PositionScale;
  xTicks: TickSet;
  yTicks: TickSet;
};

const lowerGuide = (guide: IRPlotAxisGuide, guideContext: CartesianGuideContext) => {
  const frame = createCartesianCoordinate(guideContext.projectX, guideContext.projectY);
  const { plotArea } = guideContext;
  const isX = guide.dimension === 'x';
  const layout = assembleAxisLayout(
    guide,
    isX ? guideContext.xTicks : guideContext.yTicks,
    isX ? guideContext.projectX : guideContext.projectY,
    buildCartesianAxisGeometry(guide, plotArea, guideContext.projectX, guideContext.projectY),
    guideContext,
  );
  const gridLayers = emitCoordinateGridLayers(
    frame,
    {
      projectGridLine: ({ role, mappedValue }) => {
        if (!Number.isFinite(mappedValue)) return null;
        if (role === 'x') {
          return [
            { kind: 'move', to: [mappedValue, plotArea.y] },
            { kind: 'line', to: [mappedValue, plotArea.y + plotArea.height] },
          ];
        }
        if (role === 'y') {
          return [
            { kind: 'move', to: [plotArea.x, mappedValue] },
            { kind: 'line', to: [plotArea.x + plotArea.width, mappedValue] },
          ];
        }
        return null;
      },
    },
    {
      guides: [guide],
      axisTicksByRole: { x: guideContext.xTicks, y: guideContext.yTicks },
    },
  );
  return {
    axisLayer: emitCoordinateAxisLayers([guide], [layout], { fontSize: guideContext.fontSize })[0] ?? null,
    gridLayer: gridLayers[0] ?? null,
  };
};

const ctx: CartesianGuideContext = {
  textMeasurer: measureLabel,
  plotArea: { x: 40, y: 10, width: 400, height: 250 },
  projectX: fakeScale(value => 40 + value * 40),
  projectY: fakeScale(value => 260 - value * 25),
  xTicks: { values: [0, 1, 2], labels: ['0', '1', '2'] },
  yTicks: { values: [9, 10, 11], labels: ['9', '10', '11'] },
  fontSize: 11,
};

const nodeChildren = (layer: IRScope): Array<IRNode> =>
  layer.children.filter(child => child.type === 'node') as Array<IRNode>;

const nodeByText = (layer: IRScope, text: string): IRNode => {
  const node = nodeChildren(layer).find(child => child.text === text);

  expect(node).toBeDefined();
  return node as IRNode;
};

const guidedSpec = (guides: Array<unknown>): IRPlot =>
  PlotSchema.parse({
    namespace: 'plot',
    type: 'plot',
    data: { reference: 'sales' },
    scales: [
      { type: 'linear', name: 'xMonth' },
      { type: 'linear', name: 'yRevenue' },
    ],
    coordinate: { type: 'cartesian2D', x: 'xMonth', y: 'yRevenue' },
    marks: [
      { type: 'path', encodings: { order: 'month', position: { x: { field: 'month' }, y: { field: 'revenue' } } } },
    ],
    guides,
  });

const SALES = [
  { month: 0, revenue: 10 },
  { month: 1, revenue: 14 },
  { month: 2, revenue: 9 },
];

const expandOf = (spec: IRPlot): IRScope =>
  lowerPlotCandidate(spec, { sales: SALES }, { layout: { width: 480, height: 300 }, textMeasurer: measureLabel })
    .child as IRScope;

describe('lowerGuide 笛卡尔轴与标题', () => {
  it('下沉 x 轴结构、默认无网格层且刻度像素匹配投影仪', () => {
    const { gridLayer, axisLayer } = lowerGuide({ type: 'axis', dimension: 'x' }, ctx);

    expect(gridLayer).toBeNull();
    expect(axisLayer).not.toBeNull();

    const layer = axisLayer;
    expect(layer.children).toHaveLength(5);
    expect((layer.children[0] as IRPath).type).toBe('path');

    const labels = nodeChildren(layer);
    expect(labels.map(n => n.text)).toEqual(['0', '1', '2']);
    expect((labels[1].position as [number, number])[0]).toBe(80);
    expect((layer.children[0] as IRPath).children[0]).toEqual({ type: 'step', kind: 'move', to: [40, 260] });
  });

  it('交点角标不参与重叠隐藏，但其外侧边界仍决定标题留白', () => {
    const { axisLayer } = lowerGuide(
      {
        type: 'axis',
        dimension: 'x',
        crossing: { value: 0, label: 'corner', corner: 'bottom-right' },
        ticks: { length: 4 },
        tickLabels: { gap: 3 },
        title: { text: 'Title', padding: 2 },
      },
      {
        ...ctx,
        fontSize: 10,
        xTicks: { values: [0, 0.3], labels: ['Corner', 'Neighbor'] },
        textMeasurer: () => ({ width: 40, height: 6 }),
      },
    );
    expect(nodeChildren(axisLayer).map(node => node.text)).toEqual(['Neighbor', 'Corner', 'Title']);
    // 轴线 260 + 角标中心偏移 12 + 角标半高 3 + 间距 2 + 标题半高 3
    expect((nodeByText(axisLayer, 'Title').position as [number, number])[1]).toBeCloseTo(280);
  });

  it('下沉 y 轴结构', () => {
    const { axisLayer } = lowerGuide({ type: 'axis', dimension: 'y' }, ctx);
    const layer = axisLayer;
    const labels = nodeChildren(layer);

    expect(labels.map(n => n.text)).toEqual(['9', '10', '11']);
    expect((labels[0].position as [number, number])[1]).toBe(35);
    expect((labels[0].position as [number, number])[0]).toBeLessThan(40);
  });

  it('左右 y 轴标题默认旋转方向与位置正确，且支持显式 rotate、orientation 与溢出字段下沉', () => {
    const leftTitle = nodeByText(
      lowerGuide({ type: 'axis', dimension: 'y', title: 'Revenue' }, ctx).axisLayer,
      'Revenue',
    );
    expect(leftTitle.rotate).toBe(90);
    expect((leftTitle.position as [number, number])[0]).toBeCloseTo(8.466, 6);
    expect((leftTitle.position as [number, number])[1]).toBe(135);

    const rightTitle = nodeByText(
      lowerGuide({ type: 'axis', dimension: 'y', placement: { kind: 'side', side: 'right' }, title: 'Revenue' }, ctx)
        .axisLayer,
      'Revenue',
    );
    expect(rightTitle.rotate).toBe(-90);
    expect((rightTitle.position as [number, number])[0]).toBeCloseTo(471.534, 6);
    expect((rightTitle.position as [number, number])[1]).toBe(135);

    const flow = { textWrap: 'nowrap', textOverflow: { mode: 'ellipsis', maxLines: 2 } } as const;
    const overflowTitle = nodeByText(
      lowerGuide({ type: 'axis', dimension: 'y', title: { text: 'Revenue', ...flow } }, ctx).axisLayer,
      'Revenue',
    );
    expect(overflowTitle.layout).toMatchObject(flow);
    expect(overflowTitle.style).not.toHaveProperty('textOverflow');

    expect(
      nodeByText(
        lowerGuide({ type: 'axis', dimension: 'y', title: { text: 'Revenue', rotate: 0 } }, ctx).axisLayer,
        'Revenue',
      ).rotate,
    ).toBe(0);

    const horizontalEnd = nodeByText(
      lowerGuide(
        { type: 'axis', dimension: 'y', title: { text: 'y', placement: 'at-end', orientation: 'horizontal' } },
        ctx,
      ).axisLayer,
      'y',
    );
    expect(horizontalEnd.rotate).toBe(0);
    expect((horizontalEnd.position as [number, number])[1]).toBe(10);

    expect(
      nodeByText(
        lowerGuide(
          { type: 'axis', dimension: 'y', title: { text: 'Revenue', orientation: 'horizontal', rotate: 45 } },
          ctx,
        ).axisLayer,
        'Revenue',
      ).rotate,
    ).toBe(45);
  });

  it('坐标轴标题支持 at-end、比例 placement、padding、shift 与 anchor 下沉', () => {
    const xEnd = nodeByText(
      lowerGuide({ type: 'axis', dimension: 'x', title: { text: 'x', placement: 'at-end' } }, ctx).axisLayer,
      'x',
    );
    expect((xEnd.position as [number, number])[0]).toBe(440);

    const xRatio = nodeByText(
      lowerGuide({ type: 'axis', dimension: 'x', title: { text: 'x', placement: 0.4 } }, ctx).axisLayer,
      'x',
    );
    expect((xRatio.position as [number, number])[0]).toBe(200);

    const xShifted = nodeByText(
      lowerGuide(
        {
          type: 'axis',
          dimension: 'x',
          title: {
            text: 'x',
            padding: 10,
            placement: 'at-end',
            shift: { tangent: -6, normal: 2 },
            anchor: 'end',
          },
        },
        ctx,
      ).axisLayer,
      'x',
    );
    expect(xShifted.layout?.textAlign).toBe('end');
    expect((xShifted.position as [number, number])[0]).toBe(434);
    expect((xShifted.position as [number, number])[1]).toBe(301.8);

    const yEnd = nodeByText(
      lowerGuide({ type: 'axis', dimension: 'y', title: { text: 'y', placement: 'at-end' } }, ctx).axisLayer,
      'y',
    );
    expect((yEnd.position as [number, number])[1]).toBe(10);
  });

  it('自定义轴标题放置沿数字轴范围采样', () => {
    const scale = fakeTickScale(value => value * 10, [0, 5, 10]);
    const frame = createCoordinateFrame(
      'custom-line',
      { x: { scale } },
      {
        mapRoles: values => {
          const value = scale.map(values[0]);
          return Number.isFinite(value) ? [value] : null;
        },
        projectPoint: ([px]) => (Number.isFinite(px) ? [px, 0] : null),
      },
    );
    const axisGuide: IRPlotAxisGuide = { type: 'axis', dimension: 'x', title: { text: 'u', placement: 'at-end' } };
    const ticks = scale.ticks();
    const axisLayer =
      emitCoordinateAxisLayers(
        [axisGuide],
        resolveCoordinateAxes(frame, undefined, {
          axes: [{ guide: axisGuide, candidateTicks: ticks, visibleTicks: ticks }],
          logicalRanges: { x: scale.range },
          fontSize: 11,
          textMeasurer: measureLabel,
        }),
        { fontSize: 11 },
      )[0] ?? null;
    const title = nodeByText(axisLayer, 'u');

    expect((title.position as [number, number])[0]).toBeCloseTo(100, 6);
  });
});

describe('lowerGuide 笛卡尔网格、样式与刻度布局', () => {
  it('下沉 x 与 y 网格线', () => {
    const xPath = lowerGuide({ type: 'axis', dimension: 'x', grid: true }, ctx).gridLayer.children[0] as IRPath;
    expect(xPath.children).toHaveLength(6);
    expect(xPath.children[0]).toEqual({ type: 'step', kind: 'move', to: [40, 10] });
    expect(xPath.children[1]).toEqual({ type: 'step', kind: 'line', to: [40, 260] });

    const yPath = lowerGuide({ type: 'axis', dimension: 'y', grid: true }, ctx).gridLayer.children[0] as IRPath;
    expect(yPath.children[0]).toEqual({ type: 'step', kind: 'move', to: [40, 35] });
    expect(yPath.children[1]).toEqual({ type: 'step', kind: 'line', to: [440, 35] });
  });

  it('轴网格支持独立刻度源、线帽与网格独立密度采样', () => {
    const { gridLayer: customTicksGrid } = lowerGuide(
      {
        type: 'axis',
        dimension: 'x',
        grid: { ticks: { values: [0, 1, 2] }, lineCap: 'round' },
      },
      { ...ctx, xTicks: { values: [0, 2], labels: ['0', '2'] } },
    );
    const customPath = customTicksGrid.children[0] as IRPath;
    expect(customPath.children).toHaveLength(6);
    expect(customPath.style?.lineCap).toBe('round');

    const { axisLayer, gridLayer } = lowerGuide(
      {
        type: 'axis',
        dimension: 'x',
        grid: { density: { kind: 'sample', maxCount: 2 } },
      },
      { ...ctx, xTicks: { values: [0, 1, 2, 3], labels: ['0', '1', '2', '3'] } },
    );
    expect((gridLayer.children[0] as IRPath).children).toHaveLength(4);
    expect(nodeChildren(axisLayer).map(node => node.text)).toEqual(['0', '1', '2', '3']);
  });

  it('轴网格 includeDomain 控制范围边界追加、密度后追加与有限投影去重', () => {
    const endpointCtx: CartesianGuideContext = {
      ...ctx,
      projectX: fakeScale(value => 40 + value * 40, [-1, 3]),
      xTicks: { values: [0, 2], labels: ['0', '2'] },
    };
    expect(
      (lowerGuide({ type: 'axis', dimension: 'x', grid: true }, endpointCtx).gridLayer.children[0] as IRPath).children,
    ).toHaveLength(4);
    expect(
      (
        lowerGuide({ type: 'axis', dimension: 'x', grid: { includeDomain: false } }, endpointCtx).gridLayer
          .children[0] as IRPath
      ).children,
    ).toHaveLength(4);

    const appended = (
      lowerGuide(
        { type: 'axis', dimension: 'x', grid: { ticks: { values: [0, 2] }, includeDomain: true } },
        { ...ctx, projectX: fakeScale(value => 40 + value * 40, [-1, 3], [40, 440]) },
      ).gridLayer.children[0] as IRPath
    ).children;
    expect(appended).toHaveLength(6);
    expect(appended[0]).toEqual({ type: 'step', kind: 'move', to: [40, 10] });
    expect(appended[2]).toEqual({ type: 'step', kind: 'move', to: [120, 10] });
    expect(appended[4]).toEqual({ type: 'step', kind: 'move', to: [440, 10] });

    const { axisLayer, gridLayer } = lowerGuide(
      { type: 'axis', dimension: 'x', grid: { density: { kind: 'sample', maxCount: 2 }, includeDomain: true } },
      {
        ...ctx,
        projectX: fakeScale(value => 40 + value * 40, [0, 5], [40, 440]),
        xTicks: { values: [1, 2, 3, 4], labels: ['1', '2', '3', '4'] },
      },
    );
    expect((gridLayer.children[0] as IRPath).children).toHaveLength(8);
    expect(nodeChildren(axisLayer).map(node => node.text)).toEqual(['1', '2', '3', '4']);

    const existingEndpoint = lowerGuide(
      { type: 'axis', dimension: 'x', grid: { includeDomain: true } },
      {
        ...ctx,
        projectX: fakeScale(value => 40 + value * 40, [0, 2], [40, 120]),
        xTicks: { values: [0, 1, 2], labels: ['0', '1', '2'] },
      },
    );
    const coincidentEndpoints = lowerGuide(
      { type: 'axis', dimension: 'x', grid: { ticks: { values: [] }, includeDomain: true } },
      { ...ctx, projectX: fakeScale(() => 40, [0, 10], [40, 40]) },
    );
    const nonFiniteEndpoint = lowerGuide(
      { type: 'axis', dimension: 'x', grid: { ticks: { values: [5] }, includeDomain: true } },
      {
        ...ctx,
        projectX: fakeScale(value => (value === 0 ? Number.NaN : 40 + value * 40), [0, 10], [40, 440]),
      },
    );
    expect((existingEndpoint.gridLayer.children[0] as IRPath).children).toHaveLength(6);
    expect((coincidentEndpoints.gridLayer.children[0] as IRPath).children).toHaveLength(2);
    expect((nonFiniteEndpoint.gridLayer.children[0] as IRPath).children).toHaveLength(6);
  });

  it('轴网格 includeDomain 支持 band、point 与空刻度绘制边界', () => {
    const bandPath = lowerGuide(
      { type: 'axis', dimension: 'x', grid: { includeDomain: true, bandPosition: 0 } },
      {
        ...ctx,
        projectX: fakeBandScale({ A: 100, B: 200 }, 20, [90, 210]),
        xTicks: { values: ['A'], labels: ['A'] },
      },
    ).gridLayer.children[0] as IRPath;
    expect(bandPath.children).toHaveLength(4);
    expect(bandPath.children[0]).toEqual({ type: 'step', kind: 'move', to: [90, 10] });
    expect(bandPath.children[2]).toEqual({ type: 'step', kind: 'move', to: [210, 10] });

    const pointPath = lowerGuide(
      { type: 'axis', dimension: 'x', grid: { includeDomain: true } },
      { ...ctx, projectX: fakeBandScale({ A: 100, B: 200 }, 0, [90, 210]), xTicks: { values: ['A'], labels: ['A'] } },
    ).gridLayer.children[0] as IRPath;
    expect(pointPath.children).toHaveLength(6);
    expect(pointPath.children[0]).toEqual({ type: 'step', kind: 'move', to: [100, 10] });
    expect(pointPath.children[2]).toEqual({ type: 'step', kind: 'move', to: [90, 10] });
    expect(pointPath.children[4]).toEqual({ type: 'step', kind: 'move', to: [210, 10] });

    const emptyTicksGrid = lowerGuide(
      { type: 'axis', dimension: 'x', grid: { includeDomain: true } },
      { ...ctx, projectX: fakeScale(value => 40 + value * 40, [0, 1], [40, 440]), xTicks: { values: [], labels: [] } },
    ).gridLayer;
    expect(emptyTicksGrid).not.toBeNull();
    expect((emptyTicksGrid.children[0] as IRPath).children).toHaveLength(4);
  });

  it('次要网格独立路径、跳过主要重叠、不受 includeDomain 干扰且比较 bandPosition 实际位置', () => {
    const { axisLayer, gridLayer: withDomainGrid } = lowerGuide(
      {
        type: 'axis',
        dimension: 'x',
        grid: { ticks: { values: [1] }, includeDomain: true, minor: { ticks: { values: [0.5, 1.5] } } },
      },
      {
        ...ctx,
        projectX: fakeScale(value => 40 + value * 40, [0, 2], [40, 120]),
        xTicks: { values: [1], labels: ['1'] },
      },
    );
    const [domainMajor, domainMinor] = withDomainGrid.children as Array<IRPath>;
    expect(domainMajor.children).toHaveLength(6);
    expect(domainMinor.children).toHaveLength(4);
    expect(nodeChildren(axisLayer).map(node => node.text)).toEqual(['1']);

    const [majorGrid, minorGrid] = lowerGuide(
      {
        type: 'axis',
        dimension: 'x',
        grid: {
          ticks: { values: [0, 2] },
          minor: { ticks: { values: [0, 1, 2] }, stroke: '#e2e8f0', opacity: 0.08 },
        },
      },
      ctx,
    ).gridLayer.children as Array<IRPath>;
    expect(majorGrid.children).toHaveLength(4);
    expect(minorGrid.children).toHaveLength(2);
    expect(minorGrid.style?.stroke).toBe('#e2e8f0');
    expect(minorGrid.style?.opacity).toBe(0.08);

    const [bandMajor, bandMinor] = lowerGuide(
      {
        type: 'axis',
        dimension: 'x',
        grid: { bandPosition: 0, minor: { ticks: { values: ['A'] }, bandPosition: 1, stroke: '#cbd5e1' } },
      },
      { ...ctx, projectX: fakeBandScale({ A: 100 }, 20), xTicks: { values: ['A'], labels: ['A'] } },
    ).gridLayer.children as Array<IRPath>;
    expect(bandMajor.children[0]).toEqual({ type: 'step', kind: 'move', to: [90, 10] });
    expect(bandMinor.children[0]).toEqual({ type: 'step', kind: 'move', to: [110, 10] });
  });

  it('tickLabels:false、空刻度跳过网格、导轨默认样式与虚线偏移', () => {
    const noLabels = lowerGuide({ type: 'axis', dimension: 'x', tickLabels: false }, ctx).axisLayer;
    expect(noLabels.children).toHaveLength(2);
    expect((noLabels.children[0] as IRPath).type).toBe('path');
    expect(nodeChildren(noLabels)).toEqual([]);

    const emptyCtx: CartesianGuideContext = { ...ctx, xTicks: { values: [], labels: [] } };
    const empty = lowerGuide({ type: 'axis', dimension: 'x', grid: true }, emptyCtx);
    expect(empty.gridLayer).toBeNull();
    expect(empty.axisLayer).not.toBeNull();

    const { gridLayer, axisLayer } = lowerGuide({ type: 'axis', dimension: 'x', grid: true, title: 'Month' }, ctx);
    const layer = axisLayer;
    expect(layer.defaults?.path?.style?.stroke).toBe('currentColor');
    expect(layer.defaults?.node).toMatchObject({ style: { stroke: 'none', fill: 'none' }, layout: { padding: 0 } });
    expect(nodeChildren(layer).every(node => node.style?.font?.size === 11)).toBe(true);
    expect(nodeChildren(layer).map(node => node.text)).toEqual(['0', '1', '2', 'Month']);
    expect((gridLayer.children[0] as IRPath).style?.opacity).toBe(0.15);

    const dashed = lowerGuide(
      {
        type: 'axis',
        dimension: 'x',
        line: { dashPattern: [4, 2], dashOffset: 1.5 },
        ticks: { line: { dashPattern: [2, 2], dashOffset: -1 } },
        grid: { dashPattern: [1, 3], dashOffset: 3 },
      },
      ctx,
    );
    expect((dashed.axisLayer.children[0] as IRPath).style?.dashPattern).toEqual([4, 2]);
    expect((dashed.axisLayer.children[0] as IRPath).style?.dashOffset).toBe(1.5);
    expect((dashed.axisLayer.children[1] as IRPath).style?.dashPattern).toEqual([2, 2]);
    expect((dashed.axisLayer.children[1] as IRPath).style?.dashOffset).toBe(-1);
    expect((dashed.gridLayer.children[0] as IRPath).style?.dashPattern).toEqual([1, 3]);
    expect((dashed.gridLayer.children[0] as IRPath).style?.dashOffset).toBe(3);
  });

  it('轴线正向/负向箭头与端帽沿坐标轴方向下沉至 Path', () => {
    const posX = lowerGuide(
      {
        type: 'axis',
        dimension: 'x',
        line: { lineCap: 'round', arrow: { positive: { shape: 'stealth', length: 8 } } },
      },
      ctx,
    ).axisLayer.children[0] as IRPath;
    expect(posX.style?.lineCap).toBe('round');
    expect(posX.arrow).toEqual({ end: { shape: 'stealth', length: 8 } });

    const negX = lowerGuide({ type: 'axis', dimension: 'x', line: { arrow: { negative: true } } }, ctx).axisLayer
      .children[0] as IRPath;
    expect(negX.children[0]).toEqual({ type: 'step', kind: 'move', to: [40, 260] });
    expect(negX.children[1]).toEqual({ type: 'step', kind: 'line', to: [440, 260] });
    expect(negX.arrow).toEqual({ start: {} });

    const posY = lowerGuide(
      { type: 'axis', dimension: 'y', line: { arrow: { positive: { shape: 'stealth', length: 8 } } } },
      ctx,
    ).axisLayer.children[0] as IRPath;
    expect(posY.children[0]).toEqual({ type: 'step', kind: 'move', to: [40, 260] });
    expect(posY.children[1]).toEqual({ type: 'step', kind: 'line', to: [40, 10] });
    expect(posY.arrow).toEqual({ end: { shape: 'stealth', length: 8 } });
  });

  it('形状刻度统一复用 Core ShapeValue、渐进式透明度透传与 mark:false 隐藏刻度线', () => {
    const shaped = lowerGuide(
      {
        type: 'axis',
        dimension: 'x',
        tickLabels: false,
        ticks: {
          values: [0, 1],
          mark: {
            kind: 'shape',
            shape: { type: 'polygon', params: { sides: 3 } },
            size: 6,
            orientation: 'outward',
            fill: '#111',
          },
        },
      },
      ctx,
    ).axisLayer;
    expect(shaped.children.filter(child => child.type === 'path')).toHaveLength(1);
    const shapedNodes = nodeChildren(shaped);
    expect(shapedNodes).toHaveLength(3);
    expect(shapedNodes[0].shape).toEqual({ type: 'polygon', params: { sides: 3 } });
    expect(shapedNodes[0].layout?.padding).toBe(0);
    expect(shapedNodes[0].layout?.minimumSize).toEqual({ width: 6, height: 6 });
    expect(shapedNodes[0].style?.fill).toBe('#111');

    const inward = lowerGuide(
      {
        type: 'axis',
        dimension: 'x',
        tickLabels: false,
        ticks: {
          values: [1],
          mark: { kind: 'shape', shape: { type: 'polygon', params: { sides: 3 } }, size: 6, orientation: 'inward' },
        },
      },
      ctx,
    ).axisLayer;
    expect(nodeChildren(inward).find(node => JSON.stringify(node.shape).includes('polygon'))?.rotate).toBe(270);

    const custom = lowerGuide(
      {
        type: 'axis',
        dimension: 'x',
        tickLabels: false,
        ticks: {
          values: [0],
          mark: { kind: 'shape', shape: { type: 'polygon', params: { sides: 5 } }, width: 8, height: 6 },
        },
      },
      ctx,
    ).axisLayer;
    expect(nodeChildren(custom)[0]?.shape).toEqual({ type: 'polygon', params: { sides: 5 } });
    expect(nodeChildren(custom)[0]?.style?.fill).toBe('currentColor');
    expect(nodeChildren(custom)[0]?.layout?.minimumSize).toEqual({ width: 8, height: 6 });

    const styledSquare = lowerGuide(
      {
        type: 'axis',
        dimension: 'x',
        ticks: {
          values: [1],
          mark: {
            kind: 'shape',
            shape: 'rectangle',
            size: 6,
            fill: '#1e293b',
            stroke: '#94a3b8',
            strokeWidth: 1,
            dashPattern: [2, 1],
            dashOffset: 0.5,
            lineCap: 'round',
            lineJoin: 'round',
            opacity: { overall: 0.8, stroke: 0.5 },
          },
        },
        tickLabels: false,
      },
      ctx,
    ).axisLayer;
    expect(nodeChildren(styledSquare)[0].style).toEqual({
      fill: '#1e293b',
      stroke: '#94a3b8',
      strokeWidth: 1,
      dashPattern: [2, 1],
      dashOffset: 0.5,
      lineCap: 'round',
      lineJoin: 'round',
      opacity: { overall: 0.8, stroke: 0.5 },
    });

    const hiddenMarks = lowerGuide(
      { type: 'axis', dimension: 'x', tickLabels: false, ticks: { values: [0, 1], mark: false }, grid: true },
      ctx,
    );
    expect(hiddenMarks.axisLayer.children.filter(child => child.type === 'path')).toHaveLength(1);
    expect((hiddenMarks.gridLayer.children[0] as IRPath).children).toHaveLength(4);
  });

  it('刻度标签支持自动旋转、固定旋转优先、贪心隐藏、layout:false、旋转端点对齐与边界齐平', () => {
    const threeLabels = ['January', 'February', 'September'];
    const autoRotated = nodeChildren(
      lowerGuide(
        {
          type: 'axis',
          dimension: 'x',
          ticks: { values: [0, 1, 2] },
          tickLabels: { layout: { rotate: { angles: [0, -90] }, hide: false } },
        },
        { ...ctx, xTicks: { values: [0, 1, 2], labels: threeLabels } },
      ).axisLayer,
    ).filter(node => typeof node.text === 'string');
    expect(autoRotated).toHaveLength(3);
    expect(autoRotated.every(label => label.rotate === -90)).toBe(true);

    const fixedRotate = nodeChildren(
      lowerGuide(
        {
          type: 'axis',
          dimension: 'x',
          ticks: { values: [0, 1, 2] },
          tickLabels: { rotate: 0, layout: { rotate: { angles: [-90] }, hide: false } },
        },
        { ...ctx, xTicks: { values: [0, 1, 2], labels: threeLabels } },
      ).axisLayer,
    ).filter(node => typeof node.text === 'string');
    expect(fixedRotate.every(label => label.rotate === 0)).toBe(true);

    const fiveLabels = ['January', 'February', 'March', 'April', 'September'];
    const hidden = lowerGuide(
      {
        type: 'axis',
        dimension: 'x',
        ticks: { values: [0, 1, 2, 3, 4] },
        tickLabels: { layout: { rotate: false, hide: { strategy: 'greedy', preserveEnds: true } } },
        grid: true,
      },
      {
        ...ctx,
        projectX: fakeScale(value => 40 + value * 22),
        xTicks: { values: [0, 1, 2, 3, 4], labels: fiveLabels },
      },
    );
    const kept = nodeChildren(hidden.axisLayer).filter(node => fiveLabels.includes(String(node.text)));
    expect(kept.length).toBeLessThan(fiveLabels.length);
    expect(kept[0].text).toBe('January');
    expect(kept[kept.length - 1].text).toBe('September');
    expect((hidden.gridLayer.children[0] as IRPath).children).toHaveLength(10);

    const noLayout = nodeChildren(
      lowerGuide(
        { type: 'axis', dimension: 'x', ticks: { values: [0, 1, 2, 3, 4] }, tickLabels: { rotate: 0, layout: false } },
        { ...ctx, xTicks: { values: [0, 1, 2, 3, 4], labels: fiveLabels } },
      ).axisLayer,
    ).filter(node => fiveLabels.includes(String(node.text)));
    expect(noLayout.map(label => label.text)).toEqual(fiveLabels);

    const longLabels = ['January revenue', 'February revenue', 'March revenue'];
    const alignedCases: Array<[Parameters<typeof lowerGuide>[0]['tickLabels'], Array<number>, Array<string>]> = [
      [{ rotate: -90, layout: false }, [0, 1], longLabels.slice(0, 2)],
      [{ rotate: -90, layout: false }, [0], longLabels.slice(0, 1)],
      [{ layout: { rotate: { angles: [-90] }, hide: false } }, [0, 1, 2], longLabels],
    ];
    for (const [tickLabels, values, labels] of alignedCases) {
      const aligned = nodeChildren(
        lowerGuide({ type: 'axis', dimension: 'x', tickLabels }, { ...ctx, xTicks: { values, labels } }).axisLayer,
      ).filter(node => labels.includes(String(node.text)));
      expect(aligned.every(label => label.rotate === -90)).toBe(true);
      expect(aligned.every(label => (label.position as [number, number])[1] > 310)).toBe(true);
    }

    const flushed = lowerGuide(
      {
        type: 'axis',
        dimension: 'x',
        ticks: { values: [0, 10] },
        tickLabels: { layout: { rotate: false, hide: false, bounds: { overflow: 'flush' } } },
      },
      { ...ctx, xTicks: { values: [0, 10], labels: ['VeryLongStartLabel', 'VeryLongEndLabel'] } },
    ).axisLayer;
    expect((nodeByText(flushed, 'VeryLongStartLabel').position as [number, number])[0]).toBeGreaterThan(40);
    expect((nodeByText(flushed, 'VeryLongEndLabel').position as [number, number])[0]).toBeLessThan(440);
  });

  it('原点交叉、原点放置、轴 ID、非法 tickSide 与箭头端点刻度隐藏', () => {
    const originCtx: CartesianGuideContext = {
      ...ctx,
      xTicks: { values: [-1, 0, 1], labels: ['-1', '0', '1'] },
      yTicks: { values: [0, 4, 8], labels: ['0', '4', '8'] },
    };
    const { axisLayer: xAxisLayer } = lowerGuide(
      {
        type: 'axis',
        dimension: 'x',
        placement: { kind: 'origin', origin: 0, tickSide: 'bottom' },
        crossing: { value: 0, tick: 'hide', label: 'corner', corner: 'bottom-left' },
      },
      originCtx,
    );
    const { axisLayer: yAxisLayer } = lowerGuide(
      {
        type: 'axis',
        dimension: 'y',
        placement: { kind: 'origin', origin: 0, tickSide: 'left' },
        crossing: { value: 0, tick: 'hide', label: 'hide' },
      },
      originCtx,
    );
    expect((xAxisLayer.children[1] as IRPath).children).toHaveLength(4);
    expect((xAxisLayer.children[1] as IRPath).children).not.toContainEqual({
      type: 'step',
      kind: 'move',
      to: [40, 260],
    });
    expect((yAxisLayer.children[1] as IRPath).children).toHaveLength(4);
    expect(nodeChildren(yAxisLayer).filter(node => node.text === '0')).toHaveLength(0);
    const xOriginLabel = nodeByText(xAxisLayer, '0');
    expect((xOriginLabel.position as [number, number])[0]).toBeLessThan(40);
    expect((xOriginLabel.position as [number, number])[1]).toBeGreaterThan(260);

    const endpointCtx: CartesianGuideContext = { ...ctx, xTicks: { values: [0, 5, 10], labels: ['0', '5', '10'] } };
    for (const ticks of [{ endpoint: { distance: 12 } }, undefined] as const) {
      const { axisLayer, gridLayer } = lowerGuide(
        {
          type: 'axis',
          dimension: 'x',
          line: { arrow: { positive: { length: 8 } } },
          ...(ticks ? { ticks } : {}),
          grid: true,
        },
        endpointCtx,
      );
      const tickPath = axisLayer.children[1] as IRPath;
      expect(tickPath.children).toHaveLength(4);
      expect(tickPath.children).not.toContainEqual({ type: 'step', kind: 'move', to: [440, 260] });
      expect(nodeChildren(axisLayer).map(label => label.text)).toContain('10');
      expect((gridLayer.children[0] as IRPath).children).toHaveLength(6);
    }

    const originTop = lowerGuide(
      { type: 'axis', dimension: 'x', placement: { kind: 'origin', origin: 9, tickSide: 'top', offset: 2 } },
      ctx,
    ).axisLayer;
    expect((originTop.children[0] as IRPath).children[0]).toEqual({ type: 'step', kind: 'move', to: [40, 33] });
    expect((originTop.children[0] as IRPath).children[1]).toEqual({ type: 'step', kind: 'line', to: [440, 33] });
    expect((originTop.children[1] as IRPath).children[1]).toEqual({ type: 'step', kind: 'line', to: [40, 27] });

    expect(lowerGuide({ type: 'axis', dimension: 'x', id: 'xAxis' }, ctx).axisLayer.id).toBe('xAxis');
    expect(() =>
      lowerGuide({ type: 'axis', dimension: 'x', placement: { kind: 'origin', tickSide: 'left' } }, ctx),
    ).toThrow(/tickSide/);
  });
});

describe('管线导轨编排与自定义坐标轴', () => {
  it('z-order 按网格 → 标记 → 轴排列，且完整场景可编译', () => {
    const spec = guidedSpec([
      { type: 'axis', dimension: 'x' },
      { type: 'axis', dimension: 'y', grid: true },
    ]);
    const outer = expandOf(spec);

    expect(outer.children).toHaveLength(5);
    expect(((outer.children[0] as IRScope).children[0] as IRPath).style?.opacity).toBe(0.15);
    expect(((outer.children[1] as IRScope).children[0] as IRPath).style?.opacity).toBe(0.15);
    expect((outer.children[4] as IRScope).defaults?.node?.style?.stroke).toBe('none');

    const scene = compileTestResult(
      { version: 1, type: 'scene', children: [spec] },
      { composites: createPlotCompositeDefinitions({ sales: SALES }, { layout: { width: 480, height: 300 } }) },
    ).scene;
    expect(scene.primitives.length).toBeGreaterThan(0);
  });

  it('重复轴放置与标准化默认刻度侧重复的原点轴均被拒绝', () => {
    expect(() =>
      expandOf(
        guidedSpec([
          { type: 'axis', dimension: 'y' },
          { type: 'axis', dimension: 'y' },
        ]),
      ),
    ).toThrow(/placement/);

    expect(() =>
      expandOf(
        guidedSpec([
          { type: 'axis', dimension: 'x', placement: { kind: 'origin', origin: 0 } },
          { type: 'axis', dimension: 'x', placement: { kind: 'origin', origin: 0, tickSide: 'bottom' } },
        ]),
      ),
    ).toThrow(/duplicate axis/);
  });

  it('显式值域下坐标轴线与刻度对齐，且网格复用按密度采样后的可见刻度并去重主题端点', () => {
    const rangeSpec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'sales' },
      scales: [
        { type: 'linear', name: 'xMonth', range: [100, 200] },
        { type: 'linear', name: 'yRevenue', range: [200, 0] },
      ],
      coordinate: { type: 'cartesian2D', x: 'xMonth', y: 'yRevenue' },
      marks: [
        { type: 'path', encodings: { order: 'month', position: { x: { field: 'month' }, y: { field: 'revenue' } } } },
      ],
      guides: [{ type: 'axis', dimension: 'x' }],
    });
    const rangeOuter = expandOf(rangeSpec);
    const axisLine = ((rangeOuter.children[rangeOuter.children.length - 1] as IRScope).children[0] as IRPath).children;
    expect((axisLine[0] as { to: [number, number] }).to[0]).toBe(100);
    expect((axisLine[1] as { to: [number, number] }).to[0]).toBe(200);

    const sampledOuter = expandOf(
      guidedSpec([
        {
          type: 'axis',
          dimension: 'x',
          grid: true,
          ticks: { values: [0, 0.5, 1, 1.5, 2], density: { kind: 'sample', maxCount: 3 } },
        },
      ]),
    );
    expect(((sampledOuter.children[0] as IRScope).children[0] as IRPath).children).toHaveLength(6);
  });

  it('preserveEnds: false 下两个重叠刻度标签按贪心策略隐藏其一', () => {
    const collectNodes = (child: IRChild): Array<IRNode> =>
      child.type === 'node'
        ? [child as IRNode]
        : child.type === 'scope'
          ? (child as IRScope).children.flatMap(collectNodes)
          : [];
    const twoLabelSpec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      scales: [
        { type: 'linear', name: 'x', domain: [0, 1], domainPadding: 0 },
        { type: 'linear', name: 'y', domain: [0, 10], domainPadding: 0 },
      ],
      coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
      marks: [{ type: 'point', encodings: { position: { x: { field: 'x' }, y: { field: 'y' } } } }],
      guides: [
        {
          type: 'axis',
          dimension: 'x',
          ticks: { values: [0, 1] },
          tickLabels: {
            format: '.6f',
            layout: { rotate: false, hide: { strategy: 'greedy', preserveEnds: false } },
          },
        },
      ],
    });
    const lowered = lowerPlotCandidate(
      twoLabelSpec,
      { d: [{ x: 0, y: 5 }] },
      {
        layout: { width: 40, height: 100, margin: { left: 5, right: 5, top: 5, bottom: 20 } },
        textMeasurer: measureLabel,
      },
    );
    expect(collectNodes(lowered.child).filter(node => typeof node.text === 'string')).toHaveLength(1);
  });

  it('自定义坐标系轴支持字符串与数值 band 刻度、拒绝显式 grid 与非 auto 放置', () => {
    const collectNodes = (child: IRChild): Array<IRNode> =>
      child.type === 'node'
        ? [child as IRNode]
        : child.type === 'scope'
          ? (child as IRScope).children.flatMap(collectNodes)
          : [];
    const collectPaths = (child: IRChild): Array<IRPath> =>
      child.type === 'path'
        ? [child as IRPath]
        : child.type === 'scope'
          ? (child as IRScope).children.flatMap(collectPaths)
          : [];
    const collectScopes = (child: IRChild): Array<IRScope> =>
      child.type === 'scope' ? [child as IRScope, ...(child as IRScope).children.flatMap(collectScopes)] : [];

    const customCoord = defineCoordinate({
      type: 'custom-axis-band',
      roles: ['x', 'y'],
      schema: strictObject({
        type: literal('custom-axis-band'),
        x: NonBlankStringSchema.optional(),
        y: string().optional(),
      }),
      layout: (_coord, coordCtx) => ({
        plotArea: { x: 40, y: 20, width: coordCtx.size.width - 60, height: coordCtx.size.height - 60 },
        ranges: {
          x: [40, coordCtx.size.width - 20],
          y: [coordCtx.size.height - 40, 20],
        },
      }),
      createFrame: (_coord, _layout, coordCtx) => {
        const xScale = coordCtx.scales.x!;
        const yScale = coordCtx.scales.y!;
        const mapRoles = ([x, y]: ReadonlyArray<unknown>): ReadonlyArray<number> | null => {
          const px = xScale.map(x);
          const py = yScale.map(y);
          return Number.isFinite(px) && Number.isFinite(py) ? [px, py] : null;
        };
        const projectPoint = ([px, py]: ReadonlyArray<number>): [number, number] => [px, py];
        return createCoordinateFrame(
          'custom-axis-band',
          { x: { scale: xScale }, y: { scale: yScale } },
          {
            mapRoles,
            projectPoint,
          },
        );
      },
    });

    const stringBandSpec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      scales: [
        { type: 'band', name: 'bx' },
        { type: 'linear', name: 'ly', domain: [0, 10], domainPadding: 0 },
      ],
      coordinate: { type: 'custom-axis-band', x: 'bx', y: 'ly' },
      marks: [
        {
          type: 'point',
          properties: { autoPadding: false },
          encodings: { position: { x: { field: 'cat' }, y: { field: 'v' } } },
        },
      ],
      guides: [{ type: 'axis', dimension: 'x' }],
    });
    const stringBandLowered = lowerPlotCandidate(
      stringBandSpec,
      {
        d: [
          { cat: 'Alpha', v: 2 },
          { cat: 'Beta', v: 8 },
        ],
      },
      {
        layout: { width: 320, height: 220 },
        definitions: { coordinates: [customCoord] },
        textMeasurer: measureLabel,
        provenance: true,
      },
    );
    const axisScopes = collectScopes(stringBandLowered.child).filter(scope => scope.meta?.layer === 'axis');
    expect(axisScopes).toHaveLength(1);
    expect(collectNodes(axisScopes[0]).map(node => node.text)).toEqual(['Alpha', 'Beta']);

    const numericBandSpec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      scales: [
        { type: 'band', name: 'x', domain: [10, 20] },
        { type: 'linear', name: 'y', domain: [0, 10], domainPadding: 0 },
      ],
      coordinate: { type: 'custom-axis-band', x: 'x', y: 'y' },
      marks: [{ type: 'point', encodings: { position: { x: { field: 'x' }, y: { field: 'y' } } } }],
      guides: [{ type: 'axis', dimension: 'x' }],
    });
    const numericRows = [
      { x: 10, y: 3 },
      { x: 20, y: 7 },
    ];
    const numericLowered = lowerPlotCandidate(
      numericBandSpec,
      { d: numericRows },
      { layout: { width: 300, height: 220 }, definitions: { coordinates: [customCoord] }, textMeasurer: measureLabel },
    );
    const tickPath = collectPaths(numericLowered.child).find(path => path.children.length >= 4);
    expect(tickPath).toBeDefined();
    if (tickPath) {
      const m = tickPath.children.at(0);
      const l = tickPath.children.at(1);
      if (m?.kind === 'move' && l?.kind === 'line' && Array.isArray(m.to) && Array.isArray(l.to)) {
        expect(Math.hypot(l.to[0] - m.to[0], l.to[1] - m.to[1])).toBeGreaterThan(1);
      }
    }

    const defaultGridLowered = lowerPlotCandidate(
      PlotSchema.parse({ ...numericBandSpec, guides: [{ type: 'axis', dimension: 'x', grid: true }] }),
      { d: numericRows },
      {
        layout: { width: 300, height: 220 },
        definitions: { coordinates: [customCoord] },
        textMeasurer: measureLabel,
        provenance: true,
      },
    );
    const defaultGridScopes = collectScopes(defaultGridLowered.child).filter(scope => scope.meta?.layer === 'grid');
    expect(defaultGridScopes).toHaveLength(1);
    expect(collectPaths(defaultGridScopes[0]).length).toBeGreaterThan(0);

    const noGridCoord = defineCoordinate({
      type: 'custom-axis-no-grid',
      roles: ['x', 'y'],
      schema: strictObject({
        type: literal('custom-axis-no-grid'),
        x: NonBlankStringSchema.optional(),
        y: string().optional(),
      }),
      layout: (coord, coordCtx) => customCoord.layout({ ...coord, type: 'custom-axis-band' }, coordCtx),
      createFrame: (coord, layout, coordCtx) => ({
        ...customCoord.createFrame({ ...coord, type: 'custom-axis-band' }, layout, coordCtx),
        type: 'custom-axis-no-grid',
        projectSegment: null,
      }),
    });
    expect(() =>
      lowerPlotCandidate(
        PlotSchema.parse({
          ...numericBandSpec,
          coordinate: { type: 'custom-axis-no-grid', x: 'x', y: 'y' },
          guides: [{ type: 'axis', dimension: 'x', grid: true }],
        }),
        { d: numericRows },
        {
          layout: { width: 300, height: 220 },
          definitions: { coordinates: [noGridCoord] },
          textMeasurer: measureLabel,
        },
      ),
    ).toThrow(/does not render grid lines/);
    expect(() =>
      lowerPlotCandidate(
        PlotSchema.parse({
          ...numericBandSpec,
          guides: [{ type: 'axis', dimension: 'x', placement: { kind: 'side', side: 'bottom' } }],
        }),
        { d: numericRows },
        {
          layout: { width: 300, height: 220 },
          definitions: { coordinates: [customCoord] },
          textMeasurer: measureLabel,
        },
      ),
    ).toThrow(/not supported for custom axes/i);
  });

  it('cartesian2D 轴标题与可见刻度标签同文且超界时不触发 2D 额外留白，且溢出检测不重复调用 textMeasurer', () => {
    const baseSpec = (withSameTextTitle: boolean): IRPlot =>
      PlotSchema.parse({
        namespace: 'plot',
        type: 'plot',
        width: 240,
        height: 180,
        data: { reference: 'd' },
        scales: [
          { type: 'linear', name: 'xs', domain: [0, 10], domainPadding: 0 },
          { type: 'linear', name: 'ys', domain: [0, 10], domainPadding: 0 },
        ],
        coordinate: { type: 'cartesian2D', x: 'xs', y: 'ys' },
        marks: [
          {
            type: 'point',
            properties: { autoPadding: false },
            encodings: { position: { x: { field: 'x' }, y: { field: 'y' } } },
          },
        ],
        guides: [
          {
            type: 'axis',
            dimension: 'x',
            ticks: { values: [0, 10] },
            ...(withSameTextTitle
              ? {
                  title: {
                    text: '10',
                    placement: 'at-end',
                    shift: { tangent: 120 },
                  },
                }
              : {}),
          },
          { type: 'axis', dimension: 'y', ticks: { values: [0, 10] } },
        ],
      });

    const data = {
      d: [
        { x: 0, y: 0 },
        { x: 10, y: 10 },
      ],
    };
    const withoutTitle = lowerPlotCandidate(baseSpec(false), data, {
      layout: { width: 240, height: 180 },
      textMeasurer: measureLabel,
    });
    const withTitle = lowerPlotCandidate(baseSpec(true), data, {
      layout: { width: 240, height: 180 },
      textMeasurer: measureLabel,
    });

    // 与刻度标签同文 ("10") 的轴标题即使被向右 shift 120px 超出画布，也不应收缩 plotArea（严格仅检测 tickLabels）
    const rangeWithout = frameByScopeOf(withoutTitle.plan).get('root')?.roles.x.scale?.range;
    const rangeWith = frameByScopeOf(withTitle.plan).get('root')?.roles.x.scale?.range;
    expect(rangeWith).toEqual(rangeWithout);

    // 验证 cartesian2D 内部溢出检测直接消费 AxisTextLayout.size，不额外调用 textMeasurer
    let measureCalls = 0;
    const countingMeasurer = (input: Parameters<typeof measureLabel>[0]) => {
      measureCalls += 1;
      return measureLabel(input);
    };
    const singlePassSpec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      width: 320,
      height: 220,
      data: { reference: 'd' },
      scales: [
        { type: 'linear', name: 'xs', domain: [0, 10], domainPadding: 0 },
        { type: 'linear', name: 'ys', domain: [0, 10], domainPadding: 0 },
      ],
      coordinate: { type: 'cartesian2D', x: 'xs', y: 'ys' },
      marks: [
        {
          type: 'point',
          properties: { autoPadding: false },
          encodings: { position: { x: { field: 'x' }, y: { field: 'y' } } },
        },
      ],
      guides: [
        { type: 'axis', dimension: 'x', ticks: { values: [0, 10] } },
        { type: 'axis', dimension: 'y', ticks: { values: [0, 10] } },
      ],
    });
    lowerPlotCandidate(singlePassSpec, data, {
      layout: { width: 320, height: 220 },
      textMeasurer: countingMeasurer,
    });
    // 初始边距、溢出收敛、最终组装分别测量 4 个标签，溢出检测本身不重复测量
    expect(measureCalls).toBe(12);
  });

  const collectTextPrimitives = (
    primitives: ReadonlyArray<{ type: string; children?: ReadonlyArray<unknown> }>,
  ): Array<{ x: number; y: number; measuredWidth: number; measuredHeight: number; lines: Array<{ text: string }> }> =>
    primitives.flatMap(primitive =>
      primitive.type === 'group' && Array.isArray(primitive.children)
        ? collectTextPrimitives(primitive.children as Array<{ type: string; children?: ReadonlyArray<unknown> }>)
        : primitive.type === 'text'
          ? [
              primitive as unknown as {
                x: number;
                y: number;
                measuredWidth: number;
                measuredHeight: number;
                lines: Array<{ text: string }>;
              },
            ]
          : [],
    );

  it('cartesian2D 溢出留白与 Core 节点居中文本块对齐一致（含 start / end 与旋转刻度标签）', () => {
    for (const config of [
      { textAlign: 'start' as const, rotate: 0 },
      { textAlign: 'end' as const, rotate: 0 },
      { textAlign: 'start' as const, rotate: -30 },
    ]) {
      const spec = PlotSchema.parse({
        namespace: 'plot',
        type: 'plot',
        width: 240,
        height: 180,
        data: { reference: 'd' },
        scales: [
          { type: 'linear', name: 'xs', domain: [0, 10], domainPadding: 0 },
          { type: 'linear', name: 'ys', domain: [0, 10], domainPadding: 0 },
        ],
        coordinate: { type: 'cartesian2D', x: 'xs', y: 'ys' },
        marks: [
          {
            type: 'point',
            properties: { autoPadding: false },
            encodings: { position: { x: { field: 'x' }, y: { field: 'y' } } },
          },
        ],
        guides: [
          {
            type: 'axis',
            dimension: 'x',
            ticks: { values: [0, 10] },
            tickLabels: {
              textAlign: config.textAlign,
              ...(config.rotate !== 0 ? { rotate: config.rotate } : {}),
              layout: false,
            },
          },
          { type: 'axis', dimension: 'y', tickLabels: false },
        ],
      });

      const compiled = compileTestResult(
        { version: 1, type: 'scene', children: [spec] },
        {
          composites: createPlotCompositeDefinitions({
            d: [
              { x: 0, y: 0 },
              { x: 10, y: 10 },
            ],
          }),
          measureText: (text, font) => ({ width: text.length * font.size * 2.5, height: font.size }),
          padding: 0,
        },
      );
      const texts = collectTextPrimitives(compiled.scene.primitives);
      expect(texts.length).toBeGreaterThanOrEqual(2);
      // Core 居中布局文本块在 start/end 对齐且含旋转时，留白收敛后场景整体水平外框保持在 [0, 240] 画布范围内
      expect(compiled.scene.layout.x).toBeGreaterThanOrEqual(-1);
      expect(compiled.scene.layout.x + compiled.scene.layout.width).toBeLessThanOrEqual(241);
    }
  });

  it('作者显式声明 guide.ticks.values 优先于区间图元边界推导刻度', () => {
    const spec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      width: 320,
      height: 200,
      data: { reference: 'd' },
      scales: [
        { type: 'linear', name: 'x', domain: [0, 10], domainPadding: 0 },
        { type: 'linear', name: 'y', domain: [0, 10], domainPadding: 0 },
      ],
      coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
      marks: [
        {
          type: 'interval',
          encodings: {
            position: { x: { field: 'label' }, y: { field: 'v' } },
            bounds: { x: { from: { field: 'lo' }, to: { field: 'hi' } } },
          },
        },
      ],
      guides: [{ type: 'axis', dimension: 'x', ticks: { values: [0, 5, 10] }, grid: true }],
    });
    const compiled = compileTestResult(
      { version: 1, type: 'scene', children: [spec] },
      {
        composites: createPlotCompositeDefinitions({
          d: [
            { lo: 0, hi: 4, label: 'Bin A', v: 4 },
            { lo: 4, hi: 10, label: 'Bin B', v: 8 },
          ],
        }),
        padding: 0,
      },
    );
    const labelTexts = collectTextPrimitives(compiled.scene.primitives).flatMap(text =>
      text.lines.map(line => line.text),
    );
    expect(labelTexts).toEqual(['0', '5', '10']);
    expect(labelTexts).not.toContain('Bin A');
  });
});
