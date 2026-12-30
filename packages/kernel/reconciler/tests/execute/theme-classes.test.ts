import type { IRChild, IRPathBase, IRPathStyle, IRScene, PathLayoutPart } from '@retikz/core';
import { definePath, defineTheme, PathStyleSchema } from '@retikz/core';
import { describe, expect, it } from 'vitest';
import { literal, strictObject } from 'zod';
import type { infer as ZodInfer } from 'zod';

import { ReconcilerMode, SceneReconciler } from '../../src';
import { compileTestResult } from '../helpers/compilation';
import { flattenPrims } from '../helpers/flatten';

const line: IRPathBase = {
  type: 'path',
  children: [
    { type: 'step', kind: 'move', to: [0, 0] },
    { type: 'step', kind: 'line', to: [200, 0] },
  ],
};

const theme: IRScene['theme'] = {
  name: 'shared',
  mode: 'dark',
  dark: { color: { status: { error: '#ffaaaa' } } },
  defaults: { style: { stroke: '#111111' } },
  classes: {
    b: { style: { stroke: '#333333' } },
    a: {
      style: { stroke: '$color.status.error' },
      node: { label: { distance: 18 } },
      path: { arrow: { shape: 'open' }, mark: { shape: 'circle', color: '#123456' }, label: { font: { size: 21 } } },
    },
    zone: { node: { style: { fill: '#123456' } }, style: { stroke: '#222222' } },
    inner: { node: { style: { fill: '#abcdef' } } },
  },
};

const shared = defineTheme({
  name: 'shared',
  resolve: () => ({ defaults: { style: { stroke: 'green', strokeWidth: 3 } } }),
});

const draw = (children: Array<IRChild>) =>
  compileTestResult({ type: 'scene', version: 1, theme, children }, { themeDefinitions: [shared] }).scene.primitives;

describe('样式级联与语义标签载体', () => {
  it('作用域先重置再应用自身类和默认值，实例类按声明顺序覆盖，行内样式最后生效', () => {
    const primitives = draw([
      {
        type: 'scope',
        class: ['zone', 'tag', 'zone'],
        defaults: { style: { stroke: '#444444' } },
        children: [
          { type: 'node', class: [] },
          { type: 'node', class: 'inner' },
          { ...line, class: ['a', 'b'] },
          { type: 'node', class: ['a', 'b', 'a'] },
          { ...line, class: ['a', 'b', 'a'] },
          { type: 'node', class: 'b', style: { stroke: 'red' } },
          { ...line, class: 'b', style: { stroke: 'red' } },
          { type: 'scope', class: 'inner', defaults: { reset: true }, children: [{ type: 'node' }] },
        ],
      },
    ]);
    expect(primitives).toMatchObject([
      {
        type: 'group',
        classes: ['zone', 'tag'],
        children: [
          { type: 'rect', fill: '#123456', stroke: '#444444' },
          { type: 'rect', fill: '#abcdef', stroke: '#444444', classes: ['inner'] },
          { type: 'path', stroke: '#333333', classes: ['a', 'b'] },
          { type: 'rect', stroke: '#ffaaaa', classes: ['a', 'b'] },
          { type: 'path', stroke: '#ffaaaa', classes: ['a', 'b'] },
          { type: 'rect', stroke: 'red', classes: ['b'] },
          { type: 'path', stroke: 'red', classes: ['b'] },
          {
            type: 'group',
            classes: ['inner'],
            children: [{ type: 'rect', fill: '#abcdef', stroke: '#111111', strokeWidth: 3 }],
          },
        ],
      },
    ]);
    const all = flattenPrims(primitives);
    expect(all[1]).not.toHaveProperty('classes');
    expect(all.at(-1)).not.toHaveProperty('classes');
  });

  it('空匿名组仅在带标签时保留，独立标签、旋转内容、箭头和沿线标记不复制宿主身份', () => {
    const classes = ['a', 'pure-tag', 'a'];
    const primitives = draw([
      { type: 'scope', class: [], children: [] },
      { type: 'scope', class: classes, children: [] },
      { type: 'node', id: 'box', class: classes, label: { text: 'note' } },
      { type: 'node', id: 'rotated', class: classes, rotate: 30, text: 'caption' },
      { ...line, id: 'edge', class: classes, arrow: { end: {} }, label: { text: 'link', interrupt: false } },
      { ...line, id: 'marked', class: classes, marks: [{ position: 0.25 }] },
    ]);
    expect(primitives[0]).toEqual({ type: 'group', classes: ['a', 'pure-tag'], children: [] });
    const all = flattenPrims(primitives);
    expect(all.filter(p => Object.hasOwn(p, 'classes')).map(p => [p.type, p.id, p.classes])).toEqual([
      ['group', undefined, ['a', 'pure-tag']],
      ['rect', 'box', ['a', 'pure-tag']],
      ['group', 'rotated', ['a', 'pure-tag']],
      ['path', 'edge', ['a', 'pure-tag']],
      ['group', 'marked', ['a', 'pure-tag']],
    ]);
    expect(all.filter(p => p.type === 'text')).toHaveLength(3);
    expect(all).toContainEqual(expect.objectContaining({ type: 'text', fontSize: 21 }));
    expect(all).toContainEqual(expect.objectContaining({ type: 'ellipse', fill: '#123456' }));
    const edge = all.find(p => p.type === 'path' && p.id === 'edge');
    if (edge?.type !== 'path' || !edge.arrowEnd) throw new Error('Expected an end marker');
    expect(edge.arrowEnd.shape).toBe('open');
    expect(flattenPrims(edge.arrowEnd.marker).some(p => Object.hasOwn(p, 'classes'))).toBe(false);
  });

  it.each([ReconcilerMode.Full, ReconcilerMode.Incremental])('%s 编译直接 IR 时定位非法类及数组下标', mode => {
    const mount = (source: IRScene) => {
      const session = new SceneReconciler({}, { mode });
      try {
        session.mount(source);
      } finally {
        session.dispose();
      }
    };
    expect(() =>
      mount({
        type: 'scene',
        version: 1,
        theme: { classes: { 'a b': {} } },
        children: [],
      }),
    ).toThrow(
      expect.objectContaining({
        code: 'CORE_CONTRACT_ERROR',
        details: expect.objectContaining({ irPath: ['theme', 'classes', 'a b'] }),
      }),
    );
    const children: Array<Exclude<IRChild, { type: 'coordinate' }>> = [
      { type: 'node' },
      line,
      { type: 'scope', children: [] },
      { namespace: 'test', type: 'missing' },
    ];
    for (const child of children) {
      expect(() =>
        mount({
          type: 'scene',
          version: 1,
          children: [{ type: 'scope', children: [{ ...child, class: ['ok', 'a b'] }] }],
        }),
      ).toThrow(
        expect.objectContaining({
          code: 'CORE_CONTRACT_ERROR',
          message: expect.stringContaining('["a", "b"]'),
          details: expect.objectContaining({ irPath: ['children', 0, 'children', 0, 'class', 1] }),
        }),
      );
    }
  });
});

const plateSchema = strictObject({ type: literal('path'), kind: literal('plate'), style: PathStyleSchema });
const plate = definePath<ZodInfer<typeof plateSchema>, PathLayoutPart<'labels'>>({
  name: 'plate',
  schema: plateSchema,
  layout: context => {
    const labels = context.layoutHostLabels({
      labels: [context.resolveHostLabel({ text: 'caption' })],
      samples: [{ point: [20, 0], tangent: [1, 0] }],
      sourcePath: ['caption'],
    });
    return { boundsPoints: labels.boundsPoints, outputInput: labels };
  },
  emit: (context, labels) => [
    { type: 'rect', x: 0, y: 0, width: 40, height: 20, stroke: context.appearance.isStrokeEnabled ? 'red' : 'none' },
    ...context.emitPart(labels),
  ],
});

it.each<{
  source: string;
  global?: IRPathStyle;
  local?: IRPathStyle;
  zone?: IRPathStyle;
  own?: IRPathStyle;
  inline?: IRPathStyle;
  enabled: boolean;
}>([
  { source: '内置线宽', enabled: false },
  { source: '主题线宽', global: { strokeWidth: 4 }, enabled: false },
  { source: '作用域线宽', local: { strokeWidth: 4 }, enabled: false },
  { source: '作用域类线宽', zone: { strokeWidth: 4 }, enabled: false },
  { source: '路径类线宽', own: { strokeWidth: 4 }, enabled: true },
  { source: '行内线宽', inline: { strokeWidth: 4 }, enabled: true },
  { source: '主题描边', global: { stroke: 'blue' }, enabled: true },
  { source: '作用域描边', local: { stroke: 'blue' }, enabled: true },
  { source: '作用域类描边', zone: { stroke: 'blue' }, enabled: true },
  { source: '路径类描边', own: { stroke: 'blue' }, enabled: true },
  { source: '行内描边', inline: { stroke: 'blue' }, enabled: true },
  { source: '类禁用描边', own: { stroke: 'none' }, inline: { strokeWidth: 4 }, enabled: false },
  { source: '继承禁用描边', zone: { stroke: 'none' }, own: { strokeWidth: 4 }, enabled: false },
  { source: '行内禁用描边', own: { stroke: 'blue' }, inline: { stroke: 'none' }, enabled: false },
])('严格自定义路径按 $source 决定描边并在回调中读取类标签样式', ({ global, local, zone, own, inline, enabled }) => {
  const { scene } = compileTestResult(
    {
      type: 'scene',
      version: 1,
      theme: {
        defaults: { path: { style: global } },
        classes: {
          zone: { path: { style: zone } },
          plate: { path: { style: own, label: { font: { size: 22 }, textColor: '#123456' } } },
        },
      },
      children: [
        {
          type: 'scope',
          class: 'zone',
          defaults: { path: { style: local } },
          children: [{ type: 'path', kind: 'plate', class: ['plate', 'tag'], style: inline }],
        },
      ],
    },
    { paths: [plate] },
  );
  const all = flattenPrims(scene.primitives);
  expect(all.find(p => p.type === 'rect')).toMatchObject({
    classes: ['plate', 'tag'],
    stroke: enabled ? 'red' : 'none',
  });
  expect(all.find(p => p.type === 'text')).toMatchObject({ fontSize: 22, fill: '#123456' });
});

it('自定义路径标签的类级联变化时，去重后标签相同也要重新布局', () => {
  const source = (classes: Array<string>): IRScene => ({
    type: 'scene',
    version: 1,
    theme: {
      classes: {
        a: { path: { label: { font: { size: 14 } } } },
        b: { path: { label: { font: { size: 24 } } } },
      },
    },
    children: [{ type: 'path', kind: 'plate', class: classes }],
  });
  const options = { paths: [plate] };
  const session = new SceneReconciler(options, { mode: ReconcilerMode.Incremental });
  try {
    const first = session.mount(source(['a', 'b'])).compilation.result;
    expect(flattenPrims(first.scene.primitives).find(p => p.type === 'text')?.fontSize).toBe(24);
    const next = source(['a', 'b', 'a']);
    const result = session.update({
      patched: [
        {
          kind: 'update',
          target: { kind: 'child', scopeId: session.getScopeId(), index: 0 },
          input: next.children[0],
        },
      ],
    }).compilation.result;
    expect(result).toEqual(compileTestResult(next, options));
    expect(flattenPrims(result.scene.primitives).find(p => p.type === 'text')?.fontSize).toBe(14);
  } finally {
    session.dispose();
  }
});
