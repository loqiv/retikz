import { describe, expect, it } from 'vitest';

import type { TrackFlowItem, TrackFlowMeasuredSlot } from '../../src';
import {
  LayoutAlignment,
  LayoutDistribution,
  RetikzLayoutError,
  RetikzLayoutErrorCode,
  TrackLayoutDirection,
  TrackLayoutTrackScope,
  TrackLayoutWrap,
  resolveTrackFlowIntrinsicMainProfile,
  resolveTrackFlowPlan,
  translateTrackFlowPlan,
} from '../../src';

const slot = (width: number, height: number, minWidth = width, minHeight = height): TrackFlowMeasuredSlot => ({
  minimum: { width: minWidth, height: minHeight },
  natural: { width, height },
});

const item = (
  key: string,
  sourceIndex: number,
  slots: ReadonlyArray<TrackFlowMeasuredSlot | null>,
  margin?: { top: number; right: number; bottom: number; left: number },
): TrackFlowItem => ({
  key,
  sourceIndex,
  slots,
  ...(margin === undefined ? {} : { margin }),
});

describe('TrackFlow 纯几何多槽轨道流求解', () => {
  it('水平 per-line 模式下各条目按自身槽宽独立排布，并在条目高度内按 alignItems 对齐', () => {
    const plan = resolveTrackFlowPlan({
      direction: TrackLayoutDirection.Horizontal,
      wrap: TrackLayoutWrap.NoWrap,
      trackScope: TrackLayoutTrackScope.PerLine,
      tracks: [
        { size: { kind: 'content', mode: 'natural' }, justify: LayoutAlignment.Stretch },
        { size: { kind: 'content', mode: 'natural' }, justify: LayoutAlignment.Start },
      ],
      gap: { row: 0, column: 4 },
      slotGap: 2,
      alignItems: LayoutAlignment.Center,
      items: [item('item-0', 0, [slot(10, 20), slot(5, 10)]), item('item-1', 1, [slot(30, 12), slot(10, 8)])],
    });

    expect(plan.bounds).toEqual({ x: 0, y: 0, width: 63, height: 20 });
    expect(plan.slots[0]?.slots).toEqual([
      { x: 0, y: 0, width: 10, height: 20 },
      { x: 12, y: 5, width: 5, height: 10 },
    ]);
    // 第二条的次槽从 21 + 30 + 2 = 53 开始，不被第一条样本宽影响
    expect(plan.slots[1]?.slots).toEqual([
      { x: 21, y: 0, width: 30, height: 12 },
      { x: 53, y: 2, width: 10, height: 8 },
    ]);
  });

  it('垂直每列共享轨道宽度并在有限主轴预算下正确折列', () => {
    const plan = resolveTrackFlowPlan({
      direction: TrackLayoutDirection.Vertical,
      wrap: TrackLayoutWrap.Wrap,
      trackScope: TrackLayoutTrackScope.PerLine,
      tracks: [
        { size: { kind: 'content', mode: 'natural' }, justify: LayoutAlignment.Stretch },
        { size: { kind: 'content', mode: 'natural' }, justify: LayoutAlignment.Start },
      ],
      availableMainSize: 10,
      gap: { row: 2, column: 6 },
      slotGap: 1,
      alignItems: LayoutAlignment.Start,
      items: [item('item-0', 0, [slot(8, 20)]), item('item-1', 1, [slot(4, 4)])],
    });

    expect(plan.lines.map(line => line.itemIndexes)).toEqual([[0], [1]]);
    // 无次槽时不追加 slotGap，列 0 宽 8 + gap 6 = 14
    expect(plan.slots[1]?.slots[0]?.x).toBe(14);
  });

  it('全员缺失后续槽时不产生多余 slotGap', () => {
    const plan = resolveTrackFlowPlan({
      direction: TrackLayoutDirection.Horizontal,
      wrap: TrackLayoutWrap.NoWrap,
      trackScope: TrackLayoutTrackScope.PerLine,
      tracks: [{ size: { kind: 'content', mode: 'natural' }, justify: LayoutAlignment.Stretch }],
      gap: { row: 0, column: 8 },
      slotGap: 100,
      alignItems: LayoutAlignment.End,
      items: [item('item-0', 0, [slot(10, 6)])],
    });

    expect(plan.bounds).toEqual({ x: 0, y: 0, width: 10, height: 6 });
    expect(plan.slots[0]?.slots).toEqual([{ x: 0, y: 0, width: 10, height: 6 }]);
  });

  it('origin 作为绝对起点，translateTrackFlowPlan 执行增量平移并同步移动 lines[].tracks[].start', () => {
    const base = resolveTrackFlowPlan({
      direction: TrackLayoutDirection.Vertical,
      wrap: TrackLayoutWrap.NoWrap,
      tracks: [
        { kind: 'content', mode: 'natural' },
        { kind: 'fixed', value: 40 },
      ],
      gap: { row: 4, column: 8 },
      slotGap: 6,
      origin: { x: 10, y: 20 },
      items: [item('a', 0, [slot(15, 10), slot(30, 10)])],
    });

    expect(base.bounds).toEqual({ x: 10, y: 20, width: 61, height: 10 });
    expect(base.lines[0]?.tracks).toEqual([
      { start: 10, size: 15 },
      { start: 31, size: 40 },
    ]);

    const shifted = translateTrackFlowPlan(base, { x: 5, y: -3 });
    expect(shifted.bounds).toEqual({ x: 15, y: 17, width: 61, height: 10 });
    expect(shifted.lines[0]?.bounds).toEqual({ x: 15, y: 17, width: 61, height: 10 });
    expect(shifted.lines[0]?.tracks).toEqual([
      { start: 15, size: 15 },
      { start: 36, size: 40 },
    ]);
    expect(shifted.slots[0]?.slots[0]).toEqual({ x: 15, y: 17, width: 15, height: 10 });
    expect(shifted.slots[0]?.slots[1]).toEqual({ x: 36, y: 17, width: 40, height: 10 });
  });

  it('resolveTrackFlowIntrinsicMainProfile 在折行与不折行下返回正确主轴最小/自然轮廓', () => {
    const items = [item('a', 0, [slot(20, 10)]), item('b', 1, [slot(30, 14)])];
    const nowrap = resolveTrackFlowIntrinsicMainProfile({
      direction: TrackLayoutDirection.Vertical,
      wrap: TrackLayoutWrap.NoWrap,
      gap: { row: 6, column: 0 },
      slotGap: 0,
      items,
    });
    const wrap = resolveTrackFlowIntrinsicMainProfile({
      direction: TrackLayoutDirection.Vertical,
      wrap: TrackLayoutWrap.Wrap,
      gap: { row: 6, column: 0 },
      slotGap: 0,
      items,
    });

    expect(nowrap).toEqual({ minimum: 30, natural: 30 });
    expect(wrap).toEqual({ minimum: 14, natural: 30 });
  });

  it('非法测量值、负间距或非有限平移抛出 GeometryInvalid', () => {
    const callInvalid = (fn: () => unknown) => {
      try {
        fn();
        throw new Error('expected throw');
      } catch (error) {
        expect(error).toBeInstanceOf(RetikzLayoutError);
        expect((error as RetikzLayoutError).code).toBe(RetikzLayoutErrorCode.GeometryInvalid);
      }
    };

    callInvalid(() =>
      resolveTrackFlowPlan({
        direction: TrackLayoutDirection.Vertical,
        wrap: TrackLayoutWrap.NoWrap,
        gap: { row: 0, column: 0 },
        slotGap: -1,
        items: [],
      }),
    );
    callInvalid(() =>
      resolveTrackFlowPlan({
        direction: TrackLayoutDirection.Vertical,
        wrap: TrackLayoutWrap.NoWrap,
        gap: { row: 0, column: 0 },
        slotGap: 0,
        items: [item('bad', 0, [slot(Number.NaN, 10)])],
      }),
    );

    const valid = resolveTrackFlowPlan({
      direction: TrackLayoutDirection.Vertical,
      wrap: TrackLayoutWrap.NoWrap,
      gap: { row: 0, column: 0 },
      slotGap: 0,
      items: [],
    });
    callInvalid(() => translateTrackFlowPlan(valid, { x: Number.POSITIVE_INFINITY, y: 0 }));

    // 有限大坐标相加溢出为 Infinity 时同样抛出 GeometryInvalid
    const huge = resolveTrackFlowPlan({
      direction: TrackLayoutDirection.Horizontal,
      wrap: TrackLayoutWrap.NoWrap,
      gap: { row: 0, column: 0 },
      slotGap: 0,
      origin: { x: 1e308, y: 0 },
      items: [item('h', 0, [slot(10, 10)])],
    });
    callInvalid(() => translateTrackFlowPlan(huge, { x: 1e308, y: 0 }));
  });

  it('起点侧负向溢出时 plan.bounds 保留完整负向偏移与实际宽度', () => {
    const plan = resolveTrackFlowPlan({
      direction: TrackLayoutDirection.Horizontal,
      wrap: TrackLayoutWrap.NoWrap,
      tracks: [{ kind: 'fixed', value: 100 }],
      availableMainSize: 50,
      justifyContent: LayoutDistribution.End,
      gap: { row: 0, column: 0 },
      slotGap: 0,
      items: [item('wide', 0, [slot(100, 20)])],
    });

    expect(plan.lines[0]?.bounds).toEqual({ x: -50, y: 0, width: 100, height: 20 });
    expect(plan.bounds).toEqual({ x: -50, y: 0, width: 100, height: 20 });
  });
});
