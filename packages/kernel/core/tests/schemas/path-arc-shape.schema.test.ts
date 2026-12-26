import { describe, expect, it } from 'vitest';
import { toJSONSchema } from 'zod';

import { CirclePathStepSchema, EllipsePathStepSchema, StepSchema } from '../../src/schemas';

describe.each([
  { kind: 'circlePath', radius: 10, schema: CirclePathStepSchema },
  { kind: 'ellipsePath', radius: { x: 12, y: 8 }, schema: EllipsePathStepSchema },
])('$kind 的局部角度约束', ({ kind, radius, schema }) => {
  const base = { type: 'step', kind, radius };

  it('独立与聚合入口均允许整圈和成对角度', () => {
    const partial = { ...base, startAngle: 0, endAngle: 180, closed: 'sector' };
    for (const entry of [schema, StepSchema]) {
      expect(entry.parse(base)).toEqual(base);
      expect(entry.parse({ ...base, closed: 'closed' })).toEqual({ ...base, closed: 'closed' });
      expect(entry.parse(partial)).toEqual(partial);
    }
  });

  it('独立与聚合入口均结构化拒绝缺角或整圈非法闭合模式', () => {
    for (const entry of [schema, StepSchema]) {
      expect(entry.safeParse({ ...base, startAngle: 0 }).success).toBe(false);
      expect(entry.safeParse({ ...base, endAngle: 180 }).success).toBe(false);
      expect(entry.safeParse({ ...base, closed: 'open' }).success).toBe(false);
      expect(entry.safeParse({ ...base, closed: 'sector' }).success).toBe(false);
    }
  });

  it('角度存在时拒绝整圈闭合模式，并在 JSON Schema 中通过互斥分支表达', () => {
    for (const entry of [schema, StepSchema]) {
      expect(entry.safeParse({ ...base, startAngle: 0, endAngle: 180, closed: 'closed' }).success).toBe(false);
    }
    const jsonSchema = toJSONSchema(schema) as { anyOf?: Array<{ required?: Array<string> }> };
    expect(jsonSchema.anyOf).toHaveLength(2);
    expect(
      jsonSchema.anyOf?.some(branch => branch.required?.includes('startAngle') && branch.required.includes('endAngle')),
    ).toBe(true);
  });
});
