import type { ClipResource, GroupPrimitive, Scene } from '@retikz/core';
import { describe, expect, it } from 'vitest';

import { buildSvgDocument } from '../../src/svg';
import type { SvgNode } from '../../src/svg';
import { SvgOutputMode } from '../../src/svg';
import { buildPrimitiveNode } from '../../src/svg/emit/primitives';

const layout = { x: 0, y: 0, width: 100, height: 100 };

const extractClipDefinition = (resource: ClipResource, idPrefix = 'scene'): SvgNode => {
  const scene: Scene = {
    resources: { paints: [], clips: [resource] },
    animations: [],
    primitives: [{ type: 'group', clipRef: resource.id, children: [] }],
    layout,
  };
  const doc = buildSvgDocument(scene, { idPrefix });
  const defs = (doc.children ?? []).find((node): node is SvgNode => typeof node !== 'string' && node.tag === 'defs');
  return defs?.children?.[0] as SvgNode;
};

describe('SVG clipPath 定义构建', () => {
  it('将 canonical clip path 物化为单个遵循 fillRule 的 <clipPath><path/></clipPath>', () => {
    const resource: ClipResource = {
      kind: 'clip',
      id: 'clip-1',
      path: {
        fillRule: 'evenodd',
        commands: [
          { kind: 'move', to: [5, 0] },
          { kind: 'arc', center: [-5, 0], radius: 10, startAngle: 0, endAngle: 360 },
          { kind: 'close' },
          { kind: 'move', to: [15, 0] },
          { kind: 'arc', center: [5, 0], radius: 10, startAngle: 0, endAngle: 360 },
          { kind: 'close' },
        ],
      },
    };

    const definition = extractClipDefinition(resource);

    expect(definition.tag).toBe('clipPath');
    expect(definition.attrs.id).toBe('retikz-clip-scene-clip-1');
    expect(definition.children).toEqual([
      {
        tag: 'path',
        attrs: {
          d: 'M 5 0 A 10 10 0 0 1 -15 0 A 10 10 0 0 1 5 0 Z M 15 0 A 10 10 0 0 1 -5 0 A 10 10 0 0 1 15 0 Z',
          'clip-rule': 'evenodd',
        },
      },
    ]);
  });

  it('close 后的 arc 从声明起点建立新子路径，负坐标原样保留', () => {
    const closeArc = extractClipDefinition({
      kind: 'clip',
      id: 'clip-1',
      path: {
        fillRule: 'nonzero',
        commands: [
          { kind: 'move', to: [0, 0] },
          { kind: 'line', to: [1, 0] },
          { kind: 'close' },
          { kind: 'arc', center: [5, 5], radius: 2, startAngle: 0, endAngle: 180 },
        ],
      },
    });
    expect(closeArc.children?.[0]).toEqual({
      tag: 'path',
      attrs: { d: 'M 0 0 L 1 0 Z M 7 5 A 2 2 0 0 1 3 5', 'clip-rule': 'nonzero' },
    });

    const negative = extractClipDefinition(
      {
        kind: 'clip',
        id: 'clip-neg',
        path: {
          fillRule: 'nonzero',
          commands: [
            { kind: 'move', to: [-5, -10] },
            { kind: 'line', to: [40, 0] },
            { kind: 'line', to: [20, 40] },
            { kind: 'close' },
          ],
        },
      },
      'c',
    );
    expect(negative.attrs.id).toBe('retikz-clip-c-clip-neg');
    const shape = negative.children?.[0] as SvgNode;
    expect(String(shape.attrs.d)).toContain('M -5 -10');
    expect(String(shape.attrs.d)).toContain('L 40 0');
  });

  it('按需登记 clipPath：未被引用的裁剪资源不输出 <defs>，多次引用只输出一份定义', () => {
    const resource: ClipResource = {
      kind: 'clip',
      id: 'shared-clip',
      path: {
        fillRule: 'nonzero',
        commands: [
          { kind: 'move', to: [0, 0] },
          { kind: 'line', to: [10, 0] },
          { kind: 'line', to: [10, 10] },
          { kind: 'close' },
        ],
      },
    };
    const unusedDoc = buildSvgDocument(
      { resources: { paints: [], clips: [resource] }, animations: [], primitives: [], layout },
      { idPrefix: 'lazy' },
    );
    expect((unusedDoc.children ?? []).find(node => typeof node !== 'string' && node.tag === 'defs')).toBeUndefined();

    const sharedDoc = buildSvgDocument(
      {
        resources: { paints: [], clips: [resource] },
        animations: [],
        primitives: [
          { type: 'group', clipRef: 'shared-clip', children: [] },
          { type: 'group', clipRef: 'shared-clip', children: [] },
        ],
        layout,
      },
      { idPrefix: 'lazy' },
    );
    const defs = (sharedDoc.children ?? []).find(
      (node): node is SvgNode => typeof node !== 'string' && node.tag === 'defs',
    );
    expect(defs?.children).toHaveLength(1);
    const clipNode = defs?.children?.[0] as SvgNode | undefined;
    expect(clipNode?.attrs.id).toBe('retikz-clip-lazy-shared-clip');
  });
});

describe('buildPrimitiveNode — GroupPrimitive.clipRef 引用边界', () => {
  const hydratableEnv = { mode: SvgOutputMode.Hydratable, animate: true } as const;

  it('支持自定义 clipRefUrl、缺省回退、空字符串 clipRef、省略及嵌套 group', () => {
    const withResolver = buildPrimitiveNode(
      {
        type: 'group',
        clipRef: 'clip-1',
        children: [{ type: 'rect', x: 0, y: 0, width: 10, height: 10, fill: 'red' }],
      },
      { env: hydratableEnv, store: { clipRefUrl: id => `url(#C-${id})` } },
    );
    expect(withResolver.attrs['clip-path']).toBe('url(#C-clip-1)');

    const defaultResolver = buildPrimitiveNode({
      type: 'group',
      clipRef: 'clip-2',
      children: [],
    });
    expect(defaultResolver.attrs['clip-path']).toBe('url(#clip-2)');

    const emptyClipRef = buildPrimitiveNode(
      { type: 'group', clipRef: '', children: [] },
      { env: hydratableEnv, store: { clipRefUrl: id => `url(#C-${id})` } },
    );
    expect(emptyClipRef.attrs['clip-path']).toBe('url(#C-)');

    const absent = buildPrimitiveNode({ type: 'group', children: [] });
    expect(absent.attrs['clip-path']).toBeUndefined();

    const nested: GroupPrimitive = {
      type: 'group',
      clipRef: 'clip-1',
      children: [
        {
          type: 'group',
          clipRef: 'clip-2',
          children: [{ type: 'rect', x: 0, y: 0, width: 5, height: 5, fill: 'blue' }],
        },
      ],
    };
    const outer = buildPrimitiveNode(nested, { env: hydratableEnv, store: { clipRefUrl: id => `url(#${id})` } });
    expect(outer.attrs['clip-path']).toBe('url(#clip-1)');
    expect((outer.children as Array<SvgNode>)[0].attrs['clip-path']).toBe('url(#clip-2)');
  });
});
