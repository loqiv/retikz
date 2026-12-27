import type { CompiledArrowEnd, PathPrimitive, RectPrimitive, Scene, SceneResource } from '@retikz/core';
import type { SvgNode } from '@retikz/render/svg';
import { describe, expect, it } from 'vitest';

import { buildSvgDocument, renderToSvgString } from '../../src/svg';

const layout = { x: 0, y: 0, width: 10, height: 10 };

const arrowSpec: CompiledArrowEnd = {
  shape: 'stealth',
  baseSize: 10,
  refX: 8,
  markerWidth: 6,
  markerHeight: 6,
  marker: [
    {
      type: 'path',
      commands: [
        { kind: 'move', to: [0, 0] },
        { kind: 'line', to: [10, 5] },
        { kind: 'line', to: [0, 10] },
        { kind: 'close' },
      ],
      fill: { kind: 'contextStroke' },
    },
  ],
};

const childByTag = (doc: SvgNode, tag: string): SvgNode | undefined =>
  (doc.children ?? []).find((c): c is SvgNode => typeof c !== 'string' && c.tag === tag);

describe('buildSvgDocument — viewBox 格式化', () => {
  it('按 x y width height 顺序原样拼接，支持负数、小数与 0×0', () => {
    const viewBoxOf = (box: Scene['layout']) =>
      buildSvgDocument(
        { resources: { paints: [], clips: [] }, animations: [], primitives: [], layout: box },
        { idPrefix: 'vb' },
      ).attrs.viewBox;

    expect(viewBoxOf({ x: 0, y: 0, width: 100, height: 50 })).toBe('0 0 100 50');
    expect(viewBoxOf({ x: -5.5, y: -2.25, width: 10, height: 4 })).toBe('-5.5 -2.25 10 4');
    expect(viewBoxOf({ x: 0, y: 0, width: 0, height: 0 })).toBe('0 0 0 0');
  });
});

describe('buildSvgDocument', () => {
  it('默认字体写入根属性，省略时不强制；空场景不含 <defs>', () => {
    const empty: Scene = { resources: { paints: [], clips: [] }, animations: [], primitives: [], layout };
    const doc = buildSvgDocument(empty, { idPrefix: 'd1' });

    expect(doc.tag).toBe('svg');
    expect(doc.attrs.viewBox).toBe('0 0 10 10');
    expect(doc.attrs).not.toHaveProperty('font-family');
    expect(childByTag(doc, 'defs')).toBeUndefined();

    expect(buildSvgDocument(empty, { idPrefix: 'font', defaultFontFamily: 'serif' }).attrs['font-family']).toBe(
      'serif',
    );
    expect(renderToSvgString(empty, { idPrefix: 'font', defaultFontFamily: 'serif' })).toContain('font-family="serif"');
  });

  it('将箭头两端放置在所属路径容器中', () => {
    const path: PathPrimitive = {
      type: 'path',
      commands: [
        { kind: 'move', to: [0, 0] },
        { kind: 'line', to: [10, 0] },
      ],
      stroke: '#000',
      arrowStart: arrowSpec,
      arrowEnd: arrowSpec,
    };
    const scene: Scene = { resources: { paints: [], clips: [] }, animations: [], primitives: [path], layout };
    const doc = buildSvgDocument(scene, { idPrefix: 'd1' });
    const group = childByTag(doc, 'g');
    const children = group?.children?.filter((child): child is SvgNode => typeof child !== 'string');
    expect(children).toHaveLength(3);
    expect(children?.[0].tag).toBe('path');
    expect(children?.[1].attrs.transform).toContain('rotate(180)');
    expect(children?.[1].attrs.transform).not.toContain('translate(0 0)');
    expect(children?.[2].attrs.transform).toContain('translate(10 0)');
    expect(children?.[2].attrs.transform).not.toContain('rotate(0)');
  });

  it('idPrefix 具有确定性与隔离性，不安全前缀在发射 ID 与 url() 前标准化', () => {
    const gradient: SceneResource = {
      kind: 'paint',
      id: 'paint-1',
      spec: {
        kind: 'linearGradient',
        stops: [
          { offset: 0, color: '#000' },
          { offset: 1, color: '#fff' },
        ],
      },
    };
    const rect: RectPrimitive = {
      type: 'rect',
      x: 0,
      y: 0,
      width: 5,
      height: 5,
      fill: { kind: 'resourceRef', id: 'paint-1' },
    };
    const scene: Scene = { animations: [], primitives: [rect], layout, resources: { paints: [gradient], clips: [] } };

    const a1 = renderToSvgString(scene, { idPrefix: 'a' });
    const a2 = renderToSvgString(scene, { idPrefix: 'a' });
    const b1 = renderToSvgString(scene, { idPrefix: 'b' });

    expect(a1).toBe(a2);
    expect(a1).not.toBe(b1);
    expect(a1).toContain('id="retikz-paint-a-paint-1"');
    expect(a1).toContain('url(#retikz-paint-a-paint-1)');
    expect(b1).toContain('id="retikz-paint-b-paint-1"');
    expect(a1).not.toContain('retikz-paint-b-');

    const unsafePrefix = 'bad prefix:foo.bar)';
    const safeOut = renderToSvgString(scene, { idPrefix: unsafePrefix });
    const id = safeOut.match(/id="(retikz-paint-[^"]+)"/)?.[1];
    expect(id).toMatch(/^[A-Za-z_][A-Za-z0-9_-]*$/);
    expect(safeOut).toContain(`url(#${id})`);
    expect(safeOut).not.toContain(unsafePrefix);
  });
});
