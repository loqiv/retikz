import { describe, expect, it } from 'vitest';

import { RetikzReconcilerError, RetikzReconcilerErrorCode } from '../src/error';

describe('RetikzReconcilerError', () => {
  it('默认与显式构造保持错误码与详情契约一致，拒绝非法泛型省略', () => {
    const defaultErr = new RetikzReconcilerError('default failure');
    expect(defaultErr.code).toBe(RetikzReconcilerErrorCode.Default);
    expect(defaultErr.details).toEqual({ code: RetikzReconcilerErrorCode.Default });

    const codeErr = new RetikzReconcilerError(RetikzReconcilerErrorCode.Compile, 'compile failed');
    expect(codeErr.code).toBe(RetikzReconcilerErrorCode.Compile);
    expect(codeErr.details).toEqual({ code: RetikzReconcilerErrorCode.Compile });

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

    // @ts-expect-error 单消息构造不得伪造非默认错误码
    void (() => new RetikzReconcilerError<'RECONCILER_COMPILE_ERROR'>('bad'));
    // @ts-expect-error 单消息构造不得伪造必填详情
    void (() => new RetikzReconcilerError<RetikzReconcilerErrorCode, { readonly path: string }>('bad'));
    void (() =>
      // @ts-expect-error 显式错误码构造在 TDetails 有必填字段时不得省略 options.details
      new RetikzReconcilerError<'RECONCILER_COMPILE_ERROR', { readonly path: string }>(
        RetikzReconcilerErrorCode.Compile,
        'x',
      ));
    void (() =>
      // @ts-expect-error options 构造在 TDetails 有必填字段时不得省略 details
      new RetikzReconcilerError<'RECONCILER_COMPILE_ERROR', { readonly path: string }>({
        code: RetikzReconcilerErrorCode.Compile,
        message: 'x',
      }));
  });
});
