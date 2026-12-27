import { describe, expect, it } from 'vitest';
import { literal } from 'zod';

import { definePath, PathBaseSchema, PathSchema, resolvePathRegistry } from '../../../../../core/src';
import { StrokePathSchema } from '../../../../../core/src/schemas';
import { compileTestResult } from '../../../helpers/compilation';

const steps = [
  { type: 'step' as const, kind: 'move' as const, to: [0, 0] as [number, number] },
  { type: 'step' as const, kind: 'line' as const, to: [10, 0] as [number, number] },
];

describe('Path 全标的契约', () => {
  it('接受具有任何类型和 JSON 选项的开放路径宿主', () => {
    expect(
      PathSchema.safeParse({
        type: 'path',
        kind: 'custom',
        kindOptions: { nested: { enabled: true } },
        children: steps,
      }).success,
    ).toBe(true);
  });

  it('拒绝删除的顶级功能区字段', () => {
    expect(
      PathSchema.safeParse({
        type: 'path',
        kind: 'custom',
        ribbon: { width: 4 },
        children: steps,
      }).success,
    ).toBe(false);
  });

  it('PathSchema 双轨与 StrokePathSchema 共同拒绝缺步骤或携带 kindOptions 的内置描边', () => {
    expect(PathSchema.safeParse({ type: 'path', kind: 'stroke' }).success).toBe(false);
    expect(PathSchema.safeParse({ type: 'path', kind: 'stroke', kindOptions: {} }).success).toBe(false);
    expect(PathSchema.safeParse({ type: 'path', children: steps }).success).toBe(true);
    expect(StrokePathSchema.safeParse({ type: 'path', children: steps }).success).toBe(true);
    expect(StrokePathSchema.safeParse({ type: 'path', kind: 'stroke', kindOptions: {} }).success).toBe(false);
    expect(StrokePathSchema.safeParse({ type: 'path', kind: 'stroke' }).success).toBe(false);
  });

  it('在编译查找期间解析选定的完整主题 schema', () => {
    expect(() =>
      compileTestResult({
        version: 1,
        type: 'scene',
        children: [{ type: 'path', kind: 'stroke' }],
      }),
    ).toThrow(/Stroke paths require `children` steps/);
  });

  it('仅向自定义类型公开域中立路径服务', () => {
    let observed = false;
    const custom = definePath({
      name: 'service-probe',
      schema: PathBaseSchema,
      layout: context => {
        const commands = context.materializePath();
        observed =
          commands.length > 0 &&
          typeof context.materializePath === 'function' &&
          typeof context.layoutStroke === 'function' &&
          typeof context.layoutHostLabels === 'function' &&
          typeof context.layoutBoundaryLabels === 'function' &&
          !('appearance' in context) &&
          typeof context.round === 'function';
        return { boundsPoints: [], outputInput: undefined };
      },
      emit: context => {
        observed =
          observed &&
          !('materializePath' in context) &&
          context.appearance.color === 'red' &&
          context.appearance.fill === 'blue' &&
          context.appearance.blendMode === 'multiply' &&
          context.appearance.dashPattern !== undefined;

        return [];
      },
    });

    compileTestResult(
      {
        version: 1,
        type: 'scene',
        children: [
          {
            type: 'path',
            kind: 'service-probe',
            label: { text: 'host label' },
            marks: [{ position: 0.5, shape: 'missing-for-materialization' }],
            children: steps,
            style: { color: 'red', fill: 'blue', blendMode: 'multiply', dashPattern: [2, 1] },
          },
        ],
      },
      { paths: [custom] },
    );

    expect(observed).toBe(true);
  });

  it('保持内置描边的有效颜色，直到描边发射', () => {
    const compiled = compileTestResult({
      version: 1,
      type: 'scene',
      children: [
        {
          type: 'path',
          children: steps,
          style: { color: 'crimson' },
        },
      ],
    }).scene;
    const primitive = compiled.primitives.find(value => value.type === 'path');

    expect(primitive).toMatchObject({ type: 'path', stroke: 'crimson' });
  });

  it('使用 definition.name 作为独立于 schema 形状的注册表项', () => {
    const definition = definePath({
      name: 'named-key',
      schema: PathBaseSchema.extend({ kind: literal('custom') }),
      layout: () => null,
      emit: () => [],
    });

    expect(definition.name).toBe('named-key');
    expect(resolvePathRegistry([definition]).has('named-key')).toBe(true);
  });
});
