import type { EllipsePrimitive, PathPrimitive, RectPrimitive, CompiledArrowEnd, Scene } from '@retikz/core';
import { describe, expect, it } from 'vitest';

import { buildSvgDocument, renderToSvgString } from '../../../src/svg';

/** 最小可渲染的端点箭头规格（用于断言箭头与主路径同元素受效果牵连） */
const arrowEndSpec: CompiledArrowEnd = {
  shape: 'stealth',
  baseSize: 10,
  refX: 0,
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

/**
 * SVG 后端效果：
 *   shadow → `<filter><feDropShadow>` def + 几何 `filter="url(#...)"`；
 *   blendMode → 几何 `style="mix-blend-mode:..."`
 */

const sceneOf = (primitives: Scene['primitives']): Scene => ({
  resources: { paints: [], clips: [] },
  animations: [],
  primitives,
  layout: { x: 0, y: 0, width: 100, height: 100 },
});

/** 读取文档里唯一的共享投影滤镜，不依赖属性序列化顺序。 */
const shadowFilterOf = (scene: Scene) => {
  const root = buildSvgDocument(scene, { idPrefix: 'shadow' });
  const filters = root.children
    ?.flatMap(child => (typeof child !== 'string' && child.tag === 'defs' ? (child.children ?? []) : []))
    .flatMap(child => (typeof child !== 'string' && child.tag === 'filter' ? [child.attrs] : []));
  if (filters?.length !== 1) throw new Error('Expected a single shadow filter');
  return filters[0];
};

describe('[svg 效果] 阴影', () => {
  it('阴影矩形 → <feDropShadow> def + 过滤器引用', () => {
    const rect: RectPrimitive = {
      type: 'rect',
      x: 0,
      y: 0,
      width: 10,
      height: 10,
      fill: '#fff',
      shadow: { offsetX: 1, offsetY: 2, blur: 4, color: 'rgba(0,0,0,0.4)' },
    };
    const out = renderToSvgString(sceneOf([rect]), { idPrefix: 'd1' });

    expect(out).toContain('<filter');
    expect(out).toContain('<feDropShadow');
    expect(out).toContain('dx="1"');
    expect(out).toContain('dy="2"');

    // stdDeviation = blur / 2
    expect(out).toContain('stdDeviation="2"');
    expect(out).toContain('flood-color="rgba(0,0,0,0.4)"');

    // 几何元素引用 filter
    expect(out).toMatch(/<rect [^>]*filter="url\(#retikz-shadow-d1-[0-9a-f]{8}\)"/);
  });

  it('filter region 取 userSpaceOnUse + scene viewBox（避免 objectBoundingBox 默认区域裁掉投影）', () => {
    const rect: RectPrimitive = {
      type: 'rect',
      x: 0,
      y: 0,
      width: 10,
      height: 10,
      shadow: { offsetX: 0, offsetY: 8, blur: 15, color: '#000' },
    };
    const out = renderToSvgString(sceneOf([rect]), { idPrefix: 'd1' });

    expect(out).toMatch(/<filter [^>]*filterUnits="userSpaceOnUse"/);

    // region = scene layout 按 blur/offset 外扩，避免大投影贴近 viewBox 边缘时被裁。
    expect(out).toMatch(/<filter [^>]*x="-15"[^>]*y="-15"[^>]*width="130"[^>]*height="138"/);
  });

  it('水平直线（包围盒退化为零高）也能拿到非退化 filter region', () => {
    // objectBoundingBox 默认区域下 120%×0≈0 会把直线投影整段裁没；userSpaceOnUse 区域不依赖 bbox
    const line: PathPrimitive = {
      type: 'path',
      commands: [
        { kind: 'move', to: [0, 50] },
        { kind: 'line', to: [100, 50] },
      ],
      stroke: 'steelblue',
      shadow: { offsetX: 0, offsetY: 2, blur: 4, color: '#000' },
    };
    const scene = sceneOf([line]);
    const out = renderToSvgString(scene, { idPrefix: 'd1' });
    // 水平范围包含路径的保守描边边界；垂直范围覆盖外扩后的画布。
    const { filterUnits, x, y, width, height } = shadowFilterOf(scene);
    expect(filterUnits).toBe('userSpaceOnUse');
    expect(x).toBeLessThanOrEqual(-4);
    expect(y).toBeLessThanOrEqual(-4);
    expect(Number(x) + Number(width)).toBeGreaterThanOrEqual(104);
    expect(Number(y) + Number(height)).toBeGreaterThanOrEqual(106);
    expect(out).toMatch(/<path [^>]*filter="url\(#retikz-shadow-/);
  });

  it('同一滤镜覆盖不同分组内的局部路径和旋转前的椭圆', () => {
    const shadow = { offsetX: 0, offsetY: 2, blur: 4, color: '#000' };
    const scene = sceneOf([
      {
        type: 'group',
        transforms: [{ kind: 'translate', x: 50, y: 50 }],
        children: [
          {
            type: 'path',
            commands: [
              { kind: 'move', to: [-40, -10] },
              { kind: 'line', to: [10, -10] },
              { kind: 'line', to: [0, 20] },
              { kind: 'close' },
            ],
            fill: 'gold',
            shadow,
          },
        ],
      },
      {
        type: 'group',
        transforms: [{ kind: 'translate', x: -100, y: 0 }],
        children: [{ type: 'ellipse', cx: 180, cy: 50, rx: 20, ry: 5, rotate: 90, fill: 'gold', shadow }],
      },
    ]);
    // 两个图元均在画布内，但滤镜在各自变换前求值，需覆盖局部 x = -40…200。
    expect(shadowFilterOf(scene)).toMatchObject({ x: -44, y: -14, width: 248, height: 120 });
  });

  it('阴影不​​透明度→泛光不透明度', () => {
    const rect: RectPrimitive = {
      type: 'rect',
      x: 0,
      y: 0,
      width: 10,
      height: 10,
      shadow: { offsetX: 0, offsetY: 1, blur: 2, color: '#000', opacity: 0.3 },
    };
    const out = renderToSvgString(sceneOf([rect]), { idPrefix: 'd1' });

    expect(out).toContain('flood-opacity="0.3"');
  });

  it('两个相同 shadow → 去重为一个 filter def', () => {
    const mk = (x: number): RectPrimitive => ({
      type: 'rect',
      x,
      y: 0,
      width: 10,
      height: 10,
      shadow: { offsetX: 0, offsetY: 1, blur: 2, color: '#000' },
    });
    const out = renderToSvgString(sceneOf([mk(0), mk(20)]), { idPrefix: 'd1' });

    expect(out.match(/<feDropShadow/g)).toHaveLength(1);
  });

  it('无 shadow → 不产 filter / feDropShadow', () => {
    const rect: RectPrimitive = { type: 'rect', x: 0, y: 0, width: 10, height: 10, fill: '#fff' };
    const out = renderToSvgString(sceneOf([rect]), { idPrefix: 'd1' });

    expect(out).not.toContain('feDropShadow');
    expect(out).not.toContain('filter=');
  });

  it('将一个阴影应用于路径及其箭头内容', () => {
    const path: PathPrimitive = {
      type: 'path',
      commands: [
        { kind: 'move', to: [0, 50] },
        { kind: 'line', to: [80, 50] },
      ],
      stroke: 'steelblue',
      arrowEnd: arrowEndSpec,
      shadow: { offsetX: 0, offsetY: 2, blur: 4, color: '#000' },
    };
    const out = renderToSvgString(sceneOf([path]), { idPrefix: 'd1' });

    expect(out).toMatch(/<g filter="url\(#retikz-shadow-[^"]+"[^>]*><path[^>]+\/><g transform=/);
  });

  it('shadow on ellipse + path 也注入 filter', () => {
    const el: EllipsePrimitive = {
      type: 'ellipse',
      cx: 5,
      cy: 5,
      rx: 4,
      ry: 4,
      shadow: { offsetX: 0, offsetY: 2, blur: 4, color: '#000' },
    };
    const path: PathPrimitive = {
      type: 'path',
      commands: [
        { kind: 'move', to: [0, 0] },
        { kind: 'line', to: [10, 0] },
      ],
      stroke: 'steelblue',
      shadow: { offsetX: 1, offsetY: 1, blur: 2, color: '#000' },
    };
    const out = renderToSvgString(sceneOf([el, path]), { idPrefix: 'd1' });

    expect(out).toMatch(/<ellipse [^>]*filter="url\(#retikz-shadow-/);
    expect(out).toMatch(/<path [^>]*filter="url\(#retikz-shadow-/);
  });
});

describe('[svg-effects] 混合模式', () => {
  it('混合矩形→样式="mix-blend-mode:multiply"', () => {
    const rect: RectPrimitive = {
      type: 'rect',
      x: 0,
      y: 0,
      width: 10,
      height: 10,
      fill: 'magenta',
      blendMode: 'multiply',
    };
    const out = renderToSvgString(sceneOf([rect]), { idPrefix: 'd1' });

    expect(out).toContain('mix-blend-mode:multiply');

    // 不引入 isolation，保持跨端语义。
    expect(out).not.toContain('isolation');
  });

  it('blendMode="normal" / 省略 → 不出 mix-blend-mode', () => {
    const normal: RectPrimitive = { type: 'rect', x: 0, y: 0, width: 10, height: 10, blendMode: 'normal' };
    const omitted: RectPrimitive = { type: 'rect', x: 0, y: 0, width: 10, height: 10 };

    expect(renderToSvgString(sceneOf([normal]), { idPrefix: 'd1' })).not.toContain('mix-blend-mode');
    expect(renderToSvgString(sceneOf([omitted]), { idPrefix: 'd1' })).not.toContain('mix-blend-mode');
  });

  it('blend + shadow + var() fill 共存：mix-blend-mode 与 fill 同进 style，filter 进 attr', () => {
    const rect: RectPrimitive = {
      type: 'rect',
      x: 0,
      y: 0,
      width: 10,
      height: 10,
      fill: 'var(--brand)',
      blendMode: 'screen',
      shadow: { offsetX: 0, offsetY: 1, blur: 2, color: '#000' },
    };
    const out = renderToSvgString(sceneOf([rect]), { idPrefix: 'd1' });

    expect(out).toContain('mix-blend-mode:screen');
    expect(out).toContain('fill:var(--brand)');
    expect(out).toMatch(/filter="url\(#retikz-shadow-/);
  });
});
