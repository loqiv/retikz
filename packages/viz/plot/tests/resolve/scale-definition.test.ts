import type { IRNode, IRPath, IRScope } from '@retikz/core';
import { BuiltinDataScale, defineScale, FieldMeasurementType, resolveScale } from '@retikz/data';
import { describe, expect, it } from 'vitest';
import { number, strictObject } from 'zod';

import { RetikzPlotError, RetikzPlotErrorCode } from '../../src/error';
import type { PlotLowerOptions } from '../../src/pipeline';
import { lowerPlotCandidate } from '../../src/pipeline/lower';
import { BUILTIN_PLOT_SCALES, resolvePlotScaleRegistry } from '../../src/providers';
import type { ChannelScaleResolveContext } from '../../src/resolve/scale';
import {
  assertBaselineScaleCompatible,
  rebuildPositionScale,
  resolveChannelScale,
  resolvePositionScale,
  resolvePositionScaleContinuity,
  resolvePositionScaleDescriptor,
} from '../../src/resolve/scale';
import type { IRPlot } from '../../src/schemas';
import { PlotSchema } from '../../src/schemas';
import { measureLabel } from '../helpers/text-measurement';

const cartOpts: PlotLowerOptions = { layout: { width: 480, height: 300 } };

const expandOf = (
  spec: IRPlot,
  datasets: Record<string, Array<Record<string, unknown>>>,
  options: PlotLowerOptions = cartOpts,
): IRScope => lowerPlotCandidate(spec, datasets, { ...options, textMeasurer: measureLabel }).child as IRScope;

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

const collectPaths = (layer: IRScope): Array<IRPath> => {
  const out: Array<IRPath> = [];

  const walk = (children: ReadonlyArray<unknown>): void => {
    for (const child of children) {
      const node = child as { type?: string; children?: ReadonlyArray<unknown> };
      if (node.type === 'path') out.push(child as IRPath);
      else if (node.type === 'scope' && node.children) walk(node.children);
    }
  };

  walk(layer.children);

  return out;
};

describe('Plot 直接扩展数学映射定义与位置比例尺描述符', () => {
  const positionScaleDescriptors = {
    'scaled-unit': { continuity: 'continuous' as const, allowsBaseline: false },
  };
  const mathematical = defineScale({
    kind: 'scaled-unit',
    paramsSchema: strictObject({ maximum: number() }),
    isFieldCompatible: () => true,
    resolve: (context, params) =>
      resolveScale({ kind: 'linear', domain: [0, params.maximum], range: context.range }, context),
  });

  it('同一数学定义独立用于 Data 与 Plot，实例参数进入同一解析回调', () => {
    const registry = resolvePlotScaleRegistry([defineScale({ ...mathematical })]);
    const position = resolvePositionScale({ type: 'scaled-unit', name: 'x', params: { maximum: 10 } }, [], [0, 100], {
      registry,
      positionScaleDescriptors,
    });
    expect(position.map(5)).toBe(50);
    expect(position.ticks(2).values).toEqual([0, 5, 10]);
    const resized = rebuildPositionScale(position, [0, 200]);
    expect(position.map(5)).toBe(50);
    expect(resized.map(5)).toBe(100);
    expect(mathematical.resolve({ values: [], range: [0, 1] }, { maximum: 10 }).map(5)).toBe(0.5);
  });

  it('能映射零不等于允许零基线，策略由 Plot 明确声明', () => {
    const registry = resolvePlotScaleRegistry([defineScale({ ...mathematical })]);
    expect(() =>
      assertBaselineScaleCompatible('scaled-unit', 'y', true, [{ type: 'interval' }], {
        registry,
        positionScaleDescriptors,
      }),
    ).toThrow(/baseline/);
    expect(() =>
      assertBaselineScaleCompatible('scaled-unit', 'y', true, [{ type: 'point', encodings: {} }], {
        registry,
        positionScaleDescriptors,
      }),
    ).not.toThrow();
    expect(() =>
      assertBaselineScaleCompatible('scaled-unit', 'y', true, [{ type: 'interval' }], {
        registry,
        positionScaleDescriptors: { 'scaled-unit': { continuity: 'continuous' } },
      }),
    ).not.toThrow();
  });

  it('未声明位置比例尺描述符的数值定义不能隐式成为坐标角色', () => {
    const registry = resolvePlotScaleRegistry([mathematical]);
    expect(() =>
      resolvePositionScale({ type: 'scaled-unit', name: 'x', params: { maximum: 10 } }, [], [0, 100], { registry }),
    ).toThrow(/cannot drive a positional/);
  });

  it('自定义位置比例尺描述符跨角色通用，但不得覆盖内置位置比例尺类型，且描述符查找仅匹配自有键', () => {
    const registry = resolvePlotScaleRegistry([mathematical]);
    const positionY = resolvePositionScale({ type: 'scaled-unit', name: 'y', params: { maximum: 10 } }, [], [0, 100], {
      registry,
      positionScaleDescriptors,
    });
    expect(positionY.map(5)).toBe(50);
    expect(() =>
      resolvePositionScale({ type: 'linear', name: 'x' }, [0, 10], [0, 100], {
        registry,
        positionScaleDescriptors: { linear: { continuity: 'continuous', allowsBaseline: false } },
      }),
    ).toThrow(/collides with a built-in scale type/);

    expect(resolvePositionScaleDescriptor('constructor')).toBeUndefined();
    expect(
      resolvePositionScaleDescriptor('constructor', {
        positionScaleDescriptors: { constructor: { continuity: 'continuous' as const, allowsBaseline: true } },
      }),
    ).toEqual({ continuity: 'continuous', allowsBaseline: true });
  });

  it('只绘制位置不要求刻度，实际请求轴刻度时才诊断缺失能力', () => {
    const registry = resolvePlotScaleRegistry([
      defineScale({
        ...mathematical,
        resolve: (context, params) => {
          const mapping = mathematical.resolve(context, params);
          return { ...mapping, ticks: undefined };
        },
      }),
    ]);
    const position = resolvePositionScale({ type: 'scaled-unit', name: 'x', params: { maximum: 10 } }, [], [0, 100], {
      registry,
      positionScaleDescriptors,
    });
    expect(position.map(5)).toBe(50);
    expect(() => position.ticks(5)).toThrow(/does not provide ticks/);
  });

  it('缺值可跳过，实际产生非数值位置时明确报错', () => {
    const registry = resolvePlotScaleRegistry([
      defineScale({
        ...mathematical,
        resolve: (context, params) => ({
          ...mathematical.resolve(context, params),
          map: value => (value === null ? undefined : 'invalid-position'),
        }),
      }),
    ]);
    const position = resolvePositionScale({ type: 'scaled-unit', name: 'x', params: { maximum: 10 } }, [], [0, 100], {
      registry,
      positionScaleDescriptors,
    });
    expect(position.map(null)).toBeNaN();
    expect(() => position.map(5)).toThrow(/must produce finite numbers/);
  });
});

describe('比例尺注册表与通道/位置分派契约', () => {
  const unitScale = defineScale({
    kind: 'unit',
    paramsSchema: strictObject({}),
    isFieldCompatible: fieldType => fieldType !== FieldMeasurementType.Categorical,
    resolve: context => resolveScale({ kind: 'linear', domain: [0, 1] }, context),
  });
  const positionScaleDescriptors = {
    unit: { continuity: 'continuous' as const, allowsBaseline: true },
  };
  const monoScale = defineScale({
    kind: 'mono',
    paramsSchema: strictObject({}),
    isFieldCompatible: fieldType => fieldType === undefined || fieldType === FieldMeasurementType.Categorical,
    resolve: context => resolveScale({ kind: 'ordinal', range: ['#111111', '#eeeeee'] }, context),
  });
  const channelCtx = (over: Partial<ChannelScaleResolveContext> = {}): ChannelScaleResolveContext => ({
    toNumber: value => (typeof value === 'number' && Number.isFinite(value) ? value : undefined),
    coerceTimestamp: () => undefined,
    resolveColorScheme: () => () => '#000000',
    ...over,
  });

  it('内置比例尺覆盖公共内置类型，注册表合并内置与自定义并拒绝重复注册', () => {
    expect(BUILTIN_PLOT_SCALES.map(def => def.kind).sort()).toEqual(Object.values(BuiltinDataScale).sort());

    const registry = resolvePlotScaleRegistry([unitScale, monoScale]);
    expect(registry.get('unit')).toBe(unitScale);
    expect(registry.get('mono')).toBe(monoScale);
    expect(registry.get('linear')).toBeDefined();

    expect(() => resolvePlotScaleRegistry([{ ...unitScale, kind: 'linear' }])).toThrow(/invalid scale registry/);
    expect(() => resolvePlotScaleRegistry([unitScale, unitScale])).toThrow(/invalid scale registry/);
  });

  it('未知类型、通道/位置误用与不兼容字段均 fail-loud', () => {
    const registry = resolvePlotScaleRegistry([monoScale]);

    expect(() =>
      resolvePositionScale({ type: 'nope', name: 'x' }, [], [0, 1], { registry, positionScaleDescriptors }),
    ).toThrow(/scale type "nope" is not registered/);
    expect(() =>
      resolvePositionScale({ type: 'ordinal', name: 'c' }, [], [0, 1], { registry, positionScaleDescriptors }),
    ).toThrow(/cannot drive a positional/);
    expect(() =>
      resolveChannelScale({ type: 'linear', name: 'x' }, [], channelCtx(), { registry, positionScaleDescriptors }),
    ).toThrow(/is not a color scale/);
    expect(() =>
      resolveChannelScale(
        { type: 'mono', name: 'c' },
        [1, 2],
        channelCtx({ fieldType: FieldMeasurementType.Continuous }),
        { registry },
      ),
    ).toThrow(/incompatible/i);
  });

  it('颜色通道独立能力准入：9 种内置位置比例尺（空/兼容非空）、空 range 与非颜色输出均报 is not a color scale，双能力自定义比例尺按能力同时生效', () => {
    const emptyRangeScale = defineScale({
      kind: 'empty-range',
      paramsSchema: strictObject({}),
      isFieldCompatible: () => true,
      resolve: () => ({ domain: ['a'], range: [], map: () => '#111111' }),
    });
    const badRuntimeColorScale = defineScale({
      kind: 'bad-runtime-color',
      paramsSchema: strictObject({}),
      isFieldCompatible: () => true,
      resolve: () => ({
        domain: ['a'],
        range: ['#111111'],
        map: value => (value === 'bad' ? '   ' : '#111111'),
      }),
    });
    const dualCapabilityScale = defineScale({
      kind: 'dual-cap',
      paramsSchema: strictObject({}),
      isFieldCompatible: () => true,
      resolve: context =>
        context.defaultRange !== undefined && context.defaultRange.every(v => typeof v === 'number')
          ? resolveScale({ kind: 'linear', domain: [0, 1], range: context.defaultRange }, context)
          : resolveScale({ kind: 'ordinal', domain: ['a', 'b'], range: ['#111111', '#eeeeee'] }, context),
    });
    const registry = resolvePlotScaleRegistry([emptyRangeScale, badRuntimeColorScale, dualCapabilityScale]);
    const dualDescriptors = {
      'dual-cap': { continuity: 'continuous' as const, allowsBaseline: true },
    };

    const builtinPositionCases: ReadonlyArray<
      readonly [BuiltinDataScale, Array<unknown>, FieldMeasurementType | undefined]
    > = [
      [BuiltinDataScale.Linear, [1, 2], FieldMeasurementType.Continuous],
      [BuiltinDataScale.Log, [1, 10], FieldMeasurementType.Continuous],
      [BuiltinDataScale.Pow, [1, 4], FieldMeasurementType.Continuous],
      [BuiltinDataScale.Sqrt, [1, 4], FieldMeasurementType.Continuous],
      [BuiltinDataScale.Symlog, [-2, 2], FieldMeasurementType.Continuous],
      [BuiltinDataScale.Radial, [1, 4], FieldMeasurementType.Continuous],
      [BuiltinDataScale.Time, [0, 86_400_000], FieldMeasurementType.Temporal],
      [BuiltinDataScale.Band, ['A', 'B'], FieldMeasurementType.Categorical],
      [BuiltinDataScale.Point, ['A', 'B'], FieldMeasurementType.Categorical],
    ];

    for (const [scaleType, sampleValues, fieldType] of builtinPositionCases) {
      expect(() => resolveChannelScale({ type: scaleType, name: 'c' }, [], channelCtx(), { registry })).toThrow(
        /is not a color scale/,
      );
      expect(() =>
        resolveChannelScale(
          { type: scaleType, name: 'c' },
          sampleValues,
          channelCtx({
            fieldType,
            coerceTimestamp: value => (typeof value === 'number' ? value : undefined),
          }),
          { registry },
        ),
      ).toThrow(/is not a color scale/);
    }

    // 优先级：字段不兼容先于非颜色报错（例如 linear 绑 categorical 字段）
    expect(() =>
      resolveChannelScale(
        { type: BuiltinDataScale.Linear, name: 'c' },
        ['A', 'B'],
        channelCtx({ fieldType: FieldMeasurementType.Categorical }),
        { registry },
      ),
    ).toThrow(/incompatible/i);

    // 空 range 拒绝
    expect(() =>
      resolveChannelScale({ type: 'empty-range', name: 'empty' }, ['a'], channelCtx(), { registry }),
    ).toThrow(/is not a color scale/);

    // 运行时非法非空颜色映射拒绝
    const runtimeCheck = resolveChannelScale({ type: 'bad-runtime-color', name: 'bad' }, ['a'], channelCtx(), {
      registry,
    });
    expect(runtimeCheck.map('a')).toBe('#111111');
    expect(() => runtimeCheck.map('bad')).toThrow(/is not a color scale/);

    // 双能力自定义比例尺同时支持位置与颜色消费
    const pos = resolvePositionScale({ type: 'dual-cap', name: 'x' }, [0, 1], [0, 100], {
      registry,
      positionScaleDescriptors: dualDescriptors,
    });
    expect(pos.map(0.5)).toBe(50);
    const col = resolveChannelScale({ type: 'dual-cap', name: 'c' }, ['a', 'b'], channelCtx(), {
      registry,
      positionScaleDescriptors: dualDescriptors,
    });
    expect(col.map('a')).toBe('#111111');
    expect(col.map('b')).toBe('#eeeeee');
  });

  it('报告反转带和点范围的正离散步长，同时连续保持为零', () => {
    const registry = resolvePlotScaleRegistry();
    const band = resolvePositionScale({ type: 'band', name: 'band' }, ['A', 'B'], [100, 0], { registry });
    const point = resolvePositionScale({ type: 'point', name: 'point' }, ['A', 'B'], [100, 0], { registry });
    const continuous = resolvePositionScale({ type: 'linear', name: 'linear' }, [0, 1], [100, 0], { registry });

    expect(band.step).toBeGreaterThan(0);
    expect(point.step).toBeGreaterThan(0);
    expect(continuous.step).toBe(0);
  });

  it('自定义通道比例以图例形式解析，自定义颜色方案参与求值', () => {
    const registry = resolvePlotScaleRegistry([monoScale]);
    const resolution = resolveChannelScale(
      { type: 'mono', name: 'c' },
      ['a', 'b', 'a'],
      channelCtx({ fieldType: FieldMeasurementType.Categorical }),
      { registry },
    );
    expect(resolution.legendForm).toBe('swatch');
    expect(resolution.map('a')).toBe('#111111');
    expect(resolution.map('b')).toBe('#eeeeee');
    expect(resolution.domain).toEqual(['a', 'b']);

    const schemeResolution = resolveChannelScale(
      { type: 'sequential', name: 'c', scheme: 'brand' },
      [0, 1],
      channelCtx({
        fieldType: FieldMeasurementType.Continuous,
        resolveColorScheme: name => (name === 'brand' ? () => '#ff00ff' : () => '#000000'),
      }),
      { registry },
    );
    expect(schemeResolution.map(0.5)).toBe('#ff00ff');
  });

  it('自定义位置与颜色比例尺在 Plot 下沉中生效且 params 保持 JSON 往返', () => {
    const posSpec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      scales: [
        { type: 'unit', name: 'x', params: { foo: 7 } },
        { type: 'linear', name: 'y' },
      ],
      coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
      marks: [
        {
          type: 'point',
          properties: { autoPadding: false },
          encodings: { position: { x: { field: 'x' }, y: { field: 'y' } } },
        },
      ],
    });
    expect(PlotSchema.parse(JSON.parse(JSON.stringify(posSpec))).scales[0]).toMatchObject({
      type: 'unit',
      name: 'x',
      params: { foo: 7 },
    });

    const posLayer = expandOf(
      {
        ...posSpec,
        scales: [
          { type: 'unit', name: 'x' },
          { type: 'linear', name: 'y' },
        ],
      },
      {
        d: [
          { x: 0, y: 0 },
          { x: 1, y: 1 },
        ],
      },
      { layout: { width: 200, height: 200 }, definitions: { positionScaleDescriptors, scales: [unitScale] } },
    ).children[0] as IRScope;
    const nodes = collectNodes(posLayer);
    expect(nodes).toHaveLength(2);
    expect((nodes[0].position as [number, number])[0]).toBeCloseTo(0, 6);
    expect((nodes[1].position as [number, number])[0]).toBeCloseTo(200, 6);

    const colorSpec: IRPlot = {
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      scales: [
        { type: 'linear', name: 'x' },
        { type: 'linear', name: 'y' },
        { type: 'mono', name: 'col' },
      ],
      coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
      marks: [
        {
          type: 'point',
          encodings: { color: { field: 'g', scale: 'col' }, position: { x: { field: 'x' }, y: { field: 'y' } } },
        },
      ],
    };
    const colorLayer = expandOf(
      colorSpec,
      {
        d: [
          { x: 0, y: 0, g: 'a' },
          { x: 1, y: 1, g: 'b' },
        ],
      },
      { layout: { width: 200, height: 200 }, definitions: { scales: [monoScale] } },
    ).children[0] as IRScope;
    const json = JSON.stringify(colorLayer);
    expect(json).toContain('#111111');
    expect(json).toContain('#eeeeee');
  });
});

describe('非线性位置比例尺 Plot 域守卫、玫瑰径向与基线保护', () => {
  const lineSpec = (yScale: Record<string, unknown>): IRPlot =>
    PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      scales: [
        { type: 'linear', name: 'x', domainPadding: 0 },
        { ...yScale, name: 'y', domainPadding: yScale.domainPadding ?? 0 },
      ],
      coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
      marks: [{ type: 'path', encodings: { order: 'i', position: { x: { field: 'i' }, y: { field: 'v' } } } }],
    });

  it('log 推断正值域并跳过非正数据点', () => {
    const data = [
      { i: 0, v: 0 },
      { i: 1, v: 10 },
      { i: 2, v: 100 },
    ];
    const path = collectPaths(expandOf(lineSpec({ type: 'log' }), { d: data }).children[0] as IRScope)[0];
    expect(path.children.filter(s => s.kind === 'move' || s.kind === 'line')).toHaveLength(2);
  });

  it.each([
    ['log 含零域', { type: 'log', domain: [0, 100] }, /strictly positive/],
    ['log 含负域', { type: 'log', domain: [-1, 100] }, /strictly positive/],
    ['sqrt 含负域', { type: 'sqrt', domain: [-1, 9] }, /non-negative/],
    ['pow 非整数指数含负域', { type: 'pow', exponent: 0.5, domain: [-1, 9] }, /non-negative domain/],
  ] as const)('拒绝非法显式域：%s', (_label, yScale, pattern) => {
    expect(() =>
      expandOf(lineSpec(yScale), {
        d: [
          { i: 0, v: 1 },
          { i: 1, v: 4 },
        ],
      }),
    ).toThrow(pattern);
  });

  it('radial 驱动极坐标玫瑰外半径单调递增', () => {
    const spec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      scales: [
        { type: 'band', name: 'a' },
        { type: 'radial', name: 'r', domainPadding: 0 },
      ],
      coordinate: { type: 'polar2D', x: 'a', y: 'r', interpolation: 'polar' },
      marks: [{ type: 'interval', encodings: { position: { x: { field: 'cat' }, y: { field: 'val' } } } }],
    });
    const layer = expandOf(spec, {
      d: [
        { cat: 'A', val: 1 },
        { cat: 'B', val: 4 },
        { cat: 'C', val: 9 },
      ],
    }).children[0] as IRScope;
    const nodes = collectNodes(layer);
    const radii = nodes.map(
      node => (node.shape as { params?: { outerRadius?: number } } | undefined)?.params?.outerRadius ?? NaN,
    );

    expect(nodes).toHaveLength(3);
    expect(nodes.every(node => (node.shape as { type?: string } | undefined)?.type === 'sector')).toBe(true);
    expect(radii).toEqual([...radii].sort((a, b) => a - b));
  });

  it('baseline 守卫拦截 interval/area 上的非线性比例尺，放行 radial 与开放折线', () => {
    const MSG = /nonlinear continuous scale \((log|pow|sqrt|symlog)\) cannot be used with interval\/area/;
    const barSpec = (yScale: Record<string, unknown>): IRPlot =>
      PlotSchema.parse({
        namespace: 'plot',
        type: 'plot',
        data: { reference: 'd' },
        scales: [
          { type: 'band', name: 'x' },
          { ...yScale, name: 'y', domainPadding: 0 },
        ],
        coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
        marks: [{ type: 'interval', encodings: { position: { x: { field: 'cat' }, y: { field: 'v' } } } }],
      });
    const areaSpec = (
      yScale: Record<string, unknown>,
      baseline: Record<string, unknown> = { y: { value: 0 } },
      xScale: Record<string, unknown> = { type: 'linear', name: 'x', domainPadding: 0 },
    ): IRPlot =>
      PlotSchema.parse({
        namespace: 'plot',
        type: 'plot',
        data: { reference: 'd' },
        scales: [xScale, { ...yScale, name: 'y' }],
        coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
        marks: [
          {
            type: 'path',
            encodings: { order: 'i', position: { x: { field: 'i' }, y: { field: 'v' } }, baseline },
          },
        ],
      });

    for (const scale of [{ type: 'log' }, { type: 'pow', exponent: 2 }, { type: 'symlog' }]) {
      expect(() =>
        expandOf(barSpec(scale), {
          d: [
            { cat: 'a', v: 1 },
            { cat: 'b', v: 4 },
          ],
        }),
      ).toThrow(MSG);
    }

    expect(() =>
      expandOf(areaSpec({ type: 'sqrt' }), {
        d: [
          { i: 0, v: 1 },
          { i: 1, v: 4 },
        ],
      }),
    ).toThrow(MSG);
    expect(() =>
      expandOf(areaSpec({ type: 'sqrt' }, { y: { field: 'b' } }), {
        d: [
          { i: 0, v: 1, b: 0 },
          { i: 1, v: 4, b: 1 },
        ],
      }),
    ).toThrow(MSG);
    expect(() =>
      expandOf(areaSpec({ type: 'linear' }, { x: { value: 0 } }, { type: 'sqrt', name: 'x', domainPadding: 0 }), {
        d: [
          { i: 1, v: 1 },
          { i: 4, v: 4 },
        ],
      }),
    ).toThrow(MSG);
    // 范围比例下界不参与值轴域，非线性比例尺允许按底边闭合
    expect(() =>
      expandOf(areaSpec({ type: 'log' }, { y: { fraction: 'start' } }), {
        d: [
          { i: 0, v: 1 },
          { i: 1, v: 10 },
        ],
      }),
    ).not.toThrow();

    expect(() =>
      expandOf(barSpec({ type: 'radial' }), {
        d: [
          { cat: 'a', v: 1 },
          { cat: 'b', v: 4 },
        ],
      }),
    ).not.toThrow();
    expect(() =>
      expandOf(lineSpec({ type: 'log' }), {
        d: [
          { i: 0, v: 1 },
          { i: 1, v: 10 },
        ],
      }),
    ).not.toThrow();
  });

  it('区分自定义比例尺缺失 positionScaleDescriptors 与内置颜色比例尺误绑位置轴，并附带细分错误码与 details', () => {
    const customOnlyScale = defineScale({
      kind: 'mono',
      paramsSchema: strictObject({}),
      isFieldCompatible: () => true,
      resolve: () => ({ domain: [0, 1], range: ['#111111', '#999999'], map: () => '#111111' }),
    });
    const registry = resolvePlotScaleRegistry([customOnlyScale]);

    let missingDescriptorError: unknown;
    try {
      resolvePositionScale({ type: 'mono', name: 'x' }, [], [0, 1], { registry });
    } catch (error) {
      missingDescriptorError = error;
    }
    expect(missingDescriptorError).toBeInstanceOf(RetikzPlotError);
    expect((missingDescriptorError as RetikzPlotError).code).toBe(RetikzPlotErrorCode.ScaleInvalid);
    expect((missingDescriptorError as RetikzPlotError).message).toMatch(/positionScaleDescriptors\["mono"\]/);
    expect((missingDescriptorError as RetikzPlotError).details).toMatchObject({
      scaleName: 'x',
      providerKey: 'mono',
      expected: 'options.definitions.positionScaleDescriptors',
    });

    let colorOnPositionError: unknown;
    try {
      resolvePositionScaleContinuity({ type: 'ordinal', name: 'c' }, { registry });
    } catch (error) {
      colorOnPositionError = error;
    }
    expect(colorOnPositionError).toBeInstanceOf(RetikzPlotError);
    expect((colorOnPositionError as RetikzPlotError).code).toBe(RetikzPlotErrorCode.ScaleInvalid);
    expect((colorOnPositionError as RetikzPlotError).message).toMatch(
      /color scales do not declare position continuity/,
    );

    let unknownScaleError: unknown;
    try {
      resolvePositionScale({ type: 'missing-scale', name: 'x' }, [], [0, 1], { registry });
    } catch (error) {
      unknownScaleError = error;
    }
    expect(unknownScaleError).toBeInstanceOf(RetikzPlotError);
    expect((unknownScaleError as RetikzPlotError).code).toBe(RetikzPlotErrorCode.ProviderUnknown);
    expect((unknownScaleError as RetikzPlotError).details.available).toContain('linear');
    expect((unknownScaleError as RetikzPlotError).details.available).toContain('mono');
  });
});
