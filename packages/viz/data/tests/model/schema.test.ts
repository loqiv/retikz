import { describe, expect, it } from 'vitest';

import { DataModelSchema, FieldDefinitionSchema } from '../../src';

describe('数据模型 schema 自定义约束', () => {
  it.each(['continuous', 'temporal'] as const)('拒绝显式 %s 字段上的类别顺序', type => {
    for (const order of ['appearance', 'ascending', 'descending', ['S', 'M']]) {
      expect(FieldDefinitionSchema.safeParse({ name: 'value', type, order }).success).toBe(false);
    }
    expect(FieldDefinitionSchema.parse({ name: 'value', type })).toEqual({ name: 'value', type });
  });

  it('保留分类和未声明类型字段上的显式或具名类别顺序', () => {
    for (const type of ['categorical', undefined] as const) {
      for (const order of [['S', 'M'], 'business'] as const) {
        const field = { name: 'size', ...(type === undefined ? {} : { type }), order };
        expect(FieldDefinitionSchema.parse(field)).toEqual(field);
      }
    }
  });

  it('在精确字段路径上报告重复模型字段名', () => {
    const result = DataModelSchema.safeParse([{ name: 'value' }, { name: 'value' }]);

    expect(result.success).toBe(false);
    if (result.success) return;

    expect(result.error.issues).toEqual([
      expect.objectContaining({ path: [1, 'name'], message: 'duplicate data model field "value"' }),
    ]);
  });
});
