import { describe, expect, it } from 'vitest';

import { CustomPositionAdjustmentSchema, PointMarkSchema } from '../../src/schemas';

const point = { type: 'point', encodings: { position: { x: { field: 'category' }, y: { field: 'value' } } } };

describe('PositionAdjustmentOperationSchema 扩展与联合边界', () => {
  it('内置 jitter 非法比率与多余字段仍走精确 schema 校验，不被自定义操作吞掉', () => {
    expect(
      PointMarkSchema.safeParse({
        ...point,
        properties: { placement: { adjustments: [{ kind: 'jitter', span: { kind: 'ratio', value: 1.01 } }] } },
      }).success,
    ).toBe(false);
    expect(
      PointMarkSchema.safeParse({
        ...point,
        properties: { placement: { adjustments: [{ kind: 'jitter', span: 1, extra: true }] } },
      }).success,
    ).toBe(false);
  });

  it('保留自定义 JSON 操作并拒绝非 JSON 值', () => {
    const parsed = PointMarkSchema.parse({
      ...point,
      properties: { placement: { adjustments: [{ kind: 'screen-nudge', dx: 4 }] } },
    });

    expect(parsed.properties?.placement?.adjustments).toEqual([{ kind: 'screen-nudge', dx: 4 }]);
    expect(
      PointMarkSchema.safeParse({
        ...point,
        properties: { placement: { adjustments: [{ kind: 'screen-nudge', callback: () => 1 }] } },
      }).success,
    ).toBe(false);
  });

  it('自定义操作的嵌套非 JSON 叶子定位到实际字段路径', () => {
    const result = CustomPositionAdjustmentSchema.safeParse({
      kind: 'screen-nudge',
      payload: { nested: [0, { bad: BigInt(1) }] },
    });

    expect(result.success).toBe(false);

    if (!result.success) expect(result.error.issues.at(0)?.path).toEqual(['payload']);
  });
});
