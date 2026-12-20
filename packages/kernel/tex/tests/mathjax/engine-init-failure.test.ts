import { describe, expect, it, vi } from 'vitest';

import { createMathJaxEngine } from '../../src';
import { RetikzTexError, RetikzTexErrorCode } from '../../src/error';

const { documentFailure } = vi.hoisted(() => ({
  documentFailure: new Error('synthetic mathjax.document failure'),
}));

vi.mock('mathjax-full/js/mathjax.js', () => ({
  mathjax: {
    document: () => {
      throw documentFailure;
    },
  },
}));

describe('K37：[mathjax-engine] 导入成功后的初始化异常包装', () => {
  it('mathjax.document 抛出异常时同样包装为 RetikzTexError 并保留原始 cause', async () => {
    try {
      await createMathJaxEngine();
      expect.fail('expected MathJax document initialization to fail');
    } catch (error) {
      expect(error).toBeInstanceOf(RetikzTexError);
      const texError = error as RetikzTexError;
      expect(texError.code).toBe(RetikzTexErrorCode.MathJax);
      expect(texError.cause).toBe(documentFailure);
    }
  });
});
