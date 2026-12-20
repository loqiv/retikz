import { describe, expect, it } from 'vitest';
import { object } from 'zod';

import type { DataRecord, IRDataTransform } from '../../src';
import {
  applyDataTransforms,
  applyDataTransformsToDataView,
  createDataView,
  defineDataTransform,
  defineDataTransformImplementation,
  readSourceIndex,
  readSourceIndices,
  resolveDataTransformImplementationRegistry,
  resolveDataTransformRegistry,
  RetikzDataError,
} from '../../src';
import { DEFAULT_DATA_TRANSFORM_CONTEXT } from '../../src/execution';
import { SOURCE_INDEX, SOURCE_INDICES } from '../../src/provenance';

const input: Array<DataRecord> = [{ value: 3 }, { value: 1 }];
const sort: IRDataTransform = { kind: 'sort', params: { field: 'value' } };

describe('同步变换入口', () => {
  it('裸行与视图入口都按当前阶段的模型发现输入列', () => {
    const definition = defineDataTransform({
      kind: 'pickContinuous',
      paramsSchema: object({}),
      inputFields: (_, context) => {
        const field = context.model.find(item => item.type === 'continuous');
        if (!field) throw new Error('expected continuous input');
        return [field.name];
      },
      outputModel: () => ({ kind: 'preserve', outputs: [] }),
    });
    const options = {
      registries: { transforms: resolveDataTransformRegistry([definition]) },
      dataTransformImplementations: [defineDataTransformImplementation({ definition, apply: rows => rows })],
      lineage: true,
    };
    const transforms = [{ kind: definition.kind, params: {} }];
    const view = createDataView(input, [{ name: 'value', type: 'continuous' }]);
    expect(applyDataTransforms(input, transforms, options).lineage?.events).toEqual(
      applyDataTransformsToDataView(view, transforms, options).lineage?.events,
    );
    const grouped = applyDataTransforms(
      [],
      [{ kind: 'summarize', params: { metrics: [{ kind: 'count', as: 'total' }] } }, ...transforms],
      options,
    );
    expect(grouped.lineage?.events).toContainEqual(
      expect.objectContaining({ kind: 'transformStep', operationIndex: 1, inputFields: ['total'] }),
    );
  });

  it('裸行允许未观测的输入路径，但不能在替换模型后重新补入旧列', () => {
    const nested = [{ payload: { value: 3 } }, { payload: { value: 1 } }];
    const byPath = { kind: 'sort', params: { field: 'payload.value' } };
    expect(applyDataTransforms(nested, [byPath]).rows).toEqual([nested[1], nested[0]]);
    expect(applyDataTransforms([], [byPath]).rows).toEqual([]);
    expect(() => applyDataTransformsToDataView(createDataView([], []), [byPath])).toThrow(/missing input field/);
    expect(() =>
      applyDataTransforms(input, [{ kind: 'summarize', params: { metrics: [{ kind: 'count', as: 'total' }] } }, sort]),
    ).toThrow(/missing input field/);
  });

  it('保持默认变换上下文在运行时不可变', () => {
    const original = DEFAULT_DATA_TRANSFORM_CONTEXT.readSourceIndex;
    const changed = Reflect.set(DEFAULT_DATA_TRANSFORM_CONTEXT, 'readSourceIndex', () => -1);

    try {
      expect(Object.isFrozen(DEFAULT_DATA_TRANSFORM_CONTEXT)).toBe(true);
      expect(changed).toBe(false);
      expect(DEFAULT_DATA_TRANSFORM_CONTEXT.readSourceIndex).toBe(original);
    } finally {
      if (changed) Reflect.set(DEFAULT_DATA_TRANSFORM_CONTEXT, 'readSourceIndex', original);
    }
  });

  it.each([undefined, false])('为 lineage=%s 的空变换链原样保留输入引用', lineage => {
    const result = applyDataTransforms(input, [], { lineage });
    expect(result.rows).toBe(input);
    expect(result.lineage).toBeUndefined();

    const view = createDataView(input, [{ name: 'value', type: 'continuous' }]);
    const viewResult = applyDataTransformsToDataView(view, [], { lineage });
    expect(viewResult.dataView).toBe(view);
    expect(viewResult.lineage).toBeUndefined();
  });

  it.each([
    { provenance: false, recordEvents: false },
    { provenance: true, recordEvents: false },
    { provenance: false, recordEvents: true },
    { provenance: true, recordEvents: true },
  ])('保持 provenance=$provenance 独立于 lineage=$recordEvents', ({ provenance, recordEvents }) => {
    const result = applyDataTransforms(input, [sort], { provenance, lineage: recordEvents });
    expect(result.rows.map(row => row.value)).toEqual([1, 3]);
    expect(result.rows.map(readSourceIndex)).toEqual(provenance ? [1, 0] : [undefined, undefined]);
    expect(input.map(readSourceIndex)).toEqual([undefined, undefined]);
    if (recordEvents) {
      expect(result.lineage?.events.map(event => event.kind)).toEqual(['source', 'transformStep']);
      expect(result.lineage?.events[0]).toMatchObject({
        sourceIdentity: { count: provenance ? 2 : 0, indices: provenance ? [0, 1] : [] },
      });
    } else {
      expect(result.lineage).toBeUndefined();
    }
  });

  it('无论 provenance 开关取值如何均保留已有的单行与组级来源标记', () => {
    const marked = [
      { value: 3, [SOURCE_INDEX]: 8 },
      { value: 1, [SOURCE_INDICES]: [4, 6] },
    ];
    for (const provenance of [false, true]) {
      const { rows } = applyDataTransforms(marked, [sort], { provenance });
      expect(readSourceIndices(rows[0])).toEqual([4, 6]);
      expect(readSourceIndex(rows[1])).toBe(8);
    }
  });

  it('空变换链开启 provenance/lineage 时仍建立来源并记录 source 事件', () => {
    const view = createDataView(input, [{ name: 'value', type: 'continuous' }]);
    const result = applyDataTransformsToDataView(view, [], { provenance: true, lineage: true });
    expect(result.dataView.rows.map(readSourceIndex)).toEqual([0, 1]);
    expect(result.dataView.model).toEqual(view.model);
    expect(result.lineage?.events.map(event => event.kind)).toEqual(['source']);
    expect(input.map(readSourceIndex)).toEqual([undefined, undefined]);
  });

  it('lineage: true 与 lineage: {} 使用相同的 summary 默认上限，且 provenance 独立于事件传播', () => {
    const rows = Array.from({ length: 21 }, (_, value) => ({ value }));
    const enabled = applyDataTransforms(rows, [sort], { provenance: true, lineage: true });
    const configured = applyDataTransforms(rows, [sort], { provenance: true, lineage: {} });

    expect(enabled.lineage?.events).toEqual(configured.lineage?.events);
    expect(enabled.lineage?.events[0]).toMatchObject({
      sourceIdentity: {
        mode: 'summary',
        count: 21,
        indices: Array.from({ length: 20 }, (_, index) => index),
        truncated: true,
      },
    });

    const grouped = applyDataTransforms(
      input,
      [{ kind: 'summarize', params: { metrics: [{ kind: 'sum', field: 'value', as: 'total' }] } }],
      { provenance: true },
    );
    expect(grouped.rows[0].total).toBe(4);
    expect(readSourceIndices(grouped.rows[0])).toEqual([0, 1]);
    expect(grouped.lineage).toBeUndefined();
  });

  it('阶段计算失败时保留已投递至 sink 的事件，并拒绝双通道重复传入实现', () => {
    const failure = new Error('external computation failed');
    const definition = defineDataTransform({
      kind: 'failingTransform',
      paramsSchema: object({}),
      outputModel: () => ({ kind: 'preserve', outputs: [] }),
    });
    const implementation = defineDataTransformImplementation({
      definition,
      apply: () => {
        throw failure;
      },
    });
    const delivered: Array<string> = [];

    expect(() =>
      applyDataTransforms(input, [{ kind: 'failingTransform', params: {} }], {
        registries: { transforms: resolveDataTransformRegistry([definition]) },
        dataTransformImplementations: [implementation],
        provenance: true,
        lineage: { sink: event => delivered.push(event.kind) },
      }),
    ).toThrow(RetikzDataError);
    expect(delivered).toEqual(['source']);

    expect(() =>
      applyDataTransforms(input, [sort], {
        dataTransformImplementations: [],
        context: {
          registries: {
            transformImplementations: resolveDataTransformImplementationRegistry(resolveDataTransformRegistry(), []),
          },
        },
      }),
    ).toThrow(RetikzDataError);
  });
});
