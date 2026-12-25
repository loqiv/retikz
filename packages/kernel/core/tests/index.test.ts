import { describe, expect, it } from 'vitest';
import type { ZodType } from 'zod';
import { toJSONSchema } from 'zod';

import {
  BoundarySchema,
  BuiltinArrowShape,
  BuiltinMarkShape,
  BuiltinPatternShape,
  BuiltinShape,
  MarkShapeSchema,
  ShapeNameSchema,
  ShapeRefSchema,
} from '../src';
import { ArrowShapeSchema } from '../src/schemas/path/arrow';
import { PatternShapeNameSchema } from '../src/schemas/style/paint';

const expectOpenStringSchema = (schema: ZodType, values: ReadonlyArray<string>): void => {
  expect(toJSONSchema(schema)).toMatchObject({
    anyOf: [
      { type: 'string', enum: values },
      { type: 'string', minLength: 1 },
    ],
  });
};

describe('Core 注册表支持的开放字符串 schema', () => {
  it('公开内置形状词汇表而不关闭自定义名称', () => {
    expectOpenStringSchema(ShapeNameSchema, Object.values(BuiltinShape));
    expectOpenStringSchema(ArrowShapeSchema, Object.values(BuiltinArrowShape));
    expectOpenStringSchema(MarkShapeSchema, [...Object.values(BuiltinMarkShape), ...Object.values(BuiltinArrowShape)]);
    expectOpenStringSchema(PatternShapeNameSchema, Object.values(BuiltinPatternShape));
  });

  it('ShapeRefSchema 与 BoundarySchema 对内置名称暴露强类型 params 且保留自定义形状开放回退', () => {
    const shapeJson = JSON.stringify(toJSONSchema(ShapeRefSchema));
    expect(shapeJson).toContain('"circumscribe"');
    expect(shapeJson).toContain('"cornerRadius"');
    expect(shapeJson).toContain('"sides"');
    expect(shapeJson).toContain('"aspectRatio"');

    const boundaryJson = JSON.stringify(toJSONSchema(BoundarySchema));
    expect(boundaryJson).toContain('"fit"');
    expect(boundaryJson).toContain('"gap"');

    expect(ShapeRefSchema.safeParse({ type: 'ellipse', params: { circumscribe: 'diagonal' } }).success).toBe(false);
    expect(ShapeRefSchema.safeParse({ type: 'customShape', params: { customKey: 42 } }).success).toBe(true);
    expect(BoundarySchema.safeParse({ type: 'circle', params: { fit: 'bounds', gap: 4 } }).success).toBe(true);
    expect(BoundarySchema.safeParse({ type: 'circle', params: { unknownKey: 1 } }).success).toBe(false);
    expect(BoundarySchema.safeParse({ type: 'customBoundary', params: { anyKey: 'ok' } }).success).toBe(true);
  });
});
