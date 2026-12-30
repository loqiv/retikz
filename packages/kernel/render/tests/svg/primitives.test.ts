import type { GroupPrimitive, PathPrimitive, RectPrimitive, Scene, ScenePrimitive, TextPrimitive } from '@retikz/core';
import { describe, expect, it } from 'vitest';

import type { SvgNode } from '../../src/svg';
import { buildSvgDocument, renderToSvgString, SvgOutputMode } from '../../src/svg';
import { buildPrimitiveNode } from '../../src/svg/emit/primitives';

describe('buildPrimitive：基础几何图元', () => {
  const baseRect: RectPrimitive = {
    type: 'rect',
    x: 1,
    y: 2,
    width: 30,
    height: 20,
    cornerRadius: 6,
    fill: '#fff',
    stroke: '#000',
    strokeWidth: 1.5,
    dashOffset: 4,
  };

  it('rect 映射为 kebab/SVG 真名属性，等圆角简写为 rx，不泄露 React camelCase', () => {
    const el = buildPrimitiveNode(baseRect);

    expect(el.tag).toBe('rect');
    expect(el.attrs).toMatchObject({
      x: 1,
      y: 2,
      width: 30,
      height: 20,
      rx: 6,
      fill: '#fff',
      stroke: '#000',
      'stroke-width': 1.5,
      'stroke-dashoffset': 4,
    });
    expect(el.attrs.ry).toBeUndefined();
    expect('strokeWidth' in el.attrs).toBe(false);
    expect(el.style).toBeUndefined();
  });

  it('ellipse 缺省或零角度 rotate 时不写 transform，显式非零 rotate 按精度围绕中心旋转', () => {
    const plain = buildPrimitiveNode({ type: 'ellipse', cx: 0, cy: 0, rx: 10, ry: 5 });
    expect(plain.tag).toBe('ellipse');
    expect(plain.attrs.transform).toBeUndefined();
    expect(plain.attrs.fill).toBe('none');

    const zero = buildPrimitiveNode({ type: 'ellipse', cx: 50, cy: 30, rx: 10, ry: 5, rotate: 0.001 });
    expect(zero.attrs.transform).toBeUndefined();

    const rotated = buildPrimitiveNode({ type: 'ellipse', cx: 50, cy: 30, rx: 10, ry: 5, rotate: 45.126 });
    expect(rotated.attrs.transform).toBe('rotate(45.13 50 30)');
  });

  it('path 生成 d 字符串并透传 stroke；省略 fill 时输出 fill="none"', () => {
    const path: PathPrimitive = {
      type: 'path',
      commands: [
        { kind: 'move', to: [0, 0] },
        { kind: 'line', to: [10, 10] },
      ],
      stroke: '#000',
      strokeWidth: 1,
    };
    const el = buildPrimitiveNode(path);

    expect(el.tag).toBe('path');
    expect(el.attrs).toMatchObject({ d: 'M 0 0 L 10 10', fill: 'none', stroke: '#000' });
  });
});

describe('buildPrimitive：文本基线与行级样式', () => {
  const baseText: TextPrimitive = {
    type: 'text',
    x: 0,
    y: 0,
    fontSize: 14,
    align: 'middle',
    baseline: 'middle',
    lineHeight: 16,
    lines: [{ text: 'L1' }, { text: 'L2' }, { text: 'L3' }],
    measuredWidth: 0,
    measuredHeight: 0,
  };

  it('多行块按 baseline 推导首行 dy，其余行按 lineHeight 递进', () => {
    const middle = buildPrimitiveNode(baseText);
    const middleSpans = middle.children as Array<SvgNode>;
    expect(middle.attrs['text-anchor']).toBe('middle');
    expect(middle.attrs['dominant-baseline']).toBe('central');
    expect(middleSpans.map(s => s.attrs.dy)).toEqual([-16, 16, 16]);
    expect(middleSpans[0].children).toEqual(['L1']);

    const top = buildPrimitiveNode({ ...baseText, align: 'start', baseline: 'top' });
    expect(top.attrs['text-anchor']).toBe('start');
    expect(top.attrs['dominant-baseline']).toBe('text-before-edge');
    expect((top.children as Array<SvgNode>)[0].attrs.dy).toBeUndefined();

    const bottom = buildPrimitiveNode({ ...baseText, baseline: 'bottom' });
    expect((bottom.children as Array<SvgNode>)[0].attrs.dy).toBe(-32);

    const singleMiddle = buildPrimitiveNode({ ...baseText, lines: [{ text: 'only' }] });
    expect(singleMiddle.children).toEqual(['only']);

    const alphabetic = buildPrimitiveNode({
      ...baseText,
      align: 'end',
      baseline: 'alphabetic',
      lines: [{ text: 'only' }],
    });
    expect(alphabetic.attrs['text-anchor']).toBe('end');
    expect(alphabetic.attrs['dominant-baseline']).toBe('alphabetic');
    expect(alphabetic.children).toEqual(['only']);
  });

  it('行级 opacity 落到 tspan 的 fill-opacity，显式文本颜色原样透传', () => {
    const node = buildPrimitiveNode({
      ...baseText,
      fill: '#ffffff',
      lines: [{ text: 'a', opacity: 0.5 }, { text: 'b' }],
    });
    expect(node.attrs.fill).toBe('#ffffff');
    const [t0] = node.children as Array<SvgNode>;
    expect(t0.attrs['fill-opacity']).toBe(0.5);
    expect('opacity' in t0.attrs).toBe(false);
  });
});

describe('buildPrimitive：组递归、变换与裁剪', () => {
  it('group 保留多段 transforms、clip-path 并递归构建嵌套子图元', () => {
    const nested: GroupPrimitive = {
      type: 'group',
      transforms: [
        { kind: 'translate', x: 10, y: 20 },
        { kind: 'rotate', degrees: 45 },
      ],
      clipRef: 'c1',
      children: [
        {
          type: 'group',
          transforms: [{ kind: 'translate', x: 1, y: 1 }],
          children: [
            {
              type: 'path',
              commands: [
                { kind: 'move', to: [0, 0] },
                { kind: 'line', to: [1, 0] },
              ],
              stroke: '#000',
              dashOffset: 2,
            },
          ],
        },
        { type: 'ellipse', cx: 0, cy: 0, rx: 2, ry: 2 },
      ],
    };
    const el = buildPrimitiveNode(nested, {
      env: { mode: SvgOutputMode.Hydratable, animate: true },
      store: { clipRefUrl: id => `url(#cp-${id})` },
    });
    expect(el.tag).toBe('g');
    expect(el.attrs.transform).toBe('translate(10 20) rotate(45)');
    expect(el.attrs['clip-path']).toBe('url(#cp-c1)');

    const [inner, ellipse] = el.children as Array<SvgNode>;
    expect(inner.tag).toBe('g');
    expect(inner.attrs.transform).toBe('translate(1 1)');
    expect((inner.children as Array<SvgNode>)[0].attrs['stroke-dashoffset']).toBe(2);
    expect(ellipse.tag).toBe('ellipse');
  });

  it('group 缺省 transforms 时不输出 transform 属性', () => {
    const group: GroupPrimitive = { type: 'group', children: [{ type: 'rect', x: 0, y: 0, width: 5, height: 5 }] };
    expect(buildPrimitiveNode(group).attrs.transform).toBeUndefined();
  });
});

describe('SVG 身份挂点与 meta 不可见契约', () => {
  it('各类型图元按 id 写入 data-retikz-id，无 id 省略；携带 meta 不产生任何额外属性或输出差异', () => {
    const items: Array<ScenePrimitive> = [
      { type: 'rect', id: 'a', x: 0, y: 0, width: 10, height: 10, fill: '#f00' },
      {
        type: 'path',
        id: 'edge1',
        commands: [
          { kind: 'move', to: [0, 0] },
          { kind: 'line', to: [10, 10] },
        ],
        stroke: '#000',
      },
      { type: 'ellipse', id: 'el', cx: 5, cy: 5, rx: 3, ry: 2, fill: '#0f0' },
      {
        type: 'text',
        id: 'tx',
        x: 0,
        y: 0,
        lines: [{ text: 'A' }],
        fontSize: 12,
        align: 'start',
        baseline: 'top',
        lineHeight: 14,
        measuredWidth: 12,
        measuredHeight: 14,
        fill: '#333',
      },
      { type: 'group', id: 'sc', children: [{ type: 'rect', x: 0, y: 0, width: 5, height: 5, stroke: '#444' }] },
    ];

    for (const base of items) {
      const withMeta = { ...base, meta: { source: 'plot', datum: 3 } } as ScenePrimitive;
      const node = buildPrimitiveNode(withMeta);
      expect(node).toEqual(buildPrimitiveNode(base));
      expect(node.attrs['data-retikz-id']).toBe(base.id);
      expect('meta' in node.attrs).toBe(false);
    }

    const anonymous = buildPrimitiveNode({ type: 'rect', x: 0, y: 0, width: 10, height: 10, fill: '#f00' });
    expect('data-retikz-id' in anonymous.attrs).toBe(false);
  });

  it('整场景输出仅对有 id 图元发射 data-retikz-id，且带 meta 与无 meta 逐字节一致', () => {
    const layout = { x: 0, y: 0, width: 100, height: 100 };
    const withMeta: Scene = {
      resources: { paints: [], clips: [] },
      animations: [],
      layout,
      primitives: [
        { type: 'rect', id: 'a', x: 0, y: 0, width: 10, height: 10, fill: '#f00', meta: { source: 'plot', datum: 1 } },
        { type: 'rect', x: 20, y: 0, width: 10, height: 10, fill: '#00f' },
      ],
    };
    const withoutMeta: Scene = {
      ...withMeta,
      primitives: [
        { type: 'rect', id: 'a', x: 0, y: 0, width: 10, height: 10, fill: '#f00' },
        { type: 'rect', x: 20, y: 0, width: 10, height: 10, fill: '#00f' },
      ],
    };

    const doc = buildSvgDocument(withMeta, { idPrefix: 'fig' });
    const rects = (doc.children ?? []).filter((n): n is SvgNode => typeof n !== 'string' && n.tag === 'rect');
    expect(rects[0].attrs['data-retikz-id']).toBe('a');
    expect('data-retikz-id' in rects[1].attrs).toBe(false);
    expect(renderToSvgString(withMeta, { idPrefix: 'fig' })).toBe(renderToSvgString(withoutMeta, { idPrefix: 'fig' }));
  });
});
