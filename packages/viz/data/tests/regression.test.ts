import { describe, expect, it } from 'vitest';
import { literal, number, strictObject } from 'zod';

import {
  defineDataRegressionImplementation,
  resolveDataRegressionImplementationRegistry,
  defineDataRegression,
  DataRegressionMethodSchema,
  resolveDataRegression,
  resolveDataRegressionRegistry,
  RetikzDataError,
  evaluateDataRegression,
  RetikzDataErrorCode,
} from '../src';

const pairs = [0, 1, 2, 3].map(x => ({ x, y: 1 + 2 * x }));

describe('拟合评价与自动选择', () => {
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
    const model = resolveDataRegression({ kind: 'auto' }).fit(observations);
    expect(model.predict(0.5)).toBeCloseTo(-4.75);
    expect(evaluateDataRegression(observations, model).rSquared).toBeCloseTo(1);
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
    const registry = resolveDataRegressionRegistry([definition]);
    const model = resolveDataRegression(
      {
        kind: 'auto',
        candidates: [
          { kind: 'ordered-fit', offset: 7 },
          { kind: 'ordered-fit', offset: 9 },
        ],
      },
      registry,
      resolveDataRegressionImplementationRegistry(registry, [implementation]),
    ).fit([
      { x: 0, y: 2 },
      { x: 1, y: 2 },
    ]);
    expect(model.predict(3)).toBe(7);
    expect(fits).toBe(2);
  });

  it('完整预检候选配置，不把程序异常视为方法不适用', () => {
    expect(() => resolveDataRegression({ kind: 'auto', candidates: [] })).toThrow();
    expect(() => resolveDataRegression({ kind: 'auto', candidates: ['linear', 'missing'] })).toThrow(/not registered/);
    expect(() => resolveDataRegression({ kind: 'auto', candidates: ['auto'] })).toThrow(/auto/);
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
    const registry = resolveDataRegressionRegistry([definition]);
    expect(() =>
      resolveDataRegression(
        { kind: 'auto', candidates: ['linear', 'broken-fit'] },
        registry,
        resolveDataRegressionImplementationRegistry(registry, [implementation]),
      ).fit(pairs),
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

  it('通过同一用户安装内置设备', () => {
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

describe('自动拟合依赖与适用边界', () => {
  it('显式多项式参与比较，默认集合不偷偷加入它', () => {
    const observations = [-2, -1, 0, 1, 2].map(x => ({ x, y: x ** 3 - 7 }));
    const explicit = resolveDataRegression({
      kind: 'auto',
      candidates: ['linear', { kind: 'polynomial', order: 3 }],
    }).fit(observations);
    expect(explicit.predict(0.5)).toBeCloseTo(-6.875);
    expect(evaluateDataRegression(observations, explicit).meanSquaredError).toBeCloseTo(0);
    expect(
      evaluateDataRegression(observations, resolveDataRegression({ kind: 'auto' }).fit(observations)).meanSquaredError,
    ).toBeGreaterThan(0.1);
  });

  it('先检查最终预测域，并保留全部排除原因', () => {
    const observations = [1, 2, 4].map(x => ({ x, y: Math.log(x) }));
    const chosen = resolveDataRegression({ kind: 'auto', candidates: ['logarithmic', 'linear'] }).fit(observations, {
      extent: [-1, 4],
    });
    expect(chosen.predict(3)).toBe(resolveDataRegression({ kind: 'linear' }).fit(observations).predict(3));
    expect(() =>
      resolveDataRegression({ kind: 'auto', candidates: ['logarithmic', 'power'] }).fit(observations, {
        extent: [-1, 4],
      }),
    ).toThrow(/\[0\] logarithmic.*\[1\] power/);
  });

  it('拒绝间接 auto、组合循环和缺失传递实现', () => {
    const nested = defineDataRegression({
      kind: 'nested',
      schema: strictObject({ kind: literal('nested') }),
      regressions: () => [{ kind: 'auto' }],
    });
    const cycle = defineDataRegression({
      kind: 'cycle',
      schema: strictObject({ kind: literal('cycle') }),
      regressions: () => [{ kind: 'cycle' }],
    });
    const missing = defineDataRegression({
      kind: 'missing-implementation',
      schema: strictObject({ kind: literal('missing-implementation') }),
    });
    const composite = defineDataRegression({
      kind: 'composite',
      schema: strictObject({ kind: literal('composite') }),
      regressions: () => [{ kind: 'missing-implementation' }],
    });
    const implementation = defineDataRegressionImplementation({
      definition: composite,
      fit: () => ({ predict: () => 0 }),
    });
    const registry = resolveDataRegressionRegistry([nested, cycle, missing, composite]);
    expect(() => resolveDataRegression({ kind: 'auto', candidates: ['nested'] }, registry)).toThrow(/cyclic/);
    expect(() => resolveDataRegression({ kind: 'cycle' }, registry)).toThrow(/cyclic/);
    expect(() =>
      resolveDataRegression(
        { kind: 'auto', candidates: ['linear', 'composite'] },
        registry,
        resolveDataRegressionImplementationRegistry(registry, [implementation]),
      ),
    ).toThrow(/no local implementation/);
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
    const registry = resolveDataRegressionRegistry([unavailable, infinite]);
    const implementations = resolveDataRegressionImplementationRegistry(registry, [
      defineDataRegressionImplementation({
        definition: unavailable,
        fit: () => {
          throw new RetikzDataError('not enough samples', { code: RetikzDataErrorCode.RegressionNotApplicable });
        },
      }),
      defineDataRegressionImplementation({ definition: infinite, fit: () => ({ predict: () => Infinity }) }),
    ]);
    expect(
      resolveDataRegression({ kind: 'auto', candidates: ['unavailable', 'linear'] }, registry, implementations)
        .fit(pairs)
        .predict(4),
    ).toBe(9);
    expect(() =>
      resolveDataRegression({ kind: 'auto', candidates: ['linear', 'infinite-auto'] }, registry, implementations).fit(
        pairs,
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
