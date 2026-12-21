import type { IRChild } from '@retikz/core';
import { pathClipDefinition } from '@retikz/extension';
import { describe, expect, it } from 'vitest';

import { arrayDefinition, ArraySchema, mapDefinition, MapSchema } from '../../src/collection';
import { compileTestResult } from '../helpers/compilation';
import { sceneNodes } from '../helpers/scene-geometry';
import { textsOf } from '../helpers/scene-primitives';

const compile = (child: IRChild) =>
  compileTestResult(
    { type: 'scene', version: 1, children: [child] },
    { composites: [arrayDefinition, mapDefinition], clips: [pathClipDefinition], padding: 0 },
  );

const renderedTexts = (child: IRChild) =>
  textsOf(compile(child).scene.primitives).flatMap(node => node.lines.map(line => line.text));

describe('Array / Map JSON 数据展开契约', () => {
  it('按 dataExpand 规则选择展开对象或数组，未展开结构渲染为紧凑 JSON 文本且不修改源对象', () => {
    const arraySource = {
      namespace: 'standard',
      type: 'array',
      data: [{ a: 1, nested: { b: true } }, [{ c: 'x' }], {}],
      dataExpand: ['array'],
    };
    const before = JSON.stringify(arraySource);
    expect(renderedTexts(arraySource)).toEqual(['{"a":1,"nested":{"b":true}}', '{"c":"x"}', '{}']);
    expect(JSON.stringify(arraySource)).toBe(before);

    expect(
      renderedTexts({
        namespace: 'standard',
        type: 'map',
        data: { record: { a: 1 }, values: [{ b: 2 }] },
        dataExpand: ['array'],
      }),
    ).toEqual(['record', '{"a":1}', 'values', '{"b":2}']);
  });

  it.each([
    { dataExpand: true, texts: ['a', '1', '2', 'b', '3'] },
    { dataExpand: false, texts: ['{"a":[1]}', '[2,{"b":3}]'] },
    { dataExpand: [], texts: ['{"a":[1]}', '[2,{"b":3}]'] },
    { dataExpand: ['map'], texts: ['a', '[1]', '[2,{"b":3}]'] },
    { dataExpand: ['array'], texts: ['{"a":[1]}', '2', '{"b":3}'] },
    { dataExpand: ['map', 'array'], texts: ['a', '1', '2', 'b', '3'] },
  ])('dataExpand=$dataExpand 精确控制嵌套展开并在文本子树处停止', ({ dataExpand, texts }) => {
    for (const width of ['auto', 'content']) {
      const result = compile({
        namespace: 'standard',
        type: 'array',
        id: 'values',
        cellIdMode: 'index',
        data: [{ a: [1] }, [2, { b: 3 }]],
        dataExpand,
        defaultCell: { layout: { width } },
      });
      expect(textsOf(result.scene.primitives).flatMap(node => node.lines.map(line => line.text))).toEqual(texts);
      expect(
        sceneNodes(result.scene)
          .flatMap(node => (node.id === undefined ? [] : [node.id]))
          .filter(id => /^(?:values|vector|m)-/.test(id)),
      ).toEqual(['values-0', 'values-1']);
    }

    const rendered = renderedTexts({
      namespace: 'standard',
      type: 'map',
      data: { first: { a: [1] }, second: [2, { b: 3 }] },
      dataExpand,
    });
    expect(rendered.filter(text => text !== 'first' && text !== 'second')).toEqual(texts);
    expect(rendered.filter(text => text === 'first' || text === 'second')).toEqual(['first', 'second']);
  });

  it('将 dataExpand 列表视为集合，空容器与字面量始终保留为 JSON 文本', () => {
    const source = { namespace: 'standard', type: 'array', data: [{ a: [1] }, [2], {}, []] };
    const expected = compile(source).scene;
    for (const dataExpand of [true, ['map', 'array'], ['array', 'map', 'array']]) {
      expect(compile({ ...source, dataExpand }).scene).toEqual(expected);
    }

    const literals = ['', 'null', null, false, 0, 'a\n"b', {}, [], 'same', 'same'];
    const result = compile({ namespace: 'standard', type: 'array', data: literals });
    expect(textsOf(result.scene.primitives).flatMap(node => node.lines.map(line => line.text))).toEqual([
      '""',
      '"null"',
      'null',
      'false',
      '0',
      '"a\\n\\"b"',
      '{}',
      '[]',
      '"same"',
      '"same"',
    ]);
    expect(sceneNodes(result.scene).filter(node => node.id !== undefined)).toEqual([]);
  });

  it('校验紧凑 JSON 数据入口，拒绝混合入口与非 JSON 值', () => {
    const data = { id: 'a', style: { fill: 'red' }, content: false, values: ['', 0, null] };
    const parsed = MapSchema.parse(JSON.parse(JSON.stringify({ namespace: 'standard', type: 'map', data })));
    expect(parsed.data).toEqual(data);
    expect(parsed).not.toHaveProperty('entries');

    for (const fields of [{}, { data: {}, entries: [] }, { data: [] }])
      expect(MapSchema.safeParse({ namespace: 'standard', type: 'map', ...fields }).success).toBe(false);
    for (const fields of [{}, { data: [], items: [] }, { data: {} }])
      expect(ArraySchema.safeParse({ namespace: 'standard', type: 'array', ...fields }).success).toBe(false);

    const sparse: Array<unknown> = [];
    sparse.length = 2;
    for (const value of [undefined, Infinity, NaN, () => 1, new Date(), new Map(), new Set(), sparse])
      expect(ArraySchema.safeParse({ namespace: 'standard', type: 'array', data: [value] }).success).toBe(false);
  });

  it('匹配显式嵌套结构（含键顺序、局部布局覆盖与空根等价）', () => {
    const options = {
      layout: { gap: 7 },
      defaultCell: {
        style: { font: { size: 17 } },
        key: { style: { fill: 'blue' } },
        value: { layout: { width: 40, height: 20 } },
      },
    };
    const actual = compile({
      namespace: 'standard',
      type: 'map',
      ...options,
      data: { z: [1, { id: 'a' }], '2': false, '1': null },
    });
    const expected = compile({
      namespace: 'standard',
      type: 'map',
      ...options,
      entries: [
        { key: '1', value: 'null' },
        { key: '2', value: 'false' },
        {
          key: 'z',
          value: {
            content: {
              namespace: 'standard',
              type: 'array',
              items: [
                { content: '1' },
                { content: { namespace: 'standard', type: 'map', entries: [{ key: 'id', value: '"a"' }] } },
              ],
            },
          },
        },
      ],
    });
    expect(actual.scene.primitives).toEqual(expected.scene.primitives);
    expect(actual.scene.resources).toEqual(expected.scene.resources);
    expect(compile({ namespace: 'standard', type: 'map', data: {} }).scene).toEqual(
      compile({ namespace: 'standard', type: 'map', entries: [] }).scene,
    );
    expect(compile({ namespace: 'standard', type: 'array', data: [] }).scene).toEqual(
      compile({ namespace: 'standard', type: 'array', items: [] }).scene,
    );
  });

  it('通过数据生成的嵌套数组/映射透传 width="content"，但不透传给手写子项或固定宽数组', () => {
    const nestedArray = compile({
      namespace: 'standard',
      type: 'array',
      data: [[['A', 'longer']]],
      defaultCell: { layout: { width: 'content' } },
    });
    const expectedNestedArray = compile({
      namespace: 'standard',
      type: 'array',
      items: [
        {
          content: {
            namespace: 'standard',
            type: 'array',
            items: [
              {
                content: {
                  namespace: 'standard',
                  type: 'array',
                  data: ['A', 'longer'],
                  defaultCell: { layout: { width: 'content' } },
                },
              },
            ],
            defaultCell: { layout: { width: 'content' } },
          },
        },
      ],
      defaultCell: { layout: { width: 'content' } },
    });
    expect(nestedArray.scene.primitives).toEqual(expectedNestedArray.scene.primitives);

    const throughMap = compile({
      namespace: 'standard',
      type: 'array',
      data: [{ values: ['A', 'longer'] }],
      defaultCell: { layout: { width: 'content' } },
    });
    const expectedThroughMap = compile({
      namespace: 'standard',
      type: 'array',
      items: [
        {
          content: {
            namespace: 'standard',
            type: 'map',
            entries: [
              {
                key: 'values',
                value: {
                  content: {
                    namespace: 'standard',
                    type: 'array',
                    data: ['A', 'longer'],
                    defaultCell: { layout: { width: 'content' } },
                  },
                },
              },
            ],
          },
        },
      ],
      defaultCell: { layout: { width: 'content' } },
    });
    expect(throughMap.scene.primitives).toEqual(expectedThroughMap.scene.primitives);

    const nested = { namespace: 'standard', type: 'array', data: ['A', 'longer'] };
    expect(
      compile({
        namespace: 'standard',
        type: 'array',
        items: [{ content: nested }],
        defaultCell: { layout: { width: 'content' } },
      }).scene.primitives,
    ).toEqual(
      compile({
        namespace: 'standard',
        type: 'array',
        items: [{ content: { ...nested, defaultCell: { layout: { width: 'auto' } } } }],
        defaultCell: { layout: { width: 'content' } },
      }).scene.primitives,
    );
    expect(
      compile({
        namespace: 'standard',
        type: 'array',
        data: [['A', 'longer']],
        defaultCell: { layout: { width: 180 } },
      }).scene.primitives,
    ).toEqual(
      compile({
        namespace: 'standard',
        type: 'array',
        items: [{ content: { ...nested, defaultCell: { layout: { width: 'auto' } } } }],
        defaultCell: { layout: { width: 180 } },
      }).scene.primitives,
    );
  });
});
