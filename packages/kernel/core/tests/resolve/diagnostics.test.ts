import { describe, expect, it } from 'vitest';

import { createContractViolationError, isFatalProbeError, registerFatalProbeError } from '../../src';

describe('isFatalProbeError 与 registerFatalProbeError', () => {
  it('按对象身份识别真实错误、普通对象、函数与已撤销 Proxy，不访问属性也不伪造 Error 类型', () => {
    const contractError = createContractViolationError('violation');
    const plain = {};
    const fn = () => 'fatal';
    const { proxy, revoke } = Proxy.revocable({}, {});

    registerFatalProbeError(plain);
    registerFatalProbeError(fn);
    registerFatalProbeError(proxy);
    revoke();

    expect(isFatalProbeError(contractError)).toBe(true);
    expect(isFatalProbeError(plain)).toBe(true);
    expect(isFatalProbeError(fn)).toBe(true);
    expect(isFatalProbeError(proxy)).toBe(true);
    expect(isFatalProbeError({})).toBe(false);
    expect(isFatalProbeError(null)).toBe(false);
    expect(isFatalProbeError('fatal')).toBe(false);
  });
});
