import type { CssColorValue, Scene } from '@retikz/core';
import { describe, expect, it, vi } from 'vitest';

import { drawScene } from '../src/canvas';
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
});
