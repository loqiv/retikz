import { createCompositeInputBindings } from '@retikz/core';
import type { IRScene } from '@retikz/core';
import {
  applyDataTransforms,
  createDataTransformExecutor,
  defineDataTransform,
  defineDataTransformImplementation,
  defineFieldOrder,
  readSourceIndex,
  tagSourceIndex,
} from '@retikz/data';
import type { DataTransformImplementationProvider } from '@retikz/data';
import { NonBlankStringSchema } from '@retikz/foundation';
import { describe, expect, it } from 'vitest';
import { strictObject } from 'zod';

import { createPlotCompositeDefinitions, MarkSchema, PlotSchema, preparePlotData } from '../../src';
import { preparePlotLineageData } from '../../src/pipeline/compile';
import { readPreparedPlotLineage } from '../../src/pipeline/lineage';
import { lowerPlotCandidate } from '../../src/pipeline/lower';
import { compileTestResult } from '../helpers/compilation';
import { measureLabel } from '../helpers/text-measurement';

const specOf = () => {
  const spec = PlotSchema.options[0].parse({
    namespace: 'plot',
    type: 'plot',
    data: {
      reference: 'rows',
      model: [
        { name: 'value', type: 'continuous' },
        { name: 'group', type: 'categorical' },
      ],
    },
    dataExecution: { mode: 'external', external: 'fixture' },
    transform: [{ operation: { kind: 'normalize', params: { field: 'value', as: 'root' } } }],
    scales: [],
    coordinate: { type: 'cartesian2D' },
    marks: [
      {
        type: 'point',
        transforms: [{ operation: { kind: 'normalize', params: { field: 'root', as: 'local' } } }],
        encodings: { position: { x: { field: 'local' }, y: { field: 'value' } } },
      },
    ],
  });

  return { ...spec, marks: spec.marks.map(mark => MarkSchema.parse(mark)) };
};

const rows = [
  { value: 1, group: 'a' },
  { value: 2, group: 'b' },
];

describe('Plot 全范围数据准备', () => {
  it('为根变换使用 hybrid，为普通及 facet 图元使用独立 builtin 策略', async () => {
    const { coordinate: _coordinate, ...base } = specOf();
    void _coordinate;
    const spec = PlotSchema.parse({
      ...base,
      dataExecution: { root: { mode: 'hybrid', external: 'fixture' }, marks: { mode: 'builtin' } },
      view: {
        defaultView: 'main',
        arrangements: [
          {
            kind: 'facet',
            id: 'groups',
            coordinate: { type: 'cartesian2D' },
            view: 'main',
            column: { field: 'group' },
          },
        ],
      },
    });
    const provider: DataTransformImplementationProvider<never> = {
      resolve: stage => ({
        kind: 'supported',
        implementation: {
          definition: stage.definition,
          execute: input => {
            if (input.kind !== 'result') throw new Error('fixture requires result');
            return {
              rows: input.result.rows.map(row => ({ ...row, root: Number(row.value) + 10 })),
              model: stage.outputModel,
            };
          },
        },
      }),
    };
    const preparation = await preparePlotData(spec, {
      dataBindings: { rows: { kind: 'rows', rows } },
      dataTransformExecutor: createDataTransformExecutor({ externalProviders: [{ name: 'fixture', provider }] }),
    });
    const prepared = await preparation.execute();
    expect(prepared.root.rows.map(row => row.root)).toEqual([11, 12]);
    expect(prepared.marks[0]).toBeUndefined();
    expect(prepared.panels.map(panel => panel[0]!.rows.map(row => row.local))).toEqual([[1], [1]]);

    const plainSpec = specOf();
    plainSpec.dataExecution = { root: { mode: 'hybrid', external: 'fixture' }, marks: { mode: 'builtin' } };
    const plainPrepared = await (
      await preparePlotData(plainSpec, {
        dataBindings: { rows: { kind: 'rows', rows } },
        dataTransformExecutor: createDataTransformExecutor({ externalProviders: [{ name: 'fixture', provider }] }),
      })
    ).execute();
    expect(plainPrepared.marks[0]!.rows.map(row => row.local)).toEqual([11 / 23, 12 / 23]);

    spec.dataExecution = { root: { mode: 'hybrid', external: 'fixture' }, marks: {} };
    await expect(
      preparePlotData(spec, {
        dataBindings: { rows: { kind: 'rows', rows } },
        dataTransformExecutor: createDataTransformExecutor({
          dataExecution: { mode: 'external' },
          externalProviders: [{ name: 'fixture', provider }],
        }),
      }),
    ).rejects.toThrow(/mark/);
  });

  it('稀疏 marks 策略不继承 root 的 external，并允许单条声明覆盖两个作用域', async () => {
    const spec = specOf();
    spec.dataExecution = { root: { mode: 'external', external: 'missing' }, marks: {} };
    spec.transform![0].dataExecution = { mode: 'builtin' };
    const prepared = await (await preparePlotData(spec, { dataBindings: { rows: { kind: 'rows', rows } } })).execute();
    expect(prepared.root.rows.map(row => row.root)).toEqual([1 / 3, 2 / 3]);
    expect(prepared.marks[0]!.rows.map(row => row.local)).toEqual([1 / 3, 2 / 3]);

    spec.marks[0].transforms![0].dataExecution = { mode: 'external', external: 'missing' };
    await expect(preparePlotData(spec, { dataBindings: { rows: { kind: 'rows', rows } } })).rejects.toThrow(/mark/);
  });

  it('同步入口按实际作用域检查策略，并尊重单条 builtin 覆盖', () => {
    const spec = specOf();
    const compile = () =>
      compileTestResult(
        { type: 'scene', version: 1, children: [spec] },
        { composites: createPlotCompositeDefinitions({ rows }) },
      );
    spec.dataExecution = { root: { mode: 'builtin' }, marks: { mode: 'external', external: 'fixture' } };
    expect(compile).toThrow(/async preparation/);
    spec.marks[0].transforms![0].dataExecution = { mode: 'builtin' };
    expect(compile().scene.primitives.length).toBeGreaterThan(0);
    spec.dataExecution = { root: { mode: 'hybrid', external: 'fixture' }, marks: { mode: 'builtin' } };
    expect(compile).toThrow(/async preparation/);
  });

  it('在重复编译过程中消费一次非零种子抖动', async () => {
    const spec = specOf();
    spec.dataExecution = { mode: 'builtin' };
    spec.transform = [{ operation: { kind: 'jitter', params: { xField: 'value', amount: 0.5, seed: 31 } } }];
    spec.marks[0].transforms = [];
    spec.marks[0].encodings = { position: { x: { value: 'value' }, y: { value: 'value' } } };
    const plan = await preparePlotData(spec, { dataBindings: { rows: { kind: 'rows', rows } } });
    const prepared = await plan.execute();

    expect(prepared.root.rows.map(row => row.value)).not.toEqual(rows.map(row => row.value));

    const source: IRScene = { type: 'scene', version: 1, children: [spec] };
    const options = {
      composites: createPlotCompositeDefinitions({}),
      compositeInputs: createCompositeInputBindings(source, [{ path: ['children', 0], input: prepared }]),
    };
    const first = compileTestResult(source, options).scene;

    expect(compileTestResult(source, options).scene).toEqual(first);

    const expected = compileTestResult(
      { ...source, children: [{ ...spec, transform: [] }] },
      { composites: createPlotCompositeDefinitions({ rows: prepared.root.rows }) },
    ).scene;

    expect(first.primitives).toEqual(expected.primitives);
  });

  it('将结果来源重新定位到其本地数据集，同时保留独立的上游血缘', async () => {
    const upstreamRows = tagSourceIndex(
      Array.from({ length: 7 }, (_, index) => ({ value: index + 1, group: 'a' })),
    ).slice(5);
    const lineage = applyDataTransforms(rows, [], { provenance: true, lineage: {} }).lineage;
    expect(lineage).toBeDefined();
    const spec = specOf();
    spec.dataExecution = { mode: 'builtin' };
    spec.transform = [];
    spec.marks[0].transforms = [];
    spec.marks[0].encodings = { position: { x: { value: 'value' }, y: { value: 'value' } } };
    const plan = await preparePlotData(
      spec,
      {
        dataBindings: { rows: { kind: 'result', result: { rows: upstreamRows, model: spec.data.model!, lineage } } },
      },
      { provenance: true },
    );
    const prepared = await plan.execute();

    expect(prepared.root.rows.map(readSourceIndex)).toEqual([0, 1]);
    expect(upstreamRows.map(readSourceIndex)).toEqual([5, 6]);
    expect(prepared.root.lineage?.events).toEqual(lineage?.events);
  });

  it('在计算实际根和构面输入之前预检根和标记模板', async () => {
    const calls: Array<string> = [];
    const provider: DataTransformImplementationProvider<never> = {
      resolve: stage => {
        calls.push(`prepare:${stage.operation.kind}`);
        return {
          kind: 'supported',
          implementation: {
            definition: stage.definition,
            execute: input => {
              if (input.kind !== 'result') throw new Error('fixture requires result');

              calls.push(`execute:${input.result.rows.length}`);
              const operation = stage.operation.params as { field: string; as: string };

              return {
                rows: input.result.rows.map(row => ({ ...row, [operation.as]: Number(row[operation.field]) + 10 })),
                model: stage.outputModel,
              };
            },
          },
        };
      },
    };
    const { coordinate: _coordinate, ...base } = specOf();
    void _coordinate;
    const spec = PlotSchema.parse({
      ...base,
      view: {
        defaultView: 'main',
        arrangements: [
          {
            kind: 'facet',
            id: 'groups',
            coordinate: { type: 'cartesian2D' },
            view: 'main',
            column: { field: 'group' },
          },
        ],
      },
    });
    const plan = await preparePlotData(spec, {
      dataBindings: { rows: { kind: 'rows', rows } },
      dataTransformExecutor: createDataTransformExecutor({ externalProviders: [{ name: 'fixture', provider }] }),
    });

    expect(calls).toEqual(['prepare:normalize', 'prepare:normalize']);

    const prepared = await plan.execute();

    expect(prepared.root.rows.map(row => row.root)).toEqual([11, 12]);
    expect(prepared.panels.map(panel => panel[0]!.rows.map(row => row.local))).toEqual([[21], [22]]);

    const source: IRScene = { type: 'scene', version: 1, children: [spec] };
    const options = {
      composites: createPlotCompositeDefinitions({}),
      compositeInputs: createCompositeInputBindings(source, [{ path: ['children', 0], input: prepared }]),
    };
    compileTestResult(source, options);
    compileTestResult(source, options);

    expect(calls.filter(call => call.startsWith('execute'))).toEqual(['execute:2', 'execute:1', 'execute:1']);
    await expect(plan.execute()).rejects.toThrow(/once/i);
  });

  it('在任何根计算之前拒绝不支持的下游模板', async () => {
    let computations = 0;
    const provider: DataTransformImplementationProvider<never> = {
      resolve: stage =>
        stage.operation.kind === 'sort'
          ? { kind: 'unsupported', diagnostics: [{ code: 'UNSUPPORTED', message: 'sort unsupported' }] }
          : {
              kind: 'supported',
              implementation: {
                definition: stage.definition,
                execute: () => {
                  computations++;
                  return { rows: [], model: stage.outputModel };
                },
              },
            },
    };
    const spec = specOf();
    spec.marks[0].transforms = [{ operation: { kind: 'sort', params: { field: 'root' } } }];
    spec.marks[0].encodings = { position: { x: { field: 'root' }, y: { field: 'value' } } };

    await expect(
      preparePlotData(spec, {
        dataBindings: { rows: { kind: 'rows', rows } },
        dataTransformExecutor: createDataTransformExecutor({ externalProviders: [{ name: 'fixture', provider }] }),
      }),
    ).rejects.toThrow(/mark.*sort unsupported/i);
    expect(computations).toBe(0);
  });

  it('拒绝规范结果绑定上的源解析器并在执行前校验异步结果和源模型中的类别排序', async () => {
    const spec = specOf();
    await expect(
      preparePlotData(
        spec,
        {
          dataBindings: {
            rows: {
              kind: 'result',
              result: {
                rows,
                model: [
                  { name: 'value', type: 'continuous' },
                  { name: 'group', type: 'categorical' },
                ],
              },
            },
          },
        },
        { resolveField: () => undefined },
      ),
    ).rejects.toThrow(/canonical|parser/i);

    const orderSpec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: {
        reference: 'd',
        model: [
          { name: 'cat', type: 'categorical', order: 'business' },
          { name: 'val', type: 'continuous' },
        ],
      },
      scales: [{ type: 'linear', name: 'yv' }],
      coordinate: { type: 'cartesian2D', y: 'yv' },
      marks: [{ type: 'point', encodings: { position: { x: { field: 'cat' }, y: { field: 'val' } } } }],
    });
    const model = orderSpec.data.model ?? [];
    await expect(preparePlotData(orderSpec, { dataBindings: { d: { kind: 'source', source: {} } } })).rejects.toThrow(
      /unknown order/,
    );
    await expect(
      preparePlotData(
        { ...orderSpec, data: { reference: 'd' } },
        { dataBindings: { d: { kind: 'result', result: { rows: [], model } } } },
      ),
    ).rejects.toThrow(/unknown order/);
    const prepared = await preparePlotData(
      orderSpec,
      { dataBindings: { d: { kind: 'result', result: { rows: [], model } } } },
      { definitions: { fieldOrders: [defineFieldOrder({ name: 'business', compare: () => 0 })] } },
    );
    expect((await prepared.execute()).root.model).toEqual(model);
  });

  it('分面图元局部变换按匹配面板精确执行一次，零面板零执行，且预准备槽位缺项/多余面板均 fail-loud', async () => {
    let calls = 0;
    const tagTransformDef = defineDataTransform({
      kind: 'tag-exec',
      paramsSchema: strictObject({ field: NonBlankStringSchema }),
      inputFields: operation => [operation.params.field],
      outputModel: () => ({ kind: 'preserve', outputs: [] }),
    });
    const tagImpl = defineDataTransformImplementation({
      definition: tagTransformDef,
      apply: inputRows => {
        calls += 1;
        return inputRows;
      },
    });
    const facetSpec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: {
        reference: 'd',
        model: [
          { name: 'g', type: 'categorical' },
          { name: 'x', type: 'continuous' },
          { name: 'y', type: 'continuous' },
        ],
      },
      scales: [
        { type: 'linear', name: 'x', domain: [0, 10], domainPadding: 0 },
        { type: 'linear', name: 'y', domain: [0, 10], domainPadding: 0 },
      ],
      view: {
        defaultView: 'v1',
        arrangements: [
          {
            kind: 'facet',
            id: 'f',
            coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
            view: 'v1',
            column: { field: 'g' },
          },
        ],
      },
      marks: [
        {
          type: 'point',
          coordinateView: 'v1',
          transforms: [{ operation: { kind: 'tag-exec', params: { field: 'x' } } }],
          encodings: { position: { x: { field: 'x' }, y: { field: 'y' } } },
        },
      ],
    });
    const sharedOpts = {
      layout: { width: 300, height: 200 },
      definitions: { dataTransforms: [tagTransformDef] },
      implementations: { dataTransforms: [tagImpl] },
    };
    const twoPanelRows = [
      { g: 'A', x: 1, y: 2 },
      { g: 'B', x: 3, y: 4 },
    ];

    calls = 0;
    const preparedData = await (
      await preparePlotData(facetSpec, { dataBindings: { d: { kind: 'rows', rows: twoPanelRows } } }, sharedOpts)
    ).execute();
    expect(calls).toBe(2);
    expect(preparedData.marks[0]).toBeUndefined();

    lowerPlotCandidate(facetSpec, { d: twoPanelRows }, { ...sharedOpts, textMeasurer: measureLabel }, undefined, {
      preparedData,
    });
    expect(calls).toBe(2);

    calls = 0;
    const syncPrepared = preparePlotLineageData(facetSpec, { d: twoPanelRows }, sharedOpts, {});
    expect(calls).toBe(2);
    expect(syncPrepared.marks[0]).toBeUndefined();

    calls = 0;
    lowerPlotCandidate(facetSpec, { d: twoPanelRows }, { ...sharedOpts, textMeasurer: measureLabel });
    expect(calls).toBe(2);

    // 零面板分面在异步/同步/下沉三条路径上均零执行
    calls = 0;
    const emptyPrepared = await (
      await preparePlotData(facetSpec, { dataBindings: { d: { kind: 'rows', rows: [] } } }, sharedOpts)
    ).execute();
    expect(calls).toBe(0);
    lowerPlotCandidate(facetSpec, { d: [] }, { ...sharedOpts, textMeasurer: measureLabel }, undefined, {
      preparedData: emptyPrepared,
    });
    expect(calls).toBe(0);
    preparePlotLineageData(facetSpec, { d: [] }, sharedOpts, {});
    expect(calls).toBe(0);

    // 预准备数据缺槽与多余面板在 lower 和 readPreparedPlotLineage 均 fail-loud
    const validPrepared = preparePlotLineageData(facetSpec, { d: [{ g: 'A', x: 1, y: 2 }] }, sharedOpts, {});
    const missingSlot = { ...validPrepared, panels: [[undefined]] };
    expect(() =>
      lowerPlotCandidate(facetSpec, {}, { ...sharedOpts, textMeasurer: measureLabel }, undefined, {
        preparedData: missingSlot,
      }),
    ).toThrow(/prepared facet scopes/);
    expect(() => readPreparedPlotLineage(facetSpec, missingSlot, {})).toThrow(/prepared facet scopes/);

    const extraPanel = { ...validPrepared, panels: [...validPrepared.panels, validPrepared.panels[0]] };
    expect(() => readPreparedPlotLineage(facetSpec, extraPanel, {})).toThrow(/prepared facet scopes/);
  });
});
