import { createCompositeContextKey, defineComposite } from '@retikz/core';
import type {
  IRClassValue,
  IRComposite,
  IRNode,
  IRPathBase,
  IRScene,
  IRScopeDefaults,
  IRScopeProperties,
  Scene,
  ScenePrimitive,
} from '@retikz/core';
import { expect, it } from 'vitest';
import { literal, strictObject, string } from 'zod';

import { ReconcilerMode, SCENE_ROOT_IDENTITY, SceneReconciler } from '../../src';
import type {
  CompileOptions,
  SceneBinding,
  SceneCommit,
  SceneIdentity,
  ScenePrimitiveOwn,
  WeaveBatch,
} from '../../src';
import { compileTestResultWithArtifacts } from '../helpers/compilation';
import { flattenPrims } from '../helpers/flatten';

type Row = {
  identity: SceneIdentity;
  primitive: ScenePrimitive | ScenePrimitiveOwn;
  children: Array<Row>;
};

/** 只用首帧身份表和有序提交消息维护绘制树，不读取协调器的下一帧 */
const createSceneReplica = (initial: SceneCommit) => {
  if (initial.kind !== 'snapshot') throw new Error('Expected an initial snapshot');
  let revision = initial.revision;
  let scene = initial.scene;
  const readRows = (primitives: ReadonlyArray<ScenePrimitive>, bindings: ReadonlyArray<SceneBinding>) => {
    let index = 0;
    const read = (primitive: ScenePrimitive): Row => ({
      identity: bindings[index++].identity,
      primitive,
      children: primitive.type === 'group' ? primitive.children.map(read) : [],
    });
    const rows = primitives.map(read);
    expect(index).toBe(bindings.length);
    return rows;
  };
  const roots = readRows(scene.primitives, initial.identities);
  const locate = (identity: SceneIdentity, siblings = roots): { row: Row; siblings: Array<Row> } | undefined => {
    for (const row of siblings) {
      if (row.identity === identity) return { row, siblings };
      const found = locate(identity, row.children);
      if (found) return found;
    }
  };
  const materialize = ({ primitive, children }: Row): ScenePrimitive =>
    primitive.type === 'group' ? { ...primitive, children: children.map(materialize) } : primitive;

  return (message: SceneCommit) => {
    if (message.kind !== 'patch') throw new Error('Expected an incremental patch');
    expect(message.baseRevision).toBe(revision);
    for (const patch of message.patches) {
      let row: Row;
      if (patch.kind === 'insert') {
        [row] = readRows([patch.subtree.primitive], patch.subtree.identities);
      } else {
        const found = locate(patch.identity);
        if (!found) throw new Error('Unknown primitive identity');
        row = found.row;
        if (patch.kind === 'update') {
          row.primitive = patch.primitive;
          continue;
        }
        found.siblings.splice(found.siblings.indexOf(row), 1);
        if (patch.kind === 'remove') continue;
      }
      const siblings = patch.parent === SCENE_ROOT_IDENTITY ? roots : locate(patch.parent)?.row.children;
      if (!siblings) throw new Error('Unknown parent identity');
      const index = patch.before
        ? siblings.findIndex(candidate => candidate.identity === patch.before)
        : siblings.length;
      expect(index).toBeGreaterThanOrEqual(0);
      siblings.splice(index, 0, row);
    }
    revision = message.revision;
    scene = { ...scene, ...message.root, primitives: roots.map(materialize) };
    return scene;
  };
};

/** 每轮同时比较实际提交重建的 Scene 和带领域产物的独立完整编译结果 */
const mount = (source: IRScene, options: CompileOptions = {}) => {
  const messages: Array<SceneCommit> = [];
  const session = new SceneReconciler(options, {
    mode: ReconcilerMode.Incremental,
    shouldCaptureArtifacts: true,
    target: {
      prepare: message => {
        messages.push(message);
        return { commit: () => undefined, rollback: () => undefined, dispose: () => undefined };
      },
    },
  });
  const first = session.mount(source).compilation.result;
  expect(first).toEqual(compileTestResultWithArtifacts(source, options));
  const apply = createSceneReplica(messages.shift()!);
  const update = (next: IRScene, ...patched: WeaveBatch['patched']) => {
    const actual = session.update({ patched }).compilation.result;
    const expected = compileTestResultWithArtifacts(next, options);
    expect(actual).toEqual(expected);
    expect(messages).toHaveLength(1);
    expect(apply(messages.shift()!)).toEqual(expected.scene);
    return actual;
  };
  return { first, session, update };
};

const line: IRPathBase = {
  type: 'path',
  children: [
    { type: 'step', kind: 'move', to: [0, 20] },
    { type: 'step', kind: 'line', to: [100, 20] },
  ],
};

it('节点和路径仅切换标签也更新图元，重复类改变有效样式，根类表替换与完整编译一致', () => {
  const source = (classes: Array<string>, stroke: 'red' | 'green' = 'red'): IRScene => ({
    type: 'scene',
    version: 1,
    theme: { classes: { a: { style: { stroke } }, b: { style: { stroke: 'blue' } } } },
    children: [
      { type: 'node', class: classes },
      { ...line, class: classes },
    ],
  });
  const { session, update } = mount(source(['tag']));
  const scopeId = session.getScopeId();
  for (const classes of [['other'], ['a', 'b'], ['a', 'b', 'a'], [], ['a']]) {
    const next = source(classes);
    update(
      next,
      ...next.children.map((input, index) => ({
        kind: 'update' as const,
        target: { kind: 'child' as const, scopeId, index },
        input,
      })),
    );
  }
  const replacement = source(['a'], 'green');
  const replaced = session.replace(replacement).compilation.result;
  expect(replaced).toEqual(compileTestResultWithArtifacts(replacement));
  expect(replaced.scene.primitives).toMatchObject([{ stroke: 'green' }, { stroke: 'green' }]);
  session.dispose();
});

it('类指定自动对比色时，仅修改行内填充也必须刷新独立标签', () => {
  const node: IRNode = { type: 'node', class: 'auto', style: { fill: '#000000' }, label: { text: 'caption' } };
  const source: IRScene = {
    type: 'scene',
    version: 1,
    theme: { classes: { auto: { node: { style: { textColor: 'contrast' } } } } },
    children: [node],
  };
  const { session, first, update } = mount(source);
  const label = (scene: Scene) => flattenPrims(scene.primitives).find(p => p.type === 'text');
  expect(label(first.scene)?.fill).toBe('#ffffff');
  const input: IRNode = { ...node, style: { fill: '#ffffff' } };
  const result = update(
    { ...source, children: [input] },
    {
      kind: 'update',
      target: { kind: 'child', scopeId: session.getScopeId(), index: 0 },
      input,
    },
  );
  expect(label(result.scene)?.fill).toBe('#000000');
  session.dispose();
});

it('空作用域新增或移除类时，匿名祖先随之出现和消失，纯标签切换只改变自身', () => {
  const source = (props: IRScopeProperties): IRScene => ({
    type: 'scene',
    version: 1,
    children: [
      { type: 'scope', children: [{ type: 'scope', children: [{ type: 'scope', ...props, children: [] }] }] },
      { type: 'node', id: 'sibling' },
    ],
  });
  const { first, session, update } = mount(source({}));
  const scopeId = session.getScopeId([0, 0, 0]);
  expect(first.scene.primitives).toHaveLength(1);
  for (const classes of [['a'], ['b'], [], ['a'], []]) {
    const props = { class: classes };
    const result = update(source(props), {
      kind: 'update',
      target: { kind: 'scope', scopeId },
      input: { type: 'scope', ...props },
    });
    expect(result.scene.primitives).toHaveLength(classes.length ? 2 : 1);
  }
  session.dispose();
});

const fact = createCompositeContextKey<string>('semantic class');
const card = defineComposite({
  namespace: 'test',
  type: 'card',
  schema: strictObject({ namespace: literal('test'), type: literal('card') }),
  defaultsSchema: strictObject({ fill: string().optional() }),
  artifactSchema: strictObject({ prepared: string(), label: string(), layers: string() }),
  prepare: (_source, context) => context.classes.join('/'),
  layout: (_structure, _request, context) => ({
    kind: 'layout',
    layout: {
      allocationBounds: { x: 0, y: 0, width: 60, height: 40 },
      outputInput: context.getOrCreateLayoutFact(fact, context.classes, () => context.classes.join('/')),
    },
  }),
  compose: (prepared, selected, context) => {
    const artifact = {
      prepared,
      label: selected.outputInput,
      layers: context.compositeDefaults.map(layer => layer.fill).join('/'),
    };
    return context.canPatch
      ? { patches: [], artifact }
      : {
          children: Array.from({ length: 33 }, (_, index): IRNode => ({ type: 'node', position: [index * 20, 0] })),
          artifact,
        };
  },
});
const options = { composites: [card] };
const theme: IRScene['theme'] = {
  defaults: { 'test:card': { fill: 'base' } },
  classes: {
    red: { 'test:card': { fill: 'red' }, node: { style: { fill: 'red' } } },
    blue: { 'test:card': { fill: 'blue' }, node: { style: { fill: 'blue' } } },
  },
};
const instance = (name: IRClassValue): IRComposite => ({ namespace: 'test', type: 'card', class: name });

it('组件仅切换类时空声明补丁仍重算闭合子树，布局事实显式读取自身标签', () => {
  const source = (name: IRClassValue): IRScene => ({ type: 'scene', version: 1, theme, children: [instance(name)] });
  const { session, update } = mount(source('red'), options);
  const target = { kind: 'child' as const, scopeId: session.getScopeId(), index: 0 };
  const change = (classes: IRClassValue) =>
    update(source(classes), { kind: 'update', target, input: instance(classes) });
  for (const name of ['blue', 'tag', 'other', 'red']) {
    const result = change(name);
    expect(result.artifacts).toMatchObject([{ value: { prepared: name, label: name } }]);
    if (name === 'blue' || name === 'red') {
      expect(result.scene.primitives).toHaveLength(33);
      expect(result.scene.primitives.every(p => p.type === 'rect' && p.fill === name)).toBe(true);
    }
  }
  change(['red', 'blue']);
  const repeated = change(['red', 'blue', 'red']);
  expect(repeated.artifacts).toMatchObject([
    {
      value: { prepared: 'red/blue', label: 'red/blue', layers: 'base/red/blue/red' },
    },
  ]);
  session.dispose();
});

it('作用域类、复合默认值和精确 reset 分别使后代样式或产物失效，失败事务不污染旧基线', () => {
  const source = (name: string, defaults?: IRScopeDefaults): IRScene => ({
    type: 'scene',
    version: 1,
    theme,
    children: [
      {
        type: 'scope',
        class: 'red',
        children: [{ type: 'scope', class: name, defaults, children: [instance('tag')] }],
      },
    ],
  });
  const { session, update } = mount(source('zone'), options);
  const target = { kind: 'scope' as const, scopeId: session.getScopeId([0, 0]) };
  const before = session.read();
  expect(() =>
    session.update({
      patched: [
        {
          kind: 'update',
          target,
          input: { type: 'scope', defaults: { 'test:card': { fill: 2 } } },
        },
      ],
    }),
  ).toThrow(
    expect.objectContaining({
      code: 'CORE_CONTRACT_ERROR',
      details: expect.objectContaining({ irPath: ['children', 0, 'children', 0, 'defaults', 'test:card', 'fill'] }),
    }),
  );
  expect(session.read()).toBe(before);
  const change = (name: string, defaults: IRScopeDefaults, layers: string) => {
    const result = update(source(name, defaults), {
      kind: 'update',
      target,
      input: { type: 'scope', class: name, defaults },
    });
    expect(result.artifacts).toMatchObject([{ value: { layers } }]);
  };
  change('blue', {}, 'base/red/blue');
  change('blue', { 'test:card': { fill: 'local' } }, 'base/red/blue/local');
  change('blue', { reset: ['test:card'] }, 'base/blue');
  change('zone', { reset: true }, 'base');
  session.dispose();
});
