import { describe, expect, it } from 'vitest';

import { CustomCoordinateSchema, PlotCoordinateOperationSchema } from '../../src/schemas/coordinate';

describe('PlotCoordinateOperationSchema 自定义扩展与联合边界', () => {
  it('自定义 coordinate operation 透传开放 JSON 配置', () => {
    const operation = { type: 'arch', x: 'xScale', archHeight: 30, nested: { curve: 'sine' } };

    expect(PlotCoordinateOperationSchema.parse(operation)).toEqual(operation);
  });

  it('内置坐标系 type 仍走精确 schema 校验，不被自定义开放配置吞掉', () => {
    expect(() => PlotCoordinateOperationSchema.parse({ type: 'cartesian2D', x: 1, y: 'ys' })).toThrow();
    expect(() =>
      PlotCoordinateOperationSchema.parse({ type: 'polar2D', angle: 'a', radius: 'r', innerRadius: 2 }),
    ).toThrow();
  });

  it('自定义 coordinate type 禁止与内置类型冲突', () => {
    expect(() => CustomCoordinateSchema.parse({ type: 'cartesian2D' })).toThrow();
  });

  it('自定义 coordinate operation 拒绝非 JSON 配置值并将嵌套非法叶子定位到实际字段', () => {
    expect(CustomCoordinateSchema.safeParse({ type: 'arch', project: () => [0, 0] }).success).toBe(false);
    expect(CustomCoordinateSchema.safeParse({ type: 'arch', extra: undefined }).success).toBe(false);
    expect(CustomCoordinateSchema.safeParse({ type: 'arch', archHeight: Number.NaN }).success).toBe(false);
    expect(CustomCoordinateSchema.safeParse({ type: 'arch', archHeight: Infinity }).success).toBe(false);

    const nested = CustomCoordinateSchema.safeParse({
      type: 'arch',
      payload: { nested: [0, { bad: () => [0, 0] }] },
    });

    expect(nested.success).toBe(false);

    if (!nested.success) expect(nested.error.issues.at(0)?.path).toEqual(['payload']);
  });
});
