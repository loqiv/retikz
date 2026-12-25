import type { IRNode, IRScope } from '@retikz/core';
import { defineDataTransform, defineDataTransformImplementation, FieldMeasurementType } from '@retikz/data';
import { NonBlankStringSchema } from '@retikz/foundation';
import { describe, expect, it } from 'vitest';
import { number, strictObject, string, union } from 'zod';

import type { PlotsLoweringOptions } from '../../src/pipeline/expand';
import { lowerPlotWithDataArtifact } from '../../src/pipeline/expand/lower';
import { resolveChannelRegistry, resolvePlotScaleRegistry, SIZE_MAX_RADIUS } from '../../src/providers';
import { resolveAttributeMapping } from '../../src/resolve/scale';
import type { IRPlot, IRPlotChannel } from '../../src/schemas';
import { PlotSchema } from '../../src/schemas';
import { measureLabel } from '../helpers/text-measurement';

const cartOpts: PlotsLoweringOptions = { layout: { width: 480, height: 300 } };

const SizeChannelTestTransform = {
  DeriveValue: 'size-channel-test-derive-value',
} as const;

const deriveSizeValueTransform = defineDataTransform({
  kind: SizeChannelTestTransform.DeriveValue,
  paramsSchema: strictObject({
    as: NonBlankStringSchema.describe('Output field receiving the derived value'),
    value: union([string(), number()]).describe('Scalar value written to every output row'),
  }).describe('Test-only transform that writes a derived size field'),
  outputModel: operation => ({ kind: 'preserve', outputs: [{ field: operation.params.as }] }),
});

const deriveSizeValueTransformImplementation = defineDataTransformImplementation({
  definition: deriveSizeValueTransform,
  apply: (rows, operation) => rows.map(row => ({ ...row, [operation.params.as]: operation.params.value })),
});

const expandOf = (
  spec: IRPlot,
  datasets: Record<string, Array<Record<string, unknown>>>,
  options: PlotsLoweringOptions,
): IRScope => lowerPlotWithDataArtifact(spec, datasets, { ...options, textMeasurer: measureLabel }).child as IRScope;

const firstLayer = (
  spec: IRPlot,
  datasets: Record<string, Array<Record<string, unknown>>>,
  options: PlotsLoweringOptions,
): IRScope => expandOf(spec, datasets, options).children[0] as IRScope;

const collectNodes = (layer: IRScope): Array<IRNode> => {
  const out: Array<IRNode> = [];

  const walk = (children: ReadonlyArray<unknown>): void => {
    for (const child of children) {
      const node = child as { type?: string; children?: ReadonlyArray<unknown> };
      if (node.type === 'node') out.push(child as IRNode);
      else if (node.type === 'scope' && node.children) walk(node.children);
    }
  };

  walk(layer.children);

  return out;
};

const sizeOf = (node: IRNode): number | undefined =>
  typeof node.layout?.minimumSize === 'number' ? node.layout.minimumSize : undefined;

const radiusOf = (node: IRNode): number | undefined => {
  const ms = sizeOf(node);
  return ms === undefined ? undefined : ms / Math.SQRT2;
};

const pointSpec = (
  size: IRPlotChannel | number | undefined,
  extraScales: Array<Record<string, unknown>> = [],
  model?: Array<{ name: string; type?: FieldMeasurementType; format?: string }>,
): IRPlot =>
  PlotSchema.parse({
    namespace: 'plot',
    type: 'plot',
    data: { reference: 'd', ...(model === undefined ? {} : { model }) },
    scales: [{ type: 'linear', name: 'x' }, { type: 'linear', name: 'y' }, ...extraScales],
    coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
    marks: [
      {
        type: 'point',
        encodings: {
          position: { x: { field: 'x' }, y: { field: 'y' } },
          ...(typeof size === 'number' ? {} : { size }),
        },
        properties: typeof size === 'number' ? { size } : {},
      },
    ],
  });

const derivedSizePointSpec = (value: string | number): IRPlot =>
  PlotSchema.parse({
    namespace: 'plot',
    type: 'plot',
    data: { reference: 'd' },
    scales: [
      { type: 'linear', name: 'x' },
      { type: 'linear', name: 'y' },
    ],
    coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
    marks: [
      {
        type: 'point',
        transforms: [
          { operation: { kind: SizeChannelTestTransform.DeriveValue, params: { as: 'derivedSize', value } } },
        ],
        encodings: { size: 'derivedSize', position: { x: { field: 'x' }, y: { field: 'y' } } },
      },
    ],
  });

const sizeChannel = resolveChannelRegistry().get('size')!;

const sizeResolutionOf = (
  size: IRPlotChannel,
  rows: Array<Record<string, unknown>>,
  extraScales: Array<Record<string, unknown>> = [],
  options: {
    fieldType?: FieldMeasurementType;
    model?: Array<{ name: string; type?: FieldMeasurementType }>;
  } = {},
) => {
  const plot = pointSpec(size, extraScales, options.model);
  const resolution = sizeChannel.resolve(
    {
      plot,
      rows,
      model: [
        {
          name: typeof size === 'string' ? size : size.field,
          ...(options.fieldType === undefined ? {} : { type: options.fieldType }),
        },
      ],
      resolveScaleMapping: (operation, context = {}) =>
        resolveAttributeMapping(operation, context, { registry: resolvePlotScaleRegistry() }),
      resolveChannelScale: () => ({
        map: () => undefined,
        legendForm: 'swatch',
        domain: [],
        range: [],
        scaleType: 'test',
      }),
      resolveCategoryDomain: values =>
        values.filter((value): value is string | number => typeof value === 'string' || typeof value === 'number'),
      resolveColorScheme: () => () => '#000000',
    },
    size,
    'node',
    plot.marks[0],
  );

  expect(resolution).toBeDefined();

  if (resolution === undefined) throw new Error('expected field-bound size resolution');

  return resolution;
};

describe('size channel 映射节点半径', () => {
  it('大小字段按 sqrt 映射半径', () => {
    const data = [
      { x: 0, y: 0, p: 0 },
      { x: 1, y: 1, p: 4 },
      { x: 2, y: 2, p: 16 },
    ];
    const nodes = collectNodes(firstLayer(pointSpec('p'), { d: data }, cartOpts));
    const radii = nodes.map(radiusOf);

    expect(radii[0]).toBeCloseTo(2, 6);
    expect(radii[2]).toBeCloseTo(SIZE_MAX_RADIUS, 6);
    expect(radii[1]).toBeCloseTo(2 + 0.5 * (SIZE_MAX_RADIUS - 2), 6);
  });

  it('尺寸值为最终绕过比例的半径', () => {
    const data = [
      { x: 0, y: 0 },
      { x: 1, y: 1 },
    ];
    const nodes = collectNodes(firstLayer(pointSpec(8), { d: data }, cartOpts));

    expect(nodes.every(n => radiusOf(n) !== undefined && Math.abs(radiusOf(n)! - 8) < 1e-6)).toBe(true);
  });
});

describe('size channel 边界输入与描述符对齐', () => {
  it('字段大小对缺失、非有限及负值发出告警并回退默认半径，保留有效字形', () => {
    const data = [
      { x: 0, y: 0, p: undefined },
      { x: 1, y: 1, p: null },
      { x: 2, y: 2, p: Number.NaN },
      { x: 3, y: 3, p: Number.POSITIVE_INFINITY },
      { x: 4, y: 4, p: -3 },
      { x: 5, y: 5, p: 9 },
    ];
    const warnings: Array<{ code: string; channel: string; count: number }> = [];
    const nodes = collectNodes(
      firstLayer(
        pointSpec('p'),
        { d: data },
        {
          ...cartOpts,
          provenance: true,
          datumProvenance: true,
          onWarning: warning => warnings.push({ code: warning.code, channel: warning.channel, count: warning.count }),
        },
      ),
    );

    expect(nodes).toHaveLength(6);
    expect(nodes[5]?.meta).toMatchObject({ transformedIndex: 5 });
    expect(radiusOf(nodes[5])).toBeCloseTo(SIZE_MAX_RADIUS, 6);
    expect(nodes.slice(0, 5).every(node => radiusOf(node) === undefined)).toBe(true);
    expect(warnings).toEqual(
      expect.arrayContaining([
        { code: 'missing-channel-value', channel: 'size', count: 2 },
        { code: 'invalid-channel-value', channel: 'size', count: 3 },
      ]),
    );
  });

  it('字段大小不过滤通用点文本模式', () => {
    const spec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      scales: [
        { type: 'linear', name: 'x' },
        { type: 'linear', name: 'y' },
      ],
      coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
      marks: [
        { type: 'point', encodings: { size: 'p', text: 'name', position: { x: { field: 'x' }, y: { field: 'y' } } } },
      ],
    });
    const data = [
      { x: 0, y: 0, p: undefined, name: 'missing' },
      { x: 1, y: 1, p: null, name: 'null' },
      { x: 2, y: 2, p: Number.NaN, name: 'nan' },
      { x: 3, y: 3, p: Number.POSITIVE_INFINITY, name: 'infinity' },
    ];
    const nodes = collectNodes(firstLayer(spec, { d: data }, { ...cartOpts, provenance: true, datumProvenance: true }));

    expect(nodes.map(node => node.text)).toEqual(['missing', 'null', 'nan', 'infinity']);
    expect(nodes.map(node => node.meta?.transformedIndex)).toEqual([0, 1, 2, 3]);
  });

  it('空数据在解析器和描述符中保留显式 sqrt 定义', () => {
    const resolution = sizeResolutionOf(
      { field: 'p', scale: 'sizeScale' },
      [],
      [{ type: 'sqrt', name: 'sizeScale', domain: [0, 16], range: [3, 11] }],
    );

    expect(resolution.resolver({ p: 4 })).toBeCloseTo(7, 6);
    expect(resolution.descriptor).toMatchObject({
      channel: 'size',
      scaleName: 'sizeScale',
      scaleType: 'sqrt',
      domain: [0, 16],
      range: [3, 11],
      field: 'p',
    });
  });

  it.each([
    ['empty', []],
    ['all-missing', [{ p: undefined }, { p: null }, { p: Number.NaN }]],
  ])('未指定类型的 %s 行保留尺寸描述符', (_label, rows) => {
    const resolution = sizeResolutionOf('p', rows);

    expect(resolution.descriptor).toMatchObject({
      channel: 'size',
      field: 'p',
      scaleName: '__size_p',
      scaleType: 'sqrt',
    });
    expect(resolution.descriptor?.fieldType).toBeUndefined();

    const data = rows.map(row => ({ x: 0, y: 0, ...row }));

    expect(collectNodes(expandOf(pointSpec('p'), { d: data }, cartOpts))).toHaveLength(rows.length);
  });

  it('所有零数据在解析器和描述符中使用显式 sqrt 范围', () => {
    const rows = [{ p: 0 }, { p: 0 }];
    const resolution = sizeResolutionOf({ field: 'p', scale: 'sizeScale' }, rows, [
      { type: 'sqrt', name: 'sizeScale', domain: [0, 16], range: [3, 11] },
    ]);

    expect(rows.map(row => resolution.resolver(row))).toEqual([3, 3]);
    expect(resolution.descriptor).toMatchObject({
      scaleName: 'sizeScale',
      domain: [0, 16],
      range: [3, 11],
    });
  });

  it('全零数据推导的比例尺报告实际生效的常量值域', () => {
    const rows = [{ p: 0 }, { p: 0 }];
    const resolution = sizeResolutionOf('p', rows);

    expect(rows.map(row => resolution.resolver(row))).toEqual([2, 2]);
    expect(resolution.descriptor).toMatchObject({
      domain: [0, 0],
      range: [2, 2],
    });
  });

  it('nice sqrt 比例尺公开与解析器一致的取整域', () => {
    const resolution = sizeResolutionOf(
      { field: 'p', scale: 'sizeScale' },
      [{ p: 2.5 }],
      [{ type: 'sqrt', name: 'sizeScale', domain: [0, 9.1], range: [3, 11], nice: true }],
    );

    expect(resolution.resolver({ p: 2.5 })).toBeCloseTo(7, 6);
    expect(resolution.descriptor).toMatchObject({ domain: [0, 10], range: [3, 11] });
  });

  it('单个正默认比例保持解析器和描述符身份对齐', () => {
    const rows = [{ p: 7 }];
    const resolution = sizeResolutionOf('p', rows);

    expect(resolution.resolver(rows[0])).toBeCloseTo(SIZE_MAX_RADIUS, 6);
    expect(resolution.descriptor).toMatchObject({
      scaleName: '__size_p',
      domain: [0, 7],
      range: [2, SIZE_MAX_RADIUS],
    });
  });

  it.each([
    ['empty', []],
    ['all-zero', [{ p: 0 }, { p: 0 }]],
  ])('对于 %s 行，显式线性尺寸映射保留输出范围', (_label, rows) => {
    const descriptor = sizeResolutionOf({ field: 'p', scale: 'mySize' }, rows, [
      { type: 'linear', name: 'mySize', range: [2, 20] },
    ]).descriptor;
    expect(descriptor && !('colorScale' in descriptor) ? descriptor.range : undefined).toEqual([2, 20]);
  });
});

describe('size channel 字段类型解析与错误输入', () => {
  it.each([
    ['categorical', 'large'],
    ['temporal', '2026-08-02'],
  ])('观测推导的 %s 尺寸字段明确报错', (_label, value) => {
    expect(() =>
      expandOf(
        derivedSizePointSpec(value),
        { d: [{ x: 0, y: 0 }] },
        {
          definitions: { dataTransforms: [deriveSizeValueTransform] },
          implementations: { dataTransforms: [deriveSizeValueTransformImplementation] },
          ...cartOpts,
        },
      ),
    ).toThrow(/size requires a continuous field/);
  });

  it('观察到的派生连续大小描述符报告其类型', () => {
    const plot = pointSpec('derivedSize');
    const resolution = sizeChannel.resolve(
      {
        plot,
        rows: [{ derivedSize: 4 }],
        model: [],
        resolveScaleMapping: (operation, context = {}) =>
          resolveAttributeMapping(operation, context, { registry: resolvePlotScaleRegistry() }),
        resolveChannelScale: () => ({
          map: () => undefined,
          legendForm: 'swatch',
          domain: [],
          range: [],
          scaleType: 'test',
        }),
        resolveCategoryDomain: values =>
          values.filter((value): value is string | number => typeof value === 'string' || typeof value === 'number'),
        resolveColorScheme: () => () => '#000000',
      },
      'derivedSize',
      'node',
      plot.marks[0],
    );

    expect(resolution?.descriptor?.fieldType).toBe(FieldMeasurementType.Continuous);
  });

  it('解析字段类型覆盖大小验证的模型', () => {
    const rows = [{ x: 0, y: 0, p: 4 }];
    const model = [
      { name: 'x', type: FieldMeasurementType.Continuous },
      { name: 'y', type: FieldMeasurementType.Continuous },
    ];
    const resolver =
      (type: FieldMeasurementType): PlotsLoweringOptions['resolveField'] =>
      field =>
        field === 'p' ? { type } : undefined;

    expect(() =>
      expandOf(
        pointSpec('p', [], [...model, { name: 'p', type: FieldMeasurementType.Categorical }]),
        { d: rows },
        { ...cartOpts, resolveField: resolver(FieldMeasurementType.Continuous) },
      ),
    ).not.toThrow();
    expect(() =>
      expandOf(
        pointSpec('p', [], [...model, { name: 'p', type: FieldMeasurementType.Continuous }]),
        { d: rows },
        { ...cartOpts, resolveField: resolver(FieldMeasurementType.Categorical) },
      ),
    ).toThrow(/size requires a continuous field/);
  });

  it('解析字段类型覆盖格式并每个字段运行一次', () => {
    const spec = pointSpec(
      'p',
      [],
      [
        { name: 'x', type: FieldMeasurementType.Continuous },
        { name: 'y', type: FieldMeasurementType.Continuous },
        { name: 'p', format: 'iso' },
      ],
    );
    let sizeFieldCalls = 0;

    const resolveField: PlotsLoweringOptions['resolveField'] = field => {
      if (field !== 'p') return undefined;
      sizeFieldCalls += 1;
      return { type: FieldMeasurementType.Continuous };
    };

    expect(() => expandOf(spec, { d: [{ x: 0, y: 0, p: undefined }] }, { ...cartOpts, resolveField })).not.toThrow();
    expect(sizeFieldCalls).toBe(1);
  });

  it('标记本地同名变换使用输出类型证据', () => {
    const spec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: {
        reference: 'd',
        model: [
          { name: 'x', type: FieldMeasurementType.Continuous },
          { name: 'y', type: FieldMeasurementType.Continuous },
          { name: 'p', type: FieldMeasurementType.Categorical },
        ],
      },
      scales: [
        { type: 'linear', name: 'x' },
        { type: 'linear', name: 'y' },
      ],
      coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
      marks: [
        {
          type: 'point',
          transforms: [{ operation: { kind: 'normalize', params: { field: 'p', as: 'p' } } }],
          encodings: { size: 'p', position: { x: { field: 'x' }, y: { field: 'y' } } },
        },
      ],
    });

    expect(() => expandOf(spec, { d: [{ x: 0, y: 0, p: 'large' }] }, cartOpts)).not.toThrow();
  });

  it.each([
    ['empty', []],
    ['all-missing', [{ x: 0, y: 0, p: undefined }]],
  ])('解析字段类型对于 %s 行仍然具有权威性', (_label, rows) => {
    const spec = pointSpec('p');
    const resolveField: PlotsLoweringOptions['resolveField'] = field =>
      field === 'p' ? { type: FieldMeasurementType.Categorical } : undefined;

    expect(() => expandOf(spec, { d: rows }, { ...cartOpts, resolveField })).toThrow(
      /size requires a continuous field/,
    );
  });

  it('格式隐含类型对于所有缺失的行仍然具有权威性', () => {
    const spec = pointSpec(
      'p',
      [],
      [
        { name: 'x', type: FieldMeasurementType.Continuous },
        { name: 'y', type: FieldMeasurementType.Continuous },
        { name: 'p', format: 'iso' },
      ],
    );

    expect(() => expandOf(spec, { d: [{ x: 0, y: 0, p: undefined }] }, cartOpts)).toThrow(
      /size requires a continuous field/,
    );
  });

  it.each([
    ['categorical', FieldMeasurementType.Categorical],
    ['temporal', FieldMeasurementType.Temporal],
  ])('显式 %s 大小字段对于正空和所有缺失行失败', (_label, fieldType) => {
    const model = [{ name: 'p', type: fieldType }];
    const rowSets = [[{ p: 4 }], [], [{ p: undefined }, { p: null }, { p: Number.NaN }]];

    for (const rows of rowSets) {
      expect(() => sizeResolutionOf('p', rows, [], { fieldType, model })).toThrow(/size requires a continuous field/);
    }
  });

  it.each([
    ['categorical', [{ x: 0, y: 0, p: 'large' }]],
    ['temporal', [{ x: 0, y: 0, p: '2026-08-02' }]],
  ])('观察到的未类型化 %s 大小字段明确报错', (_label, rows) => {
    expect(() => expandOf(pointSpec('p'), { d: rows }, cartOpts)).toThrow(/size requires a continuous field/);
  });

  it.each([
    ['non-empty', [{ p: 1 }]],
    ['empty', []],
    ['all-zero', [{ p: 0 }, { p: 0 }]],
  ])('%s 行使用未知尺寸比例尺时明确报错', (_label, rows) => {
    expect(() => sizeResolutionOf({ field: 'p', scale: 'nope' }, rows)).toThrow(/unknown scale/);
  });
});
