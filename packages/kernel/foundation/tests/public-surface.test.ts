import type { AssertEqual, Awaitable } from '@retikz/foundation';
import * as foundation from '@retikz/foundation';
import { describe, expect, it } from 'vitest';

const assertAwaitableMatchesUnion: AssertEqual<Awaitable<number>, number | Promise<number>> = true;

describe('基础公共面', () => {
  it('导出 Awaitable 类型工具', () => {
    expect(assertAwaitableMatchesUnion).toBe(true);
  });

  it('仅从其根导出声明的运行时符号', () => {
    expect(Object.keys(foundation).sort()).toEqual(
      [
        'NonBlankStringSchema',
        'NonNegativeIntegerSchema',
        'NonNegativeNumberSchema',
        'NormalizedFractionSchema',
        'PositiveIntegerSchema',
        'PositiveNumberSchema',
        'RetikzError',
        'RetikzFoundationError',
        'RetikzFoundationErrorCode',
        'staticCssNamedColorHexByName',
        'JsonObjectSchema',
        'JsonValueSchema',
        'assertPlainDataContainers',
        'assertNonEmptyString',
        'assertPositiveNumber',
        'cloneAndFreezeJson',
        'comparePropertyPaths',
        'isObjectPropertiesEqual',
        'compositeOpaqueColor',
        'createIdAllocator',
        'createOpenStringSchema',
        'createReadonlyMap',
        'encodePropertyPath',
        'formatPropertyPath',
        'hasPropertyPathPrefix',
        'isPropertyPathEqual',
        'isRecord',
        'isRetikzError',
        'isJsonStructurallyEqual',
        'mergeDefinedProperties',
        'mergeProperties',
        'parseStaticCssColor',
        'pickDefined',
        'readPropertyPath',
        'resolveUniqueId',
      ].sort(),
    );
  });

  it.each(['types', 'schema', 'assert', 'collections', 'objects', 'color', 'error', 'id', 'json'])(
    '拒绝 %s 子路径',
    async subpath => {
      await expect(import(/* @vite-ignore */ `@retikz/foundation/${subpath}`)).rejects.toThrow();
    },
  );
});
