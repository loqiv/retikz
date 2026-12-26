import { describe, expect, it } from 'vitest';
import { toJSONSchema } from 'zod';

import { PaintSchema, PatternPaintSchema } from '../../src/schemas';

describe('PaintSchema — 图案', () => {
  it('内置 lines / dots / grid 图案各自只接受专属 params 分支，拒绝错配或旧顶层字段', () => {
    const linesInput = {
      kind: 'pattern' as const,
      shape: 'lines' as const,
      params: {
        lineStyleCycle: {
          period: 4,
          overrides: [
            { index: 0, style: { strokeWidth: 3 } },
            { index: 3, style: { dashed: false, dotted: false } },
          ],
        },
      },
    };
    expect(PaintSchema.parse(linesInput)).toEqual(linesInput);

    const dotsInput = { kind: 'pattern' as const, shape: 'dots' as const, params: { radius: 2.5 } };
    expect(PaintSchema.parse(dotsInput)).toEqual(dotsInput);

    const gridInput = {
      kind: 'pattern' as const,
      shape: 'grid' as const,
      params: { horizontalStyle: { color: 'red' }, verticalStyle: { dashed: true } },
    };
    expect(PaintSchema.parse(gridInput)).toEqual(gridInput);

    const customInput = {
      kind: 'pattern' as const,
      shape: 'customHatch',
      params: { density: 3, alternate: true },
    };
    expect(PaintSchema.parse(customInput)).toEqual(customInput);

    // 拒绝内置图案错配其他图案的 params 或把专属字段放回顶层
    expect(
      PaintSchema.safeParse({
        kind: 'pattern',
        shape: 'grid',
        params: { lineStyleCycle: { period: 2, overrides: [{ index: 0, style: {} }] } },
      }).success,
    ).toBe(false);
    expect(PaintSchema.safeParse({ kind: 'pattern', shape: 'lines', params: { radius: 2 } }).success).toBe(false);
    expect(PaintSchema.safeParse({ kind: 'pattern', shape: 'dots', radius: 2 }).success).toBe(false);
    expect(PaintSchema.safeParse({ kind: 'pattern', shape: 'grid', horizontalStyle: { color: 'red' } }).success).toBe(
      false,
    );

    // 校验可导出静态 JSON Schema
    const jsonSchema = toJSONSchema(PatternPaintSchema, { unrepresentable: 'any' });
    expect(jsonSchema).toBeDefined();
  });
});

describe('外部图案输入的线型约束', () => {
  it.each([
    ['越界 index', { period: 3, overrides: [{ index: 3, style: {} }] }],
    [
      '重复 index',
      {
        period: 3,
        overrides: [
          { index: 1, style: {} },
          { index: 1, style: { dashed: true } },
        ],
      },
    ],
  ])('拒绝非法 lineStyleCycle override：%s', (_label, lineStyleCycle) => {
    const result = PaintSchema.safeParse({ kind: 'pattern', shape: 'lines', params: { lineStyleCycle } });

    expect(result.success).toBe(false);
  });
});
