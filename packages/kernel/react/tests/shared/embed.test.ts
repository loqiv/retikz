import type { MappedReactItemKey, WithReactItemKey } from '@retikz/react';
import { mapReactItemKey } from '@retikz/react';
import { describe, expect, it } from 'vitest';

describe('WithReactItemKey / MappedReactItemKey / mapReactItemKey', () => {
  it('保留底层 key 的必填性、可选性与字面量联合，并拒绝非字符串键', () => {
    // 必填字面量 key 映射为必填字面量 itemKey
    const requiredInput: WithReactItemKey<{ readonly key: 'only'; readonly value: number }> = {
      itemKey: 'only',
      value: 1,
    };
    const mappedRequired = mapReactItemKey(requiredInput);
    const exactKey: 'only' = mappedRequired.key;
    expect(exactKey).toBe('only');
    expect(mappedRequired).toEqual({ key: 'only', value: 1 });

    // @ts-expect-error 底层必填 key 不可省略 itemKey
    const _missingRequired: WithReactItemKey<{ readonly key: 'only'; readonly value: number }> = { value: 1 };
    // @ts-expect-error 底层字面量联合不可传入非法字符串
    const _wrongLiteral: WithReactItemKey<{ readonly key: 'a' | 'b' }> = { itemKey: 'c' };
    void _missingRequired;
    void _wrongLiteral;

    // 可选字面量联合保留值域
    type OptionalUnion = WithReactItemKey<{ readonly key?: 'a' | 'b'; readonly label: string }>;
    const optProps: OptionalUnion = { label: 'x', itemKey: 'a' };
    const mappedOpt = mapReactItemKey(optProps);
    const optKey: 'a' | 'b' | undefined = mappedOpt.key;
    expect(optKey).toBe('a');

    // 未传 itemKey 时幂等返回原引用
    const plain = { value: 42 };
    expect(mapReactItemKey(plain)).toBe(plain);

    // 显式 itemKey: undefined 时移除 itemKey 且保留原有 key
    const withUndefined = mapReactItemKey({ itemKey: undefined, key: 'keep', value: 2 });
    expect(withUndefined).toEqual({ key: 'keep', value: 2 });

    // 非字符串 itemKey 或 key 在类型层被拒绝
    // @ts-expect-error itemKey 不允许非字符串
    void (() => mapReactItemKey({ itemKey: 123 }));
    // @ts-expect-error 已有非字符串 key 不允许作为合法字符串键通过
    void (() => mapReactItemKey({ key: 123 }));

    // MappedReactItemKey 对必填联合保持分发
    type MappedBranch = MappedReactItemKey<{ readonly itemKey: 'x' } | { readonly itemKey?: 'y' }>;
    const branchA: MappedBranch = { key: 'x' };
    const branchB: MappedBranch = {};
    expect([branchA, branchB]).toHaveLength(2);

    // 经结构子类型拓宽后在运行期传入非字符串 itemKey 时必须快速失败
    const widened: { readonly key: string } = { key: 'initial', itemKey: 123 } as { readonly key: string };
    expect(() => mapReactItemKey(widened)).toThrow(/itemKey/);
  });
});
