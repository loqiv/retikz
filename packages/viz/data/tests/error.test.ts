import { describe, expect, it } from 'vitest';

import { RetikzDataError, RetikzDataErrorCode } from '../src';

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
});
