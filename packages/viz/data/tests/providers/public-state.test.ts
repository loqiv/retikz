import { describe, expect, it } from 'vitest';
import { literal, strictObject } from 'zod';

import {
  BUILTIN_FORMATS,
  BUILTIN_ROW_SELECTORS,
  BUILTIN_STATISTICS_REDUCERS,
  BUILTIN_TRANSFORMS,
  DEFAULT_TRANSFORM_CONTEXT,
  defineRegression,
  defineRowSelector,
  defineStatisticsReducer,
  defineTransform,
  RetikzDataError,
  resolveFormatRegistry,
  resolveRegressionRegistry,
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

describe('注册键非空白校验', () => {
  it('所有注册表均拒绝空串与纯空白 kind', () => {
    for (const blank of ['', ' '] as const) {
      const blankSchema = strictObject({ kind: literal(blank) });
      expect(() =>
        resolveTransformRegistry([
          defineTransform({
            kind: blank,
            paramsSchema: strictObject({}),
            outputModel: () => ({ kind: 'preserve', outputs: [] }),
          }),
        ]),
      ).toThrow(RetikzDataError);
      expect(() =>
        resolveStatisticsReducerRegistry([
          defineStatisticsReducer({ kind: blank, schema: blankSchema, outputs: () => [] }),
        ]),
      ).toThrow(RetikzDataError);
      expect(() => resolveRowSelectorRegistry([defineRowSelector({ kind: blank, schema: blankSchema })])).toThrow(
        RetikzDataError,
      );
      expect(() => resolveRegressionRegistry([defineRegression({ kind: blank, schema: blankSchema })])).toThrow(
        RetikzDataError,
      );
    }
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
