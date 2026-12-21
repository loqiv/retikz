import { describe, expect, it } from 'vitest';

import { AxesSchema, createAxes } from '../../src/presentation';
import { resolveAxes } from '../../src/presentation/axes/resolve';
import { fullScopeProps } from '../helpers/scope-props';

describe('AxesSchema 与 resolveAxes 契约', () => {
  it('保持工厂输入稀疏，并在解析阶段补齐原点、单轴默认与跨字段检查', () => {
    const source = createAxes({ x: { extent: 20, label: false }, y: { extent: { negative: 10, positive: 30 } } });
    expect(source.x).toEqual({ extent: 20, label: false });

    const parsed = AxesSchema.parse(JSON.parse(JSON.stringify(source)));
    expect(resolveAxes(parsed)).toEqual({ ...resolveAxes(source), position: [0, 0] });
    expect(resolveAxes(source)).toMatchObject({
      origin: { position: [0, 0], label: false },
      x: { extent: { negative: 20, positive: 20 }, line: { arrows: 'positive' }, label: false },
      y: { extent: { negative: 10, positive: 30 }, line: { arrows: 'positive' }, label: { text: 'y', offset: 8 } },
    });

    const excessive = createAxes({
      ...source,
      x: { extent: 1, ticks: { source: { kind: 'spacing', spacing: 0.000001 } } },
    });
    expect(() => resolveAxes(excessive)).toThrow(/exceeds/);

    const filteredLabel = createAxes({
      ...source,
      x: {
        extent: 20,
        ticks: { source: { kind: 'values', values: [15] }, labels: { entries: [{ value: 15, text: 'filtered' }] } },
      },
    });
    expect(() => resolveAxes(filteredLabel)).toThrow(/emitted tick/);
  });

  it('复用完整 Core Scope 属性并支持零端点间隙', () => {
    const parsed = AxesSchema.parse({
      namespace: 'standard',
      type: 'axes',
      ...fullScopeProps,
      x: { extent: 20, ticks: { source: { kind: 'values', values: [-20, 20] }, endpointGap: 0 } },
      y: { extent: 20 },
    });
    expect(parsed).toMatchObject(fullScopeProps);
  });

  it('拒绝零长度轴以及所有元素均隐藏的空坐标轴', () => {
    const zeroExtent = AxesSchema.safeParse({
      namespace: 'standard',
      type: 'axes',
      x: { extent: { negative: 0, positive: 0 } },
      y: { extent: 20 },
    });
    const noAxes = AxesSchema.safeParse({
      namespace: 'standard',
      type: 'axes',
      x: { extent: 20, line: false, ticks: false, grid: false, label: false },
      y: { extent: 20, line: false, ticks: false, grid: false, label: false },
    });

    expect(zeroExtent.success).toBe(false);
    expect(noAxes.success).toBe(false);
    if (!zeroExtent.success) expect(zeroExtent.error.issues[0]?.path).toEqual(['x', 'extent']);
    if (!noAxes.success) expect(noAxes.error.issues[0]?.path).toEqual(['x']);
  });

  it.each([
    { values: [-20, 0, 20], issuePath: ['x', 'ticks', 'source', 'values', 1] },
    { values: [-20, -20, 20], issuePath: ['x', 'ticks', 'source', 'values', 1] },
    { values: [20, -20], issuePath: ['x', 'ticks', 'source', 'values', 1] },
    { values: [-60, 20], issuePath: ['x', 'ticks', 'source', 'values', 0] },
  ])('拒绝非法显式刻度值（含原点、重复、非递增、越界）$values', ({ values, issuePath }) => {
    const parsed = AxesSchema.safeParse({
      namespace: 'standard',
      type: 'axes',
      x: { extent: 40, ticks: { source: { kind: 'values', values } } },
      y: { extent: 20 },
    });

    expect(parsed.success).toBe(false);
    if (!parsed.success) expect(parsed.error.issues[0]?.path).toEqual(issuePath);
  });

  it('拒绝不对应已发出刻度、被 endpointGap 过滤或重复值的刻度标签', () => {
    const cases = [
      {
        source: { kind: 'spacing' as const, spacing: 20, extent: 'positive' as const },
        endpointGap: 0,
        entries: [{ value: -20, text: 'hidden side' }],
        issuePath: ['x', 'ticks', 'labels', 'entries', 0, 'value'],
      },
      {
        source: { kind: 'values' as const, values: [-20, 20] },
        endpointGap: 0,
        entries: [{ value: 40, text: 'missing' }],
        issuePath: ['x', 'ticks', 'labels', 'entries', 0, 'value'],
      },
      {
        source: { kind: 'values' as const, values: [15] },
        endpointGap: 6,
        entries: [{ value: 15, text: 'filtered' }],
        issuePath: ['x', 'ticks', 'labels', 'entries', 0, 'value'],
      },
      {
        source: { kind: 'values' as const, values: [-10, 10] },
        endpointGap: 0,
        entries: [
          { value: 10, text: 'first' },
          { value: 10, text: 'dup' },
        ],
        issuePath: ['x', 'ticks', 'labels', 'entries', 1, 'value'],
      },
    ];

    for (const entry of cases) {
      const parsed = AxesSchema.safeParse({
        namespace: 'standard',
        type: 'axes',
        x: {
          extent: 20,
          ticks: { source: entry.source, endpointGap: entry.endpointGap, labels: { entries: entry.entries } },
        },
        y: { extent: 20 },
      });
      expect(parsed.success).toBe(false);
      if (!parsed.success) expect(parsed.error.issues[0]?.path).toEqual(entry.issuePath);
    }
  });

  it('在下沉前拒绝超限的规则刻度与轴辅助网格格点数', () => {
    const excessiveTicks = AxesSchema.safeParse({
      namespace: 'standard',
      type: 'axes',
      x: { extent: 1, ticks: { source: { kind: 'spacing', spacing: 0.000001, extent: 'both' } } },
      y: { extent: 1 },
    });
    const excessiveGrid = AxesSchema.safeParse({
      namespace: 'standard',
      type: 'axes',
      x: { extent: 1, grid: { spacing: 0.000001 } },
      y: { extent: 1 },
    });

    expect(excessiveTicks.success).toBe(false);
    expect(excessiveGrid.success).toBe(false);
    if (!excessiveTicks.success)
      expect(excessiveTicks.error.issues[0]?.path).toEqual(['x', 'ticks', 'source', 'spacing']);
    if (!excessiveGrid.success) expect(excessiveGrid.error.issues[0]?.path).toEqual(['x', 'grid', 'spacing']);
  });
});
