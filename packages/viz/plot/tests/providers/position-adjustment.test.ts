import { describe, expect, it } from 'vitest';
import { literal, number, strictObject } from 'zod';

import { definePositionAdjustment } from '../../src/contract';
import { jitterPositionAdjustmentDefinition, resolvePositionAdjustmentRegistry } from '../../src/providers';

const NudgeSchema = strictObject({ kind: literal('screen-nudge'), dx: number() });

const nudge = definePositionAdjustment({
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
    const registry = resolvePositionAdjustmentRegistry([nudge]);

    expect([...registry.keys()]).toEqual(['jitter', 'screen-nudge']);
  });

  it('拒绝重复的自定义定义和内置冲突', () => {
    expect(() => resolvePositionAdjustmentRegistry([nudge, nudge])).toThrow(/duplicate position adjustment/);
    expect(() =>
      resolvePositionAdjustmentRegistry([
        {
          ...nudge,
          kind: 'jitter',
          schema: strictObject({ kind: literal('jitter'), dx: number() }),
        },
      ]),
    ).toThrow(/duplicate position adjustment/);
  });

  it('jitterPositionAdjustmentDefinition 单例处于冻结状态并暴露 measure / adjust 回调', () => {
    expect(Object.isFrozen(jitterPositionAdjustmentDefinition)).toBe(true);
    expect(typeof jitterPositionAdjustmentDefinition.measure).toBe('function');
    expect(typeof jitterPositionAdjustmentDefinition.adjust).toBe('function');
  });
});
