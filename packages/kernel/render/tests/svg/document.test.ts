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
  it('空场景不强制写入根字体与 <defs>', () => {
    const empty: Scene = { resources: { paints: [], clips: [] }, animations: [], primitives: [], layout };
    const doc = buildSvgDocument(empty, { idPrefix: 'd1' });

    expect(doc.tag).toBe('svg');
    expect(doc.attrs.viewBox).toBe('0 0 10 10');
    expect(doc.attrs).not.toHaveProperty('font-family');
    expect(childByTag(doc, 'defs')).toBeUndefined();
    expect(renderToSvgString(empty, { idPrefix: 'd1' })).not.toContain('font-family');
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

  it('序列化快速路径正确转义特殊 XML 属性与文本字符，并保持缩放轴 6 位有效数字语义', () => {
    const scene: Scene = {
      animations: [],
      layout,
      resources: { paints: [], clips: [] },
      primitives: [
        {
          type: 'group',
          id: 'g&"<1>',
          transforms: [{ kind: 'scale', x: 1.234567, y: 0.9999999 }],
          children: [
            {
              type: 'text',
              x: 10,
              y: 20,
              lines: [{ text: 'a < b & c > d' }],
              fontSize: 12,
              fontFamily: '"Inter", sans-serif',
              align: 'start',
              baseline: 'alphabetic',
              lineHeight: 14,
              measuredWidth: 40,
              measuredHeight: 14,
            },
          ],
        },
      ],
    };

    const svg = renderToSvgString(scene, { idPrefix: 'esc' });
    expect(svg).toContain('data-retikz-id="g&amp;&quot;&lt;1>"');
    expect(svg).toContain('font-family="&quot;Inter&quot;, sans-serif"');
    expect(svg).toContain('>a &lt; b &amp; c &gt; d</text>');
    expect(svg).toContain('transform="scale(1.23457 0.9999999)"');
  });
});
