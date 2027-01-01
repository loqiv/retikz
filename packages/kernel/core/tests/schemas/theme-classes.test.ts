import { describe, expect, it } from 'vitest';
import { toJSONSchema } from 'zod';

import {
  ClassNameSchema,
  ClassValueSchema,
  CompositeDefaultKeySchema,
  CoordinateSchema,
  SceneSchema,
  ScopeDefaultsSchema,
  ScopeResetSchema,
  StyleDefaultsSchema,
  ThemeClassesSchema,
  assertClassValue,
} from '../../src';
import { CLASS_NAME_PATTERN, COMPOSITE_DEFAULT_KEY_PATTERN } from '../../src/schemas/theme/class';

const invalidKeys = ['nodes', 'styles', 'block', 'a:b:c', ':a', 'a:', 'a :b', 'a:$b', '__proto__'];
const elements = [
  { type: 'node' },
  { type: 'path', children: [{ type: 'step', kind: 'rectangle', from: [0, 0], to: [2, 3] }] },
  { type: 'scope', children: [] },
  { type: 'card', namespace: 'test' },
];

describe('类声明与保留键', () => {
  it('四种元素支持单名和有序数组，坐标不支持 class', () => {
    const names = ['service', 'danger-zone', 'a/b', 'constructor', 'toString'];
    const children = elements.flatMap(element => [
      { ...element, class: names },
      { ...element, class: 'service' },
    ]);
    const classes = Object.fromEntries(names.map(name => [name, { node: { rotate: 10 } }]));
    const scene = SceneSchema.parse({ type: 'scene', version: 1, theme: { classes }, children });
    expect(scene.theme?.classes).toEqual(classes);
    expect(scene.children).toMatchObject(children);
    expect(
      CoordinateSchema.safeParse({ type: 'coordinate', id: 'c', position: [0, 0], class: 'service' }).success,
    ).toBe(false);
  });

  it.each(['', '  ', 'a b', 'a.b', '$a', '__proto__'])('拒绝非法类名 %j 及同名自有键', name => {
    expect(ClassNameSchema.safeParse(name).success).toBe(false);
    expect(ThemeClassesSchema.safeParse({ [name]: {} }).success).toBe(false);
    for (const element of elements) {
      const child = { ...element, class: name };
      expect(SceneSchema.safeParse({ type: 'scene', version: 1, children: [child] }).success).toBe(false);
    }
  });

  it('保留数组下标与多类声明建议，业务 class 也须遵循同一契约', () => {
    const value = ['ok', 'a b'];
    const result = ClassValueSchema.safeParse(value);
    expect(result.error?.message).toContain('array');
    expect(result.error?.message).toContain('1');
    expect(() => assertClassValue(value, ['children', 2, 'class'])).toThrow(
      expect.objectContaining({
        message: expect.stringContaining('["a", "b"]'),
        details: expect.objectContaining({ fieldPath: ['children', 2, 'class', 1] }),
      }),
    );
    expect(
      SceneSchema.safeParse({ type: 'scene', version: 1, children: [{ namespace: 'test', type: 'card', class: 2 }] })
        .success,
    ).toBe(false);
  });
});

describe('复合默认通道在三处使用相同键约束', () => {
  it('支持带点的命名空间和混合 reset，根主题与类体不能携带 reset', () => {
    const defaults = {
      style: { opacity: 0.5 },
      node: { rotate: 2 },
      position: { distance: 3 },
      path: { style: { strokeWidth: 4 } },
      'my.ns:card': { border: { width: 5 } },
      'test:card': { enabled: false },
    };
    const local = { ...defaults, reset: ['node', 'test:card'] };
    const scene = {
      type: 'scene',
      version: 1,
      theme: { defaults, classes: { card: defaults } },
      children: [{ type: 'scope', children: [{ type: 'scope', defaults: local, children: [] }] }],
    };
    expect(SceneSchema.parse(scene)).toMatchObject(scene);
    for (const reset of [false, true, ['node', 'test:card']]) {
      expect(ScopeResetSchema.parse(reset)).toEqual(reset);
      expect(ScopeDefaultsSchema.parse({ reset })).toEqual({ reset });
      const styleResult = StyleDefaultsSchema.safeParse({ reset });
      expect(styleResult.success).toBe(false);
      expect(styleResult.error?.issues).toHaveLength(1);
      expect(ThemeClassesSchema.safeParse({ card: { reset } }).success).toBe(false);
    }
    const invalidReset = ScopeResetSchema.safeParse(['nodes']);
    expect(invalidReset.success).toBe(false);
    expect(invalidReset.error?.issues[0]?.message).toContain('"position"');
    expect(invalidReset.error?.issues[0]?.message).toContain('"namespace:type"');
  });

  it.each(invalidKeys)('拒绝未知或格式错误的键 %s，含原始 JSON 的自有原型键', key => {
    const defaults = { [key]: {} };
    expect(CompositeDefaultKeySchema.safeParse(key).success).toBe(false);
    expect(StyleDefaultsSchema.safeParse(defaults).success).toBe(false);
    expect(ThemeClassesSchema.safeParse({ card: defaults }).success).toBe(false);
    expect(ScopeDefaultsSchema.safeParse(defaults).success).toBe(false);
    expect(ScopeDefaultsSchema.safeParse({ reset: [key] }).success).toBe(false);
  });

  it('复合通道仅接受 JSON 对象', () => {
    for (const layer of [[], null, 1, { value: () => 2 }]) {
      expect(StyleDefaultsSchema.safeParse({ 'test:card': layer }).success).toBe(false);
    }
  });
});

type SchemaNode = {
  $ref?: string;
  properties?: Record<string, SchemaNode>;
  additionalProperties?: boolean | SchemaNode;
  propertyNames?: SchemaNode;
  patternProperties?: Record<string, SchemaNode>;
  anyOf?: Array<SchemaNode>;
  items?: SchemaNode;
  pattern?: string;
};

it.each([
  ['default', undefined],
  ['input-reused-ref', { io: 'input' as const, reused: 'ref' as const }],
])('Scene JSON Schema (%s) 在同一对象内同时约束根默认值、类体、递归 Scope 与混合 reset', (_mode, options) => {
  const json = toJSONSchema(SceneSchema, options);
  const root = json as SchemaNode & { $defs?: Record<string, SchemaNode> };
  const follow = (schema: SchemaNode): SchemaNode =>
    schema.$ref ? follow(root.$defs![schema.$ref.slice('#/$defs/'.length)]) : schema;
  const theme = follow(root.properties!.theme);
  const classes = follow(theme.properties!.classes);
  const child = follow(follow(root.properties!.children).items!);
  const scope = child
    .anyOf!.flatMap(variant => follow(variant).anyOf ?? [variant])
    .map(follow)
    .find(variant => variant.properties?.defaults !== undefined)!;
  const local = follow(scope.properties!.defaults);
  const global = follow(theme.properties!.defaults);
  const body = follow(classes.additionalProperties as SchemaNode);
  expect(follow(classes.propertyNames!)).toMatchObject({
    pattern: CLASS_NAME_PATTERN.source,
    not: { const: '__proto__' },
  });
  expect(COMPOSITE_DEFAULT_KEY_PATTERN.source).toBe('^[^:\\s$]+:[^:\\s$]+$');
  for (const schema of [global, body, local]) {
    // Draft 2020-12: additionalProperties: false 必须与 properties / patternProperties 位于同一 Schema 对象，不跨 $ref
    expect(schema.$ref).toBeUndefined();
    expect(schema.properties).toBeDefined();
    expect(schema.additionalProperties).toBe(false);
    expect(schema.patternProperties).toEqual({ [COMPOSITE_DEFAULT_KEY_PATTERN.source]: { type: 'object' } });
    const pattern = new RegExp(Object.keys(schema.patternProperties!)[0]);
    for (const key of invalidKeys) {
      expect(Object.hasOwn(schema.properties!, key) || pattern.test(key)).toBe(false);
    }
    expect(pattern.test('my.ns:card')).toBe(true);
  }
  expect(global.properties).not.toHaveProperty('reset');
  expect(body.properties).not.toHaveProperty('reset');
  const reset = follow(local.properties!.reset);
  const items = reset.anyOf!.map(follow).find(variant => variant.items !== undefined)!.items!;
  expect(follow(items).anyOf!.map(follow)).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ enum: expect.arrayContaining(['node', 'position', 'path']) }),
      expect.objectContaining({ pattern: COMPOSITE_DEFAULT_KEY_PATTERN.source }),
    ]),
  );
});
