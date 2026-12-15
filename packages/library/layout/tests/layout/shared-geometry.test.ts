import { LayoutAxisProposalKind, LayoutIntrinsicMode } from '@retikz/core';
import { describe, expect, it } from 'vitest';

import { LayoutAlignment, LayoutAxisSizeKind } from '../../src';
import {
  alignAllocationInSlot,
  contentRectOf,
  outsetLayoutRect,
  positionedLayoutSlotOf,
  calculateLayoutAxisSize,
} from '../../src/_layout/geometry';

describe('共享布局尺寸解析结果', () => {
  it('选择最小或自然的内容贡献并通过作者和父级范围进行限制', () => {
    const common = {
      axis: 'x' as const,
      policy: { kind: LayoutAxisSizeKind.Content, min: 20, max: 80 } as const,
      minimumContribution: 10,
      naturalContribution: 100,
    };

    expect(
      calculateLayoutAxisSize({
        ...common,
        proposal: { kind: LayoutAxisProposalKind.Intrinsic, mode: LayoutIntrinsicMode.Minimum },
      }),
    ).toEqual({ allocationSize: 20 });
    expect(
      calculateLayoutAxisSize({
        ...common,
        proposal: { kind: LayoutAxisProposalKind.Intrinsic, mode: LayoutIntrinsicMode.Natural },
      }),
    ).toEqual({ allocationSize: 80 });
    expect(
      calculateLayoutAxisSize({
        ...common,
        proposal: { kind: LayoutAxisProposalKind.Range, min: 30, max: 60 },
      }),
    ).toEqual({ allocationSize: 60, finiteAvailable: 60 });
    expect(
      calculateLayoutAxisSize({
        ...common,
        proposal: { kind: LayoutAxisProposalKind.Exact, value: 40 },
      }),
    ).toEqual({ allocationSize: 40, finiteAvailable: 40 });
  });

  it('当不存在编写的最大值时，保留编写的最小值', () => {
    expect(
      calculateLayoutAxisSize({
        axis: 'x',
        policy: { kind: LayoutAxisSizeKind.Content, min: 20 },
        proposal: { kind: LayoutAxisProposalKind.Intrinsic, mode: LayoutIntrinsicMode.Natural },
        minimumContribution: 5,
        naturalContribution: 10,
      }),
    ).toEqual({ allocationSize: 20 });
    expect(
      calculateLayoutAxisSize({
        axis: 'y',
        policy: { kind: LayoutAxisSizeKind.Fill, min: 20 },
        proposal: { kind: LayoutAxisProposalKind.Exact, value: 10 },
        minimumContribution: 0,
        naturalContribution: 0,
      }),
    ).toEqual({ allocationSize: 20, finiteAvailable: 10 });
  });

  it('当父槽冲突时保留编写的固定分配', () => {
    expect(
      calculateLayoutAxisSize({
        axis: 'y',
        policy: { kind: LayoutAxisSizeKind.Fixed, value: 50 },
        proposal: { kind: LayoutAxisProposalKind.Exact, value: 10 },
        minimumContribution: 0,
        naturalContribution: 0,
      }),
    ).toEqual({ allocationSize: 50, finiteAvailable: 10 });
  });

  it('仅填充有限父分配，并在无界时报告确切的物理轴', () => {
    const common = {
      policy: { kind: LayoutAxisSizeKind.Fill, min: 20, max: 80 } as const,
      minimumContribution: 0,
      naturalContribution: 0,
    };

    expect(
      calculateLayoutAxisSize({
        ...common,
        axis: 'x',
        proposal: { kind: LayoutAxisProposalKind.Range, min: 0, max: 100 },
      }),
    ).toEqual({ allocationSize: 80, finiteAvailable: 100 });
    expect(() =>
      calculateLayoutAxisSize({
        ...common,
        axis: 'y',
        proposal: { kind: LayoutAxisProposalKind.Range, min: 0 },
      }),
    ).toThrow('Layout fill requires a finite parent allocation on y');
    expect(() =>
      calculateLayoutAxisSize({
        ...common,
        axis: 'x',
        proposal: { kind: LayoutAxisProposalKind.Intrinsic, mode: LayoutIntrinsicMode.Natural },
      }),
    ).toThrow('Layout fill requires a finite parent allocation on x');
  });
});

describe('共享布局盒几何形状', () => {
  it('当过多的填充将内容折叠为零时，保留编写的前导填充', () => {
    expect(contentRectOf({ x: 0, y: 0, width: 10, height: 6 }, { top: 4, right: 8, bottom: 4, left: 7 })).toEqual({
      x: 7,
      y: 4,
      width: 0,
      height: 0,
    });
  });

  it('按项目边距开始非零原点子矩形', () => {
    expect(outsetLayoutRect({ x: -5, y: 3, width: 20, height: 10 }, { top: 2, right: 4, bottom: 6, left: 8 })).toEqual({
      x: -13,
      y: 1,
      width: 32,
      height: 18,
    });
  });

  it('当有限的矩形和间距输入溢出有限的几何图形时，会明确报错', () => {
    expect(() =>
      contentRectOf(
        { x: Number.MAX_VALUE, y: 0, width: 10, height: 10 },
        { top: 0, right: 0, bottom: 0, left: Number.MAX_VALUE },
      ),
    ).toThrow(/finite/i);
    expect(() =>
      outsetLayoutRect(
        { x: 0, y: 0, width: Number.MAX_VALUE, height: 10 },
        { top: 0, right: Number.MAX_VALUE, bottom: 0, left: 0 },
      ),
    ).toThrow(/finite/i);
  });

  it('对齐父槽内的实际分配边界，而不假设零原点', () => {
    const slot = { x: 100, y: 20, width: 40, height: 30 };
    const child = { x: -5, y: 3, width: 20, height: 10 };

    expect(alignAllocationInSlot(slot, child, 'x', LayoutAlignment.Start)).toBe(105);
    expect(alignAllocationInSlot(slot, child, 'x', LayoutAlignment.Center)).toBe(115);
    expect(alignAllocationInSlot(slot, child, 'x', LayoutAlignment.End)).toBe(125);
    expect(alignAllocationInSlot(slot, child, 'y', LayoutAlignment.End)).toBe(37);
  });

  it('根据内容原点、目标、自身支点（全部 9 宫格锚点/比例/局部坐标）与偏移量解析定位槽并校验非法支点', () => {
    const base = {
      content: { x: 10, y: 20, width: 100, height: 50 },
      at: { x: 50, y: 25 },
      offset: { x: 2, y: -1 },
      size: { width: 20, height: 10 },
    };

    const anchorCases = [
      ['top-left', 62, 44],
      ['top', 52, 44],
      ['top-right', 42, 44],
      ['left', 62, 39],
      ['center', 52, 39],
      ['right', 42, 39],
      ['bottom-left', 62, 34],
      ['bottom', 52, 34],
      ['bottom-right', 42, 34],
    ] as const;
    for (const [self, x, y] of anchorCases) {
      expect(positionedLayoutSlotOf({ ...base, self })).toEqual({ x, y, width: 20, height: 10 });
    }

    expect(positionedLayoutSlotOf({ ...base, self: { kind: 'fraction', x: 0.5, y: 1 } })).toEqual({
      x: 52,
      y: 34,
      width: 20,
      height: 10,
    });
    expect(positionedLayoutSlotOf({ ...base, self: { kind: 'position', x: 4, y: -2 } })).toEqual({
      x: 58,
      y: 46,
      width: 20,
      height: 10,
    });
    for (const invalidSelf of [
      { kind: 'position', x: Number.NaN, y: 0 },
      'invalid-anchor',
      'toString',
      { kind: 'unknown', x: 0.5, y: 0.5 },
      null,
    ]) {
      expect(() =>
        positionedLayoutSlotOf({
          ...base,
          self: invalidSelf as never,
        }),
      ).toThrow();
    }
  });
});
