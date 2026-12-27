import { describe, expect, it } from 'vitest';

import { convertNodeProps } from '../src/components';
import { convertStepProps } from '../src/components/path/Step';
import { RetikzReactError, RetikzReactErrorCode } from '../src/error';
import { readInputEmbedAdapter } from '../src/shared';

describe('RetikzReactError', () => {
  it('使用单个消息参数的默认代码', () => {
    const error = new RetikzReactError('default failure');

    expect(error.code).toBe(RetikzReactErrorCode.Default);
    expect(error.message).toBe('default failure');
  });

  it('接受带有消息的显式代码', () => {
    const error = new RetikzReactError(RetikzReactErrorCode.Kernel, 'explicit failure');

    expect(error.code).toBe(RetikzReactErrorCode.Kernel);
    expect(error.message).toBe('explicit failure');
  });

  it('显式错误码不可被 causeOptions 覆盖，且 Step/Node/embed 边界修复生效', () => {
    const error = new RetikzReactError(RetikzReactErrorCode.Sugar, 'explicit', {
      ...({ code: RetikzReactErrorCode.Default, message: 'spoofed' } as Record<string, unknown>),
    });
    expect(error.code).toBe(RetikzReactErrorCode.Sugar);
    expect(error.message).toBe('explicit');

    const step = convertStepProps(
      {
        kind: 'bend',
        to: [10, 0],
        outAngle: undefined,
        bendDirection: 'right',
        bendAngle: 45,
      },
      false,
    );
    expect(step).toEqual({ type: 'step', kind: 'bend', to: [10, 0], bendDirection: 'right', bendAngle: 45 });

    const nodeInput = convertNodeProps({ position: [0, 0], children: '$a +\nb$\nc' });
    expect(nodeInput.text).toEqual(['$a +\nb$', 'c']);

    const unnamed = Object.assign(() => null, { isTier2Embeddable: true });
    Object.defineProperty(unnamed, 'name', { value: '' });
    expect(() => readInputEmbedAdapter(unnamed)).toThrow('<匿名组件>');
  });
});
