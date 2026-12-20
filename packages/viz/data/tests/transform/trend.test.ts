import { describe, expect, it } from 'vitest';
import { literal, number, strictObject } from 'zod';

import type {
  AnyDataRegressionDefinition,
  AnyDataRegressionImplementation,
  DataRecord,
  DataRegressionPair,
  IRDataRegressionMethod,
} from '../../src';
import {
  applyDataTransforms,
  DataTransformSchema,
  defineDataRegression,
  defineDataRegressionImplementation,
  defineDataTransform,
  defineDataTransformImplementation,
  readSourceIndices,
  resolveDataRegression,
  resolveDataRegressionImplementationRegistry,
  resolveDataRegressionRegistry,
  resolveDataTransformRegistry,
  RetikzDataError,
  RetikzDataErrorCode,
  tagSourceIndex,
} from '../../src';

const smoothOperation = (operation: unknown) => DataTransformSchema.parse(operation);
const linearPairs = [0, 1, 2, 3].map(x => ({ x, y: 1 + 2 * x }));

const smoothAutoRows = (
  observations: ReadonlyArray<DataRegressionPair>,
  method: IRDataRegressionMethod,
  options: {
    extent?: [number, number];
    sampleCount?: number;
    definitions?: ReadonlyArray<AnyDataRegressionDefinition>;
    implementations?: ReadonlyArray<AnyDataRegressionImplementation>;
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

describe('smooth 原子拟合行为', () => {
  const rows: Array<DataRecord> = [
    { series: 'A', time: 0, value: 1 },
    { series: 'A', time: 1, value: 3 },
    { series: 'A', time: 2, value: 5 },
    { series: 'B', time: 0, value: 10 },
    { series: 'B', time: 2, value: 10 },
    { series: 'B', time: 4, value: 10 },
  ];

  it('恢复线性、二次、多项式、对数、指数与幂模型并支持默认采样范围与过滤非有限对', () => {
    const linear = applyDataTransforms(rows.slice(0, 3), [
      smoothOperation({
        kind: 'smooth',
        params: { x: 'time', y: 'value', sampleCount: 5, extent: [0, 4], xAs: 'trendX', yAs: 'trendY' },
      }),
    ]).rows;
    expect(linear.map(row => row.trendX)).toEqual([0, 1, 2, 3, 4]);
    expect(linear.map(row => row.trendY)).toEqual([1, 3, 5, 7, 9]);

    const defaultSample = applyDataTransforms(rows.slice(0, 3), [
      smoothOperation({ kind: 'smooth', params: { x: 'time', y: 'value', xAs: 'trendX', yAs: 'trendY' } }),
    ]).rows;
    expect(defaultSample).toHaveLength(64);
    expect(defaultSample[0].trendX).toBe(0);
    expect(defaultSample.at(-1)?.trendX).toBe(2);

    const quadraticRows: Array<DataRecord> = [-2, -1, 0, 1, 2].map(x => ({ x, y: x ** 2 + 2 * x + 1 }));
    const cubicRows: Array<DataRecord> = [-2, -1, 0, 1, 2].map(x => ({ x, y: x ** 3 - 2 * x + 1 }));

    const quadratic = applyDataTransforms(quadraticRows, [
      smoothOperation({
        kind: 'smooth',
        params: {
          x: 'x',
          y: 'y',
          method: { kind: 'quadratic' },
          sampleCount: 5,
          extent: [-2, 2],
          xAs: 'tx',
          yAs: 'ty',
        },
      }),
    ]).rows;
    const poly2 = applyDataTransforms(quadraticRows, [
      smoothOperation({
        kind: 'smooth',
        params: {
          x: 'x',
          y: 'y',
          method: { kind: 'polynomial', order: 2 },
          sampleCount: 5,
          extent: [-2, 2],
          xAs: 'tx',
          yAs: 'ty',
        },
      }),
    ]).rows;
    const polyDefault = applyDataTransforms(cubicRows, [
      smoothOperation({
        kind: 'smooth',
        params: {
          x: 'x',
          y: 'y',
          method: { kind: 'polynomial' },
          sampleCount: 5,
          extent: [-2, 2],
          xAs: 'tx',
          yAs: 'ty',
        },
      }),
    ]).rows;

    quadratic.forEach((row, index) => expect(row.ty).toBeCloseTo([1, 0, 1, 4, 9][index], 10));
    poly2.forEach((row, index) => expect(row.ty).toBeCloseTo(quadratic[index].ty as number, 10));
    polyDefault.forEach((row, index) => expect(row.ty).toBeCloseTo([-3, 2, 1, 0, 5][index], 10));

    const logarithmic = applyDataTransforms(
      [0, 1, 2, 3].map(exponent => {
        const x = Math.exp(exponent);
        return { x, y: 2 + 3 * Math.log(x) };
      }),
      [
        smoothOperation({
          kind: 'smooth',
          params: {
            x: 'x',
            y: 'y',
            method: { kind: 'logarithmic' },
            sampleCount: 2,
            extent: [1, Math.exp(3)],
            xAs: 'tx',
            yAs: 'ty',
          },
        }),
      ],
    ).rows;
    const exponential = applyDataTransforms(
      [0, 2, 4].map(x => ({ x, y: 2 * Math.exp(0.5 * x) })),
      [
        smoothOperation({
          kind: 'smooth',
          params: {
            x: 'x',
            y: 'y',
            method: { kind: 'exponential' },
            sampleCount: 3,
            extent: [0, 4],
            xAs: 'tx',
            yAs: 'ty',
          },
        }),
      ],
    ).rows;
    const power = applyDataTransforms(
      [1, 2, 4].map(x => ({ x, y: 3 * x ** 2 })),
      [
        smoothOperation({
          kind: 'smooth',
          params: { x: 'x', y: 'y', method: { kind: 'power' }, sampleCount: 4, extent: [1, 4], xAs: 'tx', yAs: 'ty' },
        }),
      ],
    ).rows;

    logarithmic.forEach((row, index) => expect(row.ty).toBeCloseTo([2, 11][index], 10));
    exponential.forEach((row, index) => expect(row.ty).toBeCloseTo([2, 2 * Math.E, 2 * Math.E ** 2][index], 10));
    power.forEach((row, index) => expect(row.ty).toBeCloseTo([3, 12, 27, 48][index], 10));

    const filtered = applyDataTransforms(
      [
        { time: 0, value: 1 },
        { time: 1, value: 'NA' },
        { time: Number.NaN, value: 99 },
        { time: 2, value: 5 },
      ],
      [smoothOperation({ kind: 'smooth', params: { x: 'time', y: 'value', sampleCount: 2, xAs: 'x', yAs: 'y' } })],
    ).rows;
    expect(filtered).toEqual([
      { x: 0, y: 1 },
      { x: 2, y: 5 },
    ]);
  });

  it('按组独立拟合、保留组键与组级来源索引，并在任一组失败时中止并识别无效组', () => {
    const out = applyDataTransforms(tagSourceIndex(rows), [
      smoothOperation({
        kind: 'smooth',
        params: { x: 'time', y: 'value', groupBy: ['series'], sampleCount: 3, xAs: 'trendX', yAs: 'trendY' },
      }),
    ]).rows;

    expect(out).toHaveLength(6);
    expect(out.filter(row => row.series === 'A').map(row => row.trendY)).toEqual([1, 3, 5]);
    expect(out.filter(row => row.series === 'B').map(row => row.trendY)).toEqual([10, 10, 10]);
    expect(readSourceIndices(out[0])).toEqual([0, 1, 2]);
    expect(readSourceIndices(out[3])).toEqual([3, 4, 5]);

    expect(() =>
      applyDataTransforms(
        [
          { series: 'A', x: 1, y: 2 },
          { series: 'A', x: 2, y: 3 },
          { series: 'B', x: 0, y: 1 },
          { series: 'B', x: 2, y: 3 },
        ],
        [
          smoothOperation({
            kind: 'smooth',
            params: { x: 'x', y: 'y', groupBy: ['series'], method: { kind: 'logarithmic' }, xAs: 'tx', yAs: 'ty' },
          }),
        ],
      ),
    ).toThrow(/logarithmic.*series.*B/i);
  });

  it('拒绝样本不足、零方差、秩亏多项式、正域违例与数值溢出，并透传不适用错误码与方法快照', () => {
    expect(() =>
      applyDataTransforms(
        [{ time: 1, value: 2 }],
        [smoothOperation({ kind: 'smooth', params: { x: 'time', y: 'value', xAs: 'x', yAs: 'y' } })],
      ),
    ).toThrow(/finite|two/i);
    expect(() =>
      applyDataTransforms(
        [
          { time: 1, value: 2 },
          { time: 1, value: 4 },
        ],
        [smoothOperation({ kind: 'smooth', params: { x: 'time', y: 'value', xAs: 'x', yAs: 'y' } })],
      ),
    ).toThrow(/variance|vertical|x/i);

    for (const [method, sampleSize] of [
      [{ kind: 'quadratic' }, 2],
      [{ kind: 'polynomial', order: 4 }, 4],
    ] as const) {
      const insufficient = Array.from({ length: sampleSize }, (_, x) => ({ x, y: x ** 2 }));
      expect(() =>
        applyDataTransforms(insufficient, [
          smoothOperation({ kind: 'smooth', params: { x: 'x', y: 'y', method, xAs: 'tx', yAs: 'ty' } }),
        ]),
      ).toThrow(/pairs|samples|degree|order/i);
    }

    expect(() =>
      applyDataTransforms(
        [
          { x: 0, y: 1 },
          { x: 1, y: 2 },
          { x: 1, y: 3 },
          { x: 2, y: 5 },
        ],
        [
          smoothOperation({
            kind: 'smooth',
            params: { x: 'x', y: 'y', method: { kind: 'polynomial', order: 3 }, xAs: 'tx', yAs: 'ty' },
          }),
        ],
      ),
    ).toThrow(/rank|distinct|polynomial/i);

    const clusteredX = [0, 1e-12, 2e-12, 3e-12, 4e-12, 5e-12, 1];
    expect(() =>
      applyDataTransforms(
        clusteredX.map(x => ({ x, y: 1 + x })),
        [
          smoothOperation({
            kind: 'smooth',
            params: { x: 'x', y: 'y', method: { kind: 'polynomial', order: 6 }, xAs: 'tx', yAs: 'ty' },
          }),
        ],
      ),
    ).toThrow(/rank|polynomial/i);

    for (const [method, invalidRows] of [
      [
        { kind: 'logarithmic' },
        [
          { x: 0, y: 1 },
          { x: 1, y: 2 },
        ],
      ],
      [
        { kind: 'exponential' },
        [
          { x: 0, y: 0 },
          { x: 1, y: 2 },
        ],
      ],
      [
        { kind: 'power' },
        [
          { x: -1, y: 1 },
          { x: 1, y: 2 },
        ],
      ],
      [
        { kind: 'power' },
        [
          { x: 1, y: -1 },
          { x: 2, y: 2 },
        ],
      ],
    ] as const) {
      expect(() =>
        applyDataTransforms(
          [...invalidRows],
          [smoothOperation({ kind: 'smooth', params: { x: 'x', y: 'y', method, xAs: 'tx', yAs: 'ty' } })],
        ),
      ).toThrow(/positive|domain|logarithmic|exponential|power/i);
    }

    for (const method of [{ kind: 'logarithmic' }, { kind: 'power' }] as const) {
      expect(() =>
        applyDataTransforms(
          [
            { x: 1, y: 1 },
            { x: 2, y: 2 },
          ],
          [
            smoothOperation({
              kind: 'smooth',
              params: { x: 'x', y: 'y', method, extent: [0, 2], xAs: 'tx', yAs: 'ty' },
            }),
          ],
        ),
      ).toThrow(/extent|positive|domain/i);
    }

    expect(() =>
      applyDataTransforms(
        [
          { x: -1e308, y: -1e308 },
          { x: 1e308, y: 1e308 },
        ],
        [smoothOperation({ kind: 'smooth', params: { x: 'x', y: 'y', xAs: 'tx', yAs: 'ty' } })],
      ),
    ).toThrow(/finite|coefficient|variance/i);

    expect(() =>
      applyDataTransforms(
        [
          { x: 0, y: 1 },
          { x: 1, y: Math.E },
        ],
        [
          smoothOperation({
            kind: 'smooth',
            params: {
              x: 'x',
              y: 'y',
              method: { kind: 'exponential' },
              extent: [0, 1000],
              sampleCount: 2,
              xAs: 'tx',
              yAs: 'ty',
            },
          }),
        ],
      ),
    ).toThrow(/finite|prediction|exponential/i);

    try {
      applyDataTransforms(
        [
          { x: 0, y: 1 },
          { x: 1, y: 2 },
        ],
        [
          smoothOperation({
            kind: 'smooth',
            params: { x: 'x', y: 'y', method: { kind: 'logarithmic' }, xAs: 'tx', yAs: 'ty' },
          }),
        ],
      );
      expect.unreachable();
    } catch (error) {
      expect(error).toBeInstanceOf(RetikzDataError);
      expect((error as RetikzDataError).code).toBe(RetikzDataErrorCode.RegressionNotApplicable);
      expect((error as RetikzDataError).details.regressionMethod).toEqual({ kind: 'logarithmic' });
    }
  });
});

describe('smooth auto 自动回归选择', () => {
  it('按组自动选择最佳候选，采样密度不改变模型且保留来源，默认不偷偷加入高次多项式', () => {
    const grouped = [-2, -1, 0, 1, 2].flatMap(x => [
      { series: 'line', x, y: 2 * x - 5 },
      { series: 'curve', x, y: x * x - 5 },
    ]);
    for (const sampleCount of [3, 9]) {
      const result = applyDataTransforms(
        grouped,
        [
          smoothOperation({
            kind: 'smooth',
            params: {
              x: 'x',
              y: 'y',
              groupBy: ['series'],
              method: { kind: 'auto' },
              sampleCount,
              xAs: 'tx',
              yAs: 'ty',
            },
          }),
        ],
        { provenance: true },
      ).rows;
      expect(result).toHaveLength(sampleCount * 2);
      for (const row of result) {
        const x = Number(row.tx);
        expect(row.ty).toBeCloseTo(row.series === 'line' ? 2 * x - 5 : x * x - 5);
        expect(readSourceIndices(row)).toHaveLength(5);
      }
    }

    const cubic = [-2, -1, 0, 1, 2].map(x => ({ x, y: x ** 3 - 7 }));
    const explicitPoly = smoothAutoRows(
      cubic,
      { kind: 'auto', candidates: ['linear', { kind: 'polynomial', order: 3 }] },
      { extent: [0.5, 1.5], sampleCount: 2 },
    );
    expect(explicitPoly[0].ty).toBeCloseTo(-6.875);

    const defaultAuto = smoothAutoRows(cubic, { kind: 'auto' }, { extent: [0.5, 1.5], sampleCount: 2 });
    expect(Math.abs((defaultAuto[0].ty as number) - -6.875)).toBeGreaterThan(0.5);
  });

  it('按声明顺序解决并列、不重复拟合获胜模型，并先检查最终预测域且汇总全部排除原因', () => {
    let fits = 0;
    const orderedFit = defineDataRegression({
      kind: 'ordered-fit',
      schema: strictObject({ kind: literal('ordered-fit'), offset: number() }),
    });
    const orderedFitImpl = defineDataRegressionImplementation({
      definition: orderedFit,
      fit: (_pairs, operation) => {
        fits += 1;
        return { predict: x => (x === 0 || x === 1 ? 2 : operation.offset) };
      },
    });
    const tieRows = smoothAutoRows(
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
      { extent: [0, 3], sampleCount: 2, definitions: [orderedFit], implementations: [orderedFitImpl] },
    );
    expect(tieRows).toEqual([
      { tx: 0, ty: 2 },
      { tx: 3, ty: 7 },
    ]);
    expect(fits).toBe(2);

    const logObs = [1, 2, 4].map(x => ({ x, y: Math.log(x) }));
    const fallbackLinear = smoothAutoRows(
      logObs,
      { kind: 'auto', candidates: ['logarithmic', 'linear'] },
      { extent: [-1, 3], sampleCount: 2 },
    );
    expect(fallbackLinear[1].ty).toBeCloseTo(resolveDataRegression({ kind: 'linear' }).fit(logObs).predict(3));

    let allExcludedError: unknown;
    try {
      smoothAutoRows(
        logObs,
        { kind: 'auto', candidates: ['logarithmic', 'power'] },
        { extent: [-1, 4], sampleCount: 2 },
      );
    } catch (error) {
      allExcludedError = error;
    }
    expect(allExcludedError).toBeInstanceOf(RetikzDataError);
    expect((allExcludedError as RetikzDataError).message).toMatch(/\[0\] logarithmic.*\[1\] power/);
    expect(((allExcludedError as RetikzDataError).cause as RetikzDataError).cause).toEqual(
      expect.objectContaining({ code: RetikzDataErrorCode.RegressionNotApplicable }),
    );
  });

  it('预检候选列表与同步实现完整性，支持单候选与自定义不适用排除，并在致命错误时立即短路', () => {
    expect(
      smoothAutoRows(linearPairs, { kind: 'auto', candidates: ['linear'] }, { extent: [0, 4], sampleCount: 2 })[1].ty,
    ).toBe(9);

    expect(() => smoothAutoRows(linearPairs, { kind: 'auto', candidates: [] })).toThrow();
    expect(() => smoothAutoRows(linearPairs, { kind: 'auto', candidates: ['linear', 'missing'] })).toThrow(
      /not registered/,
    );
    expect(() => smoothAutoRows(linearPairs, { kind: 'auto', candidates: ['auto'] })).toThrow(/auto/);
    expect(() => smoothAutoRows(linearPairs, { kind: 'auto', candidates: [{ kind: 'auto' }] })).toThrow(
      /cannot include "auto"/,
    );
    expect(() => smoothAutoRows(linearPairs, { kind: 'auto', extra: 1 })).toThrow(RetikzDataError);

    let spyCalls = 0;
    const unavailable = defineDataRegression({
      kind: 'unavailable',
      schema: strictObject({ kind: literal('unavailable') }),
    });
    const fatalFit = defineDataRegression({ kind: 'fatal-fit', schema: strictObject({ kind: literal('fatal-fit') }) });
    const fatalEval = defineDataRegression({
      kind: 'fatal-eval',
      schema: strictObject({ kind: literal('fatal-eval') }),
    });
    const spyCandidate = defineDataRegression({
      kind: 'spy-candidate',
      schema: strictObject({ kind: literal('spy-candidate') }),
    });
    const definitions = [unavailable, fatalFit, fatalEval, spyCandidate];
    const implementations = [
      defineDataRegressionImplementation({
        definition: unavailable,
        fit: () => {
          throw new RetikzDataError('not enough samples', { code: RetikzDataErrorCode.RegressionNotApplicable });
        },
      }),
      defineDataRegressionImplementation({
        definition: fatalFit,
        fit: () => {
          throw new Error('boom-fit');
        },
      }),
      defineDataRegressionImplementation({
        definition: fatalEval,
        fit: () => ({ predict: () => Number.NaN }),
      }),
      defineDataRegressionImplementation({
        definition: spyCandidate,
        fit: () => {
          spyCalls += 1;
          return { predict: x => x };
        },
      }),
    ];

    expect(
      smoothAutoRows(
        linearPairs,
        { kind: 'auto', candidates: ['unavailable', 'linear'] },
        { extent: [0, 4], sampleCount: 2, definitions, implementations },
      )[1].ty,
    ).toBe(9);

    expect(() =>
      smoothAutoRows(
        linearPairs,
        { kind: 'auto', candidates: ['fatal-fit', 'spy-candidate'] },
        { definitions, implementations },
      ),
    ).toThrow(/fatal-fit/);
    expect(spyCalls).toBe(0);

    expect(() =>
      smoothAutoRows(
        linearPairs,
        { kind: 'auto', candidates: ['fatal-eval', 'spy-candidate'] },
        { definitions, implementations },
      ),
    ).toThrow(/non-finite/);
    expect(spyCalls).toBe(0);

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
    const spyTransformImpl = defineDataTransformImplementation({
      definition: spyTransform,
      apply: rows => {
        earlierStageRan = true;
        return rows;
      },
    });
    expect(() =>
      applyDataTransforms(
        linearPairs,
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
          registries: {
            transforms: resolveDataTransformRegistry([spyTransform]),
            regressions: resolveDataRegressionRegistry([missingCandidate]),
          },
          dataTransformImplementations: [spyTransformImpl],
        },
      ),
    ).toThrow(/no matching synchronous implementation/);
    expect(earlierStageRan).toBe(false);
  });
});
