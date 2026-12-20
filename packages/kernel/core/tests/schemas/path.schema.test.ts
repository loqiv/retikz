import { describe, expect, it } from 'vitest';

import { PathLabelSchema, PathSchema, SceneSchema } from '../../src';
import { PathGeometrySchema, StrokePathSchema } from '../../src/schemas/path/path';

describe('路径能力输入边界', () => {
  it('开放宿主保留自定义参数，内置描边单独要求步骤且拒绝能力选项', () => {
    const custom = { type: 'path', kind: 'custom', kindOptions: { width: 12 } };
    expect(PathSchema.parse(custom)).toEqual(custom);

    const stroke = { type: 'path', children: [{ type: 'step', kind: 'move', to: [0, 0] }] };
    expect(StrokePathSchema.parse(stroke)).toEqual(stroke);
    expect(StrokePathSchema.safeParse({ type: 'path' }).success).toBe(false);
    expect(StrokePathSchema.safeParse({ ...stroke, kindOptions: {} }).success).toBe(false);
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
});
