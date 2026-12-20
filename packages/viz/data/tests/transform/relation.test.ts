import { describe, expect, it } from 'vitest';

import { applyDataTransforms, readSourceIndices, tagSourceIndex } from '../../src';

describe('relate 变换', () => {
  const operation = {
    kind: 'relate' as const,
    params: {
      source: { selector: { kind: 'min' as const, by: 'value' }, fields: { x: 'x', y: 'value', id: 'id' } },
      target: { selector: { kind: 'max' as const, by: 'value' }, fields: { x: 'x', y: 'value', id: 'id' } },
      measures: [{ kind: 'difference' as const, field: 'value', as: 'delta', labelAs: 'deltaLabel', labelPrefix: '+' }],
    },
  };

  it('生成全局与分组关系行，并挂载由源行和目标行组成的组级来源索引', () => {
    const global = applyDataTransforms(
      tagSourceIndex([
        { id: 'a', x: 0, value: 12 },
        { id: 'b', x: 1, value: 4 },
        { id: 'c', x: 2, value: 21 },
      ]),
      [operation],
    ).rows;

    expect(global).toEqual([
      expect.objectContaining({
        sourceX: 1,
        sourceY: 4,
        sourceId: 'b',
        targetX: 2,
        targetY: 21,
        targetId: 'c',
        delta: 17,
        deltaLabel: '+17',
      }),
    ]);
    expect(Object.keys(global[0])).toEqual([
      'sourceX',
      'sourceY',
      'sourceId',
      'targetX',
      'targetY',
      'targetId',
      'delta',
      'deltaLabel',
    ]);
    expect(readSourceIndices(global[0])).toEqual([1, 2]);

    const grouped = applyDataTransforms(
      [
        { group: 'A', id: 'a1', x: 0, value: 12 },
        { group: 'A', id: 'a2', x: 1, value: 4 },
        { group: 'B', id: 'b1', x: 0, value: 7 },
        { group: 'B', id: 'b2', x: 1, value: 15 },
      ],
      [{ ...operation, params: { ...operation.params, groupBy: ['group'] } }],
    ).rows;

    expect(grouped).toEqual([
      expect.objectContaining({ group: 'A', sourceId: 'a2', targetId: 'a1', delta: 8 }),
      expect.objectContaining({ group: 'B', sourceId: 'b1', targetId: 'b2', delta: 8 }),
    ]);
  });

  it('确定性处理并列、跳过无有效端点的组，负差值不加正号前缀且非有限配对度量输出 NaN', () => {
    const tieAndSkip = applyDataTransforms(
      [
        { group: 'A', id: 'first', value: 10 },
        { group: 'A', id: 'last', value: 10 },
        { group: 'B', id: 'missing', value: undefined },
      ],
      [
        {
          kind: 'relate',
          params: {
            groupBy: ['group'],
            source: { selector: { kind: 'max', by: 'value', tie: 'last' }, fields: { id: 'id' } },
            target: { selector: { kind: 'first' }, fields: { id: 'id' } },
          },
        },
      ],
    ).rows;
    expect(tieAndSkip).toEqual([expect.objectContaining({ group: 'A', sourceId: 'last', targetId: 'first' })]);

    const negativeDelta = applyDataTransforms(
      [
        { step: 1, value: 20 },
        { step: 2, value: 5 },
      ],
      [
        {
          kind: 'relate',
          params: {
            source: { selector: { kind: 'min', by: 'step' }, fields: { step: 'step' } },
            target: { selector: { kind: 'max', by: 'step' }, fields: { step: 'step' } },
            measures: [{ kind: 'difference', field: 'value', as: 'delta', labelAs: 'deltaLabel', labelPrefix: '+' }],
          },
        },
      ],
    ).rows;
    expect(negativeDelta[0]).toMatchObject({ delta: -15, deltaLabel: '-15' });

    const nonFinite = applyDataTransforms(
      [
        { group: 'A', step: 1, value: null },
        { group: 'A', step: 2, value: 10 },
      ],
      [
        {
          kind: 'relate',
          params: {
            groupBy: ['group'],
            source: { selector: { kind: 'min', by: 'step' }, fields: { step: 'step' } },
            target: { selector: { kind: 'max', by: 'step' }, fields: { step: 'step' } },
            measures: [{ kind: 'difference', field: 'value', as: 'delta' }],
          },
        },
      ],
    ).rows;
    expect(nonFinite).toHaveLength(1);
    expect(Number.isNaN(nonFinite[0].delta)).toBe(true);
  });
});
