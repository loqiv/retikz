import type { IRNode, IRPath } from '@retikz/core';
import { describe, expect, it } from 'vitest';

import { createCoordinateFrame } from '../../src/contract/coordinate/define';
import { RetikzPlotError } from '../../src/error';
import { lowerPlotWithDataArtifact } from '../../src/pipeline/expand/lower';
import { createPlotLocator } from '../../src/pipeline/locator';
import { OPACITY_MIN } from '../../src/providers/channel/_shared';
import { layoutPlotArea } from '../../src/providers/coordinate/features/cartesian/layout';
import { toHexColor } from '../../src/providers/scale/_shared/color-schemes';
import { resolvePlotScaleRegistry } from '../../src/providers/scale/registry';
import { resolveGuideTicks } from '../../src/resolve/guide';
import { resolvePositionScale } from '../../src/resolve/scale/resolve';
import type { IRPlot } from '../../src/schemas';
import { PlotSchema } from '../../src/schemas';
import { measureLabel } from '../helpers/text-measurement';

const collectNodes = (child: unknown): Array<IRNode> => {
  const out: Array<IRNode> = [];
  const walk = (node: unknown): void => {
    if (!node || typeof node !== 'object') return;
    const item = node as { type?: string; children?: ReadonlyArray<unknown> };
    if (item.type === 'node') out.push(node as IRNode);
    if (item.type === 'scope' && item.children) item.children.forEach(walk);
  };
  walk(child);
  return out;
};

const collectPaths = (child: unknown): Array<IRPath> => {
  const out: Array<IRPath> = [];
  const walk = (node: unknown): void => {
    if (!node || typeof node !== 'object') return;
    const item = node as { type?: string; children?: ReadonlyArray<unknown> };
    if (item.type === 'path') out.push(node as IRPath);
    if (item.type === 'scope' && item.children) item.children.forEach(walk);
  };
  walk(child);
  return out;
};

const collectLegends = (child: unknown): Array<Record<string, unknown>> => {
  const out: Array<Record<string, unknown>> = [];
  const walk = (node: unknown): void => {
    if (!node || typeof node !== 'object') return;
    const item = node as { namespace?: string; type?: string; children?: ReadonlyArray<unknown> };
    if (item.namespace === 'standard' && item.type === 'legend') out.push(node as Record<string, unknown>);
    if (item.type === 'scope' && item.children) item.children.forEach(walk);
  };
  walk(child);
  return out;
};

describe('Batch 1b 坐标、布局、图元与边界修复', () => {
  it('P-002: polar2D 结合右侧图例收缩可用 plotArea 且图例不超出画布，零角跨度留白报错', () => {
    const spec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      scales: [
        { type: 'band', name: 'a' },
        { type: 'linear', name: 'r', domain: [0, 10] },
        { type: 'ordinal', name: 'c' },
      ],
      coordinate: { type: 'polar2D', angle: 'a', radius: 'r' },
      marks: [
        {
          type: 'interval',
          encodings: {
            position: { x: { field: 'cat' }, y: { field: 'val' } },
            color: { field: 'cat', scale: 'c' },
          },
        },
      ],
      guides: [{ type: 'legend', channel: 'color', position: 'right' }],
    });

    const result = lowerPlotWithDataArtifact(
      spec,
      {
        d: [
          { cat: 'A', val: 4 },
          { cat: 'B', val: 8 },
        ],
      },
      { layout: { width: 400, height: 300 }, textMeasurer: measureLabel },
    );

    const legendScope = (result.child as { children?: ReadonlyArray<Record<string, unknown>> }).children?.find(
      child => child.type === 'scope' && collectLegends(child).length > 0,
    );
    expect(legendScope).toBeDefined();
    const translate = (legendScope?.transforms as ReadonlyArray<{ kind?: string; x?: number }> | undefined)?.find(
      item => item.kind === 'translate',
    );
    expect(translate?.x).toBeDefined();
    expect(translate?.x).toBeLessThan(400);
    const frame = result.dataArtifact.frameByCoordinateScopeId.get('default');
    expect(frame).toBeDefined();
    if (frame && 'center' in frame && Array.isArray(frame.center)) {
      expect(frame.center[0]).toBeLessThan(200);
    }

    const zeroSweepSpec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      scales: [
        { type: 'linear', name: 'a', domain: [0, 10] },
        { type: 'linear', name: 'r', domain: [0, 10] },
      ],
      coordinate: { type: 'polar2D', angle: 'a', radius: 'r', startAngle: 90, endAngle: 90 },
      marks: [
        {
          type: 'point',
          encodings: { position: { x: { field: 'a' }, y: { field: 'r' } } },
          properties: { size: 6 },
        },
      ],
    });
    expect(() =>
      lowerPlotWithDataArtifact(
        zeroSweepSpec,
        { d: [{ a: 5, r: 0 }] },
        { layout: { width: 300, height: 300 }, textMeasurer: measureLabel },
      ),
    ).toThrow(/angular sweep|domainPadding/i);
  });

  it('P-005: 含 { edge } 固定位置的 point 仍参与 jitter containment', () => {
    const spec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      scales: [
        { type: 'band', name: 'x' },
        { type: 'linear', name: 'y', domain: [0, 10], domainPadding: 0 },
      ],
      coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
      marks: [
        {
          type: 'point',
          encodings: { position: { x: { field: 'cat' }, y: { edge: 'start' } } },
          properties: {
            size: 6,
            autoPadding: false,
            placement: {
              adjustments: [{ kind: 'jitter', role: 'y', span: 12, seed: 1 }],
            },
          },
        },
      ],
    });

    const result = lowerPlotWithDataArtifact(
      spec,
      { d: [{ cat: 'A' }, { cat: 'A' }, { cat: 'B' }] },
      { layout: { width: 300, height: 200 }, textMeasurer: measureLabel },
    );
    const nodes = collectNodes(result.child);
    expect(nodes).toHaveLength(3);
    expect(nodes.every(node => Array.isArray(node.position) && node.position[1] <= 200 - 6 + 1e-6)).toBe(true);
  });

  it('P-008: cartesian2D 双同维坐标轴保留各自独立 ticks/format，且 layoutPlotArea 忽略隐藏标签', () => {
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
    const labels = collectNodes(result.child)
      .map(node => (typeof node.text === 'string' ? node.text : undefined))
      .filter((text): text is string => text !== undefined);
    expect(labels).toContain('0');
    expect(labels).toContain('50');
    expect(labels).toContain('100');
    expect(labels).toContain('25.0');
    expect(labels).toContain('75.0');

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
  });

  it('P-015: path.strokeOpacity 走 resolveNumericChannel 支持裸连续字段自动映射到 [OPACITY_MIN, 1]', () => {
    const spec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      scales: [
        { type: 'linear', name: 'x', domain: [0, 10], domainPadding: 0 },
        { type: 'linear', name: 'y', domain: [0, 10], domainPadding: 0 },
      ],
      coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
      marks: [
        {
          type: 'path',
          encodings: {
            position: { x: { field: 'x' }, y: { field: 'y' } },
            series: 's',
            opacity: { stroke: 'score' },
          },
        },
      ],
    });

    const result = lowerPlotWithDataArtifact(
      spec,
      {
        d: [
          { s: 'low', x: 0, y: 0, score: 0 },
          { s: 'low', x: 5, y: 5, score: 0 },
          { s: 'high', x: 0, y: 2, score: 100 },
          { s: 'high', x: 5, y: 7, score: 100 },
        ],
      },
      { layout: { width: 300, height: 200 }, textMeasurer: measureLabel },
    );

    const opacities = collectPaths(result.child).map(path =>
      typeof path.style?.opacity === 'object' ? path.style.opacity.stroke : undefined,
    );
    expect(opacities).toEqual([OPACITY_MIN, 1]);
  });

  it('P-017: 无 markPadding 分面仍写入 frameByCoordinateScopeId', () => {
    const spec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      scales: [
        { type: 'band', name: 'x' },
        { type: 'linear', name: 'y', domain: [0, 10], domainPadding: 0 },
      ],
      view: {
        defaultView: 'base',
        arrangements: [
          {
            kind: 'facet',
            id: 'f',
            coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
            view: 'base',
            column: { field: 'g' },
          },
        ],
      },
      marks: [
        {
          type: 'interval',
          encodings: { position: { x: { field: 'k' }, y: { field: 'v' } } },
        },
      ],
    });

    const result = lowerPlotWithDataArtifact(
      spec,
      {
        d: [
          { g: 'A', k: 'x1', v: 4 },
          { g: 'B', k: 'x1', v: 8 },
        ],
      },
      { layout: { width: 400, height: 240 }, textMeasurer: measureLabel },
    );
    expect(result.dataArtifact.frameByCoordinateScopeId.size).toBe(2);
  });

  it('P-050-A①⑦ & P-050-B③④⑤⑥: locator 尺寸优先、静态 range 留白随 setRange 重算、toHexColor 保留 alpha、d3Format 异常包装、2D createCoordinateFrame.project 委托及空数据 interval 校验', () => {
    const spec: IRPlot = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      width: 300,
      height: 200,
      data: { reference: 'd' },
      scales: [
        { type: 'linear', name: 'x', domain: [0, 10], domainPadding: 0 },
        { type: 'linear', name: 'y', domain: [0, 10], domainPadding: 0 },
      ],
      coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
      marks: [{ type: 'point', encodings: { position: { x: { field: 'x' }, y: { field: 'y' } } } }],
    });
    const locator = createPlotLocator(
      spec,
      { d: [{ x: 5, y: 5 }] },
      { layout: { width: -1, height: -1 }, environment: {} },
    );
    expect(locator.datum(0)).not.toBeNull();

    const padded = resolvePositionScale(
      { type: 'linear', name: 'x', domain: [0, 100], domainPadding: { kind: 'range', lower: 10, upper: 10 } },
      [],
      [0, 100],
      { registry: resolvePlotScaleRegistry() },
    );
    padded.setRange([20, 70]);
    expect(padded.coordinate(0)).toBeCloseTo(30, 6);
    expect(padded.coordinate(100)).toBeCloseTo(60, 6);

    const explicitRangePadded = resolvePositionScale(
      {
        type: 'linear',
        name: 'x',
        domain: [0, 100],
        range: [0, 100],
        domainPadding: { kind: 'range', lower: 10, upper: 10 },
      },
      [],
      [0, 100],
      { registry: resolvePlotScaleRegistry() },
    );
    explicitRangePadded.setRange([20, 70]);
    expect(explicitRangePadded.coordinate(0)).toBeCloseTo(30, 6);
    expect(explicitRangePadded.coordinate(100)).toBeCloseTo(60, 6);

    const timeScale = resolvePositionScale(
      { type: 'time', name: 't', domain: [Date.UTC(2024, 0, 1), Date.UTC(2024, 3, 1)] },
      [],
      [0, 100],
      { registry: resolvePlotScaleRegistry() },
    );
    expect(
      resolveGuideTicks(timeScale, { interval: { kind: 'temporal', unit: 'month', step: 1_000_000_000 } }).values,
    ).toEqual([Date.UTC(2024, 0, 1)]);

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

    expect(toHexColor('rgba(255, 0, 0, 0.5)')).toBe('rgba(255, 0, 0, 0.5)');
    expect(toHexColor('rgb(255, 0, 0)')).toBe('#ff0000');

    expect(() => resolveGuideTicks(padded, { values: [0, 50] }, { format: '%invalid-d3-format' })).toThrow(
      RetikzPlotError,
    );

    const frame2d = createCoordinateFrame('custom2d', ['x', 'y'], ([x, y]) => [Number(x), Number(y)]);
    expect(frame2d.project(3, 4)).toEqual([3, 4]);

    const badIntervalSpec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      scales: [
        { type: 'band', name: 'x', domain: ['A'] },
        { type: 'linear', name: 'y', domain: [0, 10] },
      ],
      coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
      marks: [
        {
          type: 'interval',
          encodings: { position: { x: { field: 'x' }, y: { field: 'y' } } },
          properties: { projection: { pull: 4 } },
        },
      ],
    });
    expect(() =>
      lowerPlotWithDataArtifact(
        badIntervalSpec,
        { d: [] },
        { layout: { width: 300, height: 200 }, textMeasurer: measureLabel },
      ),
    ).toThrow(/projection.*not supported|cartesian2D/i);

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
    const twoLabelResult = lowerPlotWithDataArtifact(
      twoLabelSpec,
      { d: [{ x: 0, y: 5 }] },
      {
        layout: { width: 40, height: 100, margin: { left: 5, right: 5, top: 5, bottom: 20 } },
        textMeasurer: measureLabel,
      },
    );
    const axisLabels = collectNodes(twoLabelResult.child).filter(node => typeof node.text === 'string');
    expect(axisLabels).toHaveLength(1);
  });
});
