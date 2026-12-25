import type { IRNode, IRScope } from '@retikz/core';
import { getDefaultCoreThemeColors, ThemeMode } from '@retikz/core';
import type { CanonicalFieldValue, FieldFormatDefinition, FieldResolver } from '@retikz/data';
import {
  BuiltinDataFieldFormat,
  coerceTimestamp,
  defineFieldFormat,
  defineFieldOrder,
  FieldMeasurementType,
  inferFieldType,
  readSourceIndex,
  resolveDataRows,
  resolveFieldTypes,
  tagSourceIndex,
} from '@retikz/data';
import { describe, expect, it } from 'vitest';

import { createPlotLocator } from '../../src/pipeline';
import type { PlotsLoweringOptions } from '../../src/pipeline/expand';
import { createPlotCompositeDefinitions } from '../../src/pipeline/expand';
import { prepareRows } from '../../src/pipeline/expand/data';
import { lowerPlotWithDataArtifact } from '../../src/pipeline/expand/lower';
import type { IRPlot } from '../../src/schemas';
import { PlotSchema } from '../../src/schemas';
import { compileTestResult } from '../helpers/compilation';
import { measureLabel } from '../helpers/text-measurement';

const opts: PlotsLoweringOptions = { layout: { width: 480, height: 300 } };
const sharedCategorical = getDefaultCoreThemeColors(ThemeMode.Light).categorical;

const compile = (
  spec: IRPlot,
  datasets: Record<string, Array<Record<string, unknown>>>,
  options?: PlotsLoweringOptions,
) =>
  compileTestResult(
    { version: 1, type: 'scene', children: [spec] },
    { composites: createPlotCompositeDefinitions(datasets, options) },
  ).scene;

const expandOf = (
  spec: IRPlot,
  datasets: Record<string, Array<Record<string, unknown>>>,
  options: PlotsLoweringOptions = opts,
): IRScope => lowerPlotWithDataArtifact(spec, datasets, { ...options, textMeasurer: measureLabel }).child as IRScope;

const firstLayer = (
  spec: IRPlot,
  datasets: Record<string, Array<Record<string, unknown>>>,
  options: PlotsLoweringOptions = opts,
): IRScope => expandOf(spec, datasets, options).children[0] as IRScope;

const ownRecord = <T>(key: string, value: T): Record<string, T> => {
  const record = Object.create(null) as Record<string, T>;
  Object.defineProperty(record, key, { configurable: true, enumerable: true, value, writable: true });
  return record;
};

const inheritedRecord = <T>(key: string, value: T): Record<string, T> =>
  Object.create(ownRecord(key, value)) as Record<string, T>;

const specWithModel = (reference = 'd'): IRPlot =>
  PlotSchema.parse({
    namespace: 'plot',
    type: 'plot',
    data: {
      reference,
      model: [
        { name: 'month', type: 'temporal' },
        { name: 'revenue', type: 'continuous' },
      ],
    },
    scales: [
      { type: 'time', name: 'x' },
      { type: 'linear', name: 'y' },
    ],
    coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
    marks: [{ type: 'path', encodings: { position: { x: { field: 'month' }, y: { field: 'revenue' } } } }],
  });

const specNoModel = (reference = 'd'): IRPlot =>
  PlotSchema.parse({
    namespace: 'plot',
    type: 'plot',
    data: { reference },
    scales: [
      { type: 'linear', name: 'x' },
      { type: 'linear', name: 'y' },
    ],
    coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
    marks: [{ type: 'point', encodings: { position: { x: { field: 'a' }, y: { field: 'b' } } } }],
  });

const continuousModelSpec = (): IRPlot =>
  PlotSchema.parse({
    namespace: 'plot',
    type: 'plot',
    data: {
      reference: 'd',
      model: [
        { name: 'a', type: 'continuous' },
        { name: 'b', type: 'continuous' },
      ],
    },
    scales: [
      { type: 'linear', name: 'x' },
      { type: 'linear', name: 'y' },
    ],
    coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
    marks: [{ type: 'point', encodings: { position: { x: { field: 'a' }, y: { field: 'b' } } } }],
  });

const parseSlashDate = (raw: unknown): CanonicalFieldValue => Date.parse(String(raw).replaceAll('/', '-'));

const bandCategorySequence = (layer: IRScope, rows: Array<Record<string, unknown>>): Array<string | number> => {
  const paired = layer.children.map((child, index) => ({
    cat: rows[index].cat as string | number,
    x: ((child as IRNode).position as [number, number])[0],
  }));
  paired.sort((a, b) => a.x - b.x);
  const seen = new Set<string | number>();
  const out: Array<string | number> = [];

  for (const { cat } of paired) {
    if (!seen.has(cat)) {
      seen.add(cat);
      out.push(cat);
    }
  }

  return out;
};

describe('Plot 数据接入 — own-key 字典、datasetFieldMaps 与 validateData', () => {
  it.each(['constructor', 'toString', '__proto__'])('继承的数据集键 %s 被视为缺失，自有键可用', reference => {
    expect(() => compile(specNoModel(reference), {})).toThrow(
      `plot: dataset "${reference}" not found in provided datasets`,
    );
    expect(createPlotLocator(specNoModel(reference), {}, { environment: {} }).datum(0)).toBeNull();

    const datasets = ownRecord(reference, [{ a: 1, b: 2 }]);
    expect(() => compile(specNoModel(reference), datasets)).not.toThrow();
    expect(createPlotLocator(specNoModel(reference), datasets, { environment: {} }).datum(0)).not.toBeNull();
  });

  it.each(['constructor', 'toString', '__proto__'])(
    'datasetFieldMaps 仅认自有键且不得匹配继承数据集：%s',
    reference => {
      const datasets = ownRecord(reference, [
        { month: '2024-01-01', revenue: 1 },
        { month: '2024-02-01', revenue: 2 },
      ]);
      const inheritedMaps = inheritedRecord(reference, { month: 'missingMonth', revenue: 'missingRevenue' });
      expect(() => compile(specWithModel(reference), datasets, { datasetFieldMaps: inheritedMaps })).not.toThrow();
      expect(
        createPlotLocator(specWithModel(reference), datasets, {
          environment: {},
          datasetFieldMaps: inheritedMaps,
        }).datum(0),
      ).not.toBeNull();

      const orphanOwnMaps = ownRecord(reference, { month: 'period' });
      expect(() =>
        compile(specWithModel(), { d: [{ month: '2024-01-01', revenue: 1 }] }, { datasetFieldMaps: orphanOwnMaps }),
      ).toThrow(`plot: datasetFieldMaps references unknown dataset "${reference}"`);

      const mappedDatasets = ownRecord(reference, [
        { period: '2024-01-01', amount: 1 },
        { period: '2024-02-01', amount: 2 },
      ]);
      const ownMaps = ownRecord(reference, { month: 'period', revenue: 'amount' });
      expect(() => compile(specWithModel(reference), mappedDatasets, { datasetFieldMaps: ownMaps })).not.toThrow();
      expect(
        createPlotLocator(specWithModel(reference), mappedDatasets, {
          environment: {},
          datasetFieldMaps: ownMaps,
        }).datum(0),
      ).not.toBeNull();
    },
  );

  it('datasetFieldMaps 在渲染与定位器上保持一致的错误边界与物理路径推断', () => {
    expect(() => compile(specNoModel(), { d: [{ a: 1, b: 2 }] }, { datasetFieldMaps: { d: { a: 'x' } } })).toThrow(
      /requires data\.model/i,
    );
    expect(() =>
      createPlotLocator(
        specNoModel(),
        { d: [{ a: 1, b: 2 }] },
        { environment: {}, datasetFieldMaps: { d: { a: 'x' } } },
      ),
    ).toThrow(/requires data\.model/i);

    expect(() =>
      compile(
        specWithModel(),
        { d: [{ month: '2024-01-01', revenue: 1 }] },
        { datasetFieldMaps: { d: { nope: 'x' } } },
      ),
    ).toThrow(/unknown logical field/i);
    expect(() =>
      createPlotLocator(
        specWithModel(),
        { d: [{ month: '2024-01-01', revenue: 1 }] },
        { environment: {}, datasetFieldMaps: { d: { nope: 'x' } } },
      ),
    ).toThrow(/unknown logical field/i);

    expect(() =>
      compile(
        specWithModel(),
        { d: [{ month: '2024-01-01', revenue: 1 }] },
        { datasetFieldMaps: { other: { month: 'x' } } },
      ),
    ).toThrow(/unknown dataset/i);

    const source = specWithModel();
    const spec = { ...source, data: { reference: 'd', model: [{ name: 'month' }, { name: 'revenue' }] } };
    const rows = [
      { month: '2024-01-01', revenue: 10 },
      { month: '2024-02-01', revenue: 18 },
    ];
    const mapped = rows.map(({ month, revenue }) => ({ month: 'unused', payload: { period: month, amount: revenue } }));
    expect(
      compile(spec, { d: mapped }, { datasetFieldMaps: { d: { month: 'payload.period', revenue: 'payload.amount' } } }),
    ).toEqual(compile(spec, { d: rows }));
  });

  it('validateData 默认关闭，启用后缺失绑定字段 fail-loud', () => {
    expect(() => compile(specWithModel(), { d: [{ wrong: 1 }] })).not.toThrow();
    expect(() => compile(specWithModel(), { d: [{ wrong: 1 }] }, { validateData: true })).toThrow(/no valid values/i);
  });
});

describe('Plot 数据接入 — 恒归一化、bigint、invalid 策略与 coerce-before-transform', () => {
  it('无 model 下恒归一化推导出连续 bigint 与时间 ISO 串，超 safe bigint 默认 skip', () => {
    const safe = 9007199254740991n;
    const unsafe = 9007199254740993n;

    const inferred = prepareRows(specNoModel(), { d: [{ a: 42n, b: 1n }] }, {}, [{ a: 42n, b: 1n }]);
    expect(inferred.fieldTypeMap.get('a')).toBe(FieldMeasurementType.Continuous);
    expect(inferred.normalized[0].a).toBe(42);

    const safePrepared = prepareRows(continuousModelSpec(), { d: [{ a: safe, b: unsafe }] }, {}, [
      { a: safe, b: unsafe },
    ]);
    expect(safePrepared.normalized[0].a).toBe(Number.MAX_SAFE_INTEGER);
    expect(safePrepared.normalized[0].b).toBeUndefined();

    const temporalSpec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      scales: [
        { type: 'time', name: 'x' },
        { type: 'linear', name: 'y' },
      ],
      coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
      marks: [{ type: 'path', encodings: { position: { x: { field: 't' }, y: { field: 'v' } } } }],
    });
    const temporalRows = [
      { t: '2024-01-01', v: 5 },
      { t: '2024-02-01', v: 7 },
    ];
    const temporalPrepared = prepareRows(temporalSpec, { d: temporalRows }, {}, temporalRows);
    expect(temporalPrepared.fieldTypeMap.get('t')).toBe(FieldMeasurementType.Temporal);
    expect(temporalPrepared.normalized[0].t).toBe(Date.parse('2024-01-01'));
  });

  it('invalid 策略仅校验参与字段：默认 skip 保留整行，error 模式定位出错字段并对超 safe bigint 抛错', () => {
    const dirtyRows = [
      { a: 'abc', b: 1 },
      { a: 5, b: 2 },
    ];
    const skipped = prepareRows(continuousModelSpec(), { d: dirtyRows }, {}, dirtyRows);
    expect(skipped.normalized).toHaveLength(2);
    expect(skipped.normalized[0].a).toBeUndefined();
    expect(skipped.normalized[1].a).toBe(5);
    expect(() => compile(continuousModelSpec(), { d: dirtyRows })).not.toThrow();

    expect(() => compile(continuousModelSpec(), { d: [{ a: 'oops', b: 1 }] }, { invalid: 'error' })).toThrow(/\ba\b/);
    expect(() =>
      compile(continuousModelSpec(), { d: [{ a: 9007199254740993n, b: 1 }] }, { invalid: 'error' }),
    ).toThrow();
    expect(() =>
      compile(
        continuousModelSpec(),
        {
          d: [
            { a: 1, b: 2, junk: 'garbage' },
            { a: 3, b: 4, junk: {} },
          ],
        },
        { invalid: 'error' },
      ),
    ).not.toThrow();
  });

  it('先按连续字段归一化再执行 stack，使数字串参与数值累加', () => {
    const stackSpec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: {
        reference: 'd',
        model: [
          { name: 'm', type: 'categorical' },
          { name: 'v', type: 'continuous' },
        ],
      },
      scales: [
        { type: 'band', name: 'x' },
        { type: 'linear', name: 'y' },
      ],
      coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
      transform: [{ operation: { kind: 'stack', params: { x: 'm', y: 'v' } } }],
      marks: [
        {
          type: 'interval',
          encodings: {
            bounds: { y: { from: { field: 'y0' }, to: { field: 'y1' } } },
            position: { x: { field: 'm' } },
          },
        },
      ],
    });
    const lowered = lowerPlotWithDataArtifact(
      stackSpec,
      {
        d: [
          { m: 'Q1', v: '3' },
          { m: 'Q1', v: '5' },
        ],
      },
      { layout: { width: 300, height: 200 }, textMeasurer: measureLabel },
    );
    const yScale = lowered.dataArtifact.frameByCoordinateScopeId.get('default')?.roleScales?.y;
    expect(yScale?.domain()).toEqual([0, 8]);
  });
});

describe('Plot 数据接入 — resolveField 与 definitions.formats 集成', () => {
  const pointSpec = (model?: Array<{ name: string; type?: string }>): IRPlot =>
    PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd', ...(model ? { model } : {}) },
      scales: [],
      coordinate: { type: 'cartesian2D' },
      marks: [{ type: 'point', encodings: { position: { x: { field: 'x' }, y: { field: 'y' } } } }],
    });

  const specWithField = (field: { name: string } & Record<string, unknown>): IRPlot =>
    PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd', model: [field, { name: 'y', type: 'continuous' }] },
      scales: [
        { type: 'linear', name: 'x' },
        { type: 'linear', name: 'y' },
      ],
      coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
      marks: [{ type: 'point', encodings: { position: { x: { field: field.name }, y: { field: 'y' } } } }],
    });

  const parseFirst = (
    spec: IRPlot,
    datasets: Record<string, Array<Record<string, unknown>>>,
    logical: string,
    options: PlotsLoweringOptions = {},
  ): unknown => {
    const ingested = tagSourceIndex(datasets.d);
    return prepareRows(spec, datasets, options, ingested).normalized[0][logical];
  };

  it('resolveField 覆盖类型推断、复用模型声明类型、接收物理路径并遵守严格模型与 invalid 策略', () => {
    const rows = [
      { x: 0, y: 1 },
      { x: 1, y: 2 },
    ];
    const overridden = prepareRows(
      pointSpec(),
      { d: rows },
      { resolveField: field => (field === 'x' ? { type: 'categorical' } : undefined) },
      rows,
    );
    expect(overridden.fieldTypeMap.get('x')).toBe(FieldMeasurementType.Categorical);
    expect(overridden.normalized[0].x).toBe(0);

    const modelOnlyParse = prepareRows(
      pointSpec([{ name: 'x', type: 'temporal' }, { name: 'y' }]),
      { d: [{ x: '2024/03/04', y: 1 }] },
      { resolveField: field => (field === 'x' ? { parse: parseSlashDate } : undefined) },
      [{ x: '2024/03/04', y: 1 }],
    );
    expect(modelOnlyParse.fieldTypeMap.get('x')).toBe(FieldMeasurementType.Temporal);
    expect(modelOnlyParse.normalized[0].x).toBe(Date.parse('2024-03-04'));

    expect(() =>
      prepareRows(pointSpec(), { d: [{ x: 1, y: 2 }] }, { resolveField: () => ({ parse: raw => Number(raw) }) }, [
        { x: 1, y: 2 },
      ]),
    ).toThrow(/needs a type/i);

    expect(() =>
      prepareRows(
        pointSpec([{ name: 'x', type: 'continuous' }]),
        { d: [{ x: 1, y: 2 }] },
        { resolveField: () => ({ type: 'continuous' }) },
        [{ x: 1, y: 2 }],
      ),
    ).toThrow(/unknown field/i);

    const withoutResolver = prepareRows(pointSpec(), { d: [{ x: 5, y: 1 }] }, {}, [{ x: 5, y: 1 }]);
    const withUndefined = prepareRows(pointSpec(), { d: [{ x: 5, y: 1 }] }, { resolveField: () => undefined }, [
      { x: 5, y: 1 },
    ]);
    expect(withUndefined.normalized).toEqual(withoutResolver.normalized);
    expect(withUndefined.fieldTypeMap).toEqual(withoutResolver.fieldTypeMap);

    let seenPath = '';
    prepareRows(
      pointSpec([{ name: 'x', type: 'temporal' }, { name: 'y' }]),
      { d: [{ when: '2024/01/01', y: 1 }] },
      {
        datasetFieldMaps: { d: { x: 'when' } },
        resolveField: (field, context) => {
          if (field === 'x') {
            seenPath = context.physicalPath;
            return { type: 'temporal', parse: parseSlashDate };
          }
          return undefined;
        },
      },
      [{ when: '2024/01/01', y: 1 }],
    );
    expect(seenPath).toBe('when');

    const failParse: FieldResolver = field =>
      field === 'a' ? { type: FieldMeasurementType.Continuous, parse: () => undefined } : undefined;
    expect(
      prepareRows(continuousModelSpec(), { d: [{ a: 5, b: 1 }] }, { resolveField: failParse }, [{ a: 5, b: 1 }])
        .normalized[0].a,
    ).toBeUndefined();
    expect(() =>
      compile(continuousModelSpec(), { d: [{ a: 5, b: 1 }] }, { resolveField: failParse, invalid: 'error' }),
    ).toThrow();
  });

  it('resolveField 在渲染、定位器与比例尺兼容性校验间保持一致', () => {
    const spec = pointSpec([{ name: 'x', type: 'temporal' }, { name: 'y' }]);
    const resolveField: FieldResolver = field =>
      field === 'x' ? { type: 'temporal', parse: parseSlashDate } : undefined;
    const datasets = {
      d: [
        { x: '2024/01/01', y: 10 },
        { x: '2024/02/01', y: 14 },
      ],
    };

    expect(compile(spec, datasets, { resolveField }).primitives.length).toBeGreaterThan(0);
    expect(() => createPlotLocator(spec, datasets, { environment: {}, resolveField })).not.toThrow();

    const explicitSpec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: {
        reference: 'd',
        model: [
          { name: 'x', type: 'continuous' },
          { name: 'y', type: 'continuous' },
        ],
      },
      scales: [
        { type: 'linear', name: 'xs' },
        { type: 'linear', name: 'ys' },
      ],
      coordinate: { type: 'cartesian2D', x: 'xs', y: 'ys' },
      marks: [{ type: 'point', encodings: { position: { x: { field: 'x' }, y: { field: 'y' } } } }],
    });
    expect(() =>
      compile(
        explicitSpec,
        { d: [{ x: 1, y: 2 }] },
        { resolveField: field => (field === 'x' ? { type: 'categorical' } : undefined) },
      ),
    ).toThrow(/incompatible/i);
  });

  it('definitions.formats 接线内置/自定义格式、隐含类型、类型冲突、未注册失败及 resolveField > format 优先级', () => {
    const currencyFormat: FieldFormatDefinition = defineFieldFormat({
      name: 'currency',
      type: 'continuous',
      parse: raw => {
        if (typeof raw !== 'string') return undefined;
        const parsed = Number(raw.trim().replace(/\./g, '').replace(',', '.'));
        return Number.isFinite(parsed) ? parsed : NaN;
      },
    });

    // 内置 format 省略 type 时按 format 蕴含类型解析，且配合 datasetFieldMaps 生效
    expect(
      parseFirst(
        specWithField({ name: 'v', format: BuiltinDataFieldFormat.Percent }),
        { d: [{ v: '50%', y: 1 }] },
        'v',
      ),
    ).toBe(0.5);
    expect(
      parseFirst(
        specWithField({ name: 'v', type: 'continuous', format: BuiltinDataFieldFormat.Percent }),
        { d: [{ ratio: '50%', y: 1 }] },
        'v',
        { datasetFieldMaps: { d: { v: 'ratio' } } },
      ),
    ).toBe(0.5);

    // 类型冲突与未注册格式均 fail-loud
    expect(() =>
      parseFirst(
        specWithField({ name: 'v', type: 'continuous', format: BuiltinDataFieldFormat.EpochSeconds }),
        { d: [{ v: 1700000000, y: 1 }] },
        'v',
      ),
    ).toThrow();
    expect(() =>
      parseFirst(specWithField({ name: 'v', type: 'continuous', format: 'comma' }), { d: [{ v: '1,500', y: 1 }] }, 'v'),
    ).toThrow(/not registered/);

    // 自定义格式与内置格式共存、隐含类型及类型不匹配报错
    expect(
      parseFirst(specWithField({ name: 'v', format: 'currency' }), { d: [{ v: '2.000,00', y: 1 }] }, 'v', {
        definitions: { formats: [currencyFormat] },
      }),
    ).toBe(2000);
    expect(() =>
      parseFirst(
        specWithField({ name: 'v', type: 'temporal', format: 'currency' }),
        { d: [{ v: '1.234,56', y: 1 }] },
        'v',
        { definitions: { formats: [currencyFormat] } },
      ),
    ).toThrow(/incompatible/);

    const mixedSpec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: {
        reference: 'd',
        model: [
          { name: 'v', type: 'continuous', format: BuiltinDataFieldFormat.Percent },
          { name: 'y', type: 'continuous', format: 'currency' },
        ],
      },
      scales: [
        { type: 'linear', name: 'x' },
        { type: 'linear', name: 'y' },
      ],
      coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
      marks: [{ type: 'point', encodings: { position: { x: { field: 'v' }, y: { field: 'y' } } } }],
    });
    const mixedRows = [{ v: '50%', y: '1.000,50' }];
    const mixedPrepared = prepareRows(
      mixedSpec,
      { d: mixedRows },
      { definitions: { formats: [currencyFormat] } },
      tagSourceIndex(mixedRows),
    );
    expect(mixedPrepared.normalized[0].v).toBe(0.5);
    expect(mixedPrepared.normalized[0].y).toBe(1000.5);

    // 优先级：resolveField.parse 覆盖 format
    expect(
      parseFirst(
        specWithField({ name: 'v', type: 'continuous', format: BuiltinDataFieldFormat.Percent }),
        { d: [{ v: '50%', y: 1 }] },
        'v',
        { resolveField: () => ({ parse: () => 999 }) },
      ),
    ).toBe(999);
  });
});

describe('Plot 数据接入 — 类别顺序与 definitions.fieldOrders 接线', () => {
  const bandSpec = (model: Array<Record<string, unknown>>, scales: Array<unknown> = []): IRPlot =>
    PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd', model },
      scales,
      coordinate: { type: 'cartesian2D', y: 'yv' },
      marks: [{ type: 'point', encodings: { position: { x: { field: 'cat' }, y: { field: 'val' } } } }],
    });

  it('显式数组序、默认 appearance 序、内置 naturalAscending 在位置、颜色与图例间保持一致', () => {
    const explicitSpec = bandSpec(
      [
        { name: 'cat', type: 'categorical', order: ['S', 'M', 'L'] },
        { name: 'val', type: 'continuous' },
      ],
      [{ type: 'linear', name: 'yv' }],
    );
    const rows = [
      { cat: 'L', val: 1 },
      { cat: 'S', val: 2 },
      { cat: 'M', val: 3 },
    ];
    expect(bandCategorySequence(firstLayer(explicitSpec, { d: rows }), rows)).toEqual(['S', 'M', 'L']);

    const noOrder = bandSpec(
      [
        { name: 'cat', type: 'categorical' },
        { name: 'val', type: 'continuous' },
      ],
      [{ type: 'linear', name: 'yv' }],
    );
    const appearanceOrder = bandSpec(
      [
        { name: 'cat', type: 'categorical', order: 'appearance' },
        { name: 'val', type: 'continuous' },
      ],
      [{ type: 'linear', name: 'yv' }],
    );
    const xsOf = (layer: IRScope) => layer.children.map(c => ((c as IRNode).position as [number, number])[0]);
    expect(xsOf(firstLayer(noOrder, { d: rows }))).toEqual(xsOf(firstLayer(appearanceOrder, { d: rows })));

    // 同一有序字段同时驱动位置与颜色比例尺
    const colorSpec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: {
        reference: 'd',
        model: [
          { name: 'cat', type: 'categorical', order: ['S', 'M', 'L'] },
          { name: 'val', type: 'continuous' },
        ],
      },
      scales: [{ type: 'linear', name: 'yv' }],
      coordinate: { type: 'cartesian2D', y: 'yv' },
      marks: [{ type: 'point', encodings: { color: 'cat', position: { x: { field: 'cat' }, y: { field: 'val' } } } }],
    });
    const colorLayer = firstLayer(colorSpec, { d: rows });
    const subScopes = colorLayer.children as Array<IRScope>;
    const sortedX = [
      ...new Set(subScopes.flatMap(s => (s.children as Array<IRNode>).map(n => (n.position as [number, number])[0]))),
    ].sort((a, b) => a - b);
    const categoryByX = new Map<number, string>([
      [sortedX[0], 'S'],
      [sortedX[1], 'M'],
      [sortedX[2], 'L'],
    ]);
    const fillByCategory = new Map<string, unknown>();
    for (const scope of subScopes) {
      const cat = categoryByX.get(((scope.children[0] as IRNode).position as [number, number])[0]);
      if (cat !== undefined) fillByCategory.set(cat, scope.defaults?.node?.style?.fill);
    }
    expect(fillByCategory.get('S')).toBe(sharedCategorical[0]);
    expect(fillByCategory.get('M')).toBe(sharedCategorical[1]);
    expect(fillByCategory.get('L')).toBe(sharedCategorical[2]);

    // naturalAscending 同步驱动位置、颜色与图例
    const versionSpec = (order: string | Array<string>) =>
      PlotSchema.parse({
        ...bandSpec(
          [
            { name: 'cat', type: 'categorical', order },
            { name: 'val', type: 'continuous' },
          ],
          [{ type: 'linear', name: 'yv' }],
        ),
        marks: [{ type: 'point', encodings: { color: 'cat', position: { x: { field: 'cat' }, y: { field: 'val' } } } }],
        guides: [{ type: 'legend', channel: 'color' }],
      });
    const versionRows = {
      d: [
        { cat: '10.18', val: 1 },
        { cat: '2.0', val: 2 },
        { cat: '10.2', val: 3 },
      ],
    };
    expect(expandOf(versionSpec('naturalAscending'), versionRows)).toEqual(
      expandOf(versionSpec(['2.0', '10.2', '10.18']), versionRows),
    );
  });

  it.each([
    { label: 'numeric observations', value: 1, field: { name: 'cx', order: 'ascending' } },
    { label: 'temporal observations', value: '2024-01-01', field: { name: 'cx', order: 'appearance' } },
    {
      label: 'format-implied type',
      value: '2024/01/01',
      field: { name: 'cx', format: 'slashDate', order: 'ascending' },
    },
  ])('解析 $label 后拒绝类别排序配置', ({ value, field }) => {
    const spec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd', model: [field, { name: 'val', type: 'continuous' }] },
      scales: [
        { type: 'linear', name: 'xv' },
        { type: 'linear', name: 'yv' },
      ],
      coordinate: { type: 'cartesian2D', x: 'xv', y: 'yv' },
      marks: [{ type: 'point', encodings: { position: { x: { field: 'cx' }, y: { field: 'val' } } } }],
    });

    expect(() => expandOf(spec, { d: [{ cx: value, val: 2 }] })).toThrow(/order.*categorical/);
  });

  it('definitions.fieldOrders 按请求隔离，且在数据不足或显式视觉域下仍无条件校验注册', () => {
    const rows = [
      { cat: '10.18', val: 1 },
      { cat: '10.2', val: 2 },
      { cat: '2.0', val: 3 },
    ];
    const specOf = (order: string) =>
      bandSpec(
        [
          { name: 'cat', type: 'categorical', order },
          { name: 'val', type: 'continuous' },
        ],
        [{ type: 'linear', name: 'yv' }],
      );

    const definition = defineFieldOrder({ name: 'length', compare: (a, b) => String(a).length - String(b).length });
    expect(
      bandCategorySequence(
        firstLayer(specOf('length'), { d: rows }, { definitions: { fieldOrders: [definition] }, ...opts }),
        rows,
      ),
    ).toEqual(['2.0', '10.2', '10.18']);
    expect(() => firstLayer(specOf('length'), { d: rows })).toThrow(/unknown order/);

    expect(() => firstLayer(specOf('missing'), { d: [] })).toThrow(/unknown order/);
    expect(() => firstLayer(specOf('missing'), { d: [rows[0]] })).toThrow(/unknown order/);

    const explicitDomainSpec = specOf('missing');
    explicitDomainSpec.coordinate = { type: 'cartesian2D', x: 'cx', y: 'yv' };
    explicitDomainSpec.scales.push({ type: 'band', name: 'cx', domain: ['10.18', '10.2', '2.0'] });
    expect(() => firstLayer(explicitDomainSpec, { d: rows })).toThrow(/unknown order/);
    expect(
      bandCategorySequence(
        firstLayer(
          explicitDomainSpec,
          { d: rows },
          { definitions: { fieldOrders: [defineFieldOrder({ name: 'missing', compare: () => 0 })] }, ...opts },
        ),
        rows,
      ),
    ).toEqual(['10.18', '10.2', '2.0']);
  });
});

// TODO(@retikz/data): 以下边缘用例暂未在 packages/viz/data/tests/model/runtime.test.ts 中覆盖，待迁至 data 包后移除
describe('待迁至 @retikz/data 的底层数据模型边缘守卫', () => {
  it('空格分隔带时区 ISO 时间戳识别与歧义日期拒绝', () => {
    const inferOne = (values: Array<unknown>) =>
      inferFieldType(
        values.map(v => ({ v })),
        'v',
      );

    expect(inferOne(['2024-01-01 12:00:00Z', '2024-06-30 08:30:00Z'])).toBe(FieldMeasurementType.Temporal);
    expect(inferOne(['2024-01-01 12:00:00+08:00'])).toBe(FieldMeasurementType.Temporal);
    expect(coerceTimestamp('2024-01-01 12:00:00Z')).toBe(Date.UTC(2024, 0, 1, 12, 0, 0));
    expect(coerceTimestamp('2024-01-01 12:00:00.123Z')).toBe(Date.UTC(2024, 0, 1, 12, 0, 0, 123));

    expect(coerceTimestamp('2024-01-01 12:00:00')).toBeUndefined();
    expect(inferOne(['2024-01-01 12:00:00'])).toBe(FieldMeasurementType.Categorical);
    expect(inferOne(['2024/01/01'])).toBe(FieldMeasurementType.Categorical);
    expect(inferOne(['20240101'])).toBe(FieldMeasurementType.Categorical);
  });

  it('inferFieldType 裸数字串防护、非标量跳过与 1000 行采样上限', () => {
    expect(inferFieldType([{ f: '5' }, { f: '6' }], 'f')).toBe(FieldMeasurementType.Categorical);
    expect(inferFieldType([{ f: '2024-01-01T08:30:00' }], 'f')).toBe(FieldMeasurementType.Categorical);
    expect(inferFieldType([{ f: { a: 1 } }, { f: 2 }, { f: 3 }], 'f')).toBe(FieldMeasurementType.Continuous);

    const rows = Array.from({ length: 2000 }, (_, i) => ({ f: i < 1500 ? i : 'late-string' }));
    expect(inferFieldType(rows, 'f')).toBe(FieldMeasurementType.Continuous);
  });

  it('resolveFieldTypes 声明覆盖、无模型跳过检查、空数据 name-only 回退及 resolveDataRows 保留 SOURCE_INDEX', () => {
    expect(
      resolveFieldTypes([{ name: 'revenue', type: 'categorical' }], [{ revenue: 5 }], new Set(['revenue'])).get(
        'revenue',
      ),
    ).toBe(FieldMeasurementType.Categorical);
    expect(() => resolveFieldTypes(undefined, [{ a: 1 }], new Set(['anything']))).not.toThrow();
    expect(resolveFieldTypes([{ name: 'x' }], [], new Set(['x'])).get('x')).toBe(FieldMeasurementType.Categorical);
    expect(() =>
      resolveFieldTypes([{ name: 'month', type: 'temporal' }, { name: 'month' }], [], new Set(['month'])),
    ).toThrow(/duplicate field/i);

    const tagged = tagSourceIndex([{ revenue: '5' }, { revenue: '7' }]);
    const out = resolveDataRows(tagged, new Map([['revenue', FieldMeasurementType.Continuous]]));
    expect(readSourceIndex(out[1])).toBe(1);
    expect(out[1].revenue).toBe(7);
  });
});
