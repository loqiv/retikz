import { describe, expect, it } from 'vitest';
import type { ZodType } from 'zod';

import {
  CustomDataTransformSchema,
  DataScalarReducerOperationSchema,
  DataTransformSchema,
  ReducerMetricsSchema,
  ReducerOperationSchema,
  SelectorOperationSchema,
} from '../../src';
import { BUILTIN_REDUCER_OPERATION_SCHEMAS } from '../../src/operators/reducer';
import {
  AnnotateSelectorSchema,
  AnnotateTransformSchema,
  BinTransformSchema,
  SelectTransformSchema,
  SmoothTransformSchema,
  SortTransformSchema,
  SummarizeTransformSchema,
} from '../../src/transform';

describe('变换与算子 schema 自定义约束', () => {
  it('CustomDataTransformSchema 拒绝占用内置名称并在精确路径上报告深层非 JSON 值', () => {
    expect(() => DataTransformSchema.parse({ kind: 'bin', params: { custom: true } })).toThrow(/built-in/i);
    expect(DataTransformSchema.parse({ kind: 'host-transform', params: { extra: { enabled: true } } })).toEqual({
      kind: 'host-transform',
      params: { extra: { enabled: true } },
    });

    for (const value of [() => true, Symbol('invalid'), BigInt(1), Number.NaN, Number.POSITIVE_INFINITY, undefined]) {
      const schemas: Array<ZodType> = [CustomDataTransformSchema, ReducerOperationSchema, SelectorOperationSchema];
      for (const schema of schemas) {
        const payload = { nested: [0, { bad: value }] };
        const isTransform = schema === CustomDataTransformSchema;
        const result = schema.safeParse(
          isTransform ? { kind: 'host-operation', params: { payload } } : { kind: 'host-operation', payload },
        );
        expect(result.success).toBe(false);
        if (!result.success && isTransform) expect(result.error.issues.at(0)?.path).toEqual(['params', 'payload']);
      }
    }
  });

  it('DataScalarReducerOperationSchema 接受自定义标量候选并排除多输出内置归约器', () => {
    expect(DataScalarReducerOperationSchema.parse({ kind: 'custom.scalar', field: 'value', as: 'metric' })).toEqual({
      kind: 'custom.scalar',
      field: 'value',
      as: 'metric',
    });
    expect(DataScalarReducerOperationSchema.safeParse({ kind: 'mean' }).success).toBe(false);
    expect(
      DataScalarReducerOperationSchema.safeParse({ kind: 'extent', field: 'value', as: { min: 'low', max: 'high' } })
        .success,
    ).toBe(false);
  });

  it('ReducerMetricsSchema 在保留 kind 缺少必需嵌套字段时安全失败而非抛出 TypeError', () => {
    expect(ReducerMetricsSchema.safeParse([{ kind: 'extent' }]).success).toBe(false);
    expect(ReducerMetricsSchema.safeParse([{ kind: 'quantile-band' }]).success).toBe(false);
    expect(
      ReducerMetricsSchema.safeParse([
        {
          kind: 'quantile-band',
          field: 'value',
          lowerP: 0.25,
          upperP: 0.75,
          outputs: { lower: 'q1', upper: 'q3', points: 42 },
        },
      ]).success,
    ).toBe(false);
  });

  it('在声明路径上报告 extent 端点重名、summarize/annotate 输出碰撞与 quantile-band 须线-输出不匹配', () => {
    const duplicateEndpoint = BUILTIN_REDUCER_OPERATION_SCHEMAS.Extent.safeParse({
      kind: 'extent',
      field: 'value',
      as: { min: 'same', max: 'same' },
    });
    expect(duplicateEndpoint.success).toBe(false);
    if (!duplicateEndpoint.success) expect(duplicateEndpoint.error.issues[0].path).toEqual(['as', 'max']);

    const collisionCases = [
      {
        operation: {
          kind: 'summarize',
          params: { groupBy: ['team'], metrics: [{ kind: 'count', as: 'team' }] },
        },
        path: ['params', 'metrics', 0, 'as'],
      },
      {
        operation: {
          kind: 'summarize',
          params: {
            groupBy: ['group'],
            metrics: [{ kind: 'extent', field: 'value', as: { min: 'group', max: 'high' } }],
          },
        },
        path: ['params', 'metrics', 0, 'as', 'min'],
      },
      {
        operation: {
          kind: 'summarize',
          params: {
            metrics: [
              { kind: 'count', as: 'high' },
              { kind: 'extent', field: 'value', as: { min: 'low', max: 'high' } },
            ],
          },
        },
        path: ['params', 'metrics', 1, 'as', 'max'],
      },
      {
        operation: {
          kind: 'annotate',
          params: {
            metrics: [{ kind: 'extent', field: 'value', as: { min: 'low', max: 'high' } }],
            selectors: [{ selector: { kind: 'max', by: 'value' }, as: 'high' }],
          },
        },
        path: ['params', 'selectors', 0, 'as'],
      },
      {
        operation: {
          kind: 'annotate',
          params: {
            selectors: [
              { selector: { kind: 'min', by: 'value' }, as: 'stat' },
              { selector: { kind: 'max', by: 'value' }, as: 'stat' },
            ],
          },
        },
        path: ['params', 'selectors', 1, 'as'],
      },
    ];

    for (const { operation, path } of collisionCases) {
      expect(DataTransformSchema.safeParse(operation).success).toBe(false);
      const schema = operation.kind === 'summarize' ? SummarizeTransformSchema : AnnotateTransformSchema;
      const result = schema.safeParse(operation);
      expect(result.success).toBe(false);
      if (!result.success) expect(result.error.issues).toContainEqual(expect.objectContaining({ path }));
    }

    expect(
      DataTransformSchema.safeParse({
        kind: 'summarize',
        params: {
          metrics: [
            {
              kind: 'quantile-band',
              field: 'v',
              lowerP: 0.25,
              upperP: 0.75,
              outputs: { lower: 'q1', upper: 'q3', whiskerMin: 'wMin' },
            },
          ],
        },
      }).success,
    ).toBe(false);
    expect(
      DataTransformSchema.safeParse({
        kind: 'summarize',
        params: {
          metrics: [
            {
              kind: 'quantile-band',
              field: 'v',
              lowerP: 0.25,
              upperP: 0.75,
              whisker: { kind: 'minMax' },
              outputs: { lower: 'q1', upper: 'q3', lowerFence: 'fLow' },
            },
          ],
        },
      }).success,
    ).toBe(false);
  });

  it('将 annotate 限制为最多返回一行的内置选择器，同时允许 select 使用自定义选择器', () => {
    const accepted = [
      { kind: 'min', by: 'value' },
      { kind: 'max', by: 'value', tie: 'last' },
      { kind: 'first' },
      { kind: 'last', orderBy: [{ field: 'value' }] },
      { kind: 'nth', orderBy: [{ field: 'value' }], index: 1 },
      { kind: 'top', by: 'value', n: 1 },
      { kind: 'bottom', by: 'value', n: 1, tie: 'last' },
    ];
    const rejected = [
      { kind: 'min', by: 'value', tie: 'all' },
      { kind: 'max', by: 'value', tie: 'all' },
      { kind: 'top', by: 'value', n: 2 },
      { kind: 'top', by: 'value', n: 1, tie: 'all' },
      { kind: 'outside-quantile-band', field: 'value', lowerP: 0.25, upperP: 0.75 },
      { kind: 'custom-selector', field: 'value' },
    ];

    for (const selector of accepted) {
      expect(AnnotateSelectorSchema.safeParse({ selector, as: 'annotation' }).success).toBe(true);
    }
    for (const selector of rejected) {
      expect(AnnotateSelectorSchema.safeParse({ selector, as: 'annotation' }).success).toBe(false);
    }
    expect(
      SelectTransformSchema.safeParse({ kind: 'select', params: { selector: { kind: 'custom-selector', field: 'v' } } })
        .success,
    ).toBe(true);
  });

  it('校验 derive-interval 双模式互斥、relate 非空端点字段以及 bin 策略互斥与 groupBy 冲突', () => {
    expect(DataTransformSchema.safeParse({ kind: 'derive-interval', params: {} }).success).toBe(false);
    expect(DataTransformSchema.safeParse({ kind: 'derive-interval', params: { startFrom: 'a' } }).success).toBe(false);
    expect(
      DataTransformSchema.safeParse({ kind: 'derive-interval', params: { from: 'v', startFrom: 'a', endFrom: 'b' } })
        .success,
    ).toBe(false);
    expect(
      DataTransformSchema.safeParse({ kind: 'derive-interval', params: { startFrom: 'a', endFrom: 'b', baseline: 0 } })
        .success,
    ).toBe(false);

    expect(
      DataTransformSchema.safeParse({
        kind: 'relate',
        params: {
          source: { selector: { kind: 'first' }, fields: {} },
          target: { selector: { kind: 'last' }, fields: { id: 'id' } },
        },
      }).success,
    ).toBe(false);

    expect(DataTransformSchema.safeParse({ kind: 'bin', params: { field: 'v', count: 5, step: 2 } }).success).toBe(
      false,
    );
    expect(DataTransformSchema.safeParse({ kind: 'bin', params: { field: 'v', step: 2, nice: false } }).success).toBe(
      false,
    );
    expect(
      DataTransformSchema.safeParse({ kind: 'bin', params: { field: 'v', thresholds: [10], nice: true } }).success,
    ).toBe(false);
    expect(DataTransformSchema.safeParse({ kind: 'bin', params: { field: 'v', extent: [10, 5] } }).success).toBe(false);

    expect(
      DataTransformSchema.safeParse({ kind: 'jitter', params: { axis: 'y', xField: 'x', amount: 1 } }).success,
    ).toBe(false);
    expect(
      DataTransformSchema.safeParse({ kind: 'jitter', params: { axis: 'x', yField: 'y', amount: 1 } }).success,
    ).toBe(false);
    expect(DataTransformSchema.safeParse({ kind: 'jitter', params: { yField: 'y', amount: 1 } }).success).toBe(false);
    expect(
      DataTransformSchema.safeParse({ kind: 'jitter', params: { axis: 'both', xField: 'x', yField: 'y' } }).success,
    ).toBe(true);

    for (const field of ['value', 'binStart', 'binEnd', 'binCount']) {
      expect(() => DataTransformSchema.parse({ kind: 'bin', params: { field: 'value', groupBy: [field] } })).toThrow(
        /groupBy/,
      );
    }
    expect(() =>
      DataTransformSchema.parse({ kind: 'bin', params: { field: 'value', groupBy: ['team'], startField: 'team' } }),
    ).toThrow(/groupBy/);
    expect(() =>
      DataTransformSchema.parse({
        kind: 'bin',
        params: {
          field: 'value',
          groupBy: ['team'],
          metrics: [{ kind: 'extent', field: 'value', as: { min: 'team', max: 'hi' } }],
        },
      }),
    ).toThrow(/groupBy/);

    for (const kind of ['sort', 'bin'] as const) {
      const schema = kind === 'sort' ? SortTransformSchema : BinTransformSchema;
      const result = schema.safeParse({ kind, params: { field: 'value', groupBy: [' '] } });
      expect(result.success).toBe(false);
      if (!result.success) expect(result.error.issues.some(issue => issue.path.includes('groupBy'))).toBe(true);
    }
  });

  it('校验 density 与 smooth 的采样区间顺序、输出重名及与 groupBy 冲突的精确错误路径', () => {
    expect(
      DataTransformSchema.safeParse({
        kind: 'density',
        params: { field: 'v', extent: [4, 4], xAs: 'x', densityAs: 'd' },
      }).success,
    ).toBe(false);
    expect(
      DataTransformSchema.safeParse({ kind: 'density', params: { field: 'v', xAs: 'same', densityAs: 'same' } })
        .success,
    ).toBe(false);
    expect(
      DataTransformSchema.safeParse({
        kind: 'density',
        params: { field: 'v', groupBy: ['species'], xAs: 'species', densityAs: 'd' },
      }).success,
    ).toBe(false);

    expect(
      DataTransformSchema.safeParse({ kind: 'smooth', params: { x: 't', y: 'v', xAs: 'same', yAs: 'same' } }).success,
    ).toBe(false);
    expect(
      DataTransformSchema.safeParse({
        kind: 'smooth',
        params: { x: 't', y: 'v', groupBy: ['series'], xAs: 'series', yAs: 'ty' },
      }).success,
    ).toBe(false);
    expect(
      DataTransformSchema.safeParse({
        kind: 'smooth',
        params: { x: 'x', y: 'y', xAs: 'sx', yAs: 'sy', method: { kind: 'linear', extra: 1 } },
      }).success,
    ).toBe(false);

    const smoothExtent = SmoothTransformSchema.safeParse({
      kind: 'smooth',
      params: { x: 'time', y: 'value', extent: [10, 0], xAs: 'trendX', yAs: 'trendY' },
    });
    expect(smoothExtent.success).toBe(false);
    if (!smoothExtent.success) {
      expect(smoothExtent.error.issues[0]).toMatchObject({
        path: ['params', 'extent'],
        message: 'smooth extent lower bound must be less than upper bound',
      });
    }
  });
});
