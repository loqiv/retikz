import { describe, expect, it } from 'vitest';
import { literal, number, strictObject } from 'zod';

import { defineAdjustment } from '../../src/contract';
import { jitterAdjustmentDefinition, resolveAdjustmentRegistry } from '../../src/providers';

const NudgeSchema = strictObject({ kind: literal('screen-nudge'), dx: number() });

const nudge = defineAdjustment({
  kind: 'screen-nudge',
  space: 'screen',
  schema: NudgeSchema,
  adjust: (operation, context) =>
    context.targets.map(target =>
      target.position === null ? null : [target.position[0] + operation.dx, target.position[1]],
    ),
});

describe('位置调整注册表', () => {
  it('对内置定义和自定义定义使用相同的注册表', () => {
    const registry = resolveAdjustmentRegistry([nudge]);

    expect([...registry.keys()]).toEqual(['jitter', 'screen-nudge']);
  });

  it('拒绝重复的自定义定义和内置冲突', () => {
    expect(() => resolveAdjustmentRegistry([nudge, nudge])).toThrow(/duplicate adjustment/);
    expect(() =>
      resolveAdjustmentRegistry([
        {
          ...nudge,
          kind: 'jitter',
          schema: strictObject({ kind: literal('jitter'), dx: number() }),
        },
      ]),
    ).toThrow(/duplicate adjustment/);
  });

  it('jitterAdjustmentDefinition 单例处于冻结状态并暴露 measure / adjust 回调', () => {
    expect(Object.isFrozen(jitterAdjustmentDefinition)).toBe(true);
    expect(typeof jitterAdjustmentDefinition.measure).toBe('function');
    expect(typeof jitterAdjustmentDefinition.adjust).toBe('function');
  });
});
