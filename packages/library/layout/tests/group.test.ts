import { naturalLayoutProposal } from '@retikz/core';
import type { CompositeContextKey, LayoutContribution, LayoutMeasurementAxis, LayoutProposal } from '@retikz/core';
import { expect, it, vi } from 'vitest';

import { calculateFlexLayout, calculateGridLayout } from '../src';
import type { LayoutGroupContext } from '../src';

const group = (): LayoutGroupContext => {
  const facts = new Map<object, Array<{ inputs: ReadonlyArray<unknown>; value: unknown }>>();
  return {
    groupKey: 'content',
    inputs: [],
    getOrCreateLayoutFact: <T>(key: CompositeContextKey<T>, inputs: ReadonlyArray<unknown>, create: () => T) => {
      const entries = facts.get(key) ?? [];
      const hit = entries.find(
        entry => entry.inputs.length === inputs.length && inputs.every((value, i) => Object.is(value, entry.inputs[i])),
      );
      if (hit) return hit.value as T;
      const value = create();
      entries.push({ inputs, value });
      facts.set(key, entries);
      return value;
    },
  };
};
const proposal = naturalLayoutProposal;
const request = { kind: 'layout' as const, proposal };
const item = () => {
  const selected = {};
  const onMeasure = vi.fn();
  const measure = <T extends LayoutMeasurementAxis>(p: LayoutProposal, axis: T) => {
    onMeasure(axis, p);
    const answer: LayoutContribution =
      axis === 'x'
        ? { axis, width: 18 }
        : axis === 'y'
          ? { axis, height: 10 }
          : { axis: 'both', width: 18, height: 10 };
    return answer as Extract<LayoutContribution, { axis: T }>;
  };
  const layout = vi.fn(() => ({ allocationBounds: { x: -2, y: 3, width: 18, height: 10 }, selected }));
  return { selected, onMeasure, measure, layout };
};
it('数值 Grid 由同一列分配延续到最终定位，保留调用方的选择', () => {
  const ctx = group(),
    cell = item(),
    box = { columns: [{ kind: 'fraction' as const, factor: 1 }], padding: 2 };
  const cells = [{ kind: 'grid' as const, key: 'title', measure: cell.measure, layout: cell.layout }];
  expect(calculateGridLayout(ctx, box, cells, { kind: 'contribution', axis: 'y', proposal })).toEqual({
    axis: 'y',
    height: 14,
  });
  expect(cell.layout).not.toHaveBeenCalled();
  const before = cell.onMeasure.mock.calls.length;
  const result = calculateGridLayout(ctx, { ...box }, cells, request);
  expect(cell.onMeasure).toHaveBeenCalledTimes(before);
  expect(cell.layout).toHaveBeenCalledTimes(1);
  expect(result.items[0].selected).toBe(cell.selected);
  expect(result.items[0]).toMatchObject({
    key: 'title',
    sourceIndex: 0,
    translation: { x: 4, y: -1 },
    allocationBounds: { x: 2, y: 2, width: 18, height: 10 },
  });
  expect(result.allocationBounds).toEqual({ x: 0, y: 0, width: 22, height: 14 });
});
it('Flex 的已知轴无需访问子项；空分组无选择；回调异常原样传播', () => {
  const ctx = group(),
    cell = item();
  const box = { size: { x: { kind: 'fixed' as const, value: 90 } } };
  const cells = [{ kind: 'flex' as const, measure: cell.measure, layout: cell.layout }];
  expect(calculateFlexLayout(ctx, box, cells, { kind: 'contribution', axis: 'x', proposal })).toEqual({
    axis: 'x',
    width: 90,
  });
  expect(cell.onMeasure).not.toHaveBeenCalled();
  expect(calculateFlexLayout(ctx, box, cells, request).items[0].selected).toBe(cell.selected);
  expect(calculateFlexLayout(group(), {}, [], request).items).toEqual([]);
  const cause = new Error('measure');
  expect(() =>
    calculateFlexLayout(
      group(),
      {},
      [
        {
          ...cells[0],
          measure: () => {
            throw cause;
          },
        },
      ],
      request,
    ),
  ).toThrow(cause);
});

it('列区间重算但每项可用宽度不变时，最小、自然与正式布局不重复测行', () => {
  const ctx = group(),
    cell = item();
  const box = { columns: [{ kind: 'fraction' as const, factor: 1 }] };
  const cells = [{ kind: 'grid' as const, key: 'value', measure: cell.measure, layout: cell.layout }];
  const contributions = () => cell.onMeasure.mock.calls.filter(([axis]) => axis === 'y').map(([, p]) => p.y.mode);
  calculateGridLayout(ctx, box, cells, { kind: 'contribution', axis: 'y', proposal });
  expect(contributions()).toEqual(['minimum', 'natural']);
  calculateGridLayout(ctx, box, cells, {
    kind: 'contribution',
    axis: 'y',
    proposal: { x: proposal.x, y: { kind: 'intrinsic', mode: 'minimum' } },
  });
  calculateGridLayout(ctx, box, cells, {
    kind: 'layout',
    proposal: { x: { kind: 'exact', value: 18 }, y: { kind: 'exact', value: 10 } },
  });
  expect(contributions()).toEqual(['minimum', 'natural']);
  calculateGridLayout(ctx, box, cells, {
    kind: 'layout',
    proposal: { x: { kind: 'exact', value: 32 }, y: { kind: 'exact', value: 10 } },
  });
  expect(contributions()).toEqual(['minimum', 'natural', 'minimum', 'natural']);
});
