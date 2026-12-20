import { describe, expect, it } from 'vitest';
import { literal, number, strictObject } from 'zod';

import type { IRDataRegressionMethod } from '../../src';
import {
  DataRegressionMethodSchema,
  defineDataRegression,
  defineDataRegressionImplementation,
  evaluateDataRegression,
  resolveDataRegression,
  resolveDataRegressionImplementationRegistry,
  resolveDataRegressionRegistry,
  RetikzDataError,
  RetikzDataErrorCode,
} from '../../src';

const pairs = [0, 1, 2, 3].map(x => ({ x, y: 1 + 2 * x }));

const custom = defineDataRegression({
  kind: 'custom-fit',
  schema: strictObject({ kind: literal('custom-fit'), degree: number().int().default(1) }),
});

const customImplementation = defineDataRegressionImplementation({
  definition: custom,
  fit: (_pairs, operation) => ({ predict: x => x ** operation.degree }),
});

describe('回归算子评估', () => {
  it('在原始观测上计算 R²、负 R²、常量响应与全零响应', () => {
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
    expect(
      evaluateDataRegression(
        [
          { x: 0, y: 0 },
          { x: 1, y: 0 },
        ],
        { predict: () => 0 },
      ),
    ).toEqual({ rSquared: null, meanSquaredError: 0 });
  });

  it('拒绝不足 2 个观测点、模型抛错、非有限预测与溢出评分', () => {
    expect(() => evaluateDataRegression([{ x: 0, y: 1 }], { predict: () => 1 })).toThrow(/at least two/);
    expect(() => evaluateDataRegression(pairs, { predict: () => Infinity })).toThrow(/non-finite/);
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

describe('回归算子注册与解析', () => {
  it('解析自定义默认值、拒绝多余字段且多次拟合只解析一次参数', () => {
    const operation = { kind: 'custom-fit' };
    expect(DataRegressionMethodSchema.parse(operation)).toEqual(operation);

    let parses = 0;
    const observed = defineDataRegression({
      kind: 'observed-schema',
      schema: strictObject({ kind: literal('observed-schema'), exponent: number().default(2) }).superRefine(() => {
        parses += 1;
      }),
    });
    const observedImpl = defineDataRegressionImplementation({
      definition: observed,
      fit: (_pairs, op) => ({ predict: x => x ** op.exponent }),
    });
    const registry = resolveDataRegressionRegistry([custom, observed]);
    const implementations = resolveDataRegressionImplementationRegistry(registry, [customImplementation, observedImpl]);

    const resolvedCustom = resolveDataRegression(operation, registry, implementations);
    expect(resolvedCustom.fit(pairs).predict(3)).toBe(3);
    expect(() => resolveDataRegression({ kind: 'custom-fit', extra: true }, registry, implementations)).toThrow(
      RetikzDataError,
    );

    const resolvedObserved = resolveDataRegression({ kind: 'observed-schema' }, registry, implementations);
    for (let index = 0; index < 3; index++) expect(resolvedObserved.fit(pairs).predict(3)).toBe(9);
    expect(parses).toBe(1);
  });

  it('通过同一注册表提供 6 种内置原子拟合方法并拦截无效方法变体', () => {
    for (const kind of ['linear', 'quadratic', 'polynomial']) {
      expect(resolveDataRegression({ kind }).fit(pairs).predict(1.5)).toBeCloseTo(4);
    }
    const xs = [1, 2, 3, 4];
    for (const [kind, predict] of [
      ['logarithmic', (x: number) => 2 + 3 * Math.log(x)],
      ['exponential', (x: number) => 2 * Math.exp(x)],
      ['power', (x: number) => 2 * x ** 3],
    ] as const) {
      expect(
        resolveDataRegression({ kind })
          .fit(xs.map(x => ({ x, y: predict(x) })))
          .predict(2.5),
      ).toBeCloseTo(predict(2.5));
    }

    const invalidMethods: ReadonlyArray<IRDataRegressionMethod> = [
      { kind: 'polynomial', order: 1 },
      { kind: 'polynomial', order: 7 },
      { kind: 'polynomial', order: 2.5 },
      { kind: 'log' },
      { kind: 'exp' },
      { kind: 'quadratic', order: 2 },
      { kind: 'linear', order: 2 },
      { kind: 'auto' },
    ];
    for (const invalid of invalidMethods) {
      expect(() => resolveDataRegression(invalid)).toThrow(RetikzDataError);
    }

    expect(() => resolveDataRegression({ kind: 'logarithmic' }).assertExtent([-1, 2])).toThrow(/positive/);
    expect(() => resolveDataRegression({ kind: 'logarithmic' }).fit(pairs)).toThrow(
      expect.objectContaining({ code: RetikzDataErrorCode.RegressionNotApplicable }),
    );
  });

  it('拒绝缺失、重复注册以及缺失或不匹配的本地实现', () => {
    expect(() => resolveDataRegression({ kind: 'missing' })).toThrow(/not registered/);
    expect(() => resolveDataRegressionRegistry([custom, custom])).toThrow(/duplicate/);
    expect(() =>
      resolveDataRegressionRegistry([
        defineDataRegression({ kind: 'linear', schema: strictObject({ kind: literal('linear') }) }),
      ]),
    ).toThrow(/duplicate/);

    const registry = resolveDataRegressionRegistry([custom]);
    expect(() => resolveDataRegression({ kind: 'custom-fit' }, registry, new Map())).toThrow(/no local implementation/);

    const otherCustom = defineDataRegression({
      kind: 'custom-fit',
      schema: strictObject({ kind: literal('custom-fit') }),
    });
    const mismatchedImpl = defineDataRegressionImplementation({
      definition: otherCustom,
      fit: () => ({ predict: x => x }),
    });
    expect(() =>
      resolveDataRegression({ kind: 'custom-fit' }, registry, new Map([['custom-fit', mismatchedImpl]])),
    ).toThrow(/different Definition/);
  });

  it('保留回调 cause 并拒绝非有限预测输出', () => {
    const cause = new Error('custom failure');
    const bad = defineDataRegression({ kind: 'bad', schema: strictObject({ kind: literal('bad') }) });
    const badImplementation = defineDataRegressionImplementation({
      definition: bad,
      fit: () => {
        throw cause;
      },
    });
    const badRegistry = resolveDataRegressionRegistry([bad]);

    expect(() =>
      resolveDataRegression(
        { kind: 'bad' },
        badRegistry,
        resolveDataRegressionImplementationRegistry(badRegistry, [badImplementation]),
      ).fit(pairs),
    ).toThrow(expect.objectContaining({ name: 'RetikzDataError', cause }));

    const infinite = defineDataRegression({ kind: 'infinite', schema: strictObject({ kind: literal('infinite') }) });
    const infiniteImplementation = defineDataRegressionImplementation({
      definition: infinite,
      fit: () => ({ predict: () => Infinity }),
    });
    const infRegistry = resolveDataRegressionRegistry([infinite]);

    expect(() =>
      resolveDataRegression(
        { kind: 'infinite' },
        infRegistry,
        resolveDataRegressionImplementationRegistry(infRegistry, [infiniteImplementation]),
      )
        .fit(pairs)
        .predict(1),
    ).toThrow(/non-finite/);
  });
});
