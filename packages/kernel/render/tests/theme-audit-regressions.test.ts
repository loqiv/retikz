import { createCanvas } from '@napi-rs/canvas';
import type { CssColorValue, Scene } from '@retikz/core';
import { describe, expect, it, vi } from 'vitest';

import { drawScene } from '../src/canvas';
import { createCanvasRenderer } from '../src/canvas/runtime/renderer';
import { renderToSvgString } from '../src/svg';

const sceneOf = (
  primitives: Scene['primitives'],
  resources: Scene['resources'] = { paints: [], clips: [] },
): Scene => ({
  layout: { x: 0, y: 0, width: 100, height: 100 },
  primitives,
  resources,
  animations: [],
});

describe('render theme audit regressions', () => {
  it('SVG 跳过 shadow.color 为 none 或 opacity 为 0 的投影，不输出非法 flood-color="none"', () => {
    const svgNone = renderToSvgString(
      sceneOf([
        {
          type: 'rect',
          x: 10,
          y: 10,
          width: 40,
          height: 30,
          fill: '#ffffff',
          shadow: { offsetX: 0, offsetY: 2, blur: 4, color: 'none' },
        },
      ]),
      { idPrefix: 's1' },
    );
    expect(svgNone).not.toContain('feDropShadow');
    expect(svgNone).not.toContain('flood-color="none"');

    const svgZeroOpacity = renderToSvgString(
      sceneOf([
        {
          type: 'rect',
          x: 10,
          y: 10,
          width: 40,
          height: 30,
          fill: '#ffffff',
          shadow: { offsetX: 0, offsetY: 2, blur: 4, color: '#000000', opacity: 0 },
        },
      ]),
      { idPrefix: 's2' },
    );
    expect(svgZeroOpacity).not.toContain('feDropShadow');
  });

  it('SVG 锥形渐变支持 oklch(...) 静态色标平滑插值', () => {
    const svg = renderToSvgString(
      sceneOf([{ type: 'rect', x: 0, y: 0, width: 80, height: 80, fill: { kind: 'resourceRef', id: 'conic-oklch' } }], {
        paints: [
          {
            id: 'conic-oklch',
            kind: 'paint',
            spec: {
              kind: 'conicGradient',
              stops: [
                { offset: 0, color: 'oklch(0% 0 0)' },
                { offset: 1, color: 'oklch(100% 0 0)' },
              ],
            },
          },
        ],
        clips: [],
      }),
      { idPrefix: 'ok' },
    );
    expect(svg).toContain('#808080');
  });

  it('Canvas 渐变色标遇到 none 或无效色值时不抛原生 SyntaxError，且 oklch/currentcolor 透明度处理一致', () => {
    const stops: Array<{ offset: number; color: string }> = [];
    const shadowColors: Array<string> = [];
    const fillStyles: Array<unknown> = [];
    const mockGradient = {
      addColorStop: vi.fn((offset: number, color: string) => {
        if (color === 'none' || color === 'not-a-color') throw new SyntaxError(`Invalid color: ${color}`);
        stops.push({ offset, color });
      }),
    };
    const context2d = {
      save: vi.fn(),
      restore: vi.fn(),
      beginPath: vi.fn(),
      rect: vi.fn(),
      fill: vi.fn(),
      fillRect: vi.fn(),
      stroke: vi.fn(),
      strokeRect: vi.fn(),
      createLinearGradient: vi.fn(() => mockGradient),
      setLineDash: vi.fn(),
      globalAlpha: 1,
      globalCompositeOperation: 'source-over',
      miterLimit: 10,
      lineWidth: 1,
      lineCap: 'butt',
      lineJoin: 'miter',
      lineDashOffset: 0,
      shadowOffsetX: 0,
      shadowOffsetY: 0,
      shadowBlur: 0,
      set shadowColor(value: string) {
        shadowColors.push(value);
      },
      set fillStyle(value: unknown) {
        fillStyles.push(value);
      },
      strokeStyle: '#000',
    } as unknown as CanvasRenderingContext2D;

    const warnings: Array<string> = [];
    drawScene(
      context2d,
      sceneOf(
        [
          { type: 'rect', x: 0, y: 0, width: 50, height: 50, fill: { kind: 'resourceRef', id: 'g1' } },
          {
            type: 'rect',
            x: 10,
            y: 10,
            width: 20,
            height: 20,
            fill: 'var(--ink)',
            shadow: { offsetX: 0, offsetY: 2, blur: 4, color: 'oklch(0% 0 0)', opacity: 0.5 },
          },
        ],
        {
          paints: [
            {
              id: 'g1',
              kind: 'paint',
              spec: {
                kind: 'linearGradient',
                stops: [
                  { offset: 0, color: 'none' },
                  { offset: 0.5, color: 'oklch(0% 0 0)', opacity: 0 },
                  { offset: 1, color: 'not-a-color' as CssColorValue },
                ],
              },
            },
          ],
          clips: [],
        },
      ),
      {
        currentColor: '#123456',
        resolveCssVar: name => (name === '--ink' ? 'currentcolor' : undefined),
        onWarn: warning => warnings.push(warning.message),
      },
    );

    expect(stops).toEqual([
      { offset: 0, color: 'transparent' },
      { offset: 0.5, color: 'rgba(0, 0, 0, 0)' },
      { offset: 1, color: 'transparent' },
    ]);
    expect(warnings.some(message => message.includes('not-a-color'))).toBe(true);
    expect(fillStyles).toContain('#123456');
    expect(shadowColors).toContain('rgba(0, 0, 0, 0.5)');
  });

  it('CanvasRenderer 的 themeObserver 同时监听宿主元素、局部祖先容器与文档根节点', () => {
    const observed: Array<unknown> = [];
    const disconnect = vi.fn();
    const originalMutationObserver = globalThis.MutationObserver;
    globalThis.MutationObserver = class MockMutationObserver {
      observe(target: Node) {
        observed.push(target);
      }
      disconnect() {
        disconnect();
      }
      takeRecords() {
        return [];
      }
    };

    try {
      const root = { parentElement: null };
      const wrapper = { parentElement: root };
      const host = {
        parentElement: wrapper,
        ownerDocument: { documentElement: root },
        getContext: () => null,
      } as unknown as HTMLCanvasElement;
      const renderer = createCanvasRenderer(host, {});
      expect(observed).toEqual([host, wrapper, root]);
      renderer.dispose();
      expect(disconnect).toHaveBeenCalledTimes(1);
    } finally {
      globalThis.MutationObserver = originalMutationObserver;
    }
  });

  it('Canvas 同时含填充与描边的半透明图元通过离屏合成消除边界二次叠暗（对齐 SVG 组透明度）', () => {
    const canvas = createCanvas(60, 60);
    const context = canvas.getContext('2d');
    drawScene(
      context as unknown as CanvasRenderingContext2D,
      sceneOf([
        {
          type: 'rect',
          x: 10,
          y: 10,
          width: 40,
          height: 40,
          fill: '#ff0000',
          stroke: '#0000ff',
          strokeWidth: 8,
          opacity: 0.5,
        },
      ]),
      {
        createOffscreen: (w, h) => createCanvas(w, h).getContext('2d') as unknown as CanvasRenderingContext2D,
      },
    );

    // 描边覆盖在填充边界上（x=12, y=30）：离屏合成后整体 alpha 应约 128 (0.5)，而非未离屏二次叠暗的 ~191 (0.75)
    const overlapAlpha = context.getImageData(12, 30, 1, 1).data[3];
    expect(Math.abs(overlapAlpha - 128)).toBeLessThanOrEqual(2);
  });

  it('SVG 锥形渐变含动态 CSS 变量色标时经 onWarn 上报 paint 降级告警', () => {
    const warnings: Array<{ backend: string; feature: string; message: string }> = [];
    renderToSvgString(
      sceneOf([{ type: 'rect', x: 0, y: 0, width: 60, height: 60, fill: { kind: 'resourceRef', id: 'conic-var' } }], {
        paints: [
          {
            id: 'conic-var',
            kind: 'paint',
            spec: {
              kind: 'conicGradient',
              stops: [
                { offset: 0, color: 'var(--accent)' },
                { offset: 1, color: '#ffffff' },
              ],
            },
          },
        ],
        clips: [],
      }),
      {
        idPrefix: 'cv',
        onWarn: warning => warnings.push(warning),
      },
    );

    expect(warnings).toHaveLength(1);
    expect(warnings[0]).toMatchObject({ backend: 'svg', feature: 'paint' });
    expect(warnings[0].message).toContain('var(--accent)');
  });
});
