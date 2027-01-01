import type { IRScene, IRStyleDefaults, IRTheme } from '@retikz/core';
import { CompositeBaseSchema, defineComposite, SceneSchema } from '@retikz/core';
import { describe, expect, it } from 'vitest';
import { literal } from 'zod';

import type { InputChild } from '../../src';
import { compileToScene, embed, node, normalizeScene, path, scene, scope } from '../../src';
import { emptyFixtureLayout } from '../helpers/layout-fixture';

const card = defineComposite({
  namespace: 'test',
  type: 'card',
  schema: CompositeBaseSchema.extend({ namespace: literal('test'), type: literal('card') }),
  prepare: source => source,
  layout: emptyFixtureLayout,
  compose: () => ({ children: [{ type: 'node', id: 'leaf' }] }),
});

describe('作者场景的主题类', () => {
  it('工厂简写与直接传入的 Composite 保留类名、顺序和重复项，编译结果与 JSON IR 一致', () => {
    const constructorClass: IRStyleDefaults = { node: { style: { fill: '#aa0000' } } };
    const toStringClass: IRStyleDefaults = { path: { style: { stroke: '#00aa00' } } };
    const theme: IRTheme = {
      classes: {
        service: { node: { style: { stroke: '#112233' } } },
        constructor: constructorClass,
        toString: toStringClass,
        'danger-zone': { node: { style: { fill: '#0000aa' } } },
      },
    };
    const input = scene({
      theme,
      children: [
        scope({ class: 'service', position: [0, 0] }, [
          node({ class: ['constructor', 'a/b', 'constructor'], position: [20, 0], authoring: 'source' }),
          path({
            class: 'toString',
            way: [
              [0, 0],
              [20, 0],
            ],
          }),
          { namespace: 'test', type: 'card', class: ['danger-zone', 'tag'] },
        ]),
      ],
    });
    const expected: IRScene = {
      type: 'scene',
      version: 1,
      theme,
      children: [
        {
          type: 'scope',
          class: 'service',
          position: [0, 0],
          children: [
            { type: 'node', class: ['constructor', 'a/b', 'constructor'], position: [20, 0] },
            {
              type: 'path',
              class: 'toString',
              children: [
                { type: 'step', kind: 'move', to: [0, 0] },
                { type: 'step', kind: 'line', to: [20, 0] },
              ],
            },
            { namespace: 'test', type: 'card', class: ['danger-zone', 'tag'] },
          ],
        },
      ],
    };

    const ir = SceneSchema.parse(expected);
    expect(normalizeScene(input).ir).toEqual(ir);
    expect(normalizeScene(input).ir).toStrictEqual(expected);
    const options = { compile: { composites: [card] } };
    const compiled = compileToScene(input, options).scene;
    expect(compiled).toStrictEqual(compileToScene(ir, options).scene);
    expect(compiled.primitives).toMatchObject([
      {
        classes: ['service'],
        children: [
          { classes: ['constructor', 'a/b'], fill: '#aa0000', stroke: '#112233' },
          { classes: ['toString'], stroke: '#00aa00' },
          { id: 'leaf', fill: '#0000aa', stroke: '#112233' },
        ],
      },
    ]);
  });

  it.each(['', '  ', 'a b', 'a.b', '$a', '__proto__'])('在编译入口拒绝元素和字典中的非法类名 %j', name => {
    const error = (fieldPath: Array<string | number>) =>
      expect.objectContaining({
        code: 'CORE_CONTRACT_ERROR',
        details: expect.objectContaining({ fieldPath }),
        ...(/\s/.test(name) ? { message: expect.stringContaining('["a", "b"]') } : {}),
      });
    expect(() => compileToScene(scene([node({ class: name })]))).toThrow(error(['children', 0, 'class']));
    expect(() => compileToScene(scene({ theme: { classes: { [name]: {} } }, children: [] }))).toThrow(
      error(['theme', 'classes', name]),
    );
  });

  it('路径简写、原始路径、作用域、复合组件和嵌入适配器都能定位嵌套类名数组中的非法项', () => {
    const names = ['ok', 'a b'];
    const children: Array<InputChild> = [
      path({
        class: names,
        way: [
          [0, 0],
          [10, 0],
        ],
      }),
      { type: 'path', children: [{ type: 'step', kind: 'rectangle', from: [0, 0], to: [10, 10] }], class: names },
      scope({ class: names }, []),
      { namespace: 'test', type: 'node', class: names },
      embed({
        props: {},
        adapter: {
          kind: 'card',
          lower: () => ({
            node: { namespace: 'test', type: 'card', class: names },
            providerDependencies: { roots: [], providers: [] },
          }),
        },
      }),
    ];
    for (const child of children) {
      expect(() => compileToScene(scene([scope({}, [node({}), child])]))).toThrow(
        expect.objectContaining({
          code: 'CORE_CONTRACT_ERROR',
          details: expect.objectContaining({ fieldPath: ['children', 0, 'children', 1, 'class', 1] }),
          message: expect.stringContaining('["a", "b"]'),
        }),
      );
    }
  });
});
