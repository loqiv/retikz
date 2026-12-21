import { createContractViolationError, naturalLayoutProposal, isContractViolationError } from '@retikz/core';
import type { LayoutContribution, LayoutMeasurementAxis, LayoutProposal } from '@retikz/core';
import { expect, it } from 'vitest';

import { calculateGridLayout, calculateFlexLayout } from '../../src';
import type { LayoutGroupContext } from '../../src';
import { createNumericDemand } from '../../src/_layout/group';

const makeGroup = () => {
  const entries: Array<{ key: object; inputs: ReadonlyArray<unknown>; value: unknown }> = [];
  const context: LayoutGroupContext = {
    groupKey: 'example',
    inputs: [],
    getOrCreateLayoutFact: <TValue>(key: object, inputs: ReadonlyArray<unknown>, create: () => TValue) => {
      const found = entries.find(
        entry =>
          entry.key === key &&
          inputs.length === entry.inputs.length &&
          inputs.every((v, i) => Object.is(v, entry.inputs[i])),
      );
      if (found) return found.value as TValue;
      const value = create();
      entries.push({ key, inputs, value });
      return value;
    },
  };
  return { context, entries };
};
const request = { kind: 'layout', proposal: naturalLayoutProposal } as const;
const child = (select: string, measure: (axis: LayoutMeasurementAxis) => LayoutContribution) => ({
  key: 'a',
  measure: <TAxis extends LayoutMeasurementAxis>(_p: LayoutProposal, axis: TAxis) =>
    measure(axis) as Extract<LayoutContribution, { axis: TAxis }>,
  layout: () => ({ allocationBounds: { x: -2, y: -1, width: 12, height: 15 }, selected: select }),
});
it('同值重新构建配置只选择本轮子项，不重复计算列、行与主轴', () => {
  const { context, entries } = makeGroup();
  let reads = 0;
  const solve = (value: string, group = context) => {
    const item = child(value, axis => {
      reads++;
      return axis === 'x' ? { axis, width: 12 } : { axis: 'y', height: 15 };
    });
    const grid = calculateGridLayout(
      group,
      { columns: [{ kind: 'fraction', factor: 1 }] },
      [{ ...item, kind: 'grid' }],
      { ...request, proposal: structuredClone(request.proposal) },
    );
    const flex = calculateFlexLayout(group, { direction: 'column' }, [{ ...item, kind: 'flex' }], {
      ...request,
      proposal: structuredClone(request.proposal),
    });
    for (const r of [grid, flex]) expect(r.items[0].selected).toBe(value);
  };
  solve('first');
  const initial = [entries.length, reads];
  expect(reads).toBeGreaterThan(0);
  solve('next');
  expect([entries.length, reads]).toEqual(initial);
  solve('other', { ...context, groupKey: 'other' });
  expect(reads).toBeGreaterThan(initial[1]);
  const second = reads;
  solve('changed', { ...context, inputs: [1] });
  expect(reads).toBeGreaterThan(second);
});
it('组键、轴、尺寸必须合法，业务错误保留原身份', () => {
  const solve = (key: string, read: (axis: LayoutMeasurementAxis) => LayoutContribution) =>
    calculateGridLayout(
      { ...makeGroup().context, groupKey: key },
      { columns: [{ kind: 'fraction', factor: 1 }] },
      [{ kind: 'grid', ...child('one', read) }],
      request,
    );
  const violation = (run: () => unknown) => {
    try {
      run();
    } catch (error) {
      expect(isContractViolationError(error)).toBe(true);
      return;
    }
    throw Error('expected contract violation');
  };
  for (const groupKey of ['', '  '])
    violation(() => solve(groupKey, axis => (axis === 'x' ? { axis, width: 10 } : { axis: 'y', height: 10 })));
  for (const bad of [
    { axis: 'y', height: 1 },
    { axis: 'x', width: NaN },
    { axis: 'x', width: -1 },
  ] as const)
    violation(() => solve('valid', () => bad));
  const error = Error('business');
  expect(() =>
    solve('valid', () => {
      throw error;
    }),
  ).toThrow(error);
});

it.each(['grid', 'flex'])('%s 按相同的交叉轴提案续用最小尺寸，不重复请求下界', kind => {
  const { context } = makeGroup();
  let reads = 0;
  const item = child('current', axis => {
    if (axis === 'x') reads++;
    return axis === 'x' ? { axis, width: 12 } : { axis: 'y', height: 15 };
  });
  const minimum = {
    kind: 'contribution',
    axis: 'x',
    proposal: { ...naturalLayoutProposal, x: { kind: 'intrinsic', mode: 'minimum' } },
  } as const;
  if (kind === 'grid') {
    const box = { columns: [{ kind: 'fraction', factor: 1 }] } as const;
    const items = [{ ...item, kind: 'grid' as const }];
    calculateGridLayout(context, { columns: [...box.columns] }, items, minimum);
    expect(reads).toBe(1);
    calculateGridLayout(context, { columns: [...box.columns] }, items, request);
  } else {
    const items = [{ ...item, kind: 'flex' as const }];
    calculateFlexLayout(context, { direction: 'row' }, items, minimum);
    expect(reads).toBe(1);
    calculateFlexLayout(context, { direction: 'row' }, items, request);
  }
  expect(reads).toBe(2);
});

it.each([true, false])('数值组正式槽不代答独立测量；先选择=%s', selectFirst => {
  const { context } = makeGroup();
  const fatal = createContractViolationError('independent failure');
  const demand = createNumericDemand(
    context,
    [
      {
        kind: 'grid',
        ...child('a', () => {
          throw fatal;
        }),
      },
    ],
    request,
  );
  const choose = () => expect(demand.layout(0, naturalLayoutProposal).slotSize).toEqual({ width: 12, height: 15 });
  if (selectFirst) choose();
  try {
    demand.measure(0, naturalLayoutProposal, 'x');
    throw Error('Expected independent failure');
  } catch (error) {
    expect(error).toBe(fatal);
  }
  if (!selectFirst) choose();
});
it('数值组不以固定主轴代答同一位置的固有宽度', () => {
  const { context } = makeGroup();
  const demand = createNumericDemand(
    context,
    [{ kind: 'grid', ...child('a', () => ({ axis: 'x', width: 12 })) }],
    request,
  );
  expect(demand.layout(0, { ...naturalLayoutProposal, x: { kind: 'exact', value: 99 } }).slotSize.width).toBe(99);
  expect(demand.measure(0, naturalLayoutProposal, 'x')).toBe(12);
});
