import type { IRNode } from '@retikz/core';
import { describe, expect, it } from 'vitest';

import type { CoordinateAxisDescriptor, CoordinateLayoutContext, PositionScale } from '../../src/contract';
import { lowerPlotCandidate } from '../../src/pipeline/lower';
import { layoutCartesian1DCoordinate, layoutCartesian2DCoordinate } from '../../src/providers';
import type { IRPlotAxisGuide } from '../../src/schemas';
import { PlotSchema } from '../../src/schemas';
import { measureLabel } from '../helpers/text-measurement';

const linearScale = (domain: [number, number], range: [number, number]): PositionScale => {
  const [d0, d1] = domain;
  const [r0, r1] = range;
  const span = d1 - d0 || 1;
  return {
    map: value => r0 + ((Number(value) - d0) / span) * (r1 - r0),
    domain,
    range,
    bandwidth: 0,
    step: 0,
    continuity: 'continuous',
    ticks: () => ({ values: domain, labels: domain.map(String) }),
    tickKind: 'continuous',
  };
};

const axisDescriptor = (
  guide: IRPlotAxisGuide,
  values: Array<number>,
  labels?: Array<string>,
): CoordinateAxisDescriptor => {
  const tickSet = { values, labels: labels ?? values.map(String) };
  return { guide, candidateTicks: tickSet, visibleTicks: tickSet };
};

const layout2D = (overrides: Partial<CoordinateLayoutContext> = {}) => {
  const size = overrides.size ?? { width: 480, height: 300 };
  const result = layoutCartesian2DCoordinate({
    size,
    fontSize: 11,
    reserve: { top: 0, right: 0, bottom: 0, left: 0 },
    scales: {
      x: linearScale([0, 100], [0, size.width]),
      y: linearScale([0, 100], [size.height, 0]),
    },
    axes: [],
    textMeasurer: measureLabel,
    ...overrides,
  });
  const margins = {
    top: result.plotArea.y,
    left: result.plotArea.x,
    right: size.width - result.plotArea.x - result.plotArea.width,
    bottom: size.height - result.plotArea.y - result.plotArea.height,
  };
  return { ...result, margins };
};

describe('layoutCartesian2DCoordinate（契约与单调收敛）', () => {
  it('无轴时占满整个可用区域', () => {
    const { margins, plotArea } = layout2D();

    expect(margins).toEqual({ top: 0, right: 0, bottom: 0, left: 0 });
    expect(plotArea).toEqual({ x: 0, y: 0, width: 480, height: 300 });
  });

  it('绘图区为 x、y 轴刻度标签单调预留内缩空间并随标签宽度与字号调整', () => {
    const both = layout2D({
      axes: [
        axisDescriptor({ type: 'axis', dimension: 'x' }, [0, 100], ['0', '2']),
        axisDescriptor({ type: 'axis', dimension: 'y' }, [0, 100], ['9', '14']),
      ],
    });
    expect(both.plotArea.x).toBeGreaterThan(0);
    expect(both.plotArea.width).toBeLessThan(480);
    expect(both.plotArea.height).toBeLessThan(300);

    const shortY = layout2D({
      axes: [axisDescriptor({ type: 'axis', dimension: 'y' }, [50], ['1'])],
    });
    const longY = layout2D({
      axes: [axisDescriptor({ type: 'axis', dimension: 'y' }, [50], ['100000'])],
    });
    expect(longY.margins.left).toBeGreaterThan(shortY.margins.left);

    const onlyX = layout2D({
      axes: [axisDescriptor({ type: 'axis', dimension: 'x' }, [0, 100], ['0', '2'])],
    });
    expect(onlyX.margins.bottom).toBeGreaterThan(0);
    expect(onlyX.margins.left).toBe(0);

    const smallFont = layout2D({
      fontSize: 11,
      axes: [axisDescriptor({ type: 'axis', dimension: 'x' }, [50], ['0'])],
    });
    const bigFont = layout2D({
      fontSize: 20,
      axes: [axisDescriptor({ type: 'axis', dimension: 'x' }, [50], ['0'])],
    });
    expect(bigFont.margins.bottom).toBeGreaterThan(smallFont.margins.bottom);
  });

  it('显式 margin 锁定指定边且不因溢出扩展，reserve 逐边作为省略边硬下界', () => {
    const locked = layout2D({
      axes: [axisDescriptor({ type: 'axis', dimension: 'y' }, [50], ['VeryLongUnclampedLabel'])],
      margin: { left: 20 },
    });
    expect(locked.margins.left).toBe(20);

    const reserved = layout2D({
      reserve: { top: 10, right: 40, bottom: 20, left: 30 },
      margin: { left: 50 },
    });
    expect(reserved.margins).toEqual({ top: 10, right: 40, bottom: 20, left: 50 });
    expect(reserved.plotArea).toEqual({ x: 50, y: 10, width: 390, height: 270 });
  });

  it('非法或过大边距立即抛出错误', () => {
    expect(() => layout2D({ margin: { left: 300, right: 300 } })).toThrow(/margins|plot area/i);
    expect(() => layout2D({ margin: { top: 200, bottom: 200 } })).toThrow(/margins|plot area/i);
    expect(() => layout2D({ margin: { left: Number.NaN } })).toThrow(/margin/);
    expect(() => layout2D({ margin: { left: -50 } })).toThrow(/margin/);
  });

  it('tickLabels: false 时仍按可见刻度线长度预留外侧边空间', () => {
    const hiddenTop = layout2D({
      size: { width: 400, height: 300 },
      axes: [
        axisDescriptor(
          { type: 'axis', dimension: 'x', placement: { kind: 'side', side: 'top' }, tickLabels: false },
          [0, 100],
        ),
      ],
    });
    expect(hiddenTop.margins.bottom).toBe(0);
    expect(hiddenTop.margins.top).toBeGreaterThan(0);

    const edgeTop = layout2D({
      size: { width: 400, height: 300 },
      axes: [
        axisDescriptor(
          {
            type: 'axis',
            dimension: 'x',
            placement: { kind: 'edge', edge: 'top' },
            ticks: { mark: { kind: 'line', length: 12 } },
            tickLabels: false,
          },
          [0, 100],
        ),
      ],
    });
    expect(edgeTop.margins.top).toBe(12);
    expect(edgeTop.margins.bottom).toBe(0);
  });

  it('首轮不叠加未避让静态估算：小画布宽 100 配宽 120 左标签经 rotate: -90 正常收敛不误杀', () => {
    const result = layout2D({
      size: { width: 100, height: 200 },
      axes: [
        axisDescriptor(
          { type: 'axis', dimension: 'y', tickLabels: { rotate: -90, layout: false } },
          [50],
          ['WideLabel'],
        ),
      ],
      textMeasurer: () => ({ width: 120, height: 12 }),
    });
    expect(result.plotArea.width).toBeGreaterThan(50);
    expect(result.margins.left).toBeCloseTo(6 + 4 + 12, 6);
  });

  it('原点轴刻度标签贴边越界时扩展未锁定边，显式 margin 锁边不扩展', () => {
    const autoOrigin = layout2D({
      size: { width: 200, height: 120 },
      axes: [
        axisDescriptor(
          { type: 'axis', dimension: 'x', placement: { kind: 'origin', origin: 0, tickSide: 'bottom' } },
          [50],
          ['0'],
        ),
      ],
    });
    expect(autoOrigin.margins.bottom).toBeGreaterThan(0);

    const lockedOrigin = layout2D({
      size: { width: 200, height: 120 },
      margin: { bottom: 4 },
      axes: [
        axisDescriptor(
          { type: 'axis', dimension: 'x', placement: { kind: 'origin', origin: 0, tickSide: 'bottom' } },
          [50],
          ['0'],
        ),
      ],
    });
    expect(lockedOrigin.margins.bottom).toBe(4);
  });

  it('T12: 宽 100 画布 + 刻度 [0..4] + minGap: 20，自动范围收敛重抽为 [0, 2, 4]，显式 scale.range: [0, 100] 经 fixedRangeRoles 各轮与终段均保留全部五项', () => {
    const buildSpec = (explicitRange: boolean) =>
      PlotSchema.parse({
        namespace: 'plot',
        type: 'plot',
        width: 100,
        height: 120,
        data: { reference: 'd' },
        scales: [
          {
            type: 'linear',
            name: 'x',
            domain: [0, 4],
            domainPadding: 0,
            ...(explicitRange ? { range: [0, 100] as [number, number] } : {}),
          },
          { type: 'linear', name: 'y', domain: [0, 10], domainPadding: 0 },
        ],
        coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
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
            ticks: { values: [0, 1, 2, 3, 4], density: { kind: 'sample', minGap: 20 } },
            tickLabels: { layout: false },
          },
          {
            type: 'axis',
            dimension: 'y',
            ticks: { values: [5] },
            tickLabels: { layout: false },
          },
        ],
      });

    const data = {
      d: [
        { x: 0, y: 0 },
        { x: 4, y: 10 },
      ],
    };
    // y 标签宽 30 + tick 6 + gap 4 = left 40 → 自动 x 跨度收缩至 60（相邻步长 15 < 20 → 仅保留 [0, 2, 4]）
    const measurer = (input: Parameters<typeof measureLabel>[0]) =>
      input.text === '5' ? { width: 30, height: 10 } : { width: 8, height: 10 };

    const collectXTexts = (explicitRange: boolean) => {
      const lowered = lowerPlotCandidate(buildSpec(explicitRange), data, {
        layout: { width: 100, height: 120 },
        textMeasurer: measurer,
      });
      const collect = (node: unknown): Array<string> => {
        if (!node || typeof node !== 'object') return [];
        const item = node as { type?: string; text?: unknown; children?: ReadonlyArray<unknown> };
        if (item.type === 'node' && typeof item.text === 'string' && item.text !== '5') return [item.text];
        if (item.type === 'scope' && item.children) return item.children.flatMap(collect);
        return [];
      };
      return { labels: collect(lowered.child), plan: lowered.plan };
    };

    const autoResult = collectXTexts(false);
    expect(autoResult.labels).toEqual(['0', '2', '4']);

    const explicitResult = collectXTexts(true);
    expect(explicitResult.labels).toEqual(['0', '1', '2', '3', '4']);
  });

  it('T12: 首段消费 ctx.roleRanges 对齐轴线跨度，耗尽空间抛 RetikzPlotError', () => {
    // 宽 200，ctx.roleRanges.x = [0, 120] 使右端刻度在 120 不越界，若忽略 roleRanges 误用 200 则会触发右溢
    const cropped = layout2D({
      size: { width: 200, height: 120 },
      roleRanges: { x: [0, 120] },
      scales: {
        x: linearScale([0, 100], [0, 120]),
        y: linearScale([0, 100], [120, 0]),
      },
      fixedRangeRoles: ['x'],
      axes: [axisDescriptor({ type: 'axis', dimension: 'x', tickLabels: { layout: false } }, [100], ['WideEnd'])],
      textMeasurer: () => ({ width: 80, height: 10 }),
    });
    expect(cropped.margins.right).toBe(0);

    // 极端超大标签耗尽可用画布时抛 RetikzPlotError
    expect(() =>
      layout2D({
        size: { width: 60, height: 60 },
        axes: [axisDescriptor({ type: 'axis', dimension: 'y', tickLabels: { layout: false } }, [50], ['Huge'])],
        textMeasurer: () => ({ width: 80, height: 12 }),
      }),
    ).toThrow(/margins|plot area|exceed/i);
  });

  it('cartesian2D 双同维坐标轴保留各自独立 ticks 与 format', () => {
    const spec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      scales: [
        { type: 'linear', name: 'x', domain: [0, 100], domainPadding: 0 },
        { type: 'linear', name: 'y', domain: [0, 100], domainPadding: 0 },
      ],
      coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
      marks: [{ type: 'point', encodings: { position: { x: { field: 'x' }, y: { field: 'y' } } } }],
      guides: [
        {
          type: 'axis',
          dimension: 'x',
          placement: { kind: 'side', side: 'bottom' },
          ticks: { values: [0, 50, 100] },
          tickLabels: { format: '.0f' },
        },
        {
          type: 'axis',
          dimension: 'x',
          placement: { kind: 'side', side: 'top' },
          ticks: { values: [25, 75] },
          tickLabels: { format: '.1f' },
        },
      ],
    });

    const result = lowerPlotCandidate(
      spec,
      { d: [{ x: 10, y: 20 }] },
      { layout: { width: 400, height: 300 }, textMeasurer: measureLabel },
    );
    const collectTexts = (node: unknown): Array<string> => {
      if (!node || typeof node !== 'object') return [];
      const item = node as { type?: string; text?: unknown; children?: ReadonlyArray<unknown> };
      if (item.type === 'node' && typeof (item as IRNode).text === 'string') return [(item as IRNode).text as string];
      if (item.type === 'scope' && item.children) return item.children.flatMap(collectTexts);
      return [];
    };
    const labels = collectTexts(result.child);
    expect(labels).toEqual(expect.arrayContaining(['0', '50', '100', '25.0', '75.0']));
  });

  it('R1/R2 回归 (B1/B2/B3/T12): 1D/2D 固定跨度与 roleRanges 不压垮画布、扁矩形形状刻度含标签精确净距、2D 长标题不压绘图区', () => {
    // 1. R2-B1: 1D 水平轴固定 x 范围 [0, 100] + 末端 70×10 标签，增加 right 留白不移动刻度故零灵敏度不压垮画布
    const res1D = layoutCartesian1DCoordinate('horizontal', {
      size: { width: 100, height: 120 },
      fontSize: 12,
      reserve: { top: 0, right: 0, bottom: 0, left: 0 },
      scales: { x: linearScale([0, 100], [0, 100]) },
      fixedRangeRoles: ['x'],
      axes: [axisDescriptor({ type: 'axis', dimension: 'x', tickLabels: { layout: false } }, [100], ['End'])],
      textMeasurer: () => ({ width: 70, height: 10 }),
    });
    expect(res1D.plotArea.width).toBeCloseTo(100, 6);

    // 2. R2-B1: 2D 100×60 画布 + roleRanges.y = [60, 0] + 底轴 30×16 标签，y 跨度被 guide 锁定不反复累加 bottom 崩溃
    const lockedRoleRange2D = layout2D({
      size: { width: 100, height: 60 },
      roleRanges: { y: [60, 0] },
      axes: [axisDescriptor({ type: 'axis', dimension: 'x', tickLabels: { layout: false } }, [50], ['Bottom'])],
      textMeasurer: () => ({ width: 30, height: 16 }),
    });
    expect(lockedRoleRange2D.margins.bottom).toBe(0);
    expect(lockedRoleRange2D.plotArea.height).toBe(60);

    // 3. R2-B2 (B3+label): 200×50 画布底轴中心放 120×2 扁矩形形状刻度（offset: 0），关标签仅需 1，开 10×10 标签（gap:4）仅需 1+4+10=15
    const rectTickNoLabel = layout2D({
      size: { width: 200, height: 50 },
      axes: [
        axisDescriptor(
          {
            type: 'axis',
            dimension: 'x',
            ticks: {
              values: [50],
              mark: { kind: 'shape', shape: 'rectangle', width: 120, height: 2, offset: 0 },
            },
            tickLabels: false,
          },
          [50],
        ),
      ],
    });
    expect(rectTickNoLabel.margins.bottom).toBeCloseTo(1, 6);
    expect(rectTickNoLabel.plotArea.height).toBeCloseTo(49, 6);

    const rectTickWithLabel = layout2D({
      size: { width: 200, height: 50 },
      axes: [
        axisDescriptor(
          {
            type: 'axis',
            dimension: 'x',
            ticks: {
              values: [50],
              mark: { kind: 'shape', shape: 'rectangle', width: 120, height: 2, offset: 0 },
            },
            tickLabels: { gap: 4, layout: false },
          },
          [50],
          ['Lbl'],
        ),
      ],
      textMeasurer: () => ({ width: 10, height: 10 }),
    });
    expect(rectTickWithLabel.margins.bottom).toBeCloseTo(15, 6);
    expect(rectTickWithLabel.plotArea.height).toBeCloseTo(35, 6);

    // 3. T12: 2D 长标题不影响 plotArea（Option 1），1D 长标题扩展留白
    const withNoTitle2D = layout2D({
      size: { width: 200, height: 120 },
      axes: [axisDescriptor({ type: 'axis', dimension: 'y', tickLabels: false }, [50])],
    });
    const withHugeTitle2D = layout2D({
      size: { width: 200, height: 120 },
      axes: [
        axisDescriptor(
          {
            type: 'axis',
            dimension: 'y',
            tickLabels: false,
            title: { text: 'Very Long Title', orientation: 'horizontal' },
          },
          [50],
        ),
      ],
      textMeasurer: () => ({ width: 160, height: 20 }),
    });
    expect(withHugeTitle2D.plotArea).toEqual(withNoTitle2D.plotArea);

    const noTitle1D = layoutCartesian1DCoordinate('horizontal', {
      size: { width: 200, height: 120 },
      fontSize: 12,
      reserve: { top: 0, right: 0, bottom: 0, left: 0 },
      scales: { x: linearScale([0, 100], [0, 200]) },
      axes: [axisDescriptor({ type: 'axis', dimension: 'x', tickLabels: false }, [50])],
      textMeasurer: () => ({ width: 20, height: 10 }),
    });
    const withTitle1D = layoutCartesian1DCoordinate('horizontal', {
      size: { width: 200, height: 120 },
      fontSize: 12,
      reserve: { top: 0, right: 0, bottom: 0, left: 0 },
      scales: { x: linearScale([0, 100], [0, 200]) },
      axes: [
        axisDescriptor(
          { type: 'axis', dimension: 'x', tickLabels: false, title: { text: '1D Title', padding: 50 } },
          [50],
        ),
      ],
      textMeasurer: () => ({ width: 40, height: 20 }),
    });
    expect(withTitle1D.plotArea.height).toBeLessThan(noTitle1D.plotArea.height);
  });
});
