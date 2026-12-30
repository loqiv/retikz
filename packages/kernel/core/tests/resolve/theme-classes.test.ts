import type { JsonObject } from '@retikz/foundation';
import { describe, expect, it } from 'vitest';
import { boolean, literal, strictObject, string } from 'zod';

import {
  DEFAULT_CANONICAL_THEME,
  RetikzCoreError,
  ShadowValueSchema,
  StrokeWidthSchema,
  createRootScopeInheritance,
  defineComposite,
  defineTheme,
  isFatalProbeError,
  isLayoutProbeRecoverableError,
  mergeThemes,
  readOwnCompositeDefaults,
  resolveCompositeRegistry,
  resolveScopeInheritance,
  resolveTheme,
  resolveThemeRegistry,
} from '../../src';
import type { CompositeDefaultKey, IRStyleDefaults, IRTheme, ThemeOverrides } from '../../src';
import { resolveClassStyleDefaults } from '../../src/resolve/style';

const card = defineComposite({
  namespace: 'test',
  type: 'card',
  schema: strictObject({ namespace: literal('test'), type: literal('card') }),
  defaultsSchema: strictObject({ fill: string().optional(), border: boolean().optional() }),
  prepare: () => undefined,
  layout: () => ({
    kind: 'layout',
    layout: { allocationBounds: { x: 0, y: 0, width: 0, height: 0 }, outputInput: undefined },
  }),
  compose: () => ({ children: [] }),
});

const plain = defineComposite({
  namespace: 'test',
  type: 'plain',
  schema: strictObject({ namespace: literal('test'), type: literal('plain') }),
  prepare: () => undefined,
  layout: () => ({
    kind: 'layout',
    layout: { allocationBounds: { x: 0, y: 0, width: 0, height: 0 }, outputInput: undefined },
  }),
  compose: () => ({ children: [] }),
});

const registry = resolveCompositeRegistry([card, plain]);
const themes = (external: ThemeOverrides) =>
  resolveThemeRegistry([defineTheme({ name: 'shared', resolve: () => external })]);

const expectFatalContract = (resolve: () => unknown, details: object, hint?: string) => {
  try {
    resolve();
    expect.unreachable('Expected invalid theme or composite defaults');
  } catch (error) {
    expect(error).toBeInstanceOf(RetikzCoreError);
    expect(error).toMatchObject({ code: 'CORE_CONTRACT_ERROR', details });
    expect(isFatalProbeError(error)).toBe(true);
    expect(isLayoutProbeRecoverableError(error)).toBe(false);
    if (hint !== undefined) expect(String(error)).toContain(hint);
  }
};

describe('类表的来源、原型键和合并顺序', () => {
  it('默认主题复用冻结空表，原型属性未声明时不参与合并', () => {
    const light = DEFAULT_CANONICAL_THEME;
    const dark = resolveTheme({ mode: 'dark' });
    expect(light.classes).toEqual({});
    expect(Object.isFrozen(light.classes)).toBe(true);
    expect(dark.classes).toBe(light.classes);
    expect(resolveClassStyleDefaults(['constructor', 'toString'], light.classes, light.defaults)).toBe(light.defaults);
    const inherited = Object.create({ 'test:card': [{ border: true }] });
    const missing = readOwnCompositeDefaults(inherited, 'test:card');
    expect(missing).toEqual([]);
    expect(Object.isFrozen(missing)).toBe(true);
    expect(readOwnCompositeDefaults(undefined, 'test:card')).toBe(missing);
  });

  it('自有 constructor 与 toString 跨外部和内联生效，未声明的类不污染默认值', () => {
    const constructorClass: IRStyleDefaults = { node: { style: { fill: 'red' } } };
    const theme = resolveTheme(
      { name: 'shared', classes: { constructor: { node: { rotate: 15 } } } },
      undefined,
      themes({ classes: { constructor: constructorClass, toString: { node: { rotate: 5 } } } }),
    );
    const resolved = resolveClassStyleDefaults(['toString', 'tag', 'constructor'], theme.classes);
    expect(resolved.node).toMatchObject({ geometry: { rotate: 15 }, style: { fill: 'red' } });
    expect(resolveClassStyleDefaults('toString', theme.classes).node?.geometry.rotate).toBe(5);
  });

  it('原始主题整对象替换同键层，规范主题按来源保留层，内置通道递归合并', () => {
    const first: IRStyleDefaults = {
      node: { style: { font: { size: 18 }, fill: 'red' } },
      'test:card': { border: true },
    };
    const second: IRStyleDefaults = { node: { style: { fill: 'blue' } }, 'test:card': { fill: 'blue' } };
    const external = { defaults: first, classes: { base: {}, card: first } };
    const inline = { defaults: second, classes: { danger: {}, card: second } };
    const raw = mergeThemes(external, inline);
    const merged = { node: { style: { font: { size: 18 }, fill: 'blue' } }, 'test:card': { fill: 'blue' } };
    expect(raw).toEqual({ defaults: merged, classes: { base: {}, card: merged, danger: {} } });
    const resolved = resolveTheme({ name: 'shared', ...inline }, undefined, themes(external), registry);
    expect(Object.keys(resolved.classes).sort()).toEqual(['base', 'card', 'danger']);
    expect(Object.isFrozen(resolved.classes)).toBe(true);
    expect(Object.isFrozen(resolved.classes.card)).toBe(true);
    for (const defaults of [resolved.defaults, resolved.classes.card]) {
      expect(defaults.node?.style).toMatchObject(merged.node.style);
      expect(defaults.composites?.['test:card']).toEqual([{ border: true }, { fill: 'blue' }]);
      expect(Object.isFrozen(defaults.composites?.['test:card'])).toBe(true);
    }
    expect(Object.isFrozen(second['test:card'])).toBe(false);
  });

  it.each(['a b', '__proto__', 'x.y'])('外部、内联和嵌套原始主题保留非法键 %j 的路径', name => {
    const source = { classes: { [name]: {} } };
    const fieldPath = ['theme', 'classes', name];
    expectFatalContract(
      () => resolveTheme({ name: 'shared' }, undefined, themes(source)),
      { fieldPath, name: 'shared' },
      name === 'a b' ? '["a", "b"]' : undefined,
    );
    for (const run of [() => resolveTheme(source), () => mergeThemes(source, { classes: { other: {} } })]) {
      expect(run).toThrow(expect.objectContaining({ details: expect.objectContaining({ fieldPath }) }));
    }
  });

  it('外部类体非法时保留主题名和完整路径', () => {
    const source = { classes: { unused: { node: { style: { strokeWidth: -1 } } } } };
    expectFatalContract(() => resolveTheme({ name: 'shared' }, undefined, themes(source)), {
      name: 'shared',
      fieldPath: ['theme', 'classes', 'unused', 'node', 'style', 'strokeWidth'],
    });
  });
});

describe('复合默认通道校验与继承屏障', () => {
  it('离线调用和原始合并也拒绝模板类型仍允许的非法键与非法 reset 复合键', () => {
    const defaults = { 'my:ns:card': {} };
    expectFatalContract(() => resolveTheme({ defaults }), { irPath: ['theme', 'defaults', 'my:ns:card'] });
    expectFatalContract(() => mergeThemes({ classes: { card: defaults } }, { classes: { card: {} } }), {
      irPath: ['theme', 'classes', 'card', 'my:ns:card'],
    });
    expectFatalContract(() => resolveScopeInheritance({ defaults }), { irPath: ['defaults', 'my:ns:card'] });
    expectFatalContract(() => resolveScopeInheritance({ defaults: { reset: ['my:ns:card'] } }), {
      irPath: ['defaults', 'reset', 0],
    });
  });

  it('复用 Core 联合视觉 Schema 的 defaultsSchema 解包精确子路径与 Token 建议，未注册时列出可用键', () => {
    const visual = defineComposite({
      namespace: 'test',
      type: 'visual',
      schema: strictObject({ namespace: literal('test'), type: literal('visual') }),
      defaultsSchema: strictObject({
        strokeWidth: StrokeWidthSchema.optional(),
        shadow: ShadowValueSchema.optional(),
      }),
      prepare: () => undefined,
      layout: () => ({
        kind: 'layout',
        layout: { allocationBounds: { x: 0, y: 0, width: 0, height: 0 }, outputInput: undefined },
      }),
      compose: () => ({ children: [] }),
    });
    const visualRegistry = resolveCompositeRegistry([card, visual, plain]);
    expectFatalContract(
      () =>
        resolveTheme(
          { defaults: { 'test:visual': { strokeWidth: '$stroke.medium' } } },
          undefined,
          undefined,
          visualRegistry,
        ),
      { irPath: ['theme', 'defaults', 'test:visual', 'strokeWidth'] },
      '$stroke.thin',
    );
    expectFatalContract(
      () =>
        resolveTheme(
          { defaults: { 'test:visual': { shadow: { offsetX: 'bad', offsetY: 2 } } } },
          undefined,
          undefined,
          visualRegistry,
        ),
      { irPath: ['theme', 'defaults', 'test:visual', 'shadow', 'offsetX'] },
    );
    expectFatalContract(
      () => resolveTheme({ defaults: { 'test:missing': {} } }, undefined, undefined, visualRegistry),
      { irPath: ['theme', 'defaults', 'test:missing'], available: ['test:card', 'test:visual'] },
      'test:card, test:visual',
    );
  });

  it('未注册的外部通道被移除，省略注册表时离线保留复合默认值', () => {
    const layer = { 'other:card': { fill: 'red' }, 'test:card': { border: false } };
    const definitions = themes({ defaults: layer, classes: { card: layer } });
    const theme = resolveTheme({ name: 'shared' }, undefined, definitions, registry);
    for (const defaults of [theme.defaults, theme.classes.card]) {
      expect(defaults.composites).toEqual({ 'test:card': [{ border: false }] });
    }
    const offline = resolveTheme({ name: 'shared', defaults: layer }, undefined, definitions);
    expect(offline.defaults.composites?.['other:card']).toEqual([{ fill: 'red' }, { fill: 'red' }]);
    expect(resolveScopeInheritance({ defaults: layer }).defaults.composites?.['other:card']).toEqual([{ fill: 'red' }]);
  });

  it.each<Readonly<{ key: CompositeDefaultKey; value: JsonObject; tail: ReadonlyArray<string> }>>([
    { key: 'other:card', value: {}, tail: [] },
    { key: 'test:plain', value: {}, tail: [] },
    { key: 'test:card', value: { border: 'invalid' }, tail: ['border'] },
    { key: 'test:card', value: { data: 1 }, tail: ['data'] },
  ])('内联 $key 即使无实例也必须校验，作用域错误不可被试算吞掉', ({ key, value, tail }) => {
    const defaults: IRStyleDefaults = { [key]: value };
    expectFatalContract(() => resolveTheme({ defaults }, undefined, undefined, registry), {
      irPath: ['theme', 'defaults', key, ...tail],
    });
    expectFatalContract(() => resolveTheme({ classes: { unused: defaults } }, ['root', 'theme'], undefined, registry), {
      irPath: ['root', 'theme', 'classes', 'unused', key, ...tail],
    });
    expectFatalContract(() => resolveScopeInheritance({ defaults }, undefined, registry, ['children', 4]), {
      irPath: ['children', 4, 'defaults', key, ...tail],
    });
  });

  it.each(['test:plain', 'test:card'] as const)('外部已注册的非法 $key 不能被内联同键掩盖', key => {
    const defaults: IRStyleDefaults = { [key]: { border: 1 } };
    const inline: IRTheme = { name: 'shared', defaults: { [key]: {} }, classes: { unused: { [key]: {} } } };
    const tail = key === 'test:card' ? ['border'] : [];
    expectFatalContract(() => resolveTheme(inline, undefined, themes({ defaults }), registry), {
      name: 'shared',
      fieldPath: ['theme', 'defaults', key, ...tail],
    });
    expectFatalContract(() => resolveTheme(inline, undefined, themes({ classes: { unused: defaults } }), registry), {
      name: 'shared',
      fieldPath: ['theme', 'classes', 'unused', key, ...tail],
    });
  });

  it('混合 reset 只截断列出的外层通道，后续类与局部层仍叠加，兄弟保持隔离', () => {
    const theme = resolveTheme({
      defaults: { node: { rotate: 1 }, 'test:card': { fill: 'global' } },
      classes: {
        outer: { node: { rotate: 2 }, 'test:card': { fill: 'outer' }, 'my.ns:badge': { visible: true } },
        inner: { node: { rotate: 3 }, 'test:card': { fill: 'inner' } },
      },
    });
    const root = createRootScopeInheritance(theme);
    const outer = resolveScopeInheritance(
      { class: 'outer', defaults: { node: { rotate: 4 }, 'test:card': { border: true } } },
      root,
    );
    expect(outer.defaults.node?.geometry.rotate).toBe(4);
    const unchanged = resolveScopeInheritance({ defaults: { path: { rotate: 2 }, reset: false } }, outer);
    expect(unchanged.defaults.composites).toBe(outer.defaults.composites);
    const cut = resolveScopeInheritance({ defaults: { reset: ['node', 'test:card'] } }, outer);
    expect(cut.defaults.node?.geometry.rotate).toBe(1);
    expect(cut.defaults.composites).toEqual({ 'test:card': [{ fill: 'global' }], 'my.ns:badge': [{ visible: true }] });
    const inner = resolveScopeInheritance(
      { class: 'inner', defaults: { reset: true, 'test:card': { border: false } } },
      outer,
    );
    expect(inner.defaults.node?.geometry.rotate).toBe(3);
    expect(inner.defaults.composites).toEqual({
      'test:card': [{ fill: 'global' }, { fill: 'inner' }, { border: false }],
    });
    expect(outer.defaults.composites?.['test:card']).toEqual([{ fill: 'global' }, { fill: 'outer' }, { border: true }]);
    expect(resolveScopeInheritance({ defaults: { reset: true } }, outer)).toBe(root);
  });
});
