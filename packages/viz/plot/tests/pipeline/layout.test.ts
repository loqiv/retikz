import type { IRNode } from '@retikz/core';
import { describe, expect, it } from 'vitest';

import { lowerPlotWithDataArtifact } from '../../src/pipeline/expand/lower';
import { layoutPlotArea } from '../../src/providers';
import { PlotSchema } from '../../src/schemas';
import { measureLabel } from '../helpers/text-measurement';

describe('layoutPlotArea（契约）', () => {
  // Happy path
  it('区域无轴已满', () => {
    const { margins, plotArea } = layoutPlotArea({
      size: { width: 480, height: 300 },
      axes: [],
      text: { measure: measureLabel, fontSize: 11 },
    });

    expect(margins).toEqual({ top: 0, right: 0, bottom: 0, left: 0 });
    expect(plotArea).toEqual({ x: 0, y: 0, width: 480, height: 300 });
  });

  it('绘图区为 x、y 轴预留内缩空间', () => {
    const { plotArea } = layoutPlotArea({
      size: { width: 480, height: 300 },
      axes: [
        { guide: { type: 'axis', dimension: 'x' }, ticks: { values: ['0', '2'], labels: ['0', '2'] } },
        { guide: { type: 'axis', dimension: 'y' }, ticks: { values: ['9', '14'], labels: ['9', '14'] } },
      ],
      text: { measure: measureLabel, fontSize: 11 },
    });

    // 有 x 轴 → bottom>0；有 y 轴 → left>0；plot area 缩进
    expect(plotArea.x).toBeGreaterThan(0);
    expect(plotArea.y).toBeGreaterThan(0);
    expect(plotArea.width).toBeLessThan(480);
    expect(plotArea.height).toBeLessThan(300);
  });

  // 边界
  it('绘图区随 y 轴标签宽度调整', () => {
    const short = layoutPlotArea({
      size: { width: 480, height: 300 },
      axes: [{ guide: { type: 'axis', dimension: 'y' }, ticks: { values: ['1'], labels: ['1'] } }],
      text: { measure: measureLabel, fontSize: 11 },
    });
    const long = layoutPlotArea({
      size: { width: 480, height: 300 },
      axes: [{ guide: { type: 'axis', dimension: 'y' }, ticks: { values: ['100000'], labels: ['100000'] } }],
      text: { measure: measureLabel, fontSize: 11 },
    });

    // y label 越长 → left margin 越大
    expect(long.margins.left).toBeGreaterThan(short.margins.left);
  });

  it('绘图区仅包含 x 轴', () => {
    const { margins } = layoutPlotArea({
      size: { width: 480, height: 300 },
      axes: [{ guide: { type: 'axis', dimension: 'x' }, ticks: { values: ['0', '2'], labels: ['0', '2'] } }],
      text: { measure: measureLabel, fontSize: 11 },
    });

    expect(margins.bottom).toBeGreaterThan(0);
    expect(margins.left).toBe(0);
  });

  it('区域字体大小影响', () => {
    const small = layoutPlotArea({
      size: { width: 480, height: 300 },
      axes: [{ guide: { type: 'axis', dimension: 'x' }, ticks: { values: ['0'], labels: ['0'] } }],
      text: { measure: measureLabel, fontSize: 11 },
    });
    const big = layoutPlotArea({
      size: { width: 480, height: 300 },
      axes: [{ guide: { type: 'axis', dimension: 'x' }, ticks: { values: ['0'], labels: ['0'] } }],
      text: { measure: measureLabel, fontSize: 20 },
    });

    expect(big.margins.bottom).toBeGreaterThan(small.margins.bottom);
  });

  // 错误路径 / 退化
  it('区域边距覆盖获胜', () => {
    const { margins } = layoutPlotArea({
      size: { width: 480, height: 300 },
      axes: [{ guide: { type: 'axis', dimension: 'y' }, ticks: { values: ['1'], labels: ['1'] } }],
      text: { measure: measureLabel, fontSize: 11 },
      margin: { left: 80 },
    });

    expect(margins.left).toBe(80);
  });

  it('额外占位逐边叠加，显式 margin 只覆盖指定边', () => {
    const { margins, plotArea } = layoutPlotArea({
      size: { width: 480, height: 300 },
      axes: [],
      text: { measure: measureLabel, fontSize: 11 },
      reserve: { top: 10, right: 40, bottom: 20, left: 30 },
      margin: { left: 50 },
    });

    expect(margins).toEqual({ top: 10, right: 40, bottom: 20, left: 50 });
    expect(plotArea).toEqual({ x: 50, y: 10, width: 390, height: 270 });
  });

  it('区域过大的边距抛出', () => {
    expect(() =>
      layoutPlotArea({
        size: { width: 480, height: 300 },
        axes: [],
        text: { measure: measureLabel, fontSize: 11 },
        margin: { left: 300, right: 300 },
      }),
    ).toThrow();
    expect(() =>
      layoutPlotArea({
        size: { width: 480, height: 300 },
        axes: [],
        text: { measure: measureLabel, fontSize: 11 },
        margin: { top: 200, bottom: 200 },
      }),
    ).toThrow();
  });

  it('绘图区 margin 为 NaN 时抛出错误', () => {
    // NaN <= 0 为 false，旧 plotArea 守卫漏过——须逐边校验有限非负
    expect(() =>
      layoutPlotArea({
        size: { width: 480, height: 300 },
        axes: [],
        text: { measure: measureLabel, fontSize: 11 },
        margin: { left: Number.NaN },
      }),
    ).toThrow(/margin/);
  });

  it('区域负边距抛出', () => {
    // 负 margin 会让 plot area 比画布还宽、图元跑到画布外
    expect(() =>
      layoutPlotArea({
        size: { width: 480, height: 300 },
        axes: [],
        text: { measure: measureLabel, fontSize: 11 },
        margin: { left: -50 },
      }),
    ).toThrow(/margin/);
  });

  it('忽略 tickLabels: false 的隐藏标签，并按 placement edge=top 预留刻度线长度', () => {
    const hiddenLayout = layoutPlotArea({
      size: { width: 400, height: 300 },
      axes: [
        {
          guide: { type: 'axis', dimension: 'x', placement: { kind: 'side', side: 'top' }, tickLabels: false },
          ticks: { values: [0, 100], labels: ['0', '100'] },
        },
      ],
      text: { fontSize: 12, measure: measureLabel },
    });
    expect(hiddenLayout.margins.bottom).toBe(0);
    expect(hiddenLayout.margins.top).toBeGreaterThan(0);

    const edgeTopLayout = layoutPlotArea({
      size: { width: 400, height: 300 },
      axes: [
        {
          guide: {
            type: 'axis',
            dimension: 'x',
            placement: { kind: 'edge', edge: 'top' },
            ticks: { mark: { kind: 'line', length: 12 } },
            tickLabels: false,
          },
          ticks: { values: [0, 100], labels: ['0', '100'] },
        },
      ],
      text: { fontSize: 12, measure: measureLabel },
    });
    expect(edgeTopLayout.margins.top).toBe(12);
    expect(edgeTopLayout.margins.bottom).toBe(0);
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

    const result = lowerPlotWithDataArtifact(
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
});
