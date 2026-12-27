import { describe, expect, it } from 'vitest';
import { toJSONSchema } from 'zod';

import {
  BendStepSchema,
  ClipSchema,
  CustomPathSchema,
  PathLabelSchema,
  PathSchema,
  SceneSchema,
  StrokePathSchema,
} from '../../src';
import {
  CustomBoundaryRefSchema,
  CustomPatternPaintSchema,
  CustomShapeRefSchema,
  PolygonShapeParamsSchema,
} from '../../src/schemas';
import { PathGeometrySchema } from '../../src/schemas/path/path';

describe('路径能力输入边界', () => {
  it('PathSchema 采用双轨联合：内置描边要求步骤且拒绝 kindOptions，自定义分支要求非 stroke kind', () => {
    const custom = { type: 'path', kind: 'custom', kindOptions: { width: 12 } };
    expect(PathSchema.parse(custom)).toEqual(custom);
    expect(PathSchema.safeParse({ type: 'path' }).success).toBe(false);
    expect(PathSchema.safeParse({ type: 'path', kind: 'stroke' }).success).toBe(false);
    expect(PathSchema.safeParse({ type: 'path', kind: 'stroke', kindOptions: {} }).success).toBe(false);

    const stroke = {
      type: 'path',
      children: [
        { type: 'step', kind: 'move', to: [0, 0] },
        { type: 'step', kind: 'line', to: [10, 0] },
      ],
    };
    expect(PathSchema.parse(stroke)).toEqual(stroke);
    expect(StrokePathSchema.parse(stroke)).toEqual(stroke);
    expect(StrokePathSchema.safeParse({ type: 'path' }).success).toBe(false);
    expect(
      StrokePathSchema.safeParse({ type: 'path', children: [{ type: 'step', kind: 'move', to: [0, 0] }] }).success,
    ).toBe(false);
    expect(StrokePathSchema.safeParse({ ...stroke, kindOptions: {} }).success).toBe(false);
  });

  it('StrokePathSchema 原生可导出 JSON Schema 且 5 处自定义分支导出 not.enum 内置名排除', () => {
    const strokeJson = toJSONSchema(StrokePathSchema, { io: 'input' });
    expect(strokeJson).toMatchObject({
      type: 'object',
      required: expect.arrayContaining(['type', 'children']),
    });

    const customShapeJson = toJSONSchema(CustomShapeRefSchema, { io: 'input' }) as {
      properties: Record<string, unknown>;
    };
    expect(customShapeJson.properties.type).toMatchObject({
      not: { enum: ['rectangle', 'circle', 'ellipse', 'diamond', 'polygon'] },
    });

    const customBoundaryJson = toJSONSchema(CustomBoundaryRefSchema, { io: 'input' }) as {
      properties: Record<string, unknown>;
    };
    expect(customBoundaryJson.properties.type).toMatchObject({
      not: { enum: ['shape', 'rectangle', 'circle', 'ellipse', 'diamond', 'polygon'] },
    });

    const customClipJson = toJSONSchema(ClipSchema.options[1], { io: 'input' }) as {
      properties: Record<string, unknown>;
    };
    expect(customClipJson.properties.kind).toMatchObject({
      not: { enum: ['rect'] },
    });

    const customPatternJson = toJSONSchema(CustomPatternPaintSchema, { io: 'input' }) as {
      properties: Record<string, unknown>;
    };
    expect(customPatternJson.properties.shape).toMatchObject({
      not: { enum: ['lines', 'dots', 'grid'] },
    });

    const customPathJson = toJSONSchema(CustomPathSchema, { io: 'input' }) as {
      properties: Record<string, unknown>;
    };
    expect(customPathJson.properties.kind).toMatchObject({
      not: { enum: ['stroke'] },
    });
  });

  it('独立 rectangle 步骤通过 SceneSchema 与 PathGeometrySchema，而独立 move 仍被拒绝', () => {
    const soloRectScene = {
      version: 1,
      type: 'scene',
      children: [
        {
          type: 'path',
          children: [{ type: 'step', kind: 'rectangle', from: [0, 0], to: [100, 50] }],
        },
      ],
    };
    expect(SceneSchema.safeParse(soloRectScene).success).toBe(true);
    expect(
      PathGeometrySchema.safeParse({
        children: [{ type: 'step', kind: 'rectangle', from: [0, 0], to: [100, 50] }],
      }).success,
    ).toBe(true);
    expect(
      PathGeometrySchema.safeParse({
        children: [{ type: 'step', kind: 'move', to: [0, 0] }],
      }).success,
    ).toBe(false);
  });

  it('PathLabelSchema 解析不提前注入 positionMode 默认值，保留 Scope 继承语义', () => {
    const parsedLabel = PathLabelSchema.parse({ text: 'A' });
    expect(parsedLabel.positionMode).toBeUndefined();

    const parsedScene = SceneSchema.parse({
      version: 1,
      type: 'scene',
      children: [
        {
          type: 'scope',
          defaults: { path: { label: { positionMode: 'length' } } },
          children: [
            {
              type: 'path',
              children: [
                { type: 'step', kind: 'move', to: [0, 0] },
                { type: 'step', kind: 'line', to: [100, 0] },
              ],
              label: { text: 'mid', position: 0.5 },
            },
          ],
        },
      ],
    });
    const scope = parsedScene.children[0];
    if (scope.type !== 'scope' || !Array.isArray(scope.children)) throw new Error('expected scope');
    const path = scope.children[0] as { type?: string; label?: unknown };
    if (path.type !== 'path') throw new Error('expected path');
    expect(path.label).toEqual({ text: 'mid', position: 0.5 });
  });

  it('BendStepSchema 结构互斥区分对称弯曲与切线弯曲，拒绝混写或裸 looseness', () => {
    expect(BendStepSchema.parse({ type: 'step', kind: 'bend', to: [10, 0] })).toEqual({
      type: 'step',
      kind: 'bend',
      to: [10, 0],
    });
    expect(
      BendStepSchema.parse({ type: 'step', kind: 'bend', to: [10, 0], bendDirection: 'right', bendAngle: 45 }),
    ).toEqual({ type: 'step', kind: 'bend', to: [10, 0], bendDirection: 'right', bendAngle: 45 });
    expect(
      BendStepSchema.parse({ type: 'step', kind: 'bend', to: [10, 0], outAngle: 30, inAngle: 150, looseness: 1.5 }),
    ).toEqual({ type: 'step', kind: 'bend', to: [10, 0], outAngle: 30, inAngle: 150, looseness: 1.5 });
    expect(BendStepSchema.parse({ type: 'step', kind: 'bend', to: [10, 0], inAngle: 120 })).toEqual({
      type: 'step',
      kind: 'bend',
      to: [10, 0],
      inAngle: 120,
    });
    expect(
      BendStepSchema.safeParse({ type: 'step', kind: 'bend', to: [10, 0], bendDirection: 'left', outAngle: 30 })
        .success,
    ).toBe(false);
    expect(BendStepSchema.safeParse({ type: 'step', kind: 'bend', to: [10, 0], looseness: 2 }).success).toBe(false);
  });

  it('PolygonShapeParamsSchema 结构互斥区分正多边形与四边扁菱形', () => {
    expect(PolygonShapeParamsSchema.parse({})).toEqual({ sides: 6 });
    expect(PolygonShapeParamsSchema.parse({ sides: 5, rotate: 18 })).toEqual({ sides: 5, rotate: 18 });
    expect(PolygonShapeParamsSchema.parse({ sides: 4, aspectRatio: 1.5 })).toEqual({ sides: 4, aspectRatio: 1.5 });
    expect(PolygonShapeParamsSchema.parse({ sides: 4, aspectRatio: 1.5, rotate: 0 })).toEqual({
      sides: 4,
      aspectRatio: 1.5,
      rotate: 0,
    });
    expect(PolygonShapeParamsSchema.safeParse({ sides: 5, aspectRatio: 1.5 }).success).toBe(false);
    expect(PolygonShapeParamsSchema.safeParse({ sides: 4, aspectRatio: 1.5, rotate: 45 }).success).toBe(false);
  });
});
