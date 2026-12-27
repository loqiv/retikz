import { describe, expect, it } from 'vitest';

import { createLowerTex } from '../src';
import { RetikzTexError, RetikzTexErrorCode } from '../src/error';
import { lowerMathJaxSvg } from '../src/svg';

describe('RetikzTexError', () => {
  it('使用单个消息参数的默认代码', () => {
    const error = new RetikzTexError('default failure');

    expect(error.code).toBe(RetikzTexErrorCode.Default);
    expect(error.message).toBe('default failure');
    expect(error.details).toEqual({});
  });

  it.each([RetikzTexErrorCode.SvgMalformed, RetikzTexErrorCode.SvgUnsupported])(
    '接受带有消息的显式 SVG 代码 %s',
    code => {
      const error = new RetikzTexError(code, 'explicit failure');

      expect(error.code).toBe(code);
      expect(error.message).toBe('explicit failure');
    },
  );

  it('附加 causeOptions 不能覆盖显式错误码，且 SVG 空数字、残缺属性与截断标签被拒绝', () => {
    const error = new RetikzTexError(RetikzTexErrorCode.MathJax, 'explicit', {
      ...({ code: RetikzTexErrorCode.Default, message: 'spoofed' } as Record<string, unknown>),
    });
    expect(error.code).toBe(RetikzTexErrorCode.MathJax);
    expect(error.message).toBe('explicit');

    expect(lowerMathJaxSvg('<svg viewBox="0 0 10 10"><rect width="" height="5"/></svg>', 1000).ok).toBe(false);
    expect(
      lowerMathJaxSvg('<svg viewBox="0 0 10 10"><path d="M0 0L5 5" stroke="red" stroke-dasharray="  "/></svg>', 1000)
        .ok,
    ).toBe(false);
    expect(lowerMathJaxSvg('<svg viewBox="0 0 10 10"><path d=M0 0L5 5 /></svg>', 1000).ok).toBe(false);
    expect(lowerMathJaxSvg('<svg viewBox="0 0 10 10"><path d="M0 0L5 5"/></svg><broken', 1000).ok).toBe(false);

    const seen: Array<string> = [];
    const lower = createLowerTex(
      { convert: () => '<svg viewBox="bad"></svg>' },
      {
        onDiagnostic(diagnostic) {
          seen.push(diagnostic.message);
          diagnostic.message = 'mutated';
        },
      },
    );
    expect(lower({ tex: 'x' }, { fontSize: 16 })).toBeNull();
    expect(lower({ tex: 'x' }, { fontSize: 16 })).toBeNull();
    expect(seen).toHaveLength(2);
    expect(seen[1]).toBe(seen[0]);
  });
});
