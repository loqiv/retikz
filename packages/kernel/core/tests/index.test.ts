import { describe, expect, it } from 'vitest';
import type { ZodType } from 'zod';
import { boolean, literal, number, strictObject, toJSONSchema } from 'zod';

import * as core from '../src';
import { BoundarySchema, BuiltinArrowShape, BuiltinMarkShape, BuiltinShape } from '../src';
import { MarkShapeSchema, ShapeNameSchema, ShapeRefSchema } from '../src/schemas';
import { ArrowShapeSchema } from '../src/schemas/path/arrow';

const expectOpenStringSchema = (schema: ZodType, values: ReadonlyArray<string>): void => {
  expect(toJSONSchema(schema)).toMatchObject({
    anyOf: [{ type: 'string', enum: values }, { type: 'string' }],
  });
};

describe('Core 注册表支持的开放字符串 schema', () => {
  it('公开内置形状词汇表而不关闭自定义名称', () => {
    expectOpenStringSchema(ShapeNameSchema, Object.values(BuiltinShape));
    expectOpenStringSchema(ArrowShapeSchema, Object.values(BuiltinArrowShape));
    expectOpenStringSchema(MarkShapeSchema, [...Object.values(BuiltinMarkShape), ...Object.values(BuiltinArrowShape)]);
  });

  it('根入口不暴露已删除的 PatternShapeNameSchema 及内部装配子 Schema', () => {
    for (const removed of [
      'PatternShapeNameSchema',
      'ShapeRefSchema',
      'ShapeNameSchema',
      'BoundaryRefSchema',
      'LinesPatternPaintSchema',
      'MarkShapeSchema',
      'MarkStyleSchema',
      'StrokeDashPatternSchema',
      'NodeStrokeSchema',
      'PathLineCapSchema',
      'PathLineJoinSchema',
    ]) {
      expect(core).not.toHaveProperty(removed);
    }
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

describe('包根类与复合默认通道', () => {
  it('保留 IR 各级精确模板键、内置通道和有效节点默认值', () => {
    const name: core.IRClassName = 'card';
    const value: core.IRClassValue = [name, 'hint', name];
    const key: core.CompositeDefaultKey = 'test:card';
    const defaults: core.IRStyleDefaults = { node: { style: { textColor: 'contrast' } }, [key]: { border: true } };
    const classes: core.IRThemeClasses = { [name]: defaults };
    const theme: core.IRTheme = { classes };
    const local: core.IRScopeDefaults = { reset: ['node', key], 'my.ns:card': { border: false } };
    const scope: core.IRScopeProperties = { class: value, defaults: local };
    const scene: core.IRScene = {
      type: 'scene',
      version: 1,
      theme,
      children: [{ type: 'scope', ...scope, children: [] }],
    };
    const resolved = core.resolveTheme(scene.theme);
    const inherited = core.resolveScopeInheritance(scope, core.createRootScopeInheritance(resolved));
    const effective = core.resolveEffectiveNodeDefaults(
      { class: name },
      { theme: resolved, scopeDefaults: inherited.defaults },
    );
    expect(effective.node?.style.textColor).toBe('contrast');
    expect(core.dedupeClassNames(value)).toEqual(['card', 'hint']);
    expect(core.readOwnCompositeDefaults(effective.composites, key)).toHaveLength(2);
    expect(core.readOwnCompositeDefaults(effective.composites, undefined)).toEqual([]);
    expect(core.ScopeResetSchema.parse(['node', key])).toEqual(['node', key]);
    expect(() => core.assertClassValue('a b', ['children', 0, 'class'])).toThrow(/\[.*"a", "b".*\]/);

    const invalidStyleDefaults: ReadonlyArray<unknown> = [
      { nodes: {} },
      { styles: {} },
      { reset: true },
      { block: {} },
      { node: { style: { strokeWidth: false } } },
    ];
    for (const invalid of invalidStyleDefaults) {
      expect(core.StyleDefaultsSchema.safeParse(invalid).success).toBe(false);
    }
    expect(core.ScopeDefaultsSchema.safeParse({ reset: ['nodes'] }).success).toBe(false);
  });

  it('从校验器推导回调和派生作用域的默认层，允许与无默认通道的定义混合注册', () => {
    const defaultsSchema = strictObject({ border: boolean().optional() });
    const card = core.defineComposite({
      namespace: 'test',
      type: 'card',
      schema: strictObject({ namespace: literal('test'), type: literal('card') }),
      defaultsSchema,
      artifactSchema: strictObject({ count: number() }),
      prepare: (ir, context, memo?: { previous: number }) => {
        void context.withScope({ class: 'zone' }).compositeDefaults;
        return { ir, count: memo?.previous ?? 0 };
      },
      layout: (structure, _request, context) => {
        const readSharedAccent = (ctx: core.CompositeContext): string => ctx.theme.tokens.color.emphasis.primary;
        const readSharedLayout = (ctx: core.CompositeLayoutContext): ReadonlyArray<string> => ctx.classes;
        void readSharedAccent(context);
        void readSharedLayout(context);
        void context.withScope({ defaults: { reset: ['test:card'] } }).compositeDefaults;
        return {
          kind: 'layout',
          layout: { allocationBounds: { x: 0, y: 0, width: 1, height: 1 }, outputInput: structure.count },
        };
      },
      compose: (structure, _selected, context) => {
        void context.withScope({ class: ['zone'] }).compositeDefaults;
        return { children: [], artifact: { count: structure.count }, memo: { previous: structure.count } };
      },
    });
    const plain = core.defineComposite({
      namespace: 'test',
      type: 'plain',
      schema: strictObject({ namespace: literal('test'), type: literal('plain') }),
      prepare: () => undefined,
      layout: () => ({
        kind: 'layout',
        layout: { allocationBounds: { x: 0, y: 0, width: 1, height: 1 }, outputInput: undefined },
      }),
      compose: () => ({ children: [] }),
    });
    const registry = core.resolveCompositeRegistry([plain, card]);
    const binding = core.bindComposite({ namespace: 'test', type: 'card', class: 'tag' }, registry);
    if (binding.kind !== 'compile') throw new Error('Missing card binding');
    expect(binding.defaultsSchema).toBe(defaultsSchema);
    expect(binding.artifactSchema).toBe(card.artifactSchema);
    const theme = core.resolveTheme({ defaults: { 'test:card': { border: true } } }, ['theme'], undefined, registry);
    const inherited = core.resolveScopeInheritance(
      { defaults: { 'test:card': { border: false } } },
      core.createRootScopeInheritance(theme),
      registry,
      ['children', 0],
    );
    expect(core.readOwnCompositeDefaults(inherited.defaults.composites, 'test:card')).toEqual([
      { border: true },
      { border: false },
    ]);
    const plainBinding = core.bindComposite({ namespace: 'test', type: 'plain', class: 'tag' }, registry);
    if (plainBinding.kind !== 'compile') throw new Error('Missing plain binding');
    expect(core.resolveComposite(plainBinding, ['children', 0]).ir).toEqual({ namespace: 'test', type: 'plain' });
    expect(() =>
      core.resolveComposite({ ...plainBinding, source: { ...plainBinding.source, class: 'a b' } }, ['children', 0]),
    ).toThrow(expect.objectContaining({ details: expect.objectContaining({ irPath: ['children', 0, 'class'] }) }));
    expect(core.readOwnCompositeDefaults(inherited.defaults.composites, 'test:plain')).toEqual([]);
  });
});
