import type { CssColorValue, PaintResource, PathPrimitive, RectPrimitive } from '@retikz/core';
import { describe, expect, it } from 'vitest';

import { SvgOutputMode } from '../../src/svg';
import type { SvgNode } from '../../src/svg';
import { buildPaintDefinition } from '../../src/svg/emit/defs/paint';
import { buildPrimitiveNode } from '../../src/svg/emit/primitives';

const rect = (fill: RectPrimitive['fill']): RectPrimitive => ({
  type: 'rect',
  x: 0,
  y: 0,
  width: 10,
  height: 10,
  fill,
});

describe('buildPrimitiveNode — PaintValue fill / stroke 分派', () => {
  const customPaintRuntime = {
    env: { mode: SvgOutputMode.Hydratable, animate: true },
    store: { paintRefUrl: (id: string) => `url(#X-${id})` },
  } as const;

  it('纯色、var()、resourceRef（自定义与缺省）及 contextStroke 正确分派到 attrs 或 style', () => {
    expect(buildPrimitiveNode(rect('red')).attrs.fill).toBe('red');

    const varFill = buildPrimitiveNode(rect('var(--bg)'));
    expect(varFill.attrs.fill).toBeUndefined();
    expect(varFill.style?.fill).toBe('var(--bg)');

    expect(buildPrimitiveNode(rect({ kind: 'resourceRef', id: 'paint-1' }), customPaintRuntime).attrs.fill).toBe(
      'url(#X-paint-1)',
    );
    expect(buildPrimitiveNode(rect({ kind: 'resourceRef', id: 'paint-2' })).attrs.fill).toBe('url(#paint-2)');
    expect(buildPrimitiveNode(rect({ kind: 'contextStroke' })).attrs.fill).toBe('context-stroke');

    const path: PathPrimitive = {
      type: 'path',
      commands: [
        { kind: 'move', to: [0, 0] },
        { kind: 'line', to: [10, 0] },
      ],
      stroke: { kind: 'resourceRef', id: 'paint-1' },
    };
    expect(buildPrimitiveNode(path, customPaintRuntime).attrs.stroke).toBe('url(#X-paint-1)');

    const varStroke = buildPrimitiveNode({ ...path, stroke: 'var(--outline)' });
    expect(varStroke.attrs.stroke).toBeUndefined();
    expect(varStroke.style?.stroke).toBe('var(--outline)');
  });
});

describe('buildPaintDefinition — 渐变、图案与图片物化', () => {
  it('linearGradient：id、90° 竖直坐标与 <stop> 子元素', () => {
    const g = buildPaintDefinition(
      {
        kind: 'paint',
        id: 'paint-1',
        spec: {
          kind: 'linearGradient',
          angle: 90,
          stops: [
            { offset: 0, color: '#4f8' },
            { offset: 1, color: '#08f' },
          ],
        },
      },
      'g-paint-1',
    );

    expect(g.tag).toBe('linearGradient');
    expect(g.attrs.id).toBe('g-paint-1');
    expect(g.attrs.x1).toBeCloseTo(0.5, 6);
    expect(g.attrs.x2).toBeCloseTo(0.5, 6);
    expect(g.attrs.y1).toBeCloseTo(0, 6);
    expect(g.attrs.y2).toBeCloseTo(1, 6);

    const stops = g.children as Array<SvgNode>;
    expect(stops).toHaveLength(2);
    expect(stops[0].tag).toBe('stop');
    expect(stops[0].attrs.offset).toBe(0);
    expect(stops[0].attrs['stop-color']).toBe('#4f8');
  });

  it('radialGradient：缺省 center 与 radius 均为 0.5', () => {
    const g = buildPaintDefinition(
      {
        kind: 'paint',
        id: 'paint-1',
        spec: {
          kind: 'radialGradient',
          stops: [
            { offset: 0, color: 'white' },
            { offset: 1, color: 'navy' },
          ],
        },
      },
      'g-paint-1',
    );

    expect(g.tag).toBe('radialGradient');
    expect(g.attrs).toMatchObject({ id: 'g-paint-1', cx: 0.5, cy: 0.5, r: 0.5 });
  });

  it('conicGradient：物化为 360 扇区 objectBoundingBox pattern，等价命名色与 hex 采样一致', () => {
    const pattern = buildPaintDefinition(
      {
        kind: 'paint',
        id: 'paint-1',
        spec: {
          kind: 'conicGradient',
          center: [0.5, 0.5],
          angle: -90,
          stops: [
            { offset: 0, color: '#ff0' },
            { offset: 0.5, color: '#06c' },
            { offset: 1, color: '#f30' },
          ],
        },
      },
      'g-paint-1',
    );

    expect(pattern.tag).toBe('pattern');
    expect(pattern.attrs).toMatchObject({
      id: 'g-paint-1',
      patternUnits: 'objectBoundingBox',
      patternContentUnits: 'objectBoundingBox',
    });

    const wedges = pattern.children as Array<SvgNode>;
    expect(wedges).toHaveLength(360);
    expect(wedges[0].tag).toBe('path');
    const first = wedges[0].attrs.d?.split(' ').map(Number) ?? [];
    const quarter = wedges[90].attrs.d?.split(' ').map(Number) ?? [];
    expect(first[4]).toBeLessThan(0.5);
    expect(first[5]).toBeCloseTo(-0.221, 3);
    expect(first[7]).toBeGreaterThan(0.5);
    expect(quarter[4]).toBeCloseTo(1.221, 3);
    expect(quarter[5]).toBeLessThan(0.5);
    expect(quarter[8]).toBeGreaterThan(0.5);
    expect(wedges[0].attrs.stroke).toBeUndefined();

    const buildConic = (start: CssColorValue, end: CssColorValue) =>
      buildPaintDefinition(
        {
          kind: 'paint',
          id: 'conic',
          spec: {
            kind: 'conicGradient',
            stops: [
              { offset: 0, color: start },
              { offset: 1, color: end },
            ],
          },
        },
        'g-conic',
      );
    expect(buildConic('red', 'blue')).toEqual(buildConic('#f00', '#00f'));
  });

  it('pattern：支持 userSpaceOnUse、旋转、多图元 motif 与空 motif', () => {
    const rotated = buildPaintDefinition(
      {
        kind: 'paint',
        id: 'paint-1',
        spec: { kind: 'pattern', shape: 'lines', size: 6, rotation: 45 },
        tile: {
          size: 6,
          rotation: 45,
          motif: [
            {
              type: 'path',
              commands: [
                { kind: 'move', to: [0, 0] },
                { kind: 'line', to: [6, 0] },
              ],
              stroke: 'currentColor',
              strokeWidth: 1,
            },
          ],
        },
      },
      'g-paint-1',
    );
    expect(rotated.tag).toBe('pattern');
    expect(rotated.attrs).toMatchObject({
      patternUnits: 'userSpaceOnUse',
      width: 6,
      height: 6,
      patternTransform: 'rotate(45)',
    });
    const rotatedMotif = (rotated.children as Array<SvgNode>).filter(Boolean);
    expect(rotatedMotif).toHaveLength(1);
    expect(rotatedMotif[0].tag).toBe('path');
    expect(rotatedMotif[0].attrs.stroke).toBe('currentColor');

    const dots = buildPaintDefinition(
      {
        kind: 'paint',
        id: 'paint-2',
        spec: { kind: 'pattern', shape: 'dots', background: '#eee' },
        tile: {
          size: 8,
          background: '#eee',
          motif: [{ type: 'ellipse', cx: 4, cy: 4, rx: 1.6, ry: 1.6, fill: 'currentColor' }],
        },
      },
      'g-paint-2',
    );
    const dotsChildren = dots.children as Array<SvgNode>;
    expect(dotsChildren.map(m => m.tag)).toEqual(['rect', 'ellipse']);
    expect(dotsChildren[0].attrs).toMatchObject({ x: 0, y: 0, width: 8, height: 8, fill: '#eee' });

    const varBg = buildPaintDefinition(
      {
        kind: 'paint',
        id: 'paint-3',
        spec: { kind: 'pattern', shape: 'dots', background: 'var(--tile-bg)' },
        tile: { size: 8, background: 'var(--tile-bg)', motif: [] },
      },
      'g-paint-3',
    );
    const varBgRect = (varBg.children as Array<SvgNode>)[0];
    expect(varBgRect.tag).toBe('rect');
    expect(varBgRect.attrs.fill).toBeUndefined();
    expect(varBgRect.style?.fill).toBe('var(--tile-bg)');

    const empty: PaintResource = {
      kind: 'paint',
      id: 'p1',
      spec: { kind: 'pattern', shape: 'dots' },
      tile: { size: 8, motif: [] },
    };
    const emptyNode = buildPaintDefinition(empty, 'rid');
    expect(emptyNode.attrs).toMatchObject({ id: 'rid', width: 8, height: 8 });
    expect(emptyNode.children ?? []).toHaveLength(0);
  });

  it('image：<pattern> 套 <image>，默认 cover 映射为 xMidYMid slice', () => {
    const p = buildPaintDefinition({ kind: 'paint', id: 'paint-1', spec: { kind: 'image', href: 'a.png' } }, 'g-img');
    expect(p.tag).toBe('pattern');
    const img = (p.children as Array<SvgNode>)[0];
    expect(img.tag).toBe('image');
    expect(img.attrs).toMatchObject({ href: 'a.png', preserveAspectRatio: 'xMidYMid slice' });
  });
});
