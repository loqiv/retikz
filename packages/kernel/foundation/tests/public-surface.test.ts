import type { AssertEqual, Awaitable, WithOptionalProperties } from '@retikz/foundation';
import * as foundation from '@retikz/foundation';
import { describe, expect, it } from 'vitest';

type DiscriminatedInput =
  | { kind: 'text'; label: string; content: string }
  | { kind: 'number'; label: string; value: number };

type RelaxedDiscriminatedInput = WithOptionalProperties<DiscriminatedInput, 'label'>;

const assertAwaitableMatchesUnion: AssertEqual<Awaitable<number>, number | Promise<number>> = true;
const assertAnyNotEqualString: AssertEqual<any, string> = false;
const assertReadonlyNotEqualMutable: AssertEqual<{ readonly a: number }, { a: number }> = false;
const assertOptionalNotEqualUndefined: AssertEqual<{ a?: number }, { a: number | undefined }> = false;
const assertWithOptionalDistributesUnion: AssertEqual<
  RelaxedDiscriminatedInput,
  | (Omit<{ kind: 'text'; label: string; content: string }, 'label'> & { label?: string })
  | (Omit<{ kind: 'number'; label: string; value: number }, 'label'> & { label?: string })
> = true;

describe('基础公共面', () => {
  it('导出类型工具并满足严格等价与判别联合分配契约', () => {
    expect(assertAwaitableMatchesUnion).toBe(true);
    expect(assertAnyNotEqualString).toBe(false);
    expect(assertReadonlyNotEqualMutable).toBe(false);
    expect(assertOptionalNotEqualUndefined).toBe(false);
    expect(assertWithOptionalDistributesUnion).toBe(true);
    const branchText: RelaxedDiscriminatedInput = { kind: 'text', content: 'hi' };
    const branchNumber: RelaxedDiscriminatedInput = { kind: 'number', value: 42 };
    expect([branchText.kind, branchNumber.kind]).toEqual(['text', 'number']);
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
