import type { CompiledArrowEnd, PathPrimitive, Scene, ScenePrimitive, SceneResources } from '@retikz/core';
import { describe, expect, it } from 'vitest';

import type { SvgNode } from '../../src/svg';
import { buildSvgDocument, renderToSvgString, SvgOutputMode } from '../../src/svg';

const sceneOf = (primitives: Scene['primitives'], resources?: Scene['resources']): Scene => ({
  animations: [],
  primitives,
  layout: { x: 0, y: 0, width: 10, height: 10 },
  resources: resources ?? { paints: [], clips: [] },
});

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

const elementChildren = (element: SvgNode): Array<SvgNode> => (element.children as Array<SvgNode> | undefined) ?? [];

const findChild = (element: SvgNode, type: string): SvgNode => {
  const child = elementChildren(element).find(c => c.tag === type);
  expect(child).toBeDefined();
  return child as SvgNode;
};

describe('renderToSvgString 序列化与尺寸推导', () => {
  it('静态模式下共享不能节省字节或路径带有非共享特性时保留原标记，带纯色描边的重复长路径参与共享', () => {
    const small: PathPrimitive = { type: 'path', fill: 'blue', commands: [{ kind: 'move', to: [1, 2] }] };
    const large: PathPrimitive = {
      ...small,
      commands: Array.from({ length: 40 }, (_, i) => ({ kind: 'line', to: [i, i + 1] })),
    };
    const scene = sceneOf([small, small, large, { ...large, stroke: 'green' }]);
    const staticSvg = renderToSvgString(scene, { idPrefix: 'math', mode: SvgOutputMode.Static });
    expect(staticSvg).toContain('xmlns="http://www.w3.org/2000/svg"');
    expect(staticSvg.match(/<use /g)).toHaveLength(2);
    expect(staticSvg).toContain('stroke="green"');
    expect(staticSvg.match(/d="M 1 2"/g)).toHaveLength(2);
  });

  it.each([
    [{}, 240, 120],
    [{ width: 480 }, 480, 240],
    [{ height: 60 }, 120, 60],
    [{ width: 400, height: 300 }, 400, 300],
  ])('显示尺寸默认取内容边界，单轴按比例推导且不覆盖 viewBox：%j', (size, width, height) => {
    const scene: Scene = {
      resources: { paints: [], clips: [] },
      animations: [],
      primitives: [],
      layout: { x: -20, y: -10, width: 240, height: 120 },
    };
    const svg = renderToSvgString(scene, { idPrefix: 'size', ...size });

    expect(svg).toMatch(/^<svg\b/);
    expect(svg).toContain(`width="${width}"`);
    expect(svg).toContain(`height="${height}"`);
    expect(svg).toContain('viewBox="-20 -10 240 120"');
  });

  it('正数亚像素内容保持原尺寸，退化轴使用最小宿主尺寸 1', () => {
    const scene: Scene = {
      resources: { paints: [], clips: [] },
      animations: [],
      primitives: [],
      layout: { x: 0, y: 0, width: 0.25, height: 0.5 },
    };
    const svg = renderToSvgString(scene, { idPrefix: 'subpixel' });
    expect(svg).toContain('width="0.25"');
    expect(svg).toContain('height="0.5"');

    const empty = renderToSvgString({ ...scene, layout: { ...scene.layout, width: 0 } }, { idPrefix: 'zero' });
    expect(empty).toContain('width="1"');
    expect(empty).toContain('height="0.5"');
  });

  it('文本内容里的 XML 特殊字符被转义，空场景不含 <defs>', () => {
    const text: ScenePrimitive = {
      type: 'text',
      x: 0,
      y: 0,
      lines: [{ text: 'a < b & c' }],
      fontSize: 12,
      align: 'start',
      baseline: 'alphabetic',
      lineHeight: 12,
      measuredWidth: 40,
      measuredHeight: 12,
    };
    const out = renderToSvgString(sceneOf([text]), { idPrefix: 'd1' });

    expect(out.startsWith('<svg viewBox="0 0 10 10"')).toBe(true);
    expect(out).not.toContain('<defs');
    expect(out).toContain('a &lt; b &amp; c');
    expect(out).not.toContain('a < b & c');
  });
});

describe('SVG 字符串与描述树等价性', () => {
  it('字符串序列化与描述树保持同一份 SVG 语义（含 var() style、defs、shadow、clip、arrow 与自闭合标签）', () => {
    const resources: SceneResources = {
      paints: [
        {
          kind: 'paint',
          id: 'paint-1',
          spec: {
            kind: 'linearGradient',
            stops: [
              { offset: 0, color: '#123' },
              { offset: 1, color: '#fed', opacity: 0.8 },
            ],
          },
        },
      ],
      clips: [
        {
          kind: 'clip',
          id: 'clip-1',
          path: {
            commands: [
              { kind: 'move', to: [0, 0] },
              { kind: 'line', to: [16, 0] },
              { kind: 'line', to: [16, 12] },
              { kind: 'line', to: [0, 12] },
              { kind: 'close' },
            ],
            fillRule: 'nonzero',
          },
        },
      ],
    };
    const scene: Scene = {
      animations: [],
      layout: { x: 0, y: 0, width: 20, height: 20 },
      resources,
      primitives: [
        {
          type: 'rect',
          x: 1,
          y: 2,
          width: 8,
          height: 6,
          fill: 'var(--brand)',
          stroke: 'var(--outline)',
          strokeWidth: 2,
          shadow: { offsetX: 1, offsetY: 2, blur: 4, color: '#000', opacity: 0.25 },
        },
        {
          type: 'group',
          clipRef: 'clip-1',
          children: [
            {
              type: 'rect',
              x: 2,
              y: 3,
              width: 4,
              height: 5,
              fill: { kind: 'resourceRef', id: 'paint-1' },
            },
          ],
        },
        {
          type: 'path',
          commands: [
            { kind: 'move', to: [0, 0] },
            { kind: 'line', to: [10, 10] },
          ],
          stroke: '#000',
          strokeWidth: 1,
          arrowStart: arrowSpec,
          arrowEnd: arrowSpec,
        },
      ],
    };

    const svgString = renderToSvgString(scene, { idPrefix: 'parity' });
    const svgElement = buildSvgDocument(scene, { idPrefix: 'parity' });

    expect(svgString).toContain('viewBox="0 0 20 20"');
    expect(svgElement.attrs.viewBox).toBe('0 0 20 20');
    expect(svgString).toContain('stroke-width="2"');
    expect(svgString).not.toContain('strokeWidth');
    expect(svgString).toContain('style="fill:var(--brand);stroke:var(--outline)"');
    expect(svgString).not.toContain('fill="var(--brand)"');
    expect(svgString).toContain('<rect ');
    expect(svgString).toContain('/>');

    const varRect = findChild(svgElement, 'rect');
    expect(varRect.attrs['stroke-width']).toBe(2);
    expect(varRect.attrs.fill).toBeUndefined();
    expect(varRect.attrs.stroke).toBeUndefined();
    expect(varRect.style).toEqual({ fill: 'var(--brand)', stroke: 'var(--outline)' });

    const defs = findChild(svgElement, 'defs');
    const defsChildren = elementChildren(defs);
    const gradient = defsChildren.find(c => c.tag === 'linearGradient');
    const clipPath = defsChildren.find(c => c.tag === 'clipPath');
    const filter = defsChildren.find(c => c.tag === 'filter');

    expect(svgString).toContain('scale(');
    expect(gradient?.attrs.id).toBe('retikz-paint-parity-paint-1');
    expect(clipPath?.attrs.id).toBe('retikz-clip-parity-clip-1');
    expect(filter).toBeDefined();
    expect(svgString).toContain('id="retikz-paint-parity-paint-1"');
    expect(svgString).toContain('id="retikz-clip-parity-clip-1"');
    expect(svgString).toContain('flood-color="#000"');
    expect(svgString).toContain('flood-opacity="0.25"');

    const dropShadow = elementChildren(filter as SvgNode)[0];
    expect(dropShadow.tag).toBe('feDropShadow');
    expect(dropShadow.attrs['flood-color']).toBe('#000');
    expect(dropShadow.attrs['flood-opacity']).toBe(0.25);

    const group = findChild(svgElement, 'g');
    expect(group.attrs['clip-path']).toBe('url(#retikz-clip-parity-clip-1)');
    expect(svgString).toContain('clip-path="url(#retikz-clip-parity-clip-1)"');

    const paintedRect = elementChildren(group)[0];
    expect(paintedRect.attrs.fill).toBe('url(#retikz-paint-parity-paint-1)');
    expect(svgString).toContain('fill="url(#retikz-paint-parity-paint-1)"');

    const collectPaths = (element: SvgNode): Array<SvgNode> => [
      ...(element.tag === 'path' ? [element] : []),
      ...elementChildren(element).flatMap(collectPaths),
    ];
    const arrows = collectPaths(svgElement).filter(path => path.attrs.d === 'M 0 0 L 10 5 L 0 10 Z');
    expect(arrows).toHaveLength(2);
    expect(arrows.map(path => path.attrs.fill)).toEqual(['#000', '#000']);
    expect(svgString.match(/d="M 0 0 L 10 5 L 0 10 Z"/g)).toHaveLength(2);
  });
});
