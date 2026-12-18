import { JsonValueSchema } from '@retikz/foundation';
import { describe, expect, it } from 'vitest';
import { object, toJSONSchema } from 'zod';

import { ChildSchema, CompositeBaseSchema } from '../../src';
import { CompositeNodeSchema } from '../../src/schemas';

const original = object(CompositeBaseSchema.shape).catchall(JsonValueSchema);
const composite = (data: unknown) => ({ namespace: 'test', type: 'panel', data });

describe('组合子项的开放 JSON 字段', () => {
  it('对外仍描述完整递归 JSON', () => {
    expect(toJSONSchema(CompositeNodeSchema)).toStrictEqual(toJSONSchema(original));
  });

  it('代理对象与数组按可观察值解析，而不是底层属性描述符', () => {
    for (const observed of [1, Infinity]) {
      for (const target of [{ value: 0 }, [0]]) {
        const input = composite(
          new Proxy(target, {
            get: (source, key) => (key === 'value' || key === '0' ? observed : Reflect.get(source, key)),
          }),
        );
        const actual = CompositeNodeSchema.safeParse(input);
        const expected = original.safeParse(input);
        expect(actual.success ? actual.data : actual.error.issues).toStrictEqual(
          expected.success ? expected.data : expected.error.issues,
        );
      }
    }
  });

  it('访问器交给原解析器，只读取一次，不能第二次读取时接受此前非法的值', () => {
    let reads = 0;
    const data = {
      get value() {
        return ++reads === 1 ? Infinity : 0;
      },
    };
    expect(CompositeNodeSchema.safeParse(composite([data])).success).toBe(false);
    expect(reads).toBe(1);
  });

  it('保留独立副本、共享输入的逐位置解析和领域字段', () => {
    const item = { children: [composite({ values: [null, false, 0, -0, 'x'] })] };
    const input = composite([item, item]);
    const result = ChildSchema.parse(input);
    expect(result).toStrictEqual(original.parse(input));
    expect(result).not.toBe(input);
    if (!('data' in result) || !Array.isArray(result.data)) throw new Error('Missing child payload');
    expect(result.data[0]).not.toBe(result.data[1]);
    expect(result).toHaveProperty('data.0.children.0.data.values.4', 'x');
    item.children.length = 0;
    expect(result).toHaveProperty('data.1.children.0.data.values.4', 'x');
  });

  it('特殊字段和非法后代保留原 JSON 解析结果与错误路径', () => {
    for (const value of [
      JSON.parse('{"__proto__":{"x":1},"constructor":"x"}'),
      Object.defineProperty({}, 'constructor', { value: Date }),
      Object.defineProperty({ keep: true }, 'hidden', { value: undefined }),
      { [Symbol('key')]: 1 },
      new Date(),
      Infinity,
      NaN,
      undefined,
      () => 0,
      1n,
      Array(1),
    ]) {
      const input = composite([{ nested: value }]);
      const actual = CompositeNodeSchema.safeParse(input);
      const expected = original.safeParse(input);
      expect(actual.success ? actual.data : actual.error.issues).toStrictEqual(
        expected.success ? expected.data : expected.error.issues,
      );
    }
  });
});
