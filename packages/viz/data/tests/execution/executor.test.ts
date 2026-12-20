import { describe, expect, it } from 'vitest';
import { literal, number, strictObject, string } from 'zod';

import type {
  DataTransformImplementationProvider,
  FieldModel,
  InputDataTransformStage,
  IRDataRegressionMethod,
} from '../../src';
import {
  createDataTransformExecutor,
  createDataLineageRecorder,
  applyDataTransformsToDataView,
  createDataView,
  DataTransformDeclarationSchema,
  executeDataTransforms,
  mergeDataExecution,
  resolveDataTransforms,
  defineDataReducer,
  defineDataReducerImplementation,
  defineDataSelector,
  defineDataSelectorImplementation,
  defineDataRegression,
  defineDataRegressionImplementation,
  resolveDataReducerRegistry,
  resolveDataSelectorRegistry,
  resolveDataRegressionRegistry,
  defineDataTransform,
  defineDataTransformImplementation,
  resolveDataTransformRegistry,
  RetikzDataError,
  RetikzDataErrorCode,
  tagSourceIndex,
  readSourceIndices,
} from '../../src';

const model: FieldModel = [{ name: 'value', type: 'continuous' }];

const input = (values: Array<number>): InputDataTransformStage<never> => ({
  kind: 'result',
  result: { rows: values.map(value => ({ value })), model },
});

it.each([true, false])('将已解决的 lineage=%s 要求传递给外部提供者', async enabled => {
  const resolution = resolveDataTransforms([{ operation: { kind: 'sort', params: { field: 'value' } } }], model);
  const executor = createDataTransformExecutor({
    dataExecution: { mode: 'external', external: 'engine' },
    externalProviders: [
      {
        name: 'engine',
        provider: {
          resolve: (stage, context) => {
            expect(context.requirements.lineage).toEqual(enabled ? {} : undefined);
            return {
              kind: 'supported',
              implementation: {
                definition: stage.definition,
                execute: current => {
                  if (current.kind !== 'result') throw new Error('expected result input');
                  const rows = [...current.result.rows].sort((left, right) => Number(left.value) - Number(right.value));
                  const lineage =
                    context.requirements.lineage === undefined
                      ? undefined
                      : createDataLineageRecorder(context.requirements.lineage);
                  lineage?.recordTransformStep({
                    operationIndex: context.operationIndex,
                    operation: stage.operation,
                    inputRows: current.result.rows,
                    outputRows: rows,
                    inputFields: ['value'],
                    outputFields: [],
                  });
                  return { rows, model, ...(lineage === undefined ? {} : { lineage: { events: lineage.events } }) };
                },
              },
            };
          },
        },
      },
    ],
  });
  const result = await executeDataTransforms(input([2, 1]), resolution, executor, { lineage: enabled });
  expect(result.rows).toEqual([{ value: 1 }, { value: 2 }]);
  if (enabled) {
    expect(result.lineage?.events.map(event => event.kind)).toEqual(['source', 'transformStep']);
    expect(result.lineage?.events[0]).toMatchObject({ sourceIdentity: { count: 0, indices: [] } });
  } else expect(result.lineage).toBeUndefined();
});

it.each([true, false])('使用 lineage=%s 作为本地结果输入和空计划', async enabled => {
  for (const declarations of [[], [{ operation: { kind: 'sort', params: { field: 'value' } } }]]) {
    const result = await executeDataTransforms(
      input([2, 1]),
      resolveDataTransforms(declarations, model),
      createDataTransformExecutor(),
      { lineage: enabled },
    );
    expect(result.rows.map(row => row.value)).toEqual(declarations.length === 0 ? [2, 1] : [1, 2]);
    if (enabled)
      expect(result.lineage?.events.map(event => event.kind)).toEqual(
        declarations.length === 0 ? ['source'] : ['source', 'transformStep'],
      );
    else expect(result.lineage).toBeUndefined();
  }
});

it.each([true, false])('使用 lineage=%s 来实现具体化源输入和空计划', async enabled => {
  const source = { name: 'warehouse' };
  const executor = createDataTransformExecutor<typeof source>({
    materializeSource: (_source, _model, context) => {
      expect(context.requirements.lineage).toEqual(enabled ? {} : undefined);
      return { rows: [{ value: 2 }, { value: 1 }], model };
    },
  });
  for (const declarations of [[], [{ operation: { kind: 'sort', params: { field: 'value' } } }]]) {
    const result = await executeDataTransforms(
      { kind: 'source', source, model },
      resolveDataTransforms(declarations, model),
      executor,
      { lineage: enabled },
    );
    expect(result.rows.map(row => row.value)).toEqual(declarations.length === 0 ? [2, 1] : [1, 2]);
    if (enabled)
      expect(result.lineage?.events.map(event => event.kind)).toEqual(
        declarations.length === 0 ? ['source'] : ['source', 'transformStep'],
      );
    else expect(result.lineage).toBeUndefined();
  }
});

it.each(['preserve', 'inherit'] as const)('通过空的本地 %s 结果保留精炼的现场证据', async mode => {
  const definition = defineDataTransform({
    kind: 'copy-field',
    paramsSchema: strictObject({}),
    inputFields: () => ['value'],
    outputModel: () => ({ kind: 'replace', fields: [{ field: 'copy', type: { from: 'value' } }] }),
  });
  const implementation = defineDataTransformImplementation({
    definition,
    apply: rows => rows.map(row => ({ copy: row.value })),
  });
  const unknownModel: FieldModel = [{ name: 'value' }];
  const resolution = resolveDataTransforms(
    [
      {
        operation: { kind: 'sort', params: { field: 'value' } },
        dataExecution: { mode: 'external', external: 'typed' },
      },
      {
        operation:
          mode === 'preserve' ? { kind: 'sort', params: { field: 'value' } } : { kind: 'copy-field', params: {} },
      },
    ],
    unknownModel,
    { registries: { transforms: resolveDataTransformRegistry([definition]) } },
  );
  const executor = createDataTransformExecutor({
    dataTransformImplementations: [implementation],
    externalProviders: [
      {
        name: 'typed',
        provider: {
          resolve: stage => ({
            kind: 'supported',
            implementation: {
              definition: stage.definition,
              execute: () => ({ rows: [], model: [{ name: 'value', type: 'temporal' }] }),
            },
          }),
        },
      },
    ],
  });

  const result = await executeDataTransforms(
    { kind: 'result', result: { rows: [], model: unknownModel } },
    resolution,
    executor,
  );

  expect(result.rows).toEqual([]);
  expect(result.model).toEqual([{ name: mode === 'preserve' ? 'value' : 'copy', type: 'temporal' }]);
  expect(resolution.stages[1].outputModel).toEqual([{ name: mode === 'preserve' ? 'value' : 'copy' }]);
});

it('无需计算即可解析自定义语义，并拒绝不匹配的本地或外部 Definition 身份', async () => {
  const semantic = () =>
    defineDataTransform({
      kind: 'derive-value',
      paramsSchema: strictObject({ field: string().default('value') }),
      inputFields: operation => [operation.params.field],
      outputModel: operation => ({
        kind: 'preserve',
        outputs: [{ field: 'derived', type: { from: operation.params.field } }],
      }),
    });
  const definition = semantic();
  const differentDefinition = semantic();
  const resolution = resolveDataTransforms(
    [
      { operation: { kind: 'derive-value', params: {} } },
      { operation: { kind: 'sort', params: { field: 'derived' } } },
    ],
    model,
    { registries: { transforms: resolveDataTransformRegistry([definition]) } },
  );

  expect(resolution.stages[0].operation).toEqual({ kind: 'derive-value', params: { field: 'value' } });
  expect(resolution.stages[1].outputModel).toEqual([...model, { name: 'derived', type: 'continuous' }]);

  let computed = 0;
  const mismatched = defineDataTransformImplementation({
    definition: differentDefinition,
    apply: rows => {
      computed++;
      return rows;
    },
  });

  await expect(
    createDataTransformExecutor({ dataTransformImplementations: [mismatched] }).prepare(
      { kind: 'result', model },
      resolution,
    ),
  ).rejects.toThrow(/different Definition/);

  const unsupported = await createDataTransformExecutor().prepare({ kind: 'result', model }, resolution);

  expect(unsupported.kind).toBe('unsupported');

  const external = createDataTransformExecutor({
    dataExecution: { mode: 'external', external: 'fixture' },
    externalProviders: [
      {
        name: 'fixture',
        provider: {
          resolve: () => ({
            kind: 'supported',
            implementation: {
              definition: differentDefinition,
              execute: () => {
                computed++;
                return { rows: [], model };
              },
            },
          }),
        },
      },
    ],
  });

  await expect(external.prepare({ kind: 'result', model }, resolution)).rejects.toThrow(
    /different semantic Definition/,
  );
  expect(computed).toBe(0);
});

it('仅路由指定的提供者，并在执行前拒绝重复或缺失的注册', async () => {
  const queried: Array<string> = [];
  const provider = (name: string): DataTransformImplementationProvider<never> => ({
    resolve: () => {
      queried.push(name);
      return { kind: 'unsupported', diagnostics: [{ code: 'UNSUPPORTED', message: name }] };
    },
  });
  const a = provider('a');
  const b = provider('b');

  expect(() =>
    createDataTransformExecutor({
      externalProviders: [
        { name: 'a', provider: a },
        { name: 'a', provider: b },
      ],
    }),
  ).toThrow(/duplicate/);

  const executor = createDataTransformExecutor({
    externalProviders: [
      { name: 'a', provider: a },
      { name: 'b', provider: b },
    ],
  });
  const resolution = resolveDataTransforms(
    [{ operation: { kind: 'sort', params: { field: 'value' } }, dataExecution: { mode: 'external', external: 'b' } }],
    model,
  );

  await expect(executeDataTransforms(input([2, 1]), resolution, executor)).rejects.toThrow('b');
  expect(queried).toEqual(['b']);

  for (const mode of ['external', 'hybrid'] as const) {
    const missing = resolveDataTransforms(
      [{ operation: { kind: 'sort', params: { field: 'value' } }, dataExecution: { mode } }],
      model,
    );

    await expect(executeDataTransforms(input([2, 1]), missing, executor)).rejects.toThrow(/not registered/);
  }

  expect(queried).toEqual(['b']);
});

it('检查实际的本机功能和来源追溯要求，而不使用类别顺序作为行顺序', async () => {
  const nativeModel: FieldModel = [{ name: 'label', type: 'categorical', order: ['a', 'b'] }];
  type Native = { stableRows: boolean; provenance: boolean };
  let computed = 0;
  const provider: DataTransformImplementationProvider<Native> = {
    resolve: (stage, context) => {
      if (
        context.input.kind !== 'source' ||
        !context.input.source.stableRows ||
        (context.requirements.preserveProvenance && !context.input.source.provenance)
      ) {
        return {
          kind: 'unsupported',
          diagnostics: [{ code: 'CAPABILITY', message: 'stable rows and requested provenance required' }],
        };
      }

      return {
        kind: 'supported',
        implementation: {
          definition: stage.definition,
          execute: () => {
            computed++;
            return { rows: [], model: stage.outputModel };
          },
        },
      };
    },
  };
  const executor = createDataTransformExecutor({ externalProviders: [{ name: 'native', provider }] });
  const resolution = resolveDataTransforms(
    [
      {
        operation: { kind: 'sort', params: { field: 'label' } },
        dataExecution: { mode: 'external', external: 'native' },
      },
    ],
    nativeModel,
  );
  const unordered: Native = { stableRows: false, provenance: true };
  const ordered: Native = { stableRows: true, provenance: false };

  expect((await executor.prepare({ kind: 'source', source: unordered, model: nativeModel }, resolution)).kind).toBe(
    'unsupported',
  );
  expect(
    (await executor.prepare({ kind: 'source', source: ordered, model: nativeModel }, resolution, { provenance: true }))
      .kind,
  ).toBe('unsupported');
  expect(computed).toBe(0);

  const result = await executeDataTransforms(
    { kind: 'source', source: ordered, model: nativeModel },
    resolution,
    executor,
  );

  expect(result.model).toEqual(nativeModel);
  expect(computed).toBe(1);
});

describe('数据执行策略和绑定', () => {
  it('保留独立的操作参数和稀疏的执行配置', () => {
    const declaration = {
      operation: { kind: 'custom', params: { dataExecution: { algorithm: 'fast' } } },
      dataExecution: { external: 'worker' },
    };

    expect(DataTransformDeclarationSchema.parse(JSON.parse(JSON.stringify(declaration)))).toEqual(declaration);
  });

  it('使用解析的输出模型执行本地阶段', async () => {
    const resolution = resolveDataTransforms([{ operation: { kind: 'sort', params: { field: 'value' } } }], model);

    expect(await executeDataTransforms(input([3, 1, 2]), resolution, createDataTransformExecutor())).toEqual({
      rows: [{ value: 1 }, { value: 2 }, { value: 3 }],
      model,
    });
  });

  it('按模型准备一次，绑定独立的实际分区，无需重新路由', async () => {
    let matched = 0;
    const provider: DataTransformImplementationProvider<never> = {
      resolve: stage => {
        matched++;
        return {
          kind: 'supported',
          implementation: {
            definition: stage.definition,
            execute: current => {
              if (current.kind !== 'result') throw new Error('expected result');
              return Promise.resolve({ rows: [...current.result.rows].reverse(), model: stage.outputModel });
            },
          },
        };
      },
    };
    const resolution = resolveDataTransforms(
      [{ operation: { kind: 'sort', params: { field: 'value', order: 'descending' } } }],
      model,
    );
    const executor = createDataTransformExecutor({
      dataExecution: { mode: 'external', external: 'worker' },
      externalProviders: [{ name: 'worker', provider }],
    });
    const ready = await executor.prepare({ kind: 'result', model }, resolution);
    if (ready.kind !== 'ready') throw new Error('expected supported plan');

    const first = ready.bind(input([1, 2]));
    const second = ready.bind(input([3, 4]));

    const { execute } = first;
    const [firstResult, secondResult] = await Promise.all([execute(), second.execute()]);
    expect(firstResult.rows).toEqual([{ value: 2 }, { value: 1 }]);
    expect(secondResult.rows).toEqual([{ value: 4 }, { value: 3 }]);
    expect(matched).toBe(1);
    expect(() => first.execute()).toThrow(/once|consumed/i);
  });

  it('不支持外部预检时不执行任何阶段', async () => {
    let computed = false;
    const provider: DataTransformImplementationProvider<never> = {
      resolve: (stage, context) =>
        context.operationIndex === 0
          ? {
              kind: 'supported',
              implementation: {
                definition: stage.definition,
                execute: current => {
                  computed = true;
                  if (current.kind !== 'result') throw new Error('expected result');
                  return current.result;
                },
              },
            }
          : { kind: 'unsupported', diagnostics: [{ operationIndex: 1, code: 'NO_SUPPORT', message: 'not supported' }] },
    };
    const resolution = resolveDataTransforms(
      [
        { operation: { kind: 'sort', params: { field: 'value' } } },
        { operation: { kind: 'normalize', params: { field: 'value', as: 'ratio' } } },
      ],
      model,
    );
    const executor = createDataTransformExecutor({
      dataExecution: { mode: 'external', external: 'worker' },
      externalProviders: [{ name: 'worker', provider }],
    });

    await expect(executeDataTransforms(input([1, 2]), resolution, executor)).rejects.toThrow(/not supported/);
    expect(computed).toBe(false);
  });
});

it('同阶段统计依赖和输出模型消费同一次精确解析，不把结果带到下一请求', () => {
  let serial = 0;
  const metric = defineDataReducer({
    kind: 'named-output',
    schema: strictObject({ kind: literal('named-output'), as: string().transform(name => `${name}-${++serial}`) }),
    outputs: operation => [{ field: operation.as, type: 'continuous' }],
  });
  const dataReducerRegistry = resolveDataReducerRegistry([metric]);
  const plan = () =>
    resolveDataTransforms(
      [{ operation: { kind: 'summarize', params: { metrics: [{ kind: 'named-output', as: 'total' }] } } }],
      model,
      { registries: { reducers: dataReducerRegistry } },
    );
  for (const suffix of [1, 2]) {
    const stage = plan().stages[0];
    expect(stage.operators[0]).toMatchObject({ operation: { as: `total-${suffix}` } });
    expect(stage.outputModel).toEqual([{ name: `total-${suffix}`, type: 'continuous' }]);
  }
});

it('在异步执行器中按阶段顺序运行自定义异步变换与同步自定义算子，并向自定义变换暴露算子实现注册表', async () => {
  const calls: Array<string> = [];
  const reducer = defineDataReducer({
    kind: 'custom-sum',
    schema: strictObject({ kind: literal('custom-sum'), as: string() }),
    outputs: operation => [{ field: operation.as, type: 'continuous' }],
  });
  const reducerImplementation = defineDataReducerImplementation({
    definition: reducer,
    reduce: (rows, operation) => {
      calls.push('reduce');
      return { [operation.as]: rows.reduce((sum, row) => sum + Number(row.value), 0) };
    },
  });
  const selector = defineDataSelector({
    kind: 'custom-first',
    schema: strictObject({ kind: literal('custom-first') }),
  });
  const selectorImplementation = defineDataSelectorImplementation({
    definition: selector,
    select: rows => {
      calls.push('select');
      return [{ row: rows[0] }];
    },
  });
  const regression = defineDataRegression({
    kind: 'custom-fit',
    schema: strictObject({ kind: literal('custom-fit') }),
  });
  const regressionImplementation = defineDataRegressionImplementation({
    definition: regression,
    fit: () => {
      calls.push('fit');
      return { predict: (x: number) => x * 2 };
    },
  });
  const asyncStage = defineDataTransform({
    kind: 'async-scale',
    paramsSchema: strictObject({ factor: number() }),
    outputModel: () => ({ kind: 'preserve', outputs: [] }),
  });
  const asyncStageImplementation = defineDataTransformImplementation({
    definition: asyncStage,
    apply: async (rows, operation, context) => {
      await Promise.resolve();
      expect(context.registries?.reducerImplementations?.get('custom-sum')).toBe(reducerImplementation);
      calls.push('async-stage');
      return rows.map(row => ({ ...row, y: Number(row.y) * operation.params.factor }));
    },
  });
  const executor = createDataTransformExecutor({
    dataTransformImplementations: [asyncStageImplementation],
    dataReducerImplementations: [reducerImplementation],
    dataSelectorImplementations: [selectorImplementation],
    dataRegressionImplementations: [regressionImplementation],
  });
  const resolution = resolveDataTransforms(
    [
      { operation: { kind: 'annotate', params: { metrics: [{ kind: 'custom-sum', as: 'total' }] } } },
      { operation: { kind: 'select', params: { selector: { kind: 'custom-first' } } } },
      {
        operation: {
          kind: 'smooth',
          params: {
            x: 'value',
            y: 'total',
            xAs: 'x',
            yAs: 'y',
            extent: [0, 2],
            sampleCount: 2,
            method: { kind: 'custom-fit' },
          },
        },
      },
      { operation: { kind: 'async-scale', params: { factor: 3 } } },
    ],
    model,
    {
      registries: {
        transforms: resolveDataTransformRegistry([asyncStage]),
        reducers: resolveDataReducerRegistry([reducer]),
        selectors: resolveDataSelectorRegistry([selector]),
        regressions: resolveDataRegressionRegistry([regression]),
      },
    },
  );

  expect((await executeDataTransforms(input([1, 2]), resolution, executor)).rows).toEqual([
    { x: 0, y: 0 },
    { x: 2, y: 12 },
  ]);
  expect(calls).toEqual(['reduce', 'select', 'fit', 'async-stage']);
});

it('跨一个计划的并发绑定隔离本地算子计算结果与血缘事件', async () => {
  const sum = defineDataReducer({
    kind: 'partition-sum',
    schema: strictObject({ kind: literal('partition-sum') }),
    inputFields: () => ['value'],
    outputs: () => [{ field: 'total', type: 'continuous' }],
  });
  const count = defineDataReducer({
    kind: 'partition-count',
    schema: strictObject({ kind: literal('partition-count') }),
    outputs: () => [{ field: 'size', type: 'continuous' }],
  });
  const executor = createDataTransformExecutor({
    dataReducerImplementations: [
      defineDataReducerImplementation({
        definition: sum,
        reduce: rows => ({ total: rows.reduce((total, row) => total + Number(row.value), 0) }),
      }),
      defineDataReducerImplementation({
        definition: count,
        reduce: rows => ({ size: rows.length }),
      }),
    ],
  });
  const resolution = resolveDataTransforms(
    [
      {
        operation: { kind: 'annotate', params: { metrics: [{ kind: 'partition-sum' }, { kind: 'partition-count' }] } },
      },
    ],
    model,
    { registries: { reducers: resolveDataReducerRegistry([sum, count]) } },
  );
  const ready = await executor.prepare({ kind: 'result', model }, resolution, { lineage: { reducerOperations: true } });
  if (ready.kind !== 'ready') throw new Error('expected supported plan');

  const [first, second] = await Promise.all([
    ready.bind(input([1, 2])).execute(),
    ready.bind(input([10, 20, 30])).execute(),
  ]);
  expect(first.rows).toEqual([
    { value: 1, total: 3, size: 2 },
    { value: 2, total: 3, size: 2 },
  ]);
  expect(second.rows).toEqual([
    { value: 10, total: 60, size: 3 },
    { value: 20, total: 60, size: 3 },
    { value: 30, total: 60, size: 3 },
  ]);
  expect(first.lineage?.events.filter(event => event.kind === 'reducerOperation')).toHaveLength(2);
  expect(second.lineage?.events.filter(event => event.kind === 'reducerOperation')).toHaveLength(2);
  expect(first.lineage?.events).not.toBe(second.lineage?.events);
});

it('隔离一个执行器上的请求之间的取消和血缘选项', async () => {
  const executor = createDataTransformExecutor();
  const resolution = resolveDataTransforms([{ operation: { kind: 'sort', params: { field: 'value' } } }], model);
  const controller = new AbortController();
  const { prepare } = executor;
  const cancelled = await prepare({ kind: 'result', model }, resolution, { signal: controller.signal, lineage: true });
  const tracked = await prepare({ kind: 'result', model }, resolution, { lineage: true });
  const plain = await prepare({ kind: 'result', model }, resolution, { lineage: false });
  if (cancelled.kind !== 'ready' || tracked.kind !== 'ready' || plain.kind !== 'ready')
    throw new Error('expected supported plans');

  const cancelledRun = cancelled.bind(input([3, 1]));
  controller.abort('first request cancelled');
  expect(() => cancelledRun.execute()).toThrow(/cancelled/);
  expect(() => cancelledRun.execute()).toThrow(/consumed/);
  const { bind } = tracked;
  const [trackedResult, plainResult] = await Promise.all([
    bind(input([4, 2])).execute(),
    plain.bind(input([8, 6])).execute(),
  ]);
  expect(trackedResult.rows).toEqual([{ value: 2 }, { value: 4 }]);
  expect(trackedResult.lineage?.events.length).toBeGreaterThan(0);
  expect(plainResult).toEqual({ rows: [{ value: 6 }, { value: 8 }], model });
});

it('即使注册了外部提供者，也保留内置默认值，并独立继承字段', async () => {
  let queried = 0;
  const provider: DataTransformImplementationProvider<never> = {
    resolve: () => {
      queried++;
      return { kind: 'unsupported', diagnostics: [{ code: 'UNSUPPORTED', message: 'unsupported' }] };
    },
  };
  const executor = createDataTransformExecutor({
    dataExecution: { external: 'worker' },
    externalProviders: [{ name: 'worker', provider }],
  });
  const resolution = resolveDataTransforms([{ operation: { kind: 'sort', params: { field: 'value' } } }], model);
  await executeDataTransforms(input([2, 1]), resolution, executor);

  expect(queried).toBe(0);

  await executeDataTransforms(input([2, 1]), resolution, executor, { dataExecution: { mode: 'hybrid' } });

  expect(queried).toBe(1);

  const override = resolveDataTransforms(
    [{ operation: { kind: 'sort', params: { field: 'value' } }, dataExecution: { mode: 'builtin' } }],
    model,
  );
  await executeDataTransforms(input([2, 1]), override, executor, {
    dataExecution: { mode: 'external', external: 'missing' },
  });

  expect(queried).toBe(1);
  await expect(
    executeDataTransforms(input([2, 1]), resolution, executor, {
      dataExecution: { mode: 'hybrid', external: 'missing' },
    }),
  ).rejects.toThrow(/not registered/);
});

it('不会将提供者异常、拒绝、取消或无效结果转变为混合回退', async () => {
  const resolution = resolveDataTransforms([{ operation: { kind: 'sort', params: { field: 'value' } } }], model);
  const cause = new Error('remote failed');
  const provider: DataTransformImplementationProvider<never> = {
    resolve: stage => ({
      kind: 'supported',
      implementation: { definition: stage.definition, execute: () => Promise.reject(cause) },
    }),
  };
  const executor = createDataTransformExecutor({
    dataExecution: { mode: 'hybrid', external: 'worker' },
    externalProviders: [{ name: 'worker', provider }],
  });

  await expect(executeDataTransforms(input([2, 1]), resolution, executor)).rejects.toMatchObject({
    cause,
    details: { operationIndex: 0 },
  });

  const query = createDataTransformExecutor({
    dataExecution: { mode: 'hybrid', external: 'worker' },
    externalProviders: [
      {
        name: 'worker',
        provider: {
          resolve: () => {
            throw cause;
          },
        },
      },
    ],
  });

  await expect(executeDataTransforms(input([2, 1]), resolution, query)).rejects.toMatchObject({ cause });

  const invalid = createDataTransformExecutor({
    dataExecution: { mode: 'hybrid', external: 'worker' },
    externalProviders: [
      {
        name: 'worker',
        provider: {
          resolve: stage => ({
            kind: 'supported',
            implementation: { definition: stage.definition, execute: () => ({ rows: [], model: [] }) },
          }),
        },
      },
    ],
  });

  await expect(executeDataTransforms(input([2, 1]), resolution, invalid)).rejects.toMatchObject({
    message: expect.stringMatching(/model/),
    details: { operationIndex: 0 },
  });

  const abort = new AbortController();
  abort.abort(cause);

  await expect(
    executeDataTransforms(input([2, 1]), resolution, executor, { signal: abort.signal }),
  ).rejects.toBeInstanceOf(RetikzDataError);
});

it('在绑定期间拒绝模型/源漂移，并在等待时消费执行权', async () => {
  let finish: ((result: { rows: Array<{ value: number }>; model: FieldModel }) => void) | undefined;
  let executions = 0;
  const provider: DataTransformImplementationProvider<never> = {
    resolve: stage => ({
      kind: 'supported',
      implementation: {
        definition: stage.definition,
        execute: () => {
          executions++;
          return new Promise(resolve => {
            finish = resolve;
          });
        },
      },
    }),
  };
  const executor = createDataTransformExecutor({
    dataExecution: { mode: 'external', external: 'worker' },
    externalProviders: [{ name: 'worker', provider }],
  });
  const ready = await executor.prepare(
    { kind: 'result', model },
    resolveDataTransforms([{ operation: { kind: 'sort', params: { field: 'value' } } }], model),
  );
  if (ready.kind !== 'ready') throw new Error('expected ready');

  expect(() => ready.bind({ kind: 'result', result: { rows: [], model: [{ name: 'other' }] } })).toThrow(/model/);
  expect(() => ready.bind({ kind: 'result', result: { rows: tagSourceIndex([{ value: 1 }]), model } })).toThrow(
    /provenance/,
  );

  const execution = ready.bind(input([1]));
  const pending = execution.execute();

  expect(() => execution.execute()).toThrow(/consumed/);

  finish?.({ rows: [{ value: 1 }], model });
  await pending;

  expect(executions).toBe(1);
});

it('在所有阶段都支持请求之前，不会具体化本机源', async () => {
  const source = { name: 'database' };
  let materialized = 0;
  const executor = createDataTransformExecutor<typeof source>({
    materializeSource: () => {
      materialized++;
      return { rows: [{ value: 2 }, { value: 1 }], model };
    },
  });
  const resolution = resolveDataTransforms([{ operation: { kind: 'sort', params: { field: 'value' } } }], model);
  const ready = await executor.prepare({ kind: 'source', source, model }, resolution);

  expect(materialized).toBe(0);

  if (ready.kind !== 'ready') throw new Error('expected ready');

  expect(() => ready.bind({ kind: 'source', source: { name: 'other' }, model })).toThrow(/descriptor/);
  expect((await ready.bind({ kind: 'source', source, model }).execute()).rows).toEqual([{ value: 1 }, { value: 2 }]);
  expect(materialized).toBe(1);

  const missing = createDataTransformExecutor<typeof source>();

  expect((await missing.prepare({ kind: 'source', source, model }, resolveDataTransforms([], model))).kind).toBe(
    'unsupported',
  );
});

it('在明确的采样限制下保留实际的群体起源并记录血缘', async () => {
  const rows = tagSourceIndex([
    { value: 1, secret: 'a' },
    { value: 3, secret: 'b' },
  ]);
  const resolution = resolveDataTransforms(
    [{ operation: { kind: 'summarize', params: { metrics: [{ kind: 'sum', field: 'value', as: 'total' }] } } }],
    model,
  );
  const result = await executeDataTransforms(
    { kind: 'result', result: { rows, model } },
    resolution,
    createDataTransformExecutor(),
    { lineage: { reducerOperations: true, rowSamples: { maxRows: 1, fields: ['value'] } } },
  );

  expect(readSourceIndices(result.rows[0])).toEqual([0, 1]);
  expect(result.lineage?.events.filter(event => event.kind === 'source')).toHaveLength(1);
  expect(result.lineage?.events.filter(event => event.kind === 'transformStep')).toHaveLength(1);
  expect(result.lineage?.events.filter(event => event.kind === 'reducerOperation')).toHaveLength(1);
  expect(result.lineage?.events.find(event => event.kind === 'rowSample')).toMatchObject({ rows: [{ value: 1 }] });
});

it('包装空计划物化器错误并在物化器取消后停止本地计算', async () => {
  const source = { name: 'warehouse' };
  const cause = new Error('materializer failed');
  const failure = createDataTransformExecutor<typeof source>({ materializeSource: () => Promise.reject(cause) });

  await expect(
    executeDataTransforms({ kind: 'source', source, model }, resolveDataTransforms([], model), failure),
  ).rejects.toMatchObject({ code: 'DATA_ERROR', cause });

  const abort = new AbortController();
  let read = 0;
  const cancelled = createDataTransformExecutor<typeof source>({
    materializeSource: () => {
      abort.abort(cause);
      return {
        rows: [
          {
            get value() {
              read++;
              return 1;
            },
          },
        ],
        model,
      };
    },
  });

  await expect(
    executeDataTransforms(
      { kind: 'source', source, model },
      resolveDataTransforms([{ operation: { kind: 'sort', params: { field: 'value' } } }], model),
      cancelled,
      { signal: abort.signal },
    ),
  ).rejects.toBeInstanceOf(RetikzDataError);
  expect(read).toBe(0);
});

it.each([undefined, false])('当血缘为 %s 时，保留具体化的上游历史记录', async lineageOption => {
  const source = { name: 'warehouse' };
  const lineage = { events: [{ kind: 'source' as const, rowCount: 2 }] };
  const executor = createDataTransformExecutor<typeof source>({
    materializeSource: () => ({
      rows: [{ value: 2 }, { value: 1 }],
      model,
      lineage,
    }),
  });
  const result = await executeDataTransforms(
    { kind: 'source', source, model },
    resolveDataTransforms([{ operation: { kind: 'sort', params: { field: 'value' } } }], model),
    executor,
    { lineage: lineageOption },
  );

  expect(result.rows).toEqual([{ value: 1 }, { value: 2 }]);
  expect(result.lineage).toEqual(lineage);
});

it('不将血缘摘要视为行级来源追溯证据', async () => {
  const executor = createDataTransformExecutor({
    dataExecution: { mode: 'external', external: 'engine' },
    externalProviders: [
      {
        name: 'engine',
        provider: {
          resolve: (stage, context) => {
            expect(context.requirements.preserveProvenance).toBe(false);
            return {
              kind: 'supported',
              implementation: {
                definition: stage.definition,
                execute: current => {
                  if (current.kind !== 'result') throw new Error('expected result');
                  return current.result;
                },
              },
            };
          },
        },
      },
    ],
  });
  const lineage = {
    events: [
      {
        kind: 'source' as const,
        rowCount: 1,
        sourceIdentity: { mode: 'summary' as const, count: 1, indices: [5], truncated: false },
      },
    ],
  };
  const result = await executeDataTransforms(
    { kind: 'result', result: { rows: [{ value: 1 }], model, lineage } },
    resolveDataTransforms([{ operation: { kind: 'sort', params: { field: 'value' } } }], model),
    executor,
  );

  expect(result.lineage).toEqual(lineage);
});

it.each([true, false])('外部阶段不向下一阶段或最终结果传递未保留的样本，流式接收=%s', async streaming => {
  const received: Array<string> = [];
  const seen: Array<unknown> = [];
  const provider: DataTransformImplementationProvider<never> = {
    resolve: (stage, { operationIndex }) => ({
      kind: 'supported',
      implementation: {
        definition: stage.definition,
        execute: current => {
          if (current.kind !== 'result') throw new Error('expected result');
          if (operationIndex === 1) seen.push(...(current.result.lineage?.events ?? []));
          return {
            ...current.result,
            lineage: {
              events: [
                {
                  kind: 'rowSample',
                  phase: 'output',
                  operationKind: 'sort',
                  operationIndex,
                  rows: [{ privateValue: 1 }],
                },
              ],
            },
          };
        },
      },
    }),
  };
  const executor = createDataTransformExecutor({
    dataExecution: { mode: 'external', external: 'test' },
    externalProviders: [{ name: 'test', provider }],
  });
  const sort = { operation: { kind: 'sort', params: { field: 'value' } } };
  const result = await executeDataTransforms(input([1]), resolveDataTransforms([sort, sort], model), executor, {
    lineage: streaming ? { sink: event => received.push(event.kind), retainEvents: false, rowSamples: false } : false,
  });
  expect(seen).toEqual([]);
  expect(received).not.toContain('rowSample');
  expect(result.lineage).toEqual(streaming ? { events: [] } : undefined);
});

it('绑定时补足类型和裁剪注册表不改变预检固定的输出列和血缘', async () => {
  const selector = defineDataSelector({
    kind: 'custom-first',
    schema: strictObject({ kind: literal('custom-first') }),
  });
  const definition = defineDataTransform({
    kind: 'fixedColumns',
    paramsSchema: strictObject({}),
    inputFields: (_, context) =>
      context.registries?.selectors?.has(selector.kind) ? context.model.map(field => field.name) : [],
    outputModel: (_, context) => ({
      kind: 'preserve',
      outputs: [{ field: context.model[0].type ? 'typed' : 'planned', type: 'continuous' }],
    }),
  });
  const resolution = resolveDataTransforms(
    [{ operation: { kind: definition.kind, params: {} } }],
    [{ name: 'value' }],
    {
      registries: {
        transforms: resolveDataTransformRegistry([definition]),
        selectors: resolveDataSelectorRegistry([selector]),
      },
    },
  );
  const executor = createDataTransformExecutor({
    dataTransformImplementations: [
      defineDataTransformImplementation({ definition, apply: rows => rows.map(row => ({ ...row, planned: 1 })) }),
    ],
  });
  const result = await executeDataTransforms(input([2]), resolution, executor, { lineage: true });
  expect(result.model).toEqual([...model, { name: 'planned', type: 'continuous' }]);
  expect(result.lineage?.events).toContainEqual(
    expect.objectContaining({ kind: 'transformStep', inputFields: ['value'], outputFields: ['planned'] }),
  );
});

it('外部执行器返回键序不同的历史副本时不向 sink 重发', async () => {
  const executor = createDataTransformExecutor({
    dataExecution: { mode: 'external', external: 'engine' },
    externalProviders: [
      {
        name: 'engine',
        provider: {
          resolve: stage => ({
            kind: 'supported',
            implementation: {
              definition: stage.definition,
              execute: current => {
                if (current.kind !== 'result') throw new Error('expected canonical input');
                const history = current.result.lineage?.events ?? [];
                return {
                  ...current.result,
                  lineage: {
                    events: history.map(event =>
                      event.kind === 'source'
                        ? { rowCount: event.rowCount, kind: event.kind, sourceIdentity: event.sourceIdentity }
                        : event,
                    ),
                  },
                };
              },
            },
          }),
        },
      },
    ],
  });
  const received: Array<unknown> = [];
  const result = await executeDataTransforms(
    { kind: 'result', result: { rows: [{ value: 1 }], model, lineage: { events: [{ kind: 'source', rowCount: 7 }] } } },
    resolveDataTransforms([{ operation: { kind: 'sort', params: { field: 'value' } } }], model),
    executor,
    { lineage: { retainEvents: true, sink: event => received.push(event) } },
  );
  expect(result.lineage?.events.filter(event => event.kind === 'source' && event.rowCount === 7)).toHaveLength(1);
  expect(received).not.toContainEqual(expect.objectContaining({ kind: 'source', rowCount: 7 }));
});

it('使用自定义指标和存储聚合入口本地来源执行分层排序和分类', async () => {
  const rows = tagSourceIndex([
    { team: 'B', item: 'x', value: 10 },
    { team: 'A', item: 'x', value: 2 },
    { team: 'B', item: 'y', value: 1 },
    { team: 'B', item: 'x', value: 0 },
  ]);
  const view = createDataView(rows, [
    { name: 'team', type: 'categorical' },
    { name: 'item', type: 'categorical' },
    { name: 'value', type: 'continuous' },
  ]);
  const metric = defineDataReducer({
    kind: 'bucket-size',
    schema: strictObject({ kind: literal('bucket-size') }),
    outputs: () => [{ field: 'size', type: 'continuous' }],
  });
  const registry = resolveDataReducerRegistry([metric]);
  const sync = defineDataReducerImplementation({
    definition: metric,
    reduce: members => ({ size: members.length }),
  });
  const calls: Array<Array<number>> = [];
  const tracked = defineDataReducerImplementation({
    definition: metric,
    reduce: members => {
      calls.push(members.map(row => Number(row.value)));
      return { size: members.length };
    },
  });
  const declarations: Parameters<typeof resolveDataTransforms>[0] = [
    { operation: { kind: 'sort', params: { field: 'value', groupBy: ['team', 'item'] } } },
    {
      operation: {
        kind: 'bin',
        params: {
          field: 'value',
          groupBy: ['team', 'item'],
          extent: [0, 10],
          count: 2,
          metrics: [{ kind: 'bucket-size' }],
        },
      },
    },
  ];
  const expected = applyDataTransformsToDataView(
    view,
    declarations.map(declaration => declaration.operation),
    { context: { registries: { reducers: registry } }, dataReducerImplementations: [sync] },
  ).dataView;
  const actual = await executeDataTransforms(
    { kind: 'result', result: { rows, model: view.model } },
    resolveDataTransforms(declarations, view.model, { registries: { reducers: registry } }),
    createDataTransformExecutor({ dataReducerImplementations: [tracked] }),
  );
  expect(actual.rows).toEqual(expected.rows);
  expect(actual.model).toEqual(expected.model);
  expect(actual.rows.map(row => [row.team, row.item])).toEqual([
    ['B', 'x'],
    ['B', 'x'],
    ['B', 'y'],
    ['B', 'y'],
    ['A', 'x'],
    ['A', 'x'],
  ]);
  expect(actual.rows.map(readSourceIndices)).toEqual([[3], [0], [2], undefined, [1], undefined]);
  expect(calls).toEqual([[0], [10], [1], [], [2], []]);
});

it('自动拟合在执行器中保留候选顺序、支持完整外部预检并校验缺失实现', async () => {
  const started: Array<number> = [];
  const candidate = defineDataRegression({
    kind: 'offset-fit',
    schema: strictObject({ kind: literal('offset-fit'), offset: number() }),
  });
  const candidateImplementation = defineDataRegressionImplementation({
    definition: candidate,
    fit: (_pairs, operation) => {
      started.push(operation.offset);
      return { predict: (x: number) => (x === 0 || x === 1 ? 2 : operation.offset) };
    },
  });
  const missingCandidate = defineDataRegression({
    kind: 'missing-candidate',
    schema: strictObject({ kind: literal('missing-candidate') }),
  });
  const dataRegressionRegistry = resolveDataRegressionRegistry([candidate, missingCandidate]);
  const observationModel: FieldModel = [
    { name: 'x', type: 'continuous' },
    { name: 'y', type: 'continuous' },
  ];
  const resolution = resolveDataTransforms(
    [
      {
        operation: {
          kind: 'smooth',
          params: {
            x: 'x',
            y: 'y',
            xAs: 'tx',
            yAs: 'ty',
            extent: [0, 3],
            sampleCount: 2,
            method: {
              kind: 'auto',
              candidates: [
                { kind: 'offset-fit', offset: 7 },
                { kind: 'offset-fit', offset: 9 },
              ],
            },
          },
        },
      },
    ],
    observationModel,
    { registries: { regressions: dataRegressionRegistry } },
  );
  expect(resolution.stages[0].operators).toHaveLength(2);
  expect(resolution.stages[0].operators.map(operator => operator.operation.kind)).toEqual(['offset-fit', 'offset-fit']);
  const current: InputDataTransformStage<never> = {
    kind: 'result',
    result: {
      model: observationModel,
      rows: [
        { x: 0, y: 2 },
        { x: 1, y: 2 },
      ],
    },
  };
  const executor = createDataTransformExecutor({
    dataRegressionImplementations: [candidateImplementation],
  });
  expect((await executeDataTransforms(current, resolution, executor)).rows).toEqual([
    { tx: 0, ty: 2 },
    { tx: 3, ty: 7 },
  ]);
  expect(started).toEqual([7, 9]);

  started.length = 0;
  const missingResolution = resolveDataTransforms(
    [
      {
        operation: {
          kind: 'smooth',
          params: {
            x: 'x',
            y: 'y',
            xAs: 'tx',
            yAs: 'ty',
            extent: [0, 3],
            sampleCount: 2,
            method: {
              kind: 'auto',
              candidates: [{ kind: 'offset-fit', offset: 7 }, 'missing-candidate'],
            },
          },
        },
      },
    ],
    observationModel,
    { registries: { regressions: dataRegressionRegistry } },
  );
  const external = createDataTransformExecutor({
    dataExecution: { mode: 'hybrid', external: 'incomplete' },
    dataRegressionImplementations: [candidateImplementation],
    externalProviders: [
      {
        name: 'incomplete',
        provider: {
          resolve: stage => {
            expect(stage.operators.map(operator => operator.operation.kind)).toEqual([
              'offset-fit',
              'missing-candidate',
            ]);
            return {
              kind: 'unsupported',
              diagnostics: [{ code: 'MISSING_CANDIDATE', message: 'missing candidate' }],
            };
          },
        },
      },
    ],
  });
  await expect(executeDataTransforms(current, missingResolution, external)).rejects.toThrow();
  expect(started).toEqual([]);
});

it('执行器支持在 auto 中混用内置与自定义原子回归实现', async () => {
  let calls = 0;
  const customFit = defineDataRegression({
    kind: 'custom-perfect',
    schema: strictObject({ kind: literal('custom-perfect') }),
  });
  const customFitImplementation = defineDataRegressionImplementation({
    definition: customFit,
    fit: () => {
      calls += 1;
      return { predict: (x: number) => x * x };
    },
  });
  const observationModel: FieldModel = [
    { name: 'x', type: 'continuous' },
    { name: 'y', type: 'continuous' },
  ];
  const resolution = resolveDataTransforms(
    [
      {
        operation: {
          kind: 'smooth',
          params: {
            x: 'x',
            y: 'y',
            xAs: 'tx',
            yAs: 'ty',
            extent: [0, 2],
            sampleCount: 2,
            method: { kind: 'auto', candidates: ['linear', 'custom-perfect'] },
          },
        },
      },
    ],
    observationModel,
    { registries: { regressions: resolveDataRegressionRegistry([customFit]) } },
  );
  const current: InputDataTransformStage<never> = {
    kind: 'result',
    result: {
      model: observationModel,
      rows: [
        { x: -1, y: 1 },
        { x: 0, y: 0 },
        { x: 1, y: 1 },
      ],
    },
  };
  const executor = createDataTransformExecutor({
    dataRegressionImplementations: [customFitImplementation],
  });
  expect((await executeDataTransforms(current, resolution, executor)).rows).toEqual([
    { tx: 0, ty: 0 },
    { tx: 2, ty: 4 },
  ]);
  expect(calls).toBe(1);
});

it('执行器中 auto 严格按声明顺序仲裁多路失败、支持不适用排除与单候选及默认方法', async () => {
  const observationModel: FieldModel = [
    { name: 'x', type: 'continuous' },
    { name: 'y', type: 'continuous' },
  ];
  const makeCurrent = (rows: Array<{ x: number; y: number }>): InputDataTransformStage<never> => ({
    kind: 'result',
    result: { model: observationModel, rows },
  });

  const fault = defineDataRegression({
    kind: 'custom-fault',
    schema: strictObject({
      kind: literal('custom-fault'),
      mode: string(),
      label: string(),
    }),
  });
  const faultImplementation = defineDataRegressionImplementation({
    definition: fault,
    fit: (_pairs, operation) => {
      if (operation.mode === 'not-applicable') {
        throw new RetikzDataError(operation.label, { code: RetikzDataErrorCode.RegressionNotApplicable });
      }
      if (operation.mode === 'bad-eval') {
        return { predict: () => Number.POSITIVE_INFINITY };
      }
      throw new RetikzDataError(operation.label);
    },
  });
  const dataRegressionRegistry = resolveDataRegressionRegistry([fault]);
  const executor = createDataTransformExecutor({
    dataRegressionImplementations: [faultImplementation],
  });
  const baseRows = makeCurrent([
    { x: 1, y: 2 },
    { x: 2, y: 4 },
    { x: 4, y: 8 },
  ]);

  const runSmooth = (method?: IRDataRegressionMethod, extent?: [number, number]) => {
    const resolution = resolveDataTransforms(
      [
        {
          operation: {
            kind: 'smooth',
            params: {
              x: 'x',
              y: 'y',
              xAs: 'tx',
              yAs: 'ty',
              sampleCount: 2,
              ...(extent !== undefined ? { extent } : {}),
              ...(method !== undefined ? { method } : {}),
            },
          },
        },
      ],
      observationModel,
      { registries: { regressions: dataRegressionRegistry } },
    );
    return { resolution, promise: executeDataTransforms(baseRows, resolution, executor) };
  };

  const expectStageError = async (promise: Promise<unknown>): Promise<RetikzDataError> => {
    try {
      await promise;
    } catch (error) {
      expect(error).toBeInstanceOf(RetikzDataError);
      const cause = (error as RetikzDataError).cause;
      expect(cause).toBeInstanceOf(RetikzDataError);
      return cause as RetikzDataError;
    }
    throw new Error('expected promise to reject');
  };

  const fatalAError = await expectStageError(
    runSmooth({
      kind: 'auto',
      candidates: [
        { kind: 'custom-fault', mode: 'fatal', label: 'fatal-A' },
        { kind: 'custom-fault', mode: 'fatal', label: 'fatal-B' },
      ],
    }).promise,
  );
  expect(fatalAError.message).toMatch(/fatal-A/);

  const fatalBError = await expectStageError(
    runSmooth({
      kind: 'auto',
      candidates: [
        { kind: 'custom-fault', mode: 'not-applicable', label: 'skip-0' },
        { kind: 'custom-fault', mode: 'fatal', label: 'fatal-B' },
      ],
    }).promise,
  );
  expect(fatalBError.message).toMatch(/fatal-B/);

  const badEvalError = await expectStageError(
    runSmooth({
      kind: 'auto',
      candidates: [
        { kind: 'custom-fault', mode: 'bad-eval', label: 'eval-0' },
        { kind: 'custom-fault', mode: 'fatal', label: 'fatal-B' },
      ],
    }).promise,
  );
  expect(badEvalError.message).toMatch(/non-finite/);

  const skippedResult = await runSmooth(
    {
      kind: 'auto',
      candidates: ['logarithmic', { kind: 'custom-fault', mode: 'not-applicable', label: 'skip-custom' }, 'linear'],
    },
    [-1, 4],
  ).promise;
  expect(skippedResult.rows).toEqual([
    { tx: -1, ty: -2 },
    { tx: 4, ty: 8 },
  ]);

  const allExcludedCause = await expectStageError(
    runSmooth(
      {
        kind: 'auto',
        candidates: ['logarithmic', { kind: 'custom-fault', mode: 'not-applicable', label: 'skip-custom' }],
      },
      [-1, 4],
    ).promise,
  );
  expect(allExcludedCause.message).toMatch(/\[0\] logarithmic.*\[1\] custom-fault/);
  expect(allExcludedCause.cause).toEqual(
    expect.objectContaining({ code: RetikzDataErrorCode.RegressionNotApplicable }),
  );

  const singleExcludedCause = await expectStageError(
    runSmooth(
      { kind: 'auto', candidates: [{ kind: 'custom-fault', mode: 'not-applicable', label: 'only-one' }] },
      [1, 4],
    ).promise,
  );
  expect(singleExcludedCause.message).toMatch(/auto regression has no applicable candidates.*\[0\] custom-fault/);

  let extentFitCalls = 0;
  const positiveOnly = defineDataRegression({
    kind: 'positive-only-custom',
    schema: strictObject({ kind: literal('positive-only-custom') }),
    assertExtent: (_operation, extent) => {
      if (extent[0] <= 0)
        throw new RetikzDataError('extent must be positive', { code: RetikzDataErrorCode.RegressionNotApplicable });
    },
  });
  const positiveOnlyImpl = defineDataRegressionImplementation({
    definition: positiveOnly,
    fit: () => {
      extentFitCalls += 1;
      return { predict: x => x };
    },
  });
  const positiveResolution = resolveDataTransforms(
    [
      {
        operation: {
          kind: 'smooth',
          params: {
            x: 'x',
            y: 'y',
            xAs: 'tx',
            yAs: 'ty',
            extent: [-1, 4],
            sampleCount: 2,
            method: { kind: 'positive-only-custom' },
          },
        },
      },
    ],
    observationModel,
    { registries: { regressions: resolveDataRegressionRegistry([positiveOnly]) } },
  );
  const extentError = await expectStageError(
    executeDataTransforms(
      baseRows,
      positiveResolution,
      createDataTransformExecutor({ dataRegressionImplementations: [positiveOnlyImpl] }),
    ),
  );
  expect(extentError.message).toMatch(/extent must be positive/);
  expect(extentFitCalls).toBe(0);

  // 默认 auto 展开为 5 个原子候选，省略 method 默认使用 linear
  const defaultAuto = runSmooth({ kind: 'auto' }, [1, 4]);
  expect(defaultAuto.resolution.stages[0].operators.map(operator => operator.operation.kind)).toEqual([
    'linear',
    'quadratic',
    'logarithmic',
    'exponential',
    'power',
  ]);
  expect((await defaultAuto.promise).rows).toEqual([
    { tx: 1, ty: 2 },
    { tx: 4, ty: 8 },
  ]);

  const omittedMethod = runSmooth(undefined, [1, 4]);
  expect(omittedMethod.resolution.stages[0].operators.map(operator => operator.operation.kind)).toEqual(['linear']);
  expect((await omittedMethod.promise).rows).toEqual([
    { tx: 1, ty: 2 },
    { tx: 4, ty: 8 },
  ]);
});

it('retainEvents 为 false 时不将输入携带的历史事件保留在返回结果的 lineage.events 中', async () => {
  const valueModel: FieldModel = [{ name: 'value', type: 'continuous' }];
  const resolution = resolveDataTransforms([{ operation: { kind: 'sort', params: { field: 'value' } } }], valueModel);
  const streamed: Array<unknown> = [];
  const result = await executeDataTransforms(
    {
      kind: 'result',
      result: {
        rows: [{ value: 2 }, { value: 1 }],
        model: valueModel,
        lineage: { events: [{ kind: 'source', rowCount: 2 }] },
      },
    },
    resolution,
    createDataTransformExecutor(),
    {
      lineage: {
        sink: event => {
          streamed.push(event);
        },
        retainEvents: false,
      },
    },
  );

  expect(result.rows).toEqual([{ value: 1 }, { value: 2 }]);
  expect(streamed.length).toBeGreaterThan(0);
  expect(result.lineage?.events).toEqual([]);
});

it('mergeDataExecution 按从低到高优先级合并任意层级的稀疏执行策略', () => {
  expect(mergeDataExecution()).toEqual({ mode: 'builtin', external: undefined });
  expect(mergeDataExecution(undefined, { external: 'worker' }, { mode: 'hybrid' })).toEqual({
    mode: 'hybrid',
    external: 'worker',
  });
  expect(mergeDataExecution({ mode: 'external', external: 'a' }, { external: 'b' }, { mode: 'builtin' })).toEqual({
    mode: 'builtin',
    external: 'b',
  });
});
