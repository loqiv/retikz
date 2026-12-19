import { describe, expect, it } from 'vitest';
import { literal, number, strictObject } from 'zod';

import {
  applyDataTransforms,
  DataRegressionMethodSchema,
  defineDataRegression,
  defineDataRegressionImplementation,
  defineDataTransform,
  defineDataTransformImplementation,
  evaluateDataRegression,
  resolveDataRegression,
  resolveDataRegressionImplementationRegistry,
  resolveDataRegressionRegistry,
  resolveDataTransformRegistry,
  RetikzDataError,
  RetikzDataErrorCode,
} from '../src';
import type {
  AnyDataRegressionDefinition,
  AnyDataRegressionImplementation,
  DataRegressionModel,
  DataRegressionPair,
  IRDataRegressionMethod,
} from '../src';

const pairs = [0, 1, 2, 3].map(x => ({ x, y: 1 + 2 * x }));

const smoothAutoRows = (
  observations: ReadonlyArray<DataRegressionPair>,
  method: IRDataRegressionMethod,
  options: {
    extent?: [number, number];
    sampleCount?: number;
    definitions?: ReadonlyArray<AnyDataRegressionDefinition>;
    implementations?: ReadonlyArray<AnyDataRegressionImplementation<DataRegressionModel>>;
  } = {},
) => {
  const dataRegressionRegistry = resolveDataRegressionRegistry(options.definitions);
  const dataRegressionImplementationRegistry = resolveDataRegressionImplementationRegistry(
    dataRegressionRegistry,
    options.implementations,
  );
  return applyDataTransforms(
    observations.map(pair => ({ x: pair.x, y: pair.y })),
    [
      {
        kind: 'smooth',
        params: {
          x: 'x',
          y: 'y',
          xAs: 'tx',
          yAs: 'ty',
          method,
          sampleCount: options.sampleCount ?? 2,
          ...(options.extent === undefined ? {} : { extent: options.extent }),
        },
      },
    ],
    {
      context: {
        registries: {
          regressions: dataRegressionRegistry,
          regressionImplementations: dataRegressionImplementationRegistry,
        },
      },
    },
  ).rows;
};

describe('拟合评价与 smooth 自动选择', () => {
  it('在原始观测上计算误差、负 R² 和常量响应', () => {
    expect(evaluateDataRegression(pairs, { predict: x => 1 + 2 * x })).toEqual({ rSquared: 1, meanSquaredError: 0 });
    expect(evaluateDataRegression(pairs, { predict: () => 0 })).toEqual({ rSquared: -3.2, meanSquaredError: 21 });
    expect(
      evaluateDataRegression(
        [
          { x: 0, y: 2 },
          { x: 1, y: 2 },
        ],
        { predict: () => 3 },
      ),
    ).toEqual({ rSquared: null, meanSquaredError: 1 });
    expect(() => evaluateDataRegression(pairs, { predict: () => Infinity })).toThrow(/non-finite/);
  });

  it('默认保留二次拟合，并排除不适用的正值域方法', () => {
    const observations = [-2, -1, 0, 1, 2].map(x => ({ x, y: x * x - 5 }));
    const rows = smoothAutoRows(observations, { kind: 'auto' }, { extent: [0.5, 1.5], sampleCount: 2 });
    expect(rows[0].ty).toBeCloseTo(-4.75);
    expect(rows[1].ty).toBeCloseTo(-2.75);
  });

  it('候选顺序解决并列且获胜模型不重复拟合', () => {
    let fits = 0;
    const definition = defineDataRegression({
      kind: 'ordered-fit',
      schema: strictObject({ kind: literal('ordered-fit'), offset: number() }),
    });
    const implementation = defineDataRegressionImplementation({
      definition,
      fit: (_pairs, operation) => {
        fits += 1;
        return { predict: x => (x === 0 || x === 1 ? 2 : operation.offset) };
      },
    });
    const rows = smoothAutoRows(
      [
        { x: 0, y: 2 },
        { x: 1, y: 2 },
      ],
      {
        kind: 'auto',
        candidates: [
          { kind: 'ordered-fit', offset: 7 },
          { kind: 'ordered-fit', offset: 9 },
        ],
      },
      { extent: [0, 3], sampleCount: 2, definitions: [definition], implementations: [implementation] },
    );
    expect(rows).toEqual([
      { tx: 0, ty: 2 },
      { tx: 3, ty: 7 },
    ]);
    expect(fits).toBe(2);
  });

  it('完整预检候选配置，不把程序异常视为方法不适用', () => {
    expect(() => smoothAutoRows(pairs, { kind: 'auto', candidates: [] })).toThrow();
    expect(() => smoothAutoRows(pairs, { kind: 'auto', candidates: ['linear', 'missing'] })).toThrow(/not registered/);
    expect(() => smoothAutoRows(pairs, { kind: 'auto', candidates: ['auto'] })).toThrow(/auto/);
    expect(() => resolveDataRegression({ kind: 'auto' })).toThrow(/not registered/);

    const definition = defineDataRegression({
      kind: 'broken-fit',
      schema: strictObject({ kind: literal('broken-fit') }),
    });
    const implementation = defineDataRegressionImplementation({
      definition,
      fit: () => {
        throw new Error('broken');
      },
    });
    expect(() =>
      smoothAutoRows(
        pairs,
        { kind: 'auto', candidates: ['linear', 'broken-fit'] },
        { definitions: [definition], implementations: [implementation] },
      ),
    ).toThrow(/broken/);
    expect(() => resolveDataRegression({ kind: 'logarithmic' }).fit(pairs)).toThrow(
      expect.objectContaining({ code: RetikzDataErrorCode.RegressionNotApplicable }),
    );
  });
});

const custom = defineDataRegression({
  kind: 'custom-fit',
  schema: strictObject({ kind: literal('custom-fit'), degree: number().int().default(1) }),
});

const customImplementation = defineDataRegressionImplementation({
  definition: custom,
  fit: (_pairs, operation) => ({ predict: x => x ** operation.degree }),
});

describe('回归注册表', () => {
  it('往返 JSON 方法并解析一次精确的默认值', () => {
    const operation = { kind: 'custom-fit' };

    expect(DataRegressionMethodSchema.parse(JSON.parse(JSON.stringify(operation)))).toEqual(operation);

    const registry = resolveDataRegressionRegistry([custom]);
    const resolved = resolveDataRegression(
      operation,
      registry,
      resolveDataRegressionImplementationRegistry(registry, [customImplementation]),
    );

    expect(resolved.fit(pairs).predict(3)).toBe(3);
    expect(() =>
      resolveDataRegression(
        { kind: 'custom-fit', extra: true },
        registry,
        resolveDataRegressionImplementationRegistry(registry, [customImplementation]),
      ),
    ).toThrow(RetikzDataError);
  });

  it('拒绝缺失与重复注册', () => {
    expect(() => resolveDataRegression({ kind: 'missing' })).toThrow(/not registered/);
    expect(() => resolveDataRegressionRegistry([custom, custom])).toThrow(/duplicate/);
    expect(() =>
      resolveDataRegressionRegistry([
        defineDataRegression({ kind: 'linear', schema: strictObject({ kind: literal('linear') }) }),
      ]),
    ).toThrow(/duplicate/);
  });

  it('通过同一注册表安装内置原子拟合方法', () => {
    for (const kind of ['linear', 'quadratic', 'polynomial'])
      expect(resolveDataRegression({ kind }).fit(pairs).predict(1.5)).toBeCloseTo(4);
    const xs = [1, 2, 3, 4];

    for (const [kind, predict] of [
      ['logarithmic', (x: number) => 2 + 3 * Math.log(x)],
      ['exponential', (x: number) => 2 * Math.exp(x)],
      ['power', (x: number) => 2 * x ** 3],
    ] as const)
      expect(
        resolveDataRegression({ kind })
          .fit(xs.map(x => ({ x, y: predict(x) })))
          .predict(2.5),
      ).toBeCloseTo(predict(2.5));

    expect(() => resolveDataRegression({ kind: 'polynomial', order: 7 })).toThrow();
    expect(() => resolveDataRegression({ kind: 'logarithmic' }).assertExtent([-1, 2])).toThrow(/positive/);
  });

  it('保留回调原因并拒绝非有限预测', () => {
    const cause = new Error('custom failure');
    const bad = defineDataRegression({ kind: 'bad', schema: strictObject({ kind: literal('bad') }) });
    const badImplementation = defineDataRegressionImplementation({
      definition: bad,
      fit: () => {
        throw cause;
      },
    });

    try {
      resolveDataRegression(
        { kind: 'bad' },
        resolveDataRegressionRegistry([bad]),
        resolveDataRegressionImplementationRegistry(resolveDataRegressionRegistry([bad]), [badImplementation]),
      ).fit(pairs);

      expect.unreachable();
    } catch (error) {
      expect(error).toBeInstanceOf(RetikzDataError);
      expect(error).toHaveProperty('cause', cause);
    }

    const infinite = defineDataRegression({ kind: 'infinite', schema: strictObject({ kind: literal('infinite') }) });
    const infiniteImplementation = defineDataRegressionImplementation({
      definition: infinite,
      fit: () => ({ predict: () => Infinity }),
    });

    expect(() =>
      resolveDataRegression(
        { kind: 'infinite' },
        resolveDataRegressionRegistry([infinite]),
        resolveDataRegressionImplementationRegistry(resolveDataRegressionRegistry([infinite]), [
          infiniteImplementation,
        ]),
      )
        .fit(pairs)
        .predict(1),
    ).toThrow(/non-finite/);
  });
});

it('为重复组解析一次默认值', () => {
  let parses = 0;
  const definition = defineDataRegression({
    kind: 'observed-schema',
    schema: strictObject({ kind: literal('observed-schema'), exponent: number().default(2) }).superRefine(() => {
      parses += 1;
    }),
  });
  const definitionImplementation = defineDataRegressionImplementation({
    definition,
    fit: (_pairs, operation) => ({ predict: x => x ** operation.exponent }),
  });
  const resolved = resolveDataRegression(
    { kind: 'observed-schema' },
    resolveDataRegressionRegistry([definition]),
    resolveDataRegressionImplementationRegistry(resolveDataRegressionRegistry([definition]), [
      definitionImplementation,
    ]),
  );

  for (let index = 0; index < 3; index++) expect(resolved.fit(pairs).predict(3)).toBe(9);

  expect(parses).toBe(1);
});

describe('自动拟合适用边界', () => {
  it('显式多项式参与比较，默认集合不偷偷加入它', () => {
    const observations = [-2, -1, 0, 1, 2].map(x => ({ x, y: x ** 3 - 7 }));
    const explicitRows = smoothAutoRows(
      observations,
      { kind: 'auto', candidates: ['linear', { kind: 'polynomial', order: 3 }] },
      { extent: [0.5, 1.5], sampleCount: 2 },
    );
    expect(explicitRows[0].ty).toBeCloseTo(-6.875);

    const defaultRows = smoothAutoRows(observations, { kind: 'auto' }, { extent: [0.5, 1.5], sampleCount: 2 });
    expect(Math.abs((defaultRows[0].ty as number) - -6.875)).toBeGreaterThan(0.5);
  });

  it('先检查最终预测域，并保留全部排除原因', () => {
    const observations = [1, 2, 4].map(x => ({ x, y: Math.log(x) }));
    const chosenRows = smoothAutoRows(
      observations,
      { kind: 'auto', candidates: ['logarithmic', 'linear'] },
      { extent: [-1, 3], sampleCount: 2 },
    );
    expect(chosenRows[1].ty).toBeCloseTo(resolveDataRegression({ kind: 'linear' }).fit(observations).predict(3));

    let allExcludedError: unknown;
    try {
      smoothAutoRows(
        observations,
        { kind: 'auto', candidates: ['logarithmic', 'power'] },
        { extent: [-1, 4], sampleCount: 2 },
      );
    } catch (error) {
      allExcludedError = error;
    }
    expect(allExcludedError).toBeInstanceOf(RetikzDataError);
    expect((allExcludedError as RetikzDataError).message).toMatch(/\[0\] logarithmic.*\[1\] power/);
    const autoError = ((allExcludedError as RetikzDataError).cause as RetikzDataError).cause;
    expect(autoError).toEqual(expect.objectContaining({ code: RetikzDataErrorCode.RegressionNotApplicable }));
  });

  it('支持单候选 auto、拒绝对象形式嵌套与多余字段，并在同步路径遇致命错误立即短路', () => {
    const singleRows = smoothAutoRows(
      pairs,
      { kind: 'auto', candidates: ['linear'] },
      { extent: [0, 4], sampleCount: 2 },
    );
    expect(singleRows[1].ty).toBe(9);

    expect(() => smoothAutoRows(pairs, { kind: 'auto', candidates: [{ kind: 'auto' }] })).toThrow(
      /cannot include "auto"/,
    );
    expect(() => smoothAutoRows(pairs, { kind: 'auto', extra: 1 })).toThrow(RetikzDataError);

    let secondCalls = 0;
    const fatalFit = defineDataRegression({
      kind: 'fatal-fit',
      schema: strictObject({ kind: literal('fatal-fit') }),
    });
    const fatalEval = defineDataRegression({
      kind: 'fatal-eval',
      schema: strictObject({ kind: literal('fatal-eval') }),
    });
    const spyCandidate = defineDataRegression({
      kind: 'spy-candidate',
      schema: strictObject({ kind: literal('spy-candidate') }),
    });
    const fatalFitImpl = defineDataRegressionImplementation({
      definition: fatalFit,
      fit: () => {
        throw new Error('boom-fit');
      },
    });
    const fatalEvalImpl = defineDataRegressionImplementation({
      definition: fatalEval,
      fit: () => ({ predict: () => Number.NaN }),
    });
    const spyImpl = defineDataRegressionImplementation({
      definition: spyCandidate,
      fit: () => {
        secondCalls += 1;
        return { predict: x => x };
      },
    });

    expect(() =>
      smoothAutoRows(
        pairs,
        { kind: 'auto', candidates: ['fatal-fit', 'spy-candidate'] },
        {
          definitions: [fatalFit, fatalEval, spyCandidate],
          implementations: [fatalFitImpl, fatalEvalImpl, spyImpl],
        },
      ),
    ).toThrow(/fatal-fit/);
    expect(secondCalls).toBe(0);

    expect(() =>
      smoothAutoRows(
        pairs,
        { kind: 'auto', candidates: ['fatal-eval', 'spy-candidate'] },
        {
          definitions: [fatalFit, fatalEval, spyCandidate],
          implementations: [fatalFitImpl, fatalEvalImpl, spyImpl],
        },
      ),
    ).toThrow(/non-finite/);
    expect(secondCalls).toBe(0);

    const missingCandidate = defineDataRegression({
      kind: 'missing-sync-candidate',
      schema: strictObject({ kind: literal('missing-sync-candidate') }),
    });
    let earlierStageRan = false;
    const spyTransform = defineDataTransform({
      kind: 'spy-before-auto',
      paramsSchema: strictObject({}),
      outputModel: () => ({ kind: 'preserve', outputs: [] }),
    });
    const spyTransformImplementation = defineDataTransformImplementation({
      definition: spyTransform,
      apply: rows => {
        earlierStageRan = true;
        return rows;
      },
    });
    const dataRegressionRegistry = resolveDataRegressionRegistry([missingCandidate]);
    const dataTransformRegistry = resolveDataTransformRegistry([spyTransform]);
    expect(() =>
      applyDataTransforms(
        pairs,
        [
          { kind: 'spy-before-auto', params: {} },
          {
            kind: 'smooth',
            params: {
              x: 'x',
              y: 'y',
              xAs: 'tx',
              yAs: 'ty',
              method: { kind: 'auto', candidates: ['linear', 'missing-sync-candidate'] },
            },
          },
        ],
        {
          registry: dataTransformRegistry,
          dataTransformImplementations: [spyTransformImplementation],
          context: { registries: { regressions: dataRegressionRegistry } },
        },
      ),
    ).toThrow(/no matching synchronous implementation/);
    expect(earlierStageRan).toBe(false);
  });

  it('自定义不适用可以排除，但非有限预测与评分仍为致命错误', () => {
    const unavailable = defineDataRegression({
      kind: 'unavailable',
      schema: strictObject({ kind: literal('unavailable') }),
    });
    const infinite = defineDataRegression({
      kind: 'infinite-auto',
      schema: strictObject({ kind: literal('infinite-auto') }),
    });
    const unavailableImplementation = defineDataRegressionImplementation({
      definition: unavailable,
      fit: () => {
        throw new RetikzDataError('not enough samples', { code: RetikzDataErrorCode.RegressionNotApplicable });
      },
    });
    const infiniteImplementation = defineDataRegressionImplementation({
      definition: infinite,
      fit: () => ({ predict: () => Infinity }),
    });

    const rows = smoothAutoRows(
      pairs,
      { kind: 'auto', candidates: ['unavailable', 'linear'] },
      {
        extent: [0, 4],
        sampleCount: 2,
        definitions: [unavailable, infinite],
        implementations: [unavailableImplementation, infiniteImplementation],
      },
    );
    expect(rows[1].ty).toBe(9);

    expect(() =>
      smoothAutoRows(
        pairs,
        { kind: 'auto', candidates: ['linear', 'infinite-auto'] },
        {
          definitions: [unavailable, infinite],
          implementations: [unavailableImplementation, infiniteImplementation],
        },
      ),
    ).toThrow(/non-finite/);

    expect(() =>
      evaluateDataRegression(
        [
          { x: 0, y: 1e200 },
          { x: 1, y: -1e200 },
        ],
        { predict: () => 0 },
      ),
    ).toThrow(/non-finite score/);

    const cause = new Error('predict failed');
    expect(() =>
      evaluateDataRegression(pairs, {
        predict: () => {
          throw cause;
        },
      }),
    ).toThrow(expect.objectContaining({ cause }));
  });
});
