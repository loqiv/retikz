import { describe, expect, it } from 'vitest';
import { literal, number, strictObject } from 'zod';

import { definePositionAdjustment } from '../../../src/contract';
import { jitterPositionAdjustmentDefinition, resolvePositionAdjustmentRegistry } from '../../../src/providers';

const NudgeSchema = strictObject({ kind: literal('screen-nudge'), dx: number() });

const nudge = definePositionAdjustment({
  kind: 'screen-nudge',
  space: 'screen',
  schema: NudgeSchema,
  initialize: (operation, context) =>
    context.targets.map(target => ({
      key: target.key,
      position: target.position === null ? null : [target.position[0] + operation.dx, target.position[1]],
    })),
});

describe('位置调整注册表', () => {
  it('对内置定义和自定义定义使用相同的注册表', () => {
    const registry = resolvePositionAdjustmentRegistry([nudge]);

    expect([...registry.keys()]).toEqual(['jitter', 'screen-nudge']);
    expect(nudge.kind).toBe('screen-nudge');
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

  it('jitterPositionAdjustmentDefinition 单例及其 containment 均处于冻结状态', () => {
    expect(Object.isFrozen(jitterPositionAdjustmentDefinition)).toBe(true);
    expect(Object.isFrozen(jitterPositionAdjustmentDefinition.containment)).toBe(true);
  });
});
