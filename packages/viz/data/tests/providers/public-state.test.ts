import { describe, expect, it } from 'vitest';
import { literal, strictObject } from 'zod';

import {
  BUILTIN_FORMATS,
  BUILTIN_ROW_SELECTORS,
  BUILTIN_STATISTICS_REDUCERS,
  BUILTIN_TRANSFORMS,
  DEFAULT_TRANSFORM_CONTEXT,
  extractRegistrationKind,
  RetikzDataError,
  resolveFormatRegistry,
  resolveRowSelectorRegistry,
  resolveStatisticsReducerRegistry,
  resolveTransformRegistry,
} from '../../src';

/** 断言公开 definition 列表及其元素在运行时只读，并验证被拒绝的写入不改变默认 registry */
const expectFrozenDefinitionList = (definitions: ReadonlyArray<object>, resolveFirst: () => unknown): void => {
  const original = definitions[0];
  const replacement = definitions[1] ?? original;
  const changed = Reflect.set(definitions, 0, replacement);

  try {
    expect(Object.isFrozen(definitions)).toBe(true);
    expect(Object.isFrozen(original)).toBe(true);
    expect(changed).toBe(false);
    expect(resolveFirst()).toBe(original);
  } finally {
    if (changed) Reflect.set(definitions, 0, original);
  }
};

describe('注册键提取', () => {
  it.each(['regression', 'statistic', 'transform'] as const)('%s 的错误保留注册上下文并要求唯一字符串字面量', owner => {
    expect(extractRegistrationKind(strictObject({ kind: literal(' custom ') }), owner)).toBe(' custom ');
    expect(() => extractRegistrationKind(literal('wrong'), owner)).toThrow(`data: ${owner}`);
    expect(() => extractRegistrationKind(strictObject({ kind: literal('') }), owner)).toThrow(`data: ${owner}`);
    expect(() => extractRegistrationKind(strictObject({ kind: literal(['a', 'b']) }), owner)).toThrow(RetikzDataError);
  });

  it('仅回归注册拒绝纯空白字面量', () => {
    const schema = strictObject({ kind: literal(' ') });
    expect(() => extractRegistrationKind(schema, 'regression')).toThrow(
      'data: regression kind must be a non-blank literal',
    );
    expect(extractRegistrationKind(schema, 'statistic')).toBe(' ');
    expect(extractRegistrationKind(schema, 'transform')).toBe(' ');
  });
});

describe('数据公共默认状态', () => {
  it('保持默认转换上下文在运行时不可变', () => {
    const original = DEFAULT_TRANSFORM_CONTEXT.readSourceIndex;
    const changed = Reflect.set(DEFAULT_TRANSFORM_CONTEXT, 'readSourceIndex', () => -1);

    try {
      expect(Object.isFrozen(DEFAULT_TRANSFORM_CONTEXT)).toBe(true);
      expect(changed).toBe(false);
      expect(DEFAULT_TRANSFORM_CONTEXT.readSourceIndex).toBe(original);
    } finally {
      if (changed) Reflect.set(DEFAULT_TRANSFORM_CONTEXT, 'readSourceIndex', original);
    }
  });

  it('使公共内置定义列表与默认注册表隔离', () => {
    expectFrozenDefinitionList(BUILTIN_TRANSFORMS, () => resolveTransformRegistry().get('sort'));
    expectFrozenDefinitionList(BUILTIN_FORMATS, () => resolveFormatRegistry().get('iso'));
    expectFrozenDefinitionList(BUILTIN_STATISTICS_REDUCERS, () => resolveStatisticsReducerRegistry().get('count'));
    expectFrozenDefinitionList(BUILTIN_ROW_SELECTORS, () => resolveRowSelectorRegistry().get('min'));
  });
});
