import { describe, expect, it } from 'vitest';

import { DEFAULT_DATA_TRANSFORM_CONTEXT } from '../../src/execution';

describe('数据公共默认状态', () => {
  it('保持默认转换上下文在运行时不可变', () => {
    const original = DEFAULT_DATA_TRANSFORM_CONTEXT.readSourceIndex;
    const changed = Reflect.set(DEFAULT_DATA_TRANSFORM_CONTEXT, 'readSourceIndex', () => -1);

    try {
      expect(Object.isFrozen(DEFAULT_DATA_TRANSFORM_CONTEXT)).toBe(true);
      expect(changed).toBe(false);
      expect(DEFAULT_DATA_TRANSFORM_CONTEXT.readSourceIndex).toBe(original);
    } finally {
      if (changed) Reflect.set(DEFAULT_DATA_TRANSFORM_CONTEXT, 'readSourceIndex', original);
    }
  });
});
