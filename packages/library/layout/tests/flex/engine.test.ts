import { describe, expect, it } from 'vitest';

import { FlexLayoutWrap, LayoutAlignment, LayoutAlignmentWithBaseline, LayoutDistribution } from '../../src';
import { calculateSpaceDistribution } from '../../src/_layout/distribution';
import {
  calculateFlexItemCrossSlotStart,
  calculateFlexLineCrossMetrics,
  calculateFlexLineMainProfile,
  calculateFlexLineMainSizes,
  formFlexLines,
  positionFlexLines,
} from '../../src/flex/engine';

const mainItem = (
  key: string,
  base: number,
  options: Partial<{
    min: number;
    max: number;
    grow: number;
    shrink: number;
    marginStart: number;
    marginEnd: number;
  }> = {},
) => ({
  key,
  sourceIndex: Number(key.replace(/\D/g, '')),
  flexBaseSlot: base,
  min: options.min ?? 0,
  ...(options.max === undefined ? {} : { max: options.max }),
  grow: options.grow ?? 0,
  shrink: options.shrink ?? 1,
  marginStart: options.marginStart ?? 0,
  marginEnd: options.marginEnd ?? 0,
});

describe('共享 Flex 引擎', () => {
  it('解决带有边距和间隙的最小和自然的主轮廓', () => {
    const items = [
      mainItem('item-0', 20, { min: 10, marginStart: 2, marginEnd: 3 }),
      mainItem('item-1', 10, { min: 15, marginStart: 1, marginEnd: 2 }),
    ] as const;

    expect(calculateFlexLineMainProfile(items, [0, 1], 5)).toEqual({ minimum: 38, natural: 48 });
  });

  it('按显式顺序形成行且不创建超大的空行', () => {
    const items = [mainItem('item-0', 80), mainItem('item-1', 30), mainItem('item-2', 30)] as const;

    expect(formFlexLines(items, { wrap: FlexLayoutWrap.Wrap, availableMainSize: 60, gap: 5 })).toEqual([[0], [1], [2]]);
    expect(formFlexLines(items, { wrap: FlexLayoutWrap.NoWrap, availableMainSize: 60, gap: 5 })).toEqual([[0, 1, 2]]);
    expect(formFlexLines(items, { wrap: FlexLayoutWrap.Wrap, gap: 5 })).toEqual([[0, 1, 2]]);

    const fittingItems = [mainItem('item-0', 20), mainItem('item-1', 20), mainItem('item-2', 20)] as const;

    expect(formFlexLines(fittingItems, { wrap: FlexLayoutWrap.Wrap, availableMainSize: 45, gap: 5 })).toEqual([
      [0, 1],
      [2],
    ]);
    expect(fittingItems.map(item => item.sourceIndex)).toEqual([0, 1, 2]);
  });

  it('使用相同的数字契约解决增长、收缩、最大和剩余空间', () => {
    expect(
      calculateFlexLineMainSizes(
        [mainItem('item-0', 20, { grow: 1, max: 30 }), mainItem('item-1', 20, { grow: 3 })],
        100,
        0,
      ),
    ).toEqual({ values: [30, 70], remaining: 0 });
    expect(
      calculateFlexLineMainSizes(
        [mainItem('item-0', 40, { min: 30, shrink: 1 }), mainItem('item-1', 40, { shrink: 1 })],
        40,
        0,
      ),
    ).toEqual({ values: [30, 10], remaining: 0 });
    expect(
      calculateFlexLineMainSizes([mainItem('item-0', 10, { shrink: 0 }), mainItem('item-1', 10, { shrink: 0 })], 40, 0),
    ).toEqual({ values: [10, 10], remaining: 20 });
  });

  it('解决分配问题，而无需为负剩余空间发明 space-* 间隙', () => {
    expect(calculateSpaceDistribution(LayoutDistribution.Center, 20, 2)).toEqual({ leading: 10, between: 0 });
    expect(calculateSpaceDistribution(LayoutDistribution.SpaceBetween, 20, 2)).toEqual({ leading: 0, between: 20 });
    expect(calculateSpaceDistribution(LayoutDistribution.SpaceAround, 20, 2)).toEqual({ leading: 5, between: 10 });
    expect(calculateSpaceDistribution(LayoutDistribution.SpaceEvenly, 20, 2)).toEqual({
      leading: 20 / 3,
      between: 20 / 3,
    });
    expect(calculateSpaceDistribution(LayoutDistribution.Start, -20, 2)).toEqual({ leading: 0, between: 0 });
    expect(calculateSpaceDistribution(LayoutDistribution.End, -20, 2)).toEqual({ leading: -20, between: 0 });
    expect(calculateSpaceDistribution(LayoutDistribution.Center, -20, 2)).toEqual({ leading: -10, between: 0 });
    expect(calculateSpaceDistribution(LayoutDistribution.SpaceBetween, -20, 2)).toEqual({
      leading: 0,
      between: 0,
    });
  });

  it('在剩余空间结果中保留边距和间隙溢出', () => {
    const items = [
      mainItem('item-0', 10, { min: 10, marginStart: 20, marginEnd: 20 }),
      mainItem('item-1', 10, { min: 10, marginStart: 10, marginEnd: 10 }),
    ] as const;

    expect(calculateFlexLineMainSizes(items, 40, 5)).toEqual({ values: [10, 10], remaining: -45 });
  });

  it('根据仅贡献输入计算跨线大小和基线目标', () => {
    const metrics = calculateFlexLineCrossMetrics([
      {
        slotSize: 10,
        marginStart: 2,
        marginEnd: 3,
        alignment: LayoutAlignmentWithBaseline.FirstBaseline,
        firstBaselineOffset: 6,
      },
      {
        slotSize: 8,
        marginStart: 1,
        marginEnd: 1,
        alignment: LayoutAlignment.Start,
      },
    ]);

    expect(metrics).toEqual({ size: 15, firstTarget: 8 });
  });

  it('放置十字槽，起始、中心、结束和基线对齐', () => {
    const line = { crossStart: 10, finalCrossSize: 30, firstTarget: 18, lastTarget: 32 } as const;

    expect(calculateFlexItemCrossSlotStart(line, 8, { start: 2, end: 3 }, LayoutAlignment.Start, 0)).toBe(12);
    expect(calculateFlexItemCrossSlotStart(line, 8, { start: 2, end: 3 }, LayoutAlignment.Center, 0)).toBe(20.5);
    expect(calculateFlexItemCrossSlotStart(line, 8, { start: 2, end: 3 }, LayoutAlignment.End, 0)).toBe(29);
    expect(
      calculateFlexItemCrossSlotStart(line, 8, { start: 2, end: 3 }, LayoutAlignmentWithBaseline.FirstBaseline, 4),
    ).toBe(24);
    expect(
      calculateFlexItemCrossSlotStart(line, 8, { start: 2, end: 3 }, LayoutAlignmentWithBaseline.LastBaseline, 6),
    ).toBe(36);
  });

  it('以拉伸和 space-around 分布多条交叉行并保持起始顺序稳定', () => {
    const stretchLines = [
      { initialCrossSize: 10, finalCrossSize: 10, crossStart: 0 },
      { initialCrossSize: 10, finalCrossSize: 10, crossStart: 0 },
    ];
    positionFlexLines(stretchLines, {
      alignContent: LayoutDistribution.Stretch,
      wrap: FlexLayoutWrap.Wrap,
      crossContent: { start: 0, size: 30 },
      crossGap: 0,
      initialLineCrossTotal: 20,
    });
    expect(stretchLines).toEqual([
      { initialCrossSize: 10, finalCrossSize: 15, crossStart: 0 },
      { initialCrossSize: 10, finalCrossSize: 15, crossStart: 15 },
    ]);

    const spaceAroundLines = [
      { initialCrossSize: 10, finalCrossSize: 10, crossStart: 0 },
      { initialCrossSize: 10, finalCrossSize: 10, crossStart: 0 },
    ];
    positionFlexLines(spaceAroundLines, {
      alignContent: LayoutDistribution.SpaceAround,
      wrap: FlexLayoutWrap.Wrap,
      crossContent: { start: 0, size: 30 },
      crossGap: 0,
      initialLineCrossTotal: 20,
    });
    expect(spaceAroundLines).toEqual([
      { initialCrossSize: 10, finalCrossSize: 10, crossStart: 2.5 },
      { initialCrossSize: 10, finalCrossSize: 10, crossStart: 17.5 },
    ]);
  });
});
