import { describe, expect, it } from 'vitest';
import { ZodError } from 'zod';

import { RetikzDataError, RetikzDataErrorCode, resolveDataTransforms } from '../src';

describe('RetikzDataError', () => {
  it('默认使用 DATA_ERROR 错误码并共享冻结的空详情单例', () => {
    const first = new RetikzDataError('boom');
    const second = new RetikzDataError('boom again');

    expect(first.name).toBe('RetikzDataError');
    expect(first.code).toBe(RetikzDataErrorCode.Default);
    expect(first.details).toEqual({});
    expect(Object.isFrozen(first.details)).toBe(true);
    expect(first.details).toBe(second.details);
    expect(first.cause).toBeUndefined();
  });

  it('按需携带细分错误码、原因异常与定位详情', () => {
    const cause = new Error('root cause');
    const error = new RetikzDataError('regression failed', {
      code: RetikzDataErrorCode.RegressionNotApplicable,
      cause,
      regressionMethod: { kind: 'logarithmic' },
      operationIndex: 2,
      path: 'value',
    });

    expect(error.code).toBe(RetikzDataErrorCode.RegressionNotApplicable);
    expect(error.cause).toBe(cause);
    expect(error.details).toEqual({
      regressionMethod: { kind: 'logarithmic' },
      operationIndex: 2,
      path: 'value',
    });
  });

  it('resolveDataTransforms 保留未注册变换 available 列表与 ZodError 参数路径及 issues 摘要', () => {
    let unknownError: unknown;
    try {
      resolveDataTransforms([{ operation: { kind: 'unknownTransform', params: {} } }], [{ name: 'x' }]);
    } catch (error) {
      unknownError = error;
    }
    expect(unknownError).toBeInstanceOf(RetikzDataError);
    expect((unknownError as RetikzDataError).code).toBe(RetikzDataErrorCode.ProviderUnknown);
    expect((unknownError as RetikzDataError).details.providerKey).toBe('unknownTransform');
    expect((unknownError as RetikzDataError).details.available).toContain('sort');

    let parseError: unknown;
    try {
      resolveDataTransforms([{ operation: { kind: 'bin', params: { field: 'x', count: -5 } } }], [{ name: 'x' }]);
    } catch (error) {
      parseError = error;
    }
    expect(parseError).toBeInstanceOf(RetikzDataError);
    const typed = parseError as RetikzDataError;
    expect(typed.code).toBe(RetikzDataErrorCode.TransformParseFailed);
    expect(typed.cause).toBeInstanceOf(ZodError);
    expect(typed.details.operationIndex).toBe(0);
    expect(typed.details.providerKey).toBe('bin');
    expect(typed.details.path).toBe('params.count');
    expect(typed.details.issues?.[0]).toEqual(expect.objectContaining({ path: 'params.count' }));
  });
});
