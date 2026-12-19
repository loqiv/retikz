import { describe, expect, it } from 'vitest';
import { literal, strictObject, string } from 'zod';

import type { IRDataTransform } from '../../src';
import {
  applyDataTransformsToDataView,
  assertDataTransformModel,
  createDataView,
  defineDataReducer,
  defineDataReducerImplementation,
  readSourceIndex,
  resolveCanonicalDataInput,
  resolveDataReducerRegistry,
  resolveDataTransforms,
  tagSourceIndex,
} from '../../src';
import { ingestDataTransformResult } from '../../src/execution';

const valuesReducer = defineDataReducer({
  kind: 'custom-values',
  schema: strictObject({ kind: literal('custom-values'), field: string(), as: string() }),
  inputFields: operation => [operation.field],
  outputs: operation => [{ field: operation.as }],
});
const valuesImplementation = defineDataReducerImplementation({
  definition: valuesReducer,
  reduce: (rows, operation) => ({ [operation.as]: rows.map(row => row[operation.field]) }),
});
const valuesContext = { registries: { reducers: resolveDataReducerRegistry([valuesReducer]) } };
const valuesOptions = { context: valuesContext, dataReducerImplementations: [valuesImplementation] };

describe('变换结果校验与规范输入解析', () => {
  it('保留完整空输出模型且不重新解析规范时间值，并拒绝模型重复/漂移与值域不符', () => {
    const model = [{ name: 'when', type: 'temporal' as const }];
    const resolution = resolveDataTransforms([], model);
    const empty = ingestDataTransformResult(resolution, { rows: [], model });
    expect(empty.model.find(field => field.name === 'when')?.type).toBe('temporal');

    const rows = [{ when: 1700000000000 }];
    expect(ingestDataTransformResult(resolution, { rows, model }).rows).toBe(rows);

    const numModel = [{ name: 'value', type: 'continuous' as const }];
    const numResolution = resolveDataTransforms([], numModel);
    expect(() =>
      ingestDataTransformResult(numResolution, { rows: [], model: [{ name: 'value', type: 'categorical' }] }),
    ).toThrow(/model/);
    expect(() => ingestDataTransformResult(numResolution, { rows: [{ value: '2' }], model: numModel })).toThrow(
      /value/,
    );
    expect(() => ingestDataTransformResult(numResolution, { rows: [], model: [] })).toThrow(/model/);
    expect(() =>
      assertDataTransformModel(numModel, [
        { name: 'value', type: 'continuous' },
        { name: 'value', type: 'continuous' },
      ]),
    ).toThrow(/model/);
  });

  it('保留分组类型与顺序证据，同时在空或非标量场景下保留无类型自定义输出字段', () => {
    const resolution = resolveDataTransforms(
      [
        {
          operation: {
            kind: 'summarize',
            params: { groupBy: ['group'], metrics: [{ kind: 'custom-values', field: 'value', as: 'range' }] },
          },
        },
      ],
      [
        { name: 'group', type: 'categorical', order: ['B', 'A'] },
        { name: 'value', type: 'continuous' },
      ],
      valuesContext,
    );

    expect(resolution.stages[0].outputModel).toEqual([
      { name: 'group', type: 'categorical', order: ['B', 'A'] },
      { name: 'range' },
    ]);

    const view = ingestDataTransformResult(resolution, {
      rows: [{ group: 'A', range: [1, 4], payload: 'raw' }],
      model: resolution.stages[0].outputModel,
    });
    expect(view.model.find(field => field.name === 'payload')).toBeUndefined();
    expect(applyDataTransformsToDataView(view, [{ kind: 'sort', params: { field: 'group' } }]).dataView.model).toEqual(
      resolution.stages[0].outputModel,
    );
    expect(() => applyDataTransformsToDataView(view, [{ kind: 'sort', params: { field: 'payload' } }])).toThrow(
      /missing input field/,
    );

    const valueModel = [{ name: 'value', type: 'continuous' as const }];
    const emptyInput = ingestDataTransformResult(resolveDataTransforms([], valueModel), {
      rows: [],
      model: valueModel,
    });
    const root = applyDataTransformsToDataView(
      emptyInput,
      [
        {
          kind: 'summarize',
          params: { groupBy: ['value'], metrics: [{ kind: 'custom-values', field: 'value', as: 'range' }] },
        },
      ],
      valuesOptions,
    ).dataView;
    const mark = applyDataTransformsToDataView(root, [{ kind: 'sort', params: { field: 'range' } }]).dataView;
    expect(mark.rows).toEqual([]);
    expect(mark.model).toEqual([{ name: 'value', type: 'continuous' }, { name: 'range' }]);
  });

  it('通过分组 extent 摘要与下游排序保持双端点连续类型并在空行与值域漂移时严格校验', () => {
    const model = [
      { name: 'group', type: 'categorical' as const, order: ['B', 'A'] },
      { name: 'value', type: 'continuous' as const },
    ];
    const input = createDataView(
      [
        { group: 'A', value: 4 },
        { group: 'B', value: 2 },
        { group: 'A', value: 1 },
      ],
      model,
    );
    const operation = {
      kind: 'summarize',
      params: { groupBy: ['group'], metrics: [{ kind: 'extent', field: 'value', as: { min: 'low', max: 'high' } }] },
    } satisfies IRDataTransform;
    const expectedModel = [
      { name: 'group', type: 'categorical', order: ['B', 'A'] },
      { name: 'low', type: 'continuous' },
      { name: 'high', type: 'continuous' },
    ];

    const view = applyDataTransformsToDataView(input, [operation]).dataView;
    expect(view.model).toEqual(expectedModel);
    expect(view.rows).toEqual([
      { group: 'A', low: 1, high: 4 },
      { group: 'B', low: 2, high: 2 },
    ]);

    const sorted = applyDataTransformsToDataView(view, [{ kind: 'sort', params: { field: 'high' } }]).dataView;
    expect(sorted.rows).toEqual([
      { group: 'B', low: 2, high: 2 },
      { group: 'A', low: 1, high: 4 },
    ]);

    const empty = applyDataTransformsToDataView(createDataView([], model), [operation]).dataView;
    expect(empty.rows).toEqual([]);
    expect(empty.model).toEqual(expectedModel);

    const resolution = resolveDataTransforms([{ operation }], model);
    expect(() =>
      ingestDataTransformResult(resolution, { rows: [{ group: 'A', low: [1, 4], high: 4 }], model: view.model }),
    ).toThrow(/value/);
  });

  it('resolveCanonicalDataInput 校验 source/result 模型与值域并清除上游来源标记', () => {
    const model = [{ name: 'value', type: 'continuous' as const }];

    expect(() => resolveCanonicalDataInput({ kind: 'source', source: { id: 1 } })).toThrow(/explicit complete/);
    expect(() =>
      resolveCanonicalDataInput({ kind: 'source', source: { id: 1 } }, [
        { name: 'value', type: 'continuous', format: 'numberString' },
      ]),
    ).toThrow(/source formats/);

    expect(resolveCanonicalDataInput({ kind: 'source', source: { id: 1 } }, model)).toEqual({
      kind: 'source',
      source: { id: 1 },
      model,
    });

    const taggedRows = tagSourceIndex([{ value: 1 }]);
    const resultStage = resolveCanonicalDataInput(
      { kind: 'result', result: { rows: taggedRows, model, lineage: { events: [{ kind: 'source', rowCount: 1 }] } } },
      model,
    );
    expect(resultStage.kind).toBe('result');
    if (resultStage.kind === 'result') {
      expect(readSourceIndex(resultStage.result.rows[0])).toBeUndefined();
      expect(readSourceIndex(taggedRows[0])).toBe(0);
      expect(resultStage.result.lineage?.events).toHaveLength(1);
    }

    expect(() =>
      resolveCanonicalDataInput(
        { kind: 'result', result: { rows: [{ value: 1 }], model: [{ name: 'value', type: 'categorical' }] } },
        model,
      ),
    ).toThrow(/model/);
    expect(() => resolveCanonicalDataInput({ kind: 'result', result: { rows: [{ value: 'bad' }], model } })).toThrow(
      /value/,
    );
  });
});
