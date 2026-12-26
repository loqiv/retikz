import { describe, expect, it } from 'vitest';

import {
  assertFieldOrders,
  defineFieldOrder,
  resolveCategoryDomain,
  resolveFieldOrderRegistry,
  RetikzDataError,
  RetikzDataErrorCode,
} from '../../src';

describe('分类域排序', () => {
  it('按版本段与超长整数自然比较，不损失精度', () => {
    expect(resolveCategoryDomain(['10.18', '10.2', '10.2.0'], 'naturalAscending')).toEqual(['10.2', '10.2.0', '10.18']);
    expect(resolveCategoryDomain(['v9007199254740993', 'v9007199254740992'], 'naturalAscending')).toEqual([
      'v9007199254740992',
      'v9007199254740993',
    ]);
    expect(resolveCategoryDomain(['v2a', 'v2', 'v10', 'A2', 'a2', '-2', '2a', ''], 'naturalAscending')).toEqual([
      '',
      '2a',
      '-2',
      'A2',
      'a2',
      'v2',
      'v2a',
      'v10',
    ]);
  });

  it('在正反两个自然方向上保持等价键稳定并保留原始类型身份', () => {
    const values = ['v02', 'v2', 'v10'];
    expect(resolveCategoryDomain(values, 'naturalAscending')).toEqual(values);
    expect(resolveCategoryDomain(values, 'naturalDescending')).toEqual(['v10', 'v02', 'v2']);
    expect(resolveCategoryDomain([2, '2', 2, null, Infinity], 'naturalAscending')).toEqual([2, '2']);
    expect(values).toEqual(['v02', 'v2', 'v10']);
  });

  it('保留纯数值、字符串、降序稳定关系与显式顺序数组语义', () => {
    expect(resolveCategoryDomain([10, 2, 1], 'ascending')).toEqual([1, 2, 10]);
    expect(resolveCategoryDomain(['10.2', '10.18'], 'ascending')).toEqual(['10.18', '10.2']);
    expect(resolveCategoryDomain([2, '2'], 'descending')).toEqual(['2', 2]);
    expect(resolveCategoryDomain(['B', 'A', 'B'], undefined)).toEqual(['B', 'A']);
    expect(resolveCategoryDomain(['B', 'A'], ['C', 'A'])).toEqual(['C', 'A', 'B']);
    expect(resolveCategoryDomain(['C', 'A'], ['A', 'B', 'A'])).toEqual(['A', 'B', 'C']);
    expect(resolveCategoryDomain([], ['C'])).toEqual(['C']);
  });

  it('支持请求本地定义、拒绝重复注册与空输入上的未知排序名', () => {
    const definition = defineFieldOrder({ name: 'length', compare: (a, b) => String(a).length - String(b).length });
    const registry = resolveFieldOrderRegistry([definition]);
    expect(resolveCategoryDomain(['bbb', 'a', 'cc'], 'length', registry)).toEqual(['a', 'cc', 'bbb']);
    expect(() => resolveCategoryDomain([], 'length')).toThrow(RetikzDataError);
    expect(() => resolveFieldOrderRegistry([definition, definition])).toThrow(/duplicate/);
    expect(() => resolveFieldOrderRegistry([{ ...definition, name: 'ascending' }])).toThrow(/duplicate/);
  });

  it('assertFieldOrders 在读入数据前校验具名排序规则已注册并附带字段路径', () => {
    const custom = defineFieldOrder({ name: 'business', compare: () => 0 });
    const registry = resolveFieldOrderRegistry([custom]);

    expect(() => assertFieldOrders(undefined)).not.toThrow();
    expect(() => assertFieldOrders([])).not.toThrow();
    expect(() =>
      assertFieldOrders(
        [
          { name: 'size', order: ['S', 'M'] },
          { name: 'tier', order: 'business' },
          { name: 'region', order: 'ascending' },
        ],
        registry,
      ),
    ).not.toThrow();

    expect(() => assertFieldOrders([{ name: 'tier', order: 'unknown-order' }])).toThrow(
      expect.objectContaining({
        name: 'RetikzDataError',
        code: RetikzDataErrorCode.ProviderUnknown,
        details: expect.objectContaining({
          path: 'tier',
          providerKey: 'unknown-order',
          available: expect.arrayContaining(['appearance', 'ascending', 'descending']),
        }),
      }),
    );
  });

  it('包装比较器异常并拒绝非有限比较结果', () => {
    const cause = new Error('comparison failed');
    const registry = resolveFieldOrderRegistry([
      defineFieldOrder({
        name: 'throws',
        compare: () => {
          throw cause;
        },
      }),
      defineFieldOrder({ name: 'invalid', compare: () => NaN }),
    ]);
    expect(() => resolveCategoryDomain(['a', 'b'], 'throws', registry)).toThrow(expect.objectContaining({ cause }));
    expect(() => resolveCategoryDomain(['a', 'b'], 'invalid', registry)).toThrow(/finite/);
  });
});
