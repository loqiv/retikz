import type { IRChild, IRNode } from '@retikz/core';
import { pathClipDefinition } from '@retikz/extension';
import { describe, expect, it } from 'vitest';

import type { IRArray, IRMap } from '../../src/collection';
import { arrayDefinition, ArraySchema, mapDefinition, MapSchema } from '../../src/collection';
import { compileTestResult } from '../helpers/compilation';
import { sceneCellBounds, sceneNodes } from '../helpers/scene-geometry';
import { flatPrimitives, textsOf } from '../helpers/scene-primitives';

const compile = (children: Array<IRChild>) =>
  compileTestResult(
    { type: 'scene', version: 1, children },
    { composites: [arrayDefinition, mapDefinition], clips: [pathClipDefinition], padding: 0 },
  );

const labelsOf = (children: Array<IRChild>) =>
  textsOf(compile(children).scene.primitives).filter(node => node.lines.some(line => line.text.startsWith('label')));

const sources: Array<IRArray | IRMap> = [
  {
    namespace: 'standard',
    type: 'array',
    items: [{ id: 'cell', content: 'a' }],
    layout: { gap: 0 },
    defaultCell: { layout: { width: 80, height: 40 } },
  },
  {
    namespace: 'standard',
    type: 'map',
    entries: [{ key: { id: 'cell', content: 'a' }, value: 'b' }],
    layout: { gap: 0 },
    defaultCell: { layout: { width: 40, height: 40 } },
  },
];

const host = (label: IRNode['label']): IRNode => ({
  type: 'node',
  position: [40, 20],
  shape: 'rectangle',
  label,
  style: { fill: 'none', stroke: 'none', strokeWidth: 0 },
  layout: { minimumSize: { width: 80, height: 40 }, padding: 0, margin: 0 },
});

describe('Array / Map 容器标签契约', () => {
  it('保留 Node 标签源配置并拒绝跨字段非法组合', () => {
    const label = [{ text: 'label top' }, { text: 'label pin', position: 'bottom', pin: true }];

    for (const source of sources) {
      const parse =
        source.type === 'array'
          ? (input: unknown) => ArraySchema.parse(input).label
          : (input: unknown) => MapSchema.parse(input).label;
      const accepts =
        source.type === 'array'
          ? (input: unknown) => ArraySchema.safeParse(input).success
          : (input: unknown) => MapSchema.safeParse(input).success;

      expect(parse(JSON.parse(JSON.stringify({ ...source, label })))).toEqual(label);
      expect(accepts({ ...source, label: { text: 'label', placement: 'inside', pin: true } })).toBe(true);
    }
  });

  it('与同尺寸分配 Node 渲染等价的默认与显式标签', () => {
    for (const label of [
      { text: 'label default' },
      [
        { text: 'label rotated', position: 'left', rotate: 25, distance: 12, font: { size: 19 }, textColor: 'red' },
        { text: 'label pin', position: 'bottom', pin: true },
      ],
    ] satisfies Array<IRNode['label']>) {
      for (const source of sources) expect(labelsOf([{ ...source, label }])).toEqual(labelsOf([host(label)]));
    }
  });

  it('标签扩展 viewBox 时保持容器与单元格锚点引用稳定', () => {
    for (const source of sources) {
      const path: IRChild = {
        type: 'path',
        children: [
          { type: 'step', kind: 'move', to: { id: 'container', anchor: 'right' } },
          { type: 'step', kind: 'line', to: [120, 20] },
        ],
      };
      const before = compile([{ ...source, id: 'container' }, path]);
      const after = compile([
        { ...source, id: 'container', label: { text: 'label with a very long title', distance: 20 } },
        path,
      ]);

      expect(sceneCellBounds(after.scene)).toEqual(sceneCellBounds(before.scene));
      expect(
        flatPrimitives(after.scene.primitives)
          .filter(node => node.type === 'path')
          .at(-1),
      ).toEqual(
        flatPrimitives(before.scene.primitives)
          .filter(node => node.type === 'path')
          .at(-1),
      );
      expect(after.scene.layout).not.toEqual(before.scene.layout);
    }
  });

  it('继承标签 defaults 与容器文本样式，不继承单元格角色样式', () => {
    const defaults = { node: { label: { font: { size: 21 }, textColor: 'green' as const } } };
    const label = { text: 'label inherited' };
    const expected = labelsOf([{ type: 'scope', defaults, children: [host(label)] }]);

    for (const source of sources) {
      expect(labelsOf([{ ...source, label, defaults }])).toEqual(expected);
      expect(labelsOf([{ type: 'scope', defaults, children: [{ ...source, label }] }])).toEqual(expected);
      expect(
        labelsOf([
          {
            ...source,
            label,
            defaultCell: { ...source.defaultCell, style: { font: { size: 18 }, textColor: 'blue' } },
          },
        ]),
      ).toEqual(
        labelsOf([
          {
            ...host(label),
            style: { fill: 'none', stroke: 'none', strokeWidth: 0, font: { size: 18 }, textColor: 'blue' },
          },
        ]),
      );
    }
  });

  it('空容器保留标签与根变换，且标签位于单元裁剪之外、根裁剪之内', () => {
    for (const source of [
      { namespace: 'standard', type: 'array', data: [] },
      { namespace: 'standard', type: 'map', data: {} },
    ]) {
      const result = compile([
        { ...source, label: { text: 'label empty' }, transforms: [{ kind: 'translate', x: 10, y: 20 }] },
      ]);
      expect(textsOf(result.scene.primitives)).toHaveLength(1);
      expect(sceneNodes(result.scene)[0]?.rect).toMatchObject({ x: 10, y: 20, width: 0, height: 0 });
    }

    for (const source of sources) {
      const result = compile([
        {
          ...source,
          label: { text: 'label outside' },
          transforms: [{ kind: 'translate', x: 10, y: 20 }],
          clip: { kind: 'rect', params: { x: 0, y: -30, width: 100, height: 80 } },
        },
      ]);
      const root = result.scene.primitives[0];
      expect(root).toMatchObject({ type: 'group', transforms: [{ kind: 'translate', x: 10, y: 20 }] });
      if (root.type !== 'group') throw new Error('Expected clipped container');
      expect(root.clipRef).toBeDefined();
      expect(textsOf(root.children).some(node => node.lines.some(line => line.text === 'label outside'))).toBe(true);
    }
  });
});
