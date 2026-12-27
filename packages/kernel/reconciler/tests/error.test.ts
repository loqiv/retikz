import { describe, expect, it } from 'vitest';

import { RetikzReconcilerError, RetikzReconcilerErrorCode } from '../src/error';

describe('RetikzReconcilerError', () => {
  it('默认与显式构造保持错误码与详情契约一致，拒绝非法泛型省略', () => {
    const defaultErr = new RetikzReconcilerError('default failure');
    expect(defaultErr.code).toBe(RetikzReconcilerErrorCode.Default);
    expect(defaultErr.details).toEqual({});
    expect(Object.isFrozen(defaultErr.details)).toBe(true);

    const codeErr = new RetikzReconcilerError(RetikzReconcilerErrorCode.Compile, 'compile failed');
    expect(codeErr.code).toBe(RetikzReconcilerErrorCode.Compile);
    expect(codeErr.details).toEqual({});
    expect(Object.isFrozen(codeErr.details)).toBe(true);
    expect(codeErr.details).toBe(defaultErr.details);

    const detailedErr = new RetikzReconcilerError<'RECONCILER_CONTRACT_ERROR', { readonly path: string }>(
      RetikzReconcilerErrorCode.Contract,
      'invalid contract',
      { details: { path: 'root' } },
    );
    expect(detailedErr.details.path).toBe('root');

    const extraFields = {
      code: RetikzReconcilerErrorCode.Default,
      message: 'spoofed',
      details: { path: 'node[0]' },
    };
    const positional = new RetikzReconcilerError(RetikzReconcilerErrorCode.Compile, 'real message', extraFields);
    expect(positional.code).toBe(RetikzReconcilerErrorCode.Compile);
    expect(positional.message).toBe('real message');
    expect(positional.details).toEqual({ path: 'node[0]' });
  });
});
