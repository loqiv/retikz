import {
  applyDataTransforms,
  applyDataTransformsToDataView,
  createDataTransformExecutor,
  executeDataTransforms,
  readSourceIndices,
  resolveDataTransforms,
} from '@retikz/data';
import type { IRDataTransform, IRDataTransformDeclaration } from '@retikz/data';
import { expect } from 'vitest';

import { rowCounts, dataAsyncBench, dataBench, makeRows, model, prepareOptions } from './_workloads';

const summary: IRDataTransform = {
  kind: 'summarize',
  params: {
    groupBy: ['group'],
    metrics: [{ kind: 'sum', field: 'x', as: 'total' }],
  },
};

for (const count of rowCounts) {
  for (const mode of ['off', 'provenance', 'lineage'] as const) {
    dataBench('execution', 'DataView/汇总/' + mode, 'rows=' + count, () => {
      const rows = makeRows(count);
      const view = { rows, model };
      const operations = [summary];
      const options = { ...prepareOptions(), provenance: mode === 'provenance', lineage: mode === 'lineage' };
      const members = Map.groupBy(
        rows.map((row, index) => ({ ...row, index })),
        row => row.group,
      );
      return {
        run: () => applyDataTransformsToDataView(view, operations, options),
        verify: result => {
          expect(result.dataView.rows).toHaveLength(members.size);
          for (const row of result.dataView.rows) {
            const group = members.get(String(row.group))!;
            expect(row.total).toBe(group.reduce((sum, member) => sum + member.x, 0));
            expect(readSourceIndices(row)).toEqual(options.provenance ? group.map(member => member.index) : undefined);
          }
          expect(result.lineage?.events.map(event => event.kind)).toEqual(
            options.lineage ? ['source', 'transformStep'] : undefined,
          );
        },
      };
    });
  }
  dataBench('execution', 'DataView/分组求和后降序', 'rows=' + count, () => {
    const rows = makeRows(count);
    const view = { rows, model };
    const options = prepareOptions();
    const chain: Array<IRDataTransform> = [summary, { kind: 'sort', params: { field: 'total', order: 'descending' } }];
    const expected = Array.from(
      Map.groupBy(rows, row => row.group),
      ([group, members]) => ({ group, total: members.reduce((sum, row) => sum + row.x, 0) }),
    ).sort((a, b) => b.total - a.total);
    return {
      run: () => applyDataTransformsToDataView(view, chain, options),
      verify: result => {
        expect(result.dataView.rows).toEqual(expected);
        expect(result.dataView.model).toEqual([
          { name: 'group', type: 'categorical' },
          { name: 'total', type: 'continuous' },
        ]);
      },
    };
  });

  for (const mode of ['off', 'lineage'] as const) {
    dataAsyncBench('execution', 'async/分组求和后降序/' + mode, 'rows=' + count, () => {
      const rows = makeRows(count);
      const { registries } = prepareOptions();
      const executor = createDataTransformExecutor();
      const declarations: Array<IRDataTransformDeclaration> = [
        { operation: summary },
        { operation: { kind: 'sort', params: { field: 'total', order: 'descending' } } },
      ];
      const resolution = resolveDataTransforms(declarations, model, { registries });
      const input = { kind: 'result' as const, result: { rows, model } };
      const request = { lineage: mode === 'lineage' };
      const expected = Array.from(
        Map.groupBy(rows, row => row.group),
        ([group, members]) => ({ group, total: members.reduce((sum, row) => sum + row.x, 0) }),
      ).sort((a, b) => b.total - a.total);
      return {
        run: () => executeDataTransforms(input, resolution, executor, request),
        verify: result => {
          expect(result.rows).toEqual(expected);
          expect(result.model).toEqual([
            { name: 'group', type: 'categorical' },
            { name: 'total', type: 'continuous' },
          ]);
          expect(result.lineage?.events.map(event => event.kind)).toEqual(
            mode === 'lineage' ? ['source', 'transformStep', 'transformStep'] : undefined,
          );
        },
      };
    });
  }
}

for (const stages of [1, 8]) {
  dataAsyncBench('execution', 'async/prepare', 'stages=' + stages, () => {
    const { registries } = prepareOptions();
    const executor = createDataTransformExecutor();
    const declarations: Array<IRDataTransformDeclaration> = Array.from({ length: stages }, (_, index) => ({
      operation: {
        kind: 'derive-interval',
        params: {
          from: index === 0 ? 'x' : 'end' + (index - 1),
          startField: 'start' + index,
          endField: 'end' + index,
        },
      },
    }));
    const resolution = resolveDataTransforms(declarations, model, { registries });
    const descriptor = { kind: 'result' as const, model };
    return {
      run: () => executor.prepare(descriptor, resolution),
      verify: prepared => {
        expect(prepared.kind).toBe('ready');
      },
    };
  });
}

for (const width of [4, 32]) {
  for (const count of rowCounts) {
    for (const input of ['rows', 'DataView']) {
      dataBench('execution', input + '/sort', 'rows=' + count + ',width=' + width, () => {
        const extras = Object.fromEntries(Array.from({ length: width - 3 }, (_, i) => ['extra' + i, i]));
        const rows = makeRows(count).map(row => ({ ...row, ...extras }));
        const view = {
          rows,
          model: [...model, ...Object.keys(extras).map(name => ({ name, type: 'continuous' as const }))],
        };
        const options = prepareOptions();
        const operations: Array<IRDataTransform> = [{ kind: 'sort', params: { field: 'x' } }];
        return {
          run:
            input === 'rows'
              ? () => applyDataTransforms(rows, operations, options).rows
              : () => applyDataTransformsToDataView(view, operations, options).dataView.rows,
          verify: result => {
            expect(result).toHaveLength(rows.length);
            expect(result.every((row, index) => row.x === index)).toBe(true);
          },
        };
      });
    }
  }
}

dataBench('execution', 'DataView/空链', 'stages=0', () => {
  const view = { rows: makeRows(10000), model };
  return { run: () => applyDataTransformsToDataView(view), verify: result => expect(result.dataView).toBe(view) };
});
