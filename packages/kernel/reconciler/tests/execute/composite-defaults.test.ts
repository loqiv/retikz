import type { CompositeContext, IRChild, IRScene, IRScopeDefaults, IRStyleDefaults } from '@retikz/core';
import {
  defineComposite,
  defineTheme,
  isFatalProbeError,
  isLayoutProbeRecoverableError,
  naturalLayoutProposal,
  RetikzCoreError,
} from '@retikz/core';
import { describe, expect, it } from 'vitest';
import { boolean, literal, strictObject, string } from 'zod';

import { ReconcilerMode, SceneReconciler } from '../../src';
import type { CompileOptions } from '../../src';
import { compileTestResult } from '../helpers/compilation';
import { emptyFixtureLayout } from '../helpers/layout-fixture';

const defaultsSchema = strictObject({ fill: string().optional() });
const aSchema = strictObject({ namespace: literal('test'), type: literal('a'), nested: boolean().optional() });
const bSchema = strictObject({ namespace: literal('test'), type: literal('b') });
const plainSchema = strictObject({ namespace: literal('test'), type: literal('plain') });
const a = { namespace: 'test', type: 'a' };
const b = { namespace: 'test', type: 'b' };
const plain = { namespace: 'test', type: 'plain' };

const card = defineComposite({
  namespace: 'test',
  type: 'a',
  schema: aSchema,
  defaultsSchema,
  prepare: source => source,
  layout: emptyFixtureLayout,
  compose: () => ({ children: [{ type: 'node' }] }),
});

const bare = defineComposite({
  namespace: 'test',
  type: 'plain',
  schema: plainSchema,
  prepare: (_source, context) => {
    expect(context.classes).toEqual(['tag']);
    expect(context.compositeDefaults).toEqual([]);
    expect(Object.isFrozen(context.compositeDefaults)).toBe(true);
    expect(context.withScope({ class: 'zone' }).compositeDefaults).toBe(context.compositeDefaults);
    expect(context.theme.defaults.composites).not.toHaveProperty('other:x');
    expect(context.theme.classes.zone.composites).not.toHaveProperty('other:x');
  },
  layout: (_structure, _request, context) => {
    expect(context.withScope({ class: 'zone' }).classes).toEqual(['tag']);
    expect(context.compositeDefaults).toEqual([]);
    return emptyFixtureLayout();
  },
  compose: (_structure, _layout, context) => {
    expect(Object.isFrozen(context.withScope({ class: 'zone' }).compositeDefaults)).toBe(true);
    return { children: [] };
  },
});

const sceneOf = (children: Array<IRChild>, theme?: IRScene['theme']): IRScene => ({
  type: 'scene',
  version: 1,
  children,
  theme,
});

const expectFatal = (run: () => unknown, details: object) => {
  try {
    run();
    expect.unreachable('Expected a fatal defaults error');
  } catch (error) {
    expect(error).toBeInstanceOf(RetikzCoreError);
    expect(error).toMatchObject({ code: 'CORE_CONTRACT_ERROR', details });
    expect(isFatalProbeError(error)).toBe(true);
    expect(isLayoutProbeRecoverableError(error)).toBe(false);
  }
};

describe.each([ReconcilerMode.Full, ReconcilerMode.Incremental])('%s 复合默认值准入', mode => {
  const mount = (source: IRScene, options: CompileOptions = { composites: [card, bare] }) => {
    const session = new SceneReconciler(options, { mode });
    try {
      return session.mount(source).compilation.result.scene;
    } finally {
      session.dispose();
    }
  };

  it('无实例、未命中的类和嵌套空作用域也逐来源校验，保留精确路径', () => {
    expectFatal(() => mount(sceneOf([], { defaults: { 'other:x': {} } })), {
      irPath: ['theme', 'defaults', 'other:x'],
    });
    expectFatal(() => mount(sceneOf([], { classes: { unused: { 'test:plain': {} } } })), {
      irPath: ['theme', 'classes', 'unused', 'test:plain'],
    });
    expectFatal(() => mount(sceneOf([], { classes: { unused: { 'test:a': { fill: 2 } } } })), {
      irPath: ['theme', 'classes', 'unused', 'test:a', 'fill'],
    });
    expectFatal(
      () =>
        mount(
          sceneOf([
            {
              type: 'scope',
              children: [{ type: 'node' }, { type: 'scope', defaults: { 'test:a': { fill: 2 } }, children: [] }],
            },
          ]),
        ),
      { irPath: ['children', 0, 'children', 1, 'defaults', 'test:a', 'fill'] },
    );
  });

  it('外部未注册层被移除，严格组件没有默认契约时三个阶段只拿到冻结空数组', () => {
    const layer = { 'other:x': {}, 'test:a': { fill: 'red' } };
    const external = defineTheme({ name: 'shared', resolve: () => ({ defaults: layer, classes: { zone: layer } }) });
    const scene = mount(sceneOf([{ ...plain, class: ['tag', 'tag'] }], { name: 'shared' }), {
      composites: [card, bare],
      themeDefinitions: [external],
    });
    expect(scene.primitives).toEqual([]);
  });

  it('外部注册项先于内联同键校验，保留主题名和字段路径', () => {
    const invalid = (defaults: IRStyleDefaults) =>
      mount(sceneOf([], { name: 'shared', classes: { unused: { 'test:a': { fill: 'red' } } } }), {
        composites: [card, bare],
        themeDefinitions: [defineTheme({ name: 'shared', resolve: () => ({ classes: { unused: defaults } }) })],
      });
    expectFatal(() => invalid({ 'test:a': { fill: 3 } }), {
      name: 'shared',
      fieldPath: ['theme', 'classes', 'unused', 'test:a', 'fill'],
    });
    expectFatal(() => invalid({ 'test:plain': {} }), {
      name: 'shared',
      fieldPath: ['theme', 'classes', 'unused', 'test:plain'],
    });
  });

  it('已注册组件的 class 由 Core 校验，不交给严格定义', () => {
    expect(() => mount(sceneOf([{ ...a, class: '__proto__' }]))).toThrow(
      expect.objectContaining({
        code: 'CORE_CONTRACT_ERROR',
        details: expect.objectContaining({ irPath: ['children', 0, 'class'] }),
      }),
    );
  });
});

it.each(['scope', 'withScope', 'createScope'])('试算中的 %s 非法覆写不能降级为可恢复失败', kind => {
  const defaults = { 'test:a': { fill: 3 } };
  const child = defineComposite({
    namespace: 'test',
    type: 'b',
    schema: bSchema,
    prepare: (_source, context) => {
      if (kind === 'withScope') context.withScope({ defaults });
    },
    layout: emptyFixtureLayout,
    compose: (_source, _selection, context) => ({ children: [context.createScope({ defaults }, [])] }),
  });
  const parent = defineComposite({
    namespace: 'test',
    type: 'plain',
    schema: plainSchema,
    prepare: (_source, context) =>
      context.getOrCreateChild('bad', () => (kind === 'scope' ? { type: 'scope', defaults, children: [] } : b)),
    layout: (handle, _request, context) => {
      const probe = context.tryLayoutChild(handle, naturalLayoutProposal);
      if (probe.kind === 'resolved') context.tryMeasureVisualBounds(probe.result);
      return emptyFixtureLayout();
    },
    compose: () => ({ children: [] }),
  });
  expectFatal(() => compileTestResult(sceneOf([plain]), { composites: [card, child, parent] }), {
    irPath: ['children', 0, 'defaults', 'test:a', 'fill'],
  });
});

const layers = (context: CompositeContext<{ fill?: string }>) => context.compositeDefaults.map(layer => layer.fill);

it('同类型与异类型嵌套按自身键读取，重复类参与级联，兄弟不继承标签或额外默认层', () => {
  const seen: Array<unknown> = [];
  const first = defineComposite({
    namespace: 'test',
    type: 'a',
    schema: aSchema,
    defaultsSchema,
    prepare: (source, context) => {
      seen.push([context.classes, layers(context)]);
      return source;
    },
    layout: emptyFixtureLayout,
    compose: ({ nested }) => ({
      children: nested
        ? [{ ...a, class: 'child' }, { ...b, class: 'child' }, { type: 'node' as const }]
        : [{ type: 'node' as const }],
    }),
  });
  const second = defineComposite({
    namespace: 'test',
    type: 'b',
    schema: bSchema,
    defaultsSchema,
    prepare: (_source, context) => {
      seen.push([context.classes, layers(context)]);
    },
    layout: emptyFixtureLayout,
    compose: () => ({ children: [] }),
  });
  const shared = defineTheme({
    name: 'shared',
    resolve: () => ({
      defaults: { 'test:a': { fill: 'external' } },
      classes: { parent: { 'test:a': { fill: 'external-class' } } },
    }),
  });
  const source = sceneOf(
    [
      {
        type: 'scope',
        defaults: { 'test:a': { fill: 'scope' } },
        children: [{ ...a, nested: true, class: ['parent', 'tag', 'parent'] }, a],
      },
    ],
    {
      name: 'shared',
      defaults: { 'test:a': { fill: 'root' }, node: { style: { fill: 'black' } } },
      classes: {
        parent: { 'test:a': { fill: 'parent' }, 'test:b': { fill: 'B' }, node: { style: { fill: 'red' } } },
        child: { 'test:a': { fill: 'child' }, 'test:b': { fill: 'child-B' }, node: { style: { fill: 'blue' } } },
      },
    },
  );
  const { scene } = compileTestResult(source, { composites: [first, second], themeDefinitions: [shared] });
  const base = ['external', 'root', 'scope'];
  const parent = [...base, 'external-class', 'parent', 'external-class', 'parent'];
  expect(seen).toEqual([
    [['parent', 'tag'], parent],
    [['child'], [...parent, 'child']],
    [['child'], ['B', 'B', 'child-B']],
    [[], base],
  ]);
  expect(scene.primitives).toMatchObject([
    {
      type: 'group',
      children: [
        { type: 'rect', fill: 'blue' },
        { type: 'rect', fill: 'red' },
        { type: 'rect', fill: 'black' },
      ],
    },
  ]);
  expect(scene.primitives[0]).not.toHaveProperty('classes');
  for (const primitive of scene.primitives) {
    if (primitive.type === 'group') for (const item of primitive.children) expect(item).not.toHaveProperty('classes');
  }
});

it.each([true, false])('带类子组件测量与正式放置共享入口，放置环境匹配为 %s', matches => {
  const seen: Array<unknown> = [];
  const placement: { defaults: IRScopeDefaults; class: string } = {
    defaults: { reset: ['test:a'], 'test:a': { fill: 'local' } },
    class: 'zone',
  };
  const child = defineComposite({
    namespace: 'test',
    type: 'a',
    schema: aSchema,
    defaultsSchema,
    prepare: (_source, context) => {
      seen.push(['prepare', context.classes, layers(context)]);
    },
    layout: (_structure, request, context) => {
      seen.push([request.kind, context.classes, layers(context)]);
      if (request.kind === 'contribution')
        return { kind: 'contribution', contribution: { axis: 'both', width: 20, height: 10 } };
      return emptyFixtureLayout();
    },
    compose: (_structure, _layout, context) => {
      seen.push(['compose', context.classes, layers(context)]);
      return { children: [{ type: 'node' }] };
    },
  });
  const parent = defineComposite({
    namespace: 'test',
    type: 'b',
    schema: bSchema,
    defaultsSchema,
    prepare: (_source, context) => {
      const scoped = context.withScope(placement);
      expect(scoped.defaults.composites?.['test:a']).toEqual([{ fill: 'root' }, { fill: 'zone' }, { fill: 'local' }]);
      expect(layers(scoped)).toEqual(['parent-B', 'zone-B']);
      return scoped.getOrCreateChild('card', () => ({ ...a, class: ['child', 'tag', 'child'] }));
    },
    layout: (handle, _request, context) => {
      expect(layers(context.withScope(placement))).toEqual(['parent-B', 'zone-B']);
      const size = context.tryMeasureChild(handle, naturalLayoutProposal, 'both');
      if (size.kind === 'failed') return context.raise(size.failure);
      const selected = context.tryLayoutChild(handle, naturalLayoutProposal);
      if (selected.kind === 'failed') return context.raise(selected.failure);
      return {
        kind: 'layout',
        layout: {
          allocationBounds: context.getAllocationBounds(selected.result),
          placements: [{ layout: selected.result }],
          outputInput: selected.result,
        },
      };
    },
    compose: (_structure, selected, context) => {
      expect(layers(context.withScope(placement))).toEqual(['parent-B', 'zone-B']);
      return {
        children: [
          context.createScope(matches ? placement : { class: 'zone' }, [context.placeChild(selected.outputInput)]),
        ],
      };
    },
  });
  const run = () =>
    compileTestResult(
      sceneOf([{ ...b, class: 'outer' }], {
        defaults: { 'test:a': { fill: 'root' } },
        classes: {
          outer: { 'test:a': { fill: 'outer' }, 'test:b': { fill: 'parent-B' } },
          zone: { 'test:a': { fill: 'zone' }, 'test:b': { fill: 'zone-B' } },
          child: { 'test:a': { fill: 'child' }, node: { style: { fill: 'red' } } },
        },
      }),
      { composites: [child, parent] },
    );
  if (!matches) {
    expect(run).toThrow(/different scope environment/);
    return;
  }
  expect(run().scene.primitives).toMatchObject([
    { type: 'group', classes: ['zone'], children: [{ type: 'rect', fill: 'red' }] },
  ]);
  expect(seen).toEqual(
    ['prepare', 'contribution', 'layout', 'compose'].map(phase => [
      phase,
      ['child', 'tag'],
      ['root', 'zone', 'local', 'child', 'child'],
    ]),
  );
});

it('布局试算期 withScope 与子图元触发非法类名时作为致命契约错误中止，不得被试算吞掉', () => {
  const broken = defineComposite({
    namespace: 'test',
    type: 'a',
    schema: aSchema,
    prepare: (_source, context) => {
      context.withScope({ class: 'a b' });
    },
    layout: () => emptyFixtureLayout(),
    compose: () => ({ children: [] }),
  });
  const host = defineComposite({
    namespace: 'test',
    type: 'b',
    schema: bSchema,
    prepare: (_source, context) => context.getOrCreateChild('broken', () => a),
    layout: (handle, _request, context) => {
      const probe = context.tryLayoutChild(handle, naturalLayoutProposal);
      if (probe.kind === 'failed') return emptyFixtureLayout();
      return emptyFixtureLayout();
    },
    compose: () => ({ children: [] }),
  });
  expect(() => compileTestResult(sceneOf([b]), { composites: [broken, host] })).toThrow(
    expect.objectContaining({
      code: 'CORE_CONTRACT_ERROR',
      message: expect.stringContaining('["a", "b"]'),
    }),
  );
});
