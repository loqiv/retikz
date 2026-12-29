import type { IRScene, Scene } from '@retikz/core';
import { describe, expect, it, vi } from 'vitest';

import { drawScene } from '../../src/canvas';
import { drawSceneWithClock } from '../../src/canvas/emit';
import type { SpyCanvasContext } from '../helpers/canvas-context';
import { createSpyCanvasContext, stealthSpec } from '../helpers/canvas-context';
import { compileTestResult } from '../helpers/compilation';

describe('drawScene currentColor 解析', () => {
  it('contextual number 在 Core 边界已成为不透明字符串，Canvas 不新增解析分支', () => {
    const ir: IRScene = {
      type: 'scene',
      version: 1,
      children: [
        {
          type: 'node',
          position: [0, 0],
          style: { color: '#336699', fill: 0.2 },
        },
      ],
    };
    const scene = compileTestResult(ir).scene;
    const context = createSpyCanvasContext();

    drawScene(context as unknown as CanvasRenderingContext2D, scene);

    expect(context.calls.find(call => call.name === 'fill' || call.name === 'fillRect')?.fillStyle).toBe('#d6e0eb');
  });

  it('stroke-currentColor：path 描边 currentColor 解析为 DrawOptions.currentColor', () => {
    const context = createSpyCanvasContext();
    const s: Scene = {
      resources: { paints: [], clips: [] },
      animations: [],
      layout: { x: 0, y: 0, width: 40, height: 20 },
      primitives: [
        {
          type: 'path',
          commands: [
            { kind: 'move', to: [0, 0] },
            { kind: 'line', to: [40, 0] },
          ],
          stroke: 'currentColor',
        },
      ],
    };

    drawScene(context as unknown as CanvasRenderingContext2D, s, { currentColor: '#abcdef' });

    expect(context.calls.find(c => c.name === 'stroke')?.strokeStyle).toBe('#abcdef');
  });

  it('fill-currentColor：rect 填充 currentColor 解析为 DrawOptions.currentColor', () => {
    const context = createSpyCanvasContext();
    const s: Scene = {
      resources: { paints: [], clips: [] },
      animations: [],
      layout: { x: 0, y: 0, width: 40, height: 20 },
      primitives: [{ type: 'rect', x: 0, y: 0, width: 40, height: 20, fill: 'currentColor' }],
    };

    drawScene(context as unknown as CanvasRenderingContext2D, s, { currentColor: '#123456' });

    expect(context.calls.find(c => c.name === 'fill' || c.name === 'fillRect')?.fillStyle).toBe('#123456');
  });

  it('text-currentColor：文本 fill currentColor 解析为 DrawOptions.currentColor', () => {
    const context = createSpyCanvasContext();
    const s: Scene = {
      resources: { paints: [], clips: [] },
      animations: [],
      layout: { x: 0, y: 0, width: 40, height: 20 },
      primitives: [
        {
          type: 'text',
          x: 0,
          y: 0,
          lines: [{ text: 'A' }],
          fontSize: 12,
          align: 'start',
          baseline: 'top',
          lineHeight: 14,
          measuredWidth: 12,
          measuredHeight: 14,
          fill: 'currentColor',
        },
      ],
    };

    drawScene(context as unknown as CanvasRenderingContext2D, s, { currentColor: '#0a0a0a' });

    expect(context.calls.find(c => c.name === 'fillText')?.fillStyle).toBe('#0a0a0a');
  });

  it('arrow-currentColor：箭头 contextStroke 跟随解析后的 path 描边色', () => {
    const context = createSpyCanvasContext();
    const s: Scene = {
      resources: { paints: [], clips: [] },
      animations: [],
      layout: { x: 0, y: 0, width: 40, height: 20 },
      primitives: [
        {
          type: 'path',
          commands: [
            { kind: 'move', to: [0, 0] },
            { kind: 'line', to: [40, 0] },
          ],
          stroke: 'currentColor',
          strokeWidth: 1,
          arrowEnd: stealthSpec,
        },
      ],
    };

    drawScene(context as unknown as CanvasRenderingContext2D, s, { currentColor: '#ff8800' });

    const markerFill = [...context.calls].reverse().find(c => c.name === 'fill');

    expect(markerFill?.fillStyle).toBe('#ff8800');
  });

  it('no-currentColor-option：未提供 currentColor 时保持原串、不报错', () => {
    const context = createSpyCanvasContext();
    const s: Scene = {
      resources: { paints: [], clips: [] },
      animations: [],
      layout: { x: 0, y: 0, width: 40, height: 20 },
      primitives: [
        {
          type: 'path',
          commands: [
            { kind: 'move', to: [0, 0] },
            { kind: 'line', to: [40, 0] },
          ],
          stroke: 'currentColor',
        },
      ],
    };

    expect(() => drawScene(context as unknown as CanvasRenderingContext2D, s)).not.toThrow();
    expect(context.calls.find(c => c.name === 'stroke')?.strokeStyle).toBe('currentColor');
  });
});

describe('drawScene 图片填充', () => {
  const imageScene = (fit?: 'fill' | 'contain' | 'cover'): Scene => ({
    animations: [],
    layout: { x: 0, y: 0, width: 200, height: 200 },
    resources: {
      paints: [{ kind: 'paint', id: 'img', spec: { kind: 'image', href: 'pic.png', ...(fit ? { fit } : {}) } }],
      clips: [],
    },
    primitives: [{ type: 'rect', x: 0, y: 0, width: 200, height: 200, fill: { kind: 'resourceRef', id: 'img' } }],
  });
  const mockImage = { width: 100, height: 50 } as unknown as CanvasImageSource;

  it('image-cover：默认 cover 等比放大覆盖 bbox、clip 到形状、居中', () => {
    const context = createSpyCanvasContext();
    const warnings: Array<string> = [];

    drawScene(context as unknown as CanvasRenderingContext2D, imageScene(), {
      getImage: () => mockImage,
      onWarn: w => warnings.push(w.feature),
    });

    // cover：scale=max(200/100,200/50)=4 → 400×200，居中到 bbox(200×200) → dx=-100, dy=0
    expect(context.calls.some(c => c.name === 'clip')).toBe(true);
    expect(context.calls.find(c => c.name === 'drawImage')?.args).toEqual([mockImage, -100, 0, 400, 200]);
    expect(warnings).not.toContain('paint');
  });

  it('image-contain：contain 等比缩放装入 bbox、居中', () => {
    const context = createSpyCanvasContext();

    drawScene(context as unknown as CanvasRenderingContext2D, imageScene('contain'), { getImage: () => mockImage });

    // contain：scale=min(2,4)=2 → 200×100，居中 → dx=0, dy=50
    expect(context.calls.find(c => c.name === 'drawImage')?.args).toEqual([mockImage, 0, 50, 200, 100]);
  });

  it('image-fill：fill 拉伸铺满 bbox', () => {
    const context = createSpyCanvasContext();

    drawScene(context as unknown as CanvasRenderingContext2D, imageScene('fill'), { getImage: () => mockImage });

    expect(context.calls.find(c => c.name === 'drawImage')?.args).toEqual([mockImage, 0, 0, 200, 200]);
  });

  it('image-loading：getImage 返回 null（未就绪）→ 本帧不画、不告警', () => {
    const context = createSpyCanvasContext();
    const warnings: Array<string> = [];

    drawScene(context as unknown as CanvasRenderingContext2D, imageScene(), {
      getImage: () => null,
      onWarn: w => warnings.push(w.feature),
    });

    expect(context.calls.some(c => c.name === 'drawImage')).toBe(false);
    expect(warnings).not.toContain('paint');
  });

  it('image-no-loader：未提供 getImage → 降级告警 paint', () => {
    const context = createSpyCanvasContext();
    const warnings: Array<string> = [];

    drawScene(context as unknown as CanvasRenderingContext2D, imageScene(), {
      onWarn: w => warnings.push(w.feature),
    });

    expect(context.calls.some(c => c.name === 'drawImage')).toBe(false);
    expect(warnings).toContain('paint');
  });
});

describe('drawScene 图案填充', () => {
  const tileMotif = [
    {
      type: 'path' as const,
      commands: [
        { kind: 'move' as const, to: [0, 0] as [number, number] },
        { kind: 'line' as const, to: [8, 8] as [number, number] },
      ],
      stroke: '#333',
      strokeWidth: 1,
    },
  ];
  const patternScene = (tileExtra: { background?: string; rotation?: number } = {}): Scene => ({
    animations: [],
    layout: { x: 0, y: 0, width: 100, height: 100 },
    resources: {
      paints: [
        {
          kind: 'paint',
          id: 'pat',
          spec: { kind: 'pattern', shape: 'lines', size: 8 },
          tile: { size: 8, motif: tileMotif, ...tileExtra },
        },
      ],
      clips: [],
    },
    primitives: [{ type: 'rect', x: 0, y: 0, width: 100, height: 100, fill: { kind: 'resourceRef', id: 'pat' } }],
  });

  const makeOffscreen = (): SpyCanvasContext => {
    const off = createSpyCanvasContext();
    (off as unknown as { canvas: object }).canvas = { offscreen: true };
    return off;
  };

  it('pattern-basic：离屏渲染 motif tile + createPattern + fill', () => {
    const context = createSpyCanvasContext();
    const warnings: Array<string> = [];
    let offSize: Array<number> | undefined;
    const off = makeOffscreen();

    drawScene(context as unknown as CanvasRenderingContext2D, patternScene(), {
      createOffscreen: (w, h) => {
        offSize = [w, h];
        return off as unknown as CanvasRenderingContext2D;
      },
      onWarn: w => warnings.push(w.feature),
    });

    expect(offSize).toEqual([8, 8]);

    // motif 画进离屏（描边线段）
    expect(off.calls.some(c => c.name === 'stroke' || c.name === 'fill')).toBe(true);
    expect(context.calls.some(c => c.name === 'createPattern')).toBe(true);
    expect(context.calls.some(c => c.name === 'fill')).toBe(true);
    expect(warnings).not.toContain('paint');
  });

  it('pattern-background：tile.background → 离屏 fillRect 底色', () => {
    const context = createSpyCanvasContext();
    const off = makeOffscreen();

    drawScene(context as unknown as CanvasRenderingContext2D, patternScene({ background: '#eee' }), {
      createOffscreen: () => off as unknown as CanvasRenderingContext2D,
    });

    expect(off.calls.find(c => c.name === 'fillRect')?.args).toEqual([0, 0, 8, 8]);
  });

  it('图案旋转：tile.rotation → pattern.setTransform', () => {
    const context = createSpyCanvasContext();
    const off = makeOffscreen();

    drawScene(context as unknown as CanvasRenderingContext2D, patternScene({ rotation: 45 }), {
      createOffscreen: () => off as unknown as CanvasRenderingContext2D,
    });

    expect(context.calls.some(c => c.name === 'patternSetTransform')).toBe(true);
  });

  it('pattern-no-offscreen：未提供 createOffscreen → 降级告警 paint', () => {
    const context = createSpyCanvasContext();
    const warnings: Array<string> = [];

    drawScene(context as unknown as CanvasRenderingContext2D, patternScene(), {
      onWarn: w => warnings.push(w.feature),
    });

    expect(context.calls.some(c => c.name === 'createPattern')).toBe(false);
    expect(warnings).toContain('paint');
  });
});

describe('drawScene 绘制降级与跨宿主一致性（L-11 / L-16）', () => {
  it('不支持的 paint resource 告警并跳过该 fill，保留可绘制描边', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    try {
      const context = createSpyCanvasContext();
      const s: Scene = {
        animations: [],
        layout: { x: 0, y: 0, width: 40, height: 20 },
        resources: {
          paints: [{ kind: 'paint', id: 'paint-1', spec: { kind: 'image', href: 'https://example.com/x.png' } }],
          clips: [],
        },
        primitives: [
          {
            type: 'rect',
            x: 0,
            y: 0,
            width: 40,
            height: 20,
            fill: { kind: 'resourceRef', id: 'paint-1' },
            stroke: '#111',
          },
        ],
      };
      drawScene(context as unknown as CanvasRenderingContext2D, s);
      expect(warn).toHaveBeenCalledWith(expect.stringMatching(/paint|image|skipped/i));
      expect(context.calls.map(c => c.name).filter(name => name !== 'save' && name !== 'restore')).toEqual([
        'beginPath',
        'rect',
        'setLineDash',
        'stroke',
      ]);
    } finally {
      warn.mockRestore();
    }
  });

  it('L-11：图片填充遵循 path.fillRule = evenodd 裁剪规则', () => {
    const context = createSpyCanvasContext();
    const mockImage = { width: 100, height: 100 } as unknown as CanvasImageSource;
    const s: Scene = {
      animations: [],
      layout: { x: 0, y: 0, width: 100, height: 100 },
      resources: { paints: [{ kind: 'paint', id: 'img', spec: { kind: 'image', href: 'pic.png' } }], clips: [] },
      primitives: [
        {
          type: 'path',
          fillRule: 'evenodd',
          fill: { kind: 'resourceRef', id: 'img' },
          commands: [
            { kind: 'move', to: [0, 0] },
            { kind: 'line', to: [100, 0] },
            { kind: 'line', to: [100, 100] },
            { kind: 'line', to: [0, 100] },
            { kind: 'close' },
          ],
        },
      ],
    };

    drawScene(context as unknown as CanvasRenderingContext2D, s, { getImage: () => mockImage });
    expect(context.calls.find(c => c.name === 'clip')?.args).toEqual(['evenodd']);
  });

  it('L-16：含动画 motif 的 Pattern 纹理按 hostId 隔离缓存，不跨宿主串用', () => {
    const context = createSpyCanvasContext();
    const offscreens: Array<SpyCanvasContext> = [];
    const s: Scene = {
      animations: [],
      layout: { x: 0, y: 0, width: 100, height: 100 },
      resources: {
        paints: [
          {
            kind: 'paint',
            id: 'anim-pat',
            spec: { kind: 'pattern', shape: 'dots', size: 10 },
            tile: {
              size: 10,
              motif: [
                {
                  type: 'rect',
                  x: 0,
                  y: 0,
                  width: 4,
                  height: 4,
                  fill: '#f00',
                  animations: [
                    {
                      property: 'opacity',
                      duration: 100,
                      trigger: 'manual',
                      keyframes: [
                        { at: 0, value: 0 },
                        { at: 1, value: 1 },
                      ],
                    },
                  ],
                },
              ],
            },
          },
        ],
        clips: [],
      },
      primitives: [
        {
          type: 'rect',
          id: 'host-a',
          x: 0,
          y: 0,
          width: 20,
          height: 20,
          fill: { kind: 'resourceRef', id: 'anim-pat' },
        },
        {
          type: 'rect',
          id: 'host-b',
          x: 30,
          y: 0,
          width: 20,
          height: 20,
          fill: { kind: 'resourceRef', id: 'anim-pat' },
        },
      ],
    };

    drawSceneWithClock(context as unknown as CanvasRenderingContext2D, s, {
      createOffscreen: () => {
        const off = createSpyCanvasContext();
        (off as unknown as { canvas: object }).canvas = { id: offscreens.length };
        offscreens.push(off);
        return off as unknown as CanvasRenderingContext2D;
      },
      resolvePrimitiveAnimation: id => ({ mode: 'at', time: id === 'host-a' ? 20 : 80, includeNonAutoplay: true }),
    });

    expect(offscreens).toHaveLength(2);
    expect(offscreens[0].calls.find(c => c.name === 'fill' || c.name === 'fillRect')?.globalAlpha).toBeCloseTo(0.2);
    expect(offscreens[1].calls.find(c => c.name === 'fill' || c.name === 'fillRect')?.globalAlpha).toBeCloseTo(0.8);
  });

  it('B-06：嵌套动画 Pattern 仍按 hostId 隔离缓存，不跨宿主串用', () => {
    const context = createSpyCanvasContext();
    const outerOffscreens: Array<SpyCanvasContext> = [];
    const nestedScene: Scene = {
      animations: [],
      layout: { x: 0, y: 0, width: 100, height: 100 },
      resources: {
        paints: [
          {
            kind: 'paint',
            id: 'inner-pat',
            spec: { kind: 'pattern', shape: 'dots', size: 6 },
            tile: {
              size: 6,
              motif: [
                {
                  type: 'rect',
                  x: 0,
                  y: 0,
                  width: 3,
                  height: 3,
                  fill: '#f00',
                  animations: [
                    {
                      property: 'opacity',
                      duration: 100,
                      trigger: 'manual',
                      keyframes: [
                        { at: 0, value: 0 },
                        { at: 1, value: 1 },
                      ],
                    },
                  ],
                },
              ],
            },
          },
          {
            kind: 'paint',
            id: 'outer-pat',
            spec: { kind: 'pattern', shape: 'lines', size: 12 },
            tile: {
              size: 12,
              motif: [
                {
                  type: 'rect',
                  x: 0,
                  y: 0,
                  width: 12,
                  height: 12,
                  fill: { kind: 'resourceRef', id: 'inner-pat' },
                },
              ],
            },
          },
        ],
        clips: [],
      },
      primitives: [
        {
          type: 'rect',
          id: 'host-a',
          x: 0,
          y: 0,
          width: 20,
          height: 20,
          fill: { kind: 'resourceRef', id: 'outer-pat' },
        },
        {
          type: 'rect',
          id: 'host-b',
          x: 30,
          y: 0,
          width: 20,
          height: 20,
          fill: { kind: 'resourceRef', id: 'outer-pat' },
        },
      ],
    };

    const resolvedHosts: Array<string | undefined> = [];
    drawSceneWithClock(context as unknown as CanvasRenderingContext2D, nestedScene, {
      createOffscreen: w => {
        const off = createSpyCanvasContext();
        (off as unknown as { canvas: object }).canvas = { width: w };
        if (w === 12) outerOffscreens.push(off);
        return off as unknown as CanvasRenderingContext2D;
      },
      resolvePrimitiveAnimation: id => {
        resolvedHosts.push(id);
        return { mode: 'at', time: id === 'host-a' ? 20 : 80, includeNonAutoplay: true };
      },
    });

    expect(outerOffscreens).toHaveLength(2);
    expect(resolvedHosts).toEqual(['host-a', 'host-b']);
  });
});
