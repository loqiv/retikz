import { describe, expect, it } from 'vitest';

import { RetikzCoreError, RetikzCoreErrorCode } from '../src/error';

describe('RetikzCoreError', () => {
  it('使用单个消息参数的默认代码', () => {
    const error = new RetikzCoreError('default failure');

    expect(error.code).toBe(RetikzCoreErrorCode.Default);
    expect(error.message).toBe('default failure');
  });

  it('接受带有消息的显式代码', () => {
    const error = new RetikzCoreError(RetikzCoreErrorCode.Compile, 'explicit failure');

    expect(error.code).toBe(RetikzCoreErrorCode.Compile);
    expect(error.message).toBe('explicit failure');
  });

  it('约束默认构造与必填详情泛型，拒绝运行值与类型不一致的构造', () => {
    const exactByOptions = new RetikzCoreError<'CORE_COMPILE_ERROR', { readonly path: string }>({
      code: RetikzCoreErrorCode.Compile,
      message: 'compile failed',
      details: { path: 'children[0]' },
    });
    expect(exactByOptions.details.path).toBe('children[0]');

    const exactByArgs = new RetikzCoreError<'CORE_COMPILE_ERROR', { readonly path: string }>(
      RetikzCoreErrorCode.Compile,
      'compile failed',
      { details: { path: 'children[1]' } },
    );
    expect(exactByArgs.details.path).toBe('children[1]');

    const extraFields = {
      code: RetikzCoreErrorCode.Default,
      message: 'spoofed',
      details: { path: 'children[2]' },
    };
    const positional = new RetikzCoreError(RetikzCoreErrorCode.Compile, 'real message', extraFields);
    expect(positional.code).toBe(RetikzCoreErrorCode.Compile);
    expect(positional.message).toBe('real message');
    expect(positional.details).toEqual({ path: 'children[2]' });

    // @ts-expect-error 单消息构造不得声明非默认错误码
    void (() => new RetikzCoreError<'CORE_COMPILE_ERROR'>('bad'));
    // @ts-expect-error 单消息构造不得声明必填详情
    void (() => new RetikzCoreError<RetikzCoreErrorCode, { readonly path: string }>('bad'));
    // @ts-expect-error 显式错误码构造在 TDetails 有必填字段时不得省略 options.details
    void (() => new RetikzCoreError<'CORE_COMPILE_ERROR', { readonly path: string }>(RetikzCoreErrorCode.Compile, 'x'));
    void (() =>
      // @ts-expect-error options 构造在 TDetails 有必填字段时不得省略 details
      new RetikzCoreError<'CORE_COMPILE_ERROR', { readonly path: string }>({
        code: RetikzCoreErrorCode.Compile,
        message: 'x',
      }));
  });
});
