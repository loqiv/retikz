import { describe, expect, it } from 'vitest';
import { number, strictObject } from 'zod';

import {
  createContractViolationError,
  isFatalProbeError,
  isLayoutProbeRecoverableError,
  registerFatalProbeError,
} from '../../src';
import { parseProviderPayload } from '../../src/resolve/provider';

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

  it('parseProviderPayload 为所有能力拼接 Zod 子路径并在 details.irPath 保留基础路径', () => {
    const schema = strictObject({ nested: strictObject({ count: number().int().positive() }) });
    try {
      parseProviderPayload({
        capability: 'composite',
        providerName: 'demo',
        irPath: ['children', 0],
        payloadName: 'schema',
        schema,
        value: { nested: { count: -1 } },
      });
      expect.unreachable('Expected validation failure');
    } catch (error) {
      expect(isLayoutProbeRecoverableError(error)).toBe(true);
      if (isLayoutProbeRecoverableError(error)) {
        expect(error.message).toContain('children[0].nested.count');
        expect(error.details.irPath).toEqual(['children', 0]);
        expect(error.details.providerKey).toBe('demo');
      }
    }
  });
});
