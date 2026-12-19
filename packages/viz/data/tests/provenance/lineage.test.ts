import { NonBlankStringSchema } from '@retikz/foundation';
import { describe, expect, it } from 'vitest';
import { literal, object } from 'zod';

import type { DataLineageEvent, DataLineageRun, DataRecord } from '../../src';
import {
  applyDataTransforms,
  createDataLineageRecorder,
  defineDataReducer,
  defineDataReducerImplementation,
  defineDataTransform,
  defineDataTransformImplementation,
  readSourceIndex,
  readSourceIndices,
  resolveDataReducerImplementationRegistry,
  resolveDataReducerRegistry,
  resolveDataTransformRegistry,
  RetikzDataError,
  tagSourceIndex,
} from '../../src';
import { withGroupProvenance } from '../../src/provenance';

const SALES: Array<DataRecord> = [
  { month: 'Jan', product: 'A', revenue: 3 },
  { month: 'Jan', product: 'B', revenue: 5 },
  { month: 'Feb', product: 'A', revenue: 2 },
  { month: 'Feb', product: 'B', revenue: 4 },
  { month: 'Feb', product: 'C', revenue: 6 },
];

/** 事件测试要求运行确实存在，不将缺失运行视为空事件 */
const lineageEventsOf = (lineage: DataLineageRun | undefined): Array<DataLineageEvent> => {
  if (lineage === undefined) throw new Error('expected an explicitly enabled lineage run');
  return lineage.events;
};

const eventsOf = <TKind extends DataLineageEvent['kind']>(
  events: Array<DataLineageEvent>,
  kind: TKind,
): Array<Extract<DataLineageEvent, { kind: TKind }>> =>
  events.filter((event): event is Extract<DataLineageEvent, { kind: TKind }> => event.kind === kind);

describe('数据血缘记录器', () => {
  it('默认不开启血缘；显式启用时仅记录受限的源数据与变换步骤', () => {
    const plain = applyDataTransforms(tagSourceIndex(SALES), [
      {
        kind: 'summarize',
        params: {
          groupBy: ['month'],
          metrics: [{ kind: 'sum', field: 'revenue', as: 'totalRevenue' }],
        },
      },
    ]).rows;

    expect(readSourceIndices(plain[0])).toEqual([0, 1]);

    const { rows, lineage } = applyDataTransforms(
      SALES,
      [
        {
          kind: 'summarize',
          params: {
            groupBy: ['month'],
            metrics: [{ kind: 'sum', field: 'revenue', as: 'totalRevenue' }],
          },
        },
      ],
      { provenance: true, lineage: {} },
    );

    expect(rows).toEqual([
      expect.objectContaining({ month: 'Jan', totalRevenue: 8 }),
      expect.objectContaining({ month: 'Feb', totalRevenue: 12 }),
    ]);
    expect(eventsOf(lineageEventsOf(lineage), 'source')).toHaveLength(1);
    expect(eventsOf(lineageEventsOf(lineage), 'transformStep')).toEqual([
      expect.objectContaining({
        operationIndex: 0,
        operationKind: 'summarize',
        inputRowCount: 5,
        outputRowCount: 2,
        inputFields: ['month', 'revenue'],
        outputFields: ['totalRevenue'],
        outputSourceIdentity: { mode: 'summary', count: 5, indices: [0, 1, 2, 3, 4], truncated: false },
      }),
    ]);
    expect(eventsOf(lineageEventsOf(lineage), 'rowSample')).toHaveLength(0);
    expect(eventsOf(lineageEventsOf(lineage), 'reducerOperation')).toHaveLength(0);
  });

  it('sourceIdentity 为 false 时省略全部来源身份摘要', () => {
    const recorder = createDataLineageRecorder({ sourceIdentity: false, reducerOperations: true });
    const tagged = tagSourceIndex(SALES.slice(0, 2));
    recorder.recordSource(tagged);
    recorder.recordTransformStep({
      operationIndex: 0,
      operation: { kind: 'sort' },
      inputRows: tagged,
      outputRows: tagged,
      inputFields: ['revenue'],
      outputFields: [],
    });

    expect(recorder.events).toEqual([
      { kind: 'source', rowCount: 2 },
      {
        kind: 'transformStep',
        operationIndex: 0,
        operationKind: 'sort',
        inputRowCount: 2,
        outputRowCount: 2,
        inputFields: ['revenue'],
        outputFields: [],
      },
    ]);
  });

  it('仅在对应开关开启时记录字段流、归约操作与选择器操作', () => {
    const { lineage } = applyDataTransforms(
      SALES,
      [
        {
          kind: 'annotate',
          params: {
            groupBy: ['month'],
            metrics: [{ kind: 'mean', field: 'revenue', as: 'averageRevenue' }],
          },
        },
      ],
      { provenance: true, lineage: { fieldFlow: true, reducerOperations: true } },
    );

    expect(eventsOf(lineageEventsOf(lineage), 'fieldFlow')).toEqual([
      expect.objectContaining({
        operationIndex: 0,
        operationKind: 'annotate',
        inputFields: ['month', 'revenue'],
        outputFields: ['averageRevenue'],
      }),
    ]);
    expect(eventsOf(lineageEventsOf(lineage), 'reducerOperation')).toEqual([
      expect.objectContaining({
        operationKind: 'mean',
        inputFields: ['revenue'],
        outputFields: ['averageRevenue'],
        rowCount: 2,
      }),
      expect.objectContaining({
        operationKind: 'mean',
        inputFields: ['revenue'],
        outputFields: ['averageRevenue'],
        rowCount: 3,
      }),
    ]);
    expect(eventsOf(lineageEventsOf(lineage), 'selectorOperation')).toHaveLength(0);

    const selectorOnly = applyDataTransforms(
      SALES,
      [{ kind: 'select', params: { groupBy: ['month'], selector: { kind: 'top', by: 'revenue', n: 1 } } }],
      { provenance: true, lineage: { selectorOperations: true } },
    );

    expect(eventsOf(lineageEventsOf(selectorOnly.lineage), 'selectorOperation')).toEqual([
      expect.objectContaining({
        operationKind: 'top',
        operation: { kind: 'top', by: 'revenue', n: 1 },
        inputFields: ['revenue'],
        selectedSourceIdentity: { mode: 'summary', count: 1, indices: [1], truncated: false },
      }),
      expect.objectContaining({
        operationKind: 'top',
        operation: { kind: 'top', by: 'revenue', n: 1 },
        inputFields: ['revenue'],
        selectedSourceIdentity: { mode: 'summary', count: 1, indices: [4], truncated: false },
      }),
    ]);
    expect(eventsOf(lineageEventsOf(selectorOnly.lineage), 'reducerOperation')).toHaveLength(0);
  });

  it('按白名单限制行样本并拒绝非法采样行数、空字段白名单与空白字段', () => {
    const { lineage } = applyDataTransforms(SALES, [{ kind: 'sort', params: { field: 'revenue' } }], {
      provenance: true,
      lineage: { rowSamples: { maxRows: 1, fields: ['month', 'revenue'] } },
    });

    expect(eventsOf(lineageEventsOf(lineage), 'rowSample')).toEqual([
      expect.objectContaining({ operationIndex: 0, phase: 'input', rows: [{ month: 'Jan', revenue: 3 }] }),
      expect.objectContaining({ operationIndex: 0, phase: 'output', rows: [{ month: 'Feb', revenue: 2 }] }),
    ]);

    expect(() => createDataLineageRecorder({ rowSamples: { maxRows: 0, fields: ['month'] } })).toThrow(
      /rowSamples\.maxRows/,
    );
    expect(() => createDataLineageRecorder({ rowSamples: { maxRows: 1, fields: [] } })).toThrow(/rowSamples\.fields/);
    expect(() => createDataLineageRecorder({ rowSamples: { maxRows: 1, fields: ['   '] } })).toThrow(RetikzDataError);
    expect(() => createDataLineageRecorder({ calculationDetails: { maxRows: 1.5, fields: ['month'] } })).toThrow(
      /calculationDetails\.maxRows must be a positive integer/,
    );
    expect(() => createDataLineageRecorder({ calculationDetails: { maxRows: 1, fields: [''] } })).toThrow(
      'data lineage: calculationDetails.fields[0] must be a non-empty string',
    );

    for (const invalid of [0.5, 1.5, NaN, Infinity]) {
      expect(() => createDataLineageRecorder({ rowSamples: { maxRows: invalid, fields: ['month'] } })).toThrow(
        /rowSamples\.maxRows must be a positive integer/,
      );
      expect(() => createDataLineageRecorder({ sourceIdentity: { maxIndices: invalid } })).toThrow(
        /sourceIdentity\.maxIndices must be a positive integer/,
      );
    }
  });

  it('记录自定义变换步骤并以其 outputModel 作为字段流真源', () => {
    const doubleRevenue = defineDataTransform({
      kind: 'double-revenue',
      paramsSchema: object({ field: NonBlankStringSchema, as: NonBlankStringSchema }),
      inputFields: operation => [operation.params.field],
      outputModel: operation => ({
        kind: 'preserve',
        outputs: [{ field: operation.params.as, type: 'continuous' }],
      }),
    });
    const doubleRevenueImplementation = defineDataTransformImplementation({
      definition: doubleRevenue,
      apply: (rows, operation) =>
        rows.map(row => ({ ...row, [operation.params.as]: Number(row[operation.params.field]) * 2 })),
    });

    const { rows, lineage } = applyDataTransforms(
      [{ revenue: 3 }],
      [{ kind: 'double-revenue', params: { field: 'revenue', as: 'doubleRevenue' } }],
      {
        provenance: true,
        registries: { transforms: resolveDataTransformRegistry([doubleRevenue]) },
        dataTransformImplementations: [doubleRevenueImplementation],
        lineage: { fieldFlow: true },
      },
    );

    expect(rows).toEqual([expect.objectContaining({ revenue: 3, doubleRevenue: 6 })]);
    expect(eventsOf(lineageEventsOf(lineage), 'transformStep')).toEqual([
      expect.objectContaining({
        operationKind: 'double-revenue',
        inputFields: ['revenue'],
        outputFields: ['doubleRevenue'],
      }),
    ]);
    expect(eventsOf(lineageEventsOf(lineage), 'fieldFlow')[0]?.outputFields).toEqual(['doubleRevenue']);
  });

  it('区分 summary 截断与 full 完整来源身份，并在链式汇总与跨运行时保持原始标识', () => {
    const operations = [{ kind: 'summarize' as const, params: { metrics: [{ kind: 'count' as const, as: 'rows' }] } }];
    const summary = applyDataTransforms(SALES, operations, {
      provenance: true,
      lineage: { sourceIdentity: { maxIndices: 2 } },
    });
    const full = applyDataTransforms(SALES, operations, {
      provenance: true,
      lineage: { sourceIdentity: { mode: 'full' } },
    });

    expect(eventsOf(lineageEventsOf(summary.lineage), 'transformStep')[0]?.outputSourceIdentity).toEqual({
      mode: 'summary',
      count: 5,
      indices: [0, 1],
      truncated: true,
    });
    expect(eventsOf(lineageEventsOf(full.lineage), 'transformStep')[0]?.outputSourceIdentity).toEqual({
      mode: 'full',
      count: 5,
      indices: [0, 1, 2, 3, 4],
      truncated: false,
    });

    const chained = applyDataTransforms(
      SALES,
      [
        {
          kind: 'summarize',
          params: { groupBy: ['month'], metrics: [{ kind: 'sum', field: 'revenue', as: 'totalRevenue' }] },
        },
        { kind: 'summarize', params: { metrics: [{ kind: 'count', as: 'monthCount' }] } },
      ],
      { provenance: true, lineage: { sourceIdentity: { mode: 'full' } } },
    );
    expect(readSourceIndices(chained.rows[0])).toEqual([0, 1, 2, 3, 4]);
    expect(eventsOf(lineageEventsOf(chained.lineage), 'transformStep')[1]?.outputSourceIdentity).toEqual({
      mode: 'full',
      count: 5,
      indices: [0, 1, 2, 3, 4],
      truncated: false,
    });

    const tagged = tagSourceIndex([{ value: 30 }, { value: 10 }, { value: 20 }]);
    const sorted = applyDataTransforms(tagged, [{ kind: 'sort', params: { field: 'value' } }]).rows;
    const rerun = applyDataTransforms(sorted, [], { provenance: true, lineage: {} });
    expect(rerun.rows.map(readSourceIndex)).toEqual([1, 2, 0]);
    expect(eventsOf(lineageEventsOf(rerun.lineage), 'source')[0]?.sourceIdentity).toEqual({
      mode: 'summary',
      count: 3,
      indices: [1, 2, 0],
      truncated: false,
    });

    const grouped = withGroupProvenance({ total: 30 }, tagSourceIndex([{ value: 10 }, { value: 20 }]));
    const keptGroup = applyDataTransforms([grouped], [], { provenance: true, lineage: {} }).rows;
    expect(readSourceIndex(keptGroup[0])).toBeUndefined();
    expect(readSourceIndices(keptGroup[0])).toEqual([0, 1]);
  });

  it('流式投递 sink 事件默认不滞留内存，并将 sink 异常包装为 RetikzDataError', () => {
    const streamed: Array<DataLineageEvent> = [];

    const { lineage } = applyDataTransforms(SALES, [{ kind: 'sort', params: { field: 'revenue' } }], {
      provenance: true,
      lineage: { sink: event => streamed.push(event) },
    });
    const retained = applyDataTransforms(SALES, [{ kind: 'sort', params: { field: 'revenue' } }], {
      provenance: true,
      lineage: { sink: event => streamed.push(event), retainEvents: true },
    });

    expect(streamed.length).toBeGreaterThan(0);
    expect(lineageEventsOf(lineage)).toEqual([]);
    expect(lineageEventsOf(retained.lineage).length).toBeGreaterThan(0);

    expect(() =>
      applyDataTransforms([{ value: 1 }], [], {
        lineage: {
          sink: () => {
            throw new Error('sink exploded');
          },
        },
      }),
    ).toThrow(RetikzDataError);
  });

  it('仅在显式开启 calculationDetails 时采集自定义归约器明细行，并在变换未注册时中止', () => {
    const range = defineDataReducer({
      kind: 'range',
      schema: object({ kind: literal('range'), field: NonBlankStringSchema, as: NonBlankStringSchema }),
      inputFields: operation => [operation.field],
      outputs: operation => [{ field: operation.as }],
    });
    const rangeImplementation = defineDataReducerImplementation({
      definition: range,
      reduce: (rows, operation) => {
        const values = rows.map(row => Number(row[operation.field]));
        return { [operation.as]: Math.max(...values) - Math.min(...values) };
      },
    });
    const reducers = resolveDataReducerRegistry([range]);

    const { lineage } = applyDataTransforms(
      SALES,
      [
        {
          kind: 'summarize',
          params: { groupBy: ['month'], metrics: [{ kind: 'range', field: 'revenue', as: 'revenueRange' }] },
        },
      ],
      {
        provenance: true,
        context: {
          registries: {
            reducers,
            reducerImplementations: resolveDataReducerImplementationRegistry(reducers, [rangeImplementation]),
          },
        },
        lineage: { reducerOperations: true, calculationDetails: { maxRows: 1, fields: ['product', 'revenue'] } },
      },
    );

    expect(eventsOf(lineageEventsOf(lineage), 'reducerOperation')[0]).toEqual(
      expect.objectContaining({
        operationKind: 'range',
        detailRows: [{ product: 'A', revenue: 3 }],
      }),
    );

    expect(() =>
      applyDataTransforms([{ value: 1 }], [{ kind: 'missing', params: { value: 1 } }], {
        provenance: true,
        lineage: {},
      }),
    ).toThrow(/not registered/);
  });
});
