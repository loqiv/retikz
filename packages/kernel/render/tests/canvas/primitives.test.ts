import type { Scene } from '@retikz/core';
import { describe, expect, it } from 'vitest';

import { drawScene } from '../../src/canvas';
import { createSpyCanvasContext, scene } from '../helpers/canvas-context';

describe('drawScene 规格', () => {
  it('圆角矩形使用圆形四分之一圆弧，因此 Canvas 与 SVG 圆角匹配', () => {
    const context = createSpyCanvasContext();
    const roundedScene: Scene = {
      resources: { paints: [], clips: [] },
      animations: [],
      layout: { x: 0, y: 0, width: 60, height: 40 },
      primitives: [{ type: 'rect', x: 0, y: 0, width: 40, height: 20, cornerRadius: 10, fill: '#f00' }],
    };

    drawScene(context as unknown as CanvasRenderingContext2D, roundedScene);

    expect(context.calls.map(call => call.name).filter(name => !['save', 'restore'].includes(name))).toEqual([
      'beginPath',
      'moveTo',
      'lineTo',
      'arc',
      'lineTo',
      'arc',
      'lineTo',
      'arc',
      'lineTo',
      'arc',
      'closePath',
      'fill',
    ]);
    expect(context.calls.filter(call => call.name === 'arc').map(call => call.args)).toEqual([
      [30, 10, 10, -Math.PI / 2, 0],
      [30, 10, 10, 0, Math.PI / 2],
      [10, 10, 10, Math.PI / 2, Math.PI],
      [10, 10, 10, Math.PI, (Math.PI * 3) / 2],
    ]);
  });

  it('draw-core-prims：按 Scene 顺序绘制 rect / ellipse / path / text / group 核心图元', () => {
    const context = createSpyCanvasContext();

    drawScene(context as unknown as CanvasRenderingContext2D, scene);

    expect(context.calls.map(call => call.name).filter(name => name !== 'save' && name !== 'restore')).toEqual([
      'fillRect',
      'setLineDash',
      'strokeRect',
      'beginPath',
      'ellipse',
      'fill',
      'beginPath',
      'moveTo',
      'lineTo',
      'quadraticCurveTo',
      'bezierCurveTo',
      'closePath',
      'fill',
      'setLineDash',
      'stroke',
      'fillText',
      'translate',
      'setLineDash',
      'strokeRect',
    ]);
    expect(context.calls.find(call => call.name === 'fillRect')?.args).toEqual([1, 2, 30, 20]);
    expect(context.calls.find(call => call.name === 'ellipse')?.args.slice(0, 4)).toEqual([50, 20, 10, 5]);
    expect(context.calls.find(call => call.name === 'fillText')?.args).toEqual(['Hello', 4, 6]);
    expect(context.lineWidth).toBe(1);
    expect(context.lineCap).toBe('butt');
    expect(context.lineJoin).toBe('miter');
  });

  it('stroke-style-state-leak：独立图元不会继承前一个图元的 strokeWidth', () => {
    const context = createSpyCanvasContext();
    const isolatedScene: Scene = {
      resources: { paints: [], clips: [] },
      animations: [],
      layout: { x: 0, y: 0, width: 80, height: 40 },
      primitives: [
        { type: 'rect', x: 0, y: 0, width: 20, height: 20, stroke: '#111', strokeWidth: 20 },
        { type: 'rect', x: 30, y: 0, width: 20, height: 20, stroke: '#222' },
      ],
    };

    drawScene(context as unknown as CanvasRenderingContext2D, isolatedScene);

    const strokeCalls = context.calls.filter(call => call.name === 'stroke' || call.name === 'strokeRect');

    expect(strokeCalls.map(call => call.lineWidth)).toEqual([20, 1]);
  });

  it('path-linecap-linejoin-state-leak：独立 path 不继承前一个 path 的 lineCap / lineJoin', () => {
    const context = createSpyCanvasContext();
    const isolatedScene: Scene = {
      resources: { paints: [], clips: [] },
      animations: [],
      layout: { x: 0, y: 0, width: 80, height: 40 },
      primitives: [
        {
          type: 'path',
          commands: [
            { kind: 'move', to: [0, 0] },
            { kind: 'line', to: [20, 0] },
          ],
          stroke: '#111',
          lineCap: 'round',
          lineJoin: 'bevel',
        },
        {
          type: 'path',
          commands: [
            { kind: 'move', to: [0, 10] },
            { kind: 'line', to: [20, 10] },
          ],
          stroke: '#222',
        },
      ],
    };

    drawScene(context as unknown as CanvasRenderingContext2D, isolatedScene);

    const strokeCalls = context.calls.filter(call => call.name === 'stroke');

    expect(strokeCalls.map(call => call.lineCap)).toEqual(['round', 'butt']);
    expect(strokeCalls.map(call => call.lineJoin)).toEqual(['bevel', 'miter']);
  });

  it('dash-offset-state-leak：独立图元不继承前一个图元的 lineDashOffset', () => {
    const context = createSpyCanvasContext();
    const isolatedScene: Scene = {
      resources: { paints: [], clips: [] },
      animations: [],
      layout: { x: 0, y: 0, width: 80, height: 40 },
      primitives: [
        {
          type: 'path',
          commands: [
            { kind: 'move', to: [0, 0] },
            { kind: 'line', to: [20, 0] },
          ],
          stroke: '#111',
          dashPattern: [4, 2],
          dashOffset: 6,
        },
        {
          type: 'path',
          commands: [
            { kind: 'move', to: [0, 10] },
            { kind: 'line', to: [20, 10] },
          ],
          stroke: '#222',
          dashPattern: [4, 2],
        },
      ],
    };

    drawScene(context as unknown as CanvasRenderingContext2D, isolatedScene);

    const strokeCalls = context.calls.filter(call => call.name === 'stroke');

    expect(strokeCalls.map(call => call.lineDashOffset)).toEqual([6, 0]);
  });

  it('text-default-font-family：当文本没有 fontFamily 时使用 DrawOptions.defaultFontFamily', () => {
    const context = createSpyCanvasContext();
    const textScene: Scene = {
      resources: { paints: [], clips: [] },
      animations: [],
      layout: { x: 0, y: 0, width: 80, height: 40 },
      primitives: [
        {
          type: 'text',
          x: 0,
          y: 0,
          lines: [{ text: 'Base' }],
          fontSize: 12,
          align: 'start',
          baseline: 'top',
          lineHeight: 14,
          measuredWidth: 24,
          measuredHeight: 14,
        },
      ],
    };

    drawScene(context as unknown as CanvasRenderingContext2D, textScene, {
      defaultFontFamily: 'Inter, sans-serif',
    });

    expect(context.calls.find(call => call.name === 'fillText')?.font).toBe('12px Inter, sans-serif');
  });

  it('文本显式字体系列：文本 fontFamily 胜过 DrawOptions.defaultFontFamily', () => {
    const context = createSpyCanvasContext();
    const textScene: Scene = {
      resources: { paints: [], clips: [] },
      animations: [],
      layout: { x: 0, y: 0, width: 80, height: 40 },
      primitives: [
        {
          type: 'text',
          x: 0,
          y: 0,
          lines: [{ text: 'Mono' }],
          fontSize: 12,
          fontFamily: 'monospace',
          align: 'start',
          baseline: 'top',
          lineHeight: 14,
          measuredWidth: 24,
          measuredHeight: 14,
        },
      ],
    };

    drawScene(context as unknown as CanvasRenderingContext2D, textScene, {
      defaultFontFamily: 'Inter, sans-serif',
    });

    expect(context.calls.find(call => call.name === 'fillText')?.font).toBe('12px monospace');
  });
});

describe('drawScene 弧扫描方向（缺省按 startAngle/endAngle 推断，与 SVG 一致）', () => {
  it('ellipseArc-sweep-ccw：endAngle < startAngle（如 0→-30 扇形）→ 逆时针短弧而非绕远', () => {
    const context = createSpyCanvasContext();
    const s: Scene = {
      resources: { paints: [], clips: [] },
      animations: [],
      layout: { x: 0, y: 0, width: 100, height: 100 },
      primitives: [
        {
          type: 'path',
          commands: [
            { kind: 'move', to: [30, 0] },
            { kind: 'ellipseArc', center: [0, 0], radiusX: 30, radiusY: 30, startAngle: 0, endAngle: -30 },
            { kind: 'line', to: [0, 0] },
            { kind: 'close' },
          ],
          fill: 'lightgray',
          stroke: 'green',
        },
      ],
    };

    drawScene(context as unknown as CanvasRenderingContext2D, s);

    const ell = context.calls.find(c => c.name === 'ellipse');

    expect(ell).toBeDefined();

    // ctx.ellipse(x, y, rx, ry, rotation, start, end, anticlockwise)：末位推断为 true（30° 短弧，非 330°）
    expect(ell!.args[7]).toBe(true);
  });

  it('ellipseArc-sweep-cw：endAngle > startAngle → 顺时针（anticlockwise=false）', () => {
    const context = createSpyCanvasContext();
    const s: Scene = {
      resources: { paints: [], clips: [] },
      animations: [],
      layout: { x: 0, y: 0, width: 100, height: 100 },
      primitives: [
        {
          type: 'path',
          commands: [
            { kind: 'move', to: [30, 0] },
            { kind: 'ellipseArc', center: [0, 0], radiusX: 30, radiusY: 30, startAngle: 0, endAngle: 30 },
          ],
          stroke: 'green',
        },
      ],
    };

    drawScene(context as unknown as CanvasRenderingContext2D, s);

    expect(context.calls.find(c => c.name === 'ellipse')!.args[7]).toBe(false);
  });

  it('arc-sweep-ccw：arc 命令 endAngle < startAngle → 逆时针短弧', () => {
    const context = createSpyCanvasContext();
    const s: Scene = {
      resources: { paints: [], clips: [] },
      animations: [],
      layout: { x: 0, y: 0, width: 100, height: 100 },
      primitives: [
        {
          type: 'path',
          commands: [
            { kind: 'move', to: [30, 0] },
            { kind: 'arc', center: [0, 0], radius: 30, startAngle: 0, endAngle: -30 },
          ],
          stroke: 'green',
        },
      ],
    };

    drawScene(context as unknown as CanvasRenderingContext2D, s);

    // ctx.arc(x, y, r, start, end, anticlockwise)：末位推断为 true
    expect(context.calls.find(c => c.name === 'arc')!.args[5]).toBe(true);
  });
});

describe('drawScene 填充/描边 "none"', () => {
  it('none-no-paint：fill/stroke="none" 不绘制，且不继承前一个图元的样式', () => {
    const context = createSpyCanvasContext();
    const s: Scene = {
      resources: { paints: [], clips: [] },
      animations: [],
      layout: { x: 0, y: 0, width: 80, height: 40 },
      primitives: [
        { type: 'rect', x: 0, y: 0, width: 20, height: 20, fill: '#000', stroke: '#000' },
        { type: 'ellipse', cx: 50, cy: 20, rx: 10, ry: 10, fill: 'none', stroke: 'none' },
      ],
    };

    drawScene(context as unknown as CanvasRenderingContext2D, s);

    // 只有第一个 rect 填充 / 描边；fill="none" / stroke="none" 的 ellipse 一律不画
    expect(context.calls.filter(c => c.name === 'fill' || c.name === 'fillRect').length).toBe(1);
    expect(context.calls.filter(c => c.name === 'stroke' || c.name === 'strokeRect').length).toBe(1);
  });

  it('显式非正线宽只填充，不描边且跳过零缩放箭头', () => {
    const context = createSpyCanvasContext();
    const zeroWidthScene: Scene = {
      resources: { paints: [], clips: [] },
      animations: [],
      layout: { x: 0, y: 0, width: 60, height: 40 },
      primitives: [
        { type: 'rect', x: 10, y: 10, width: 20, height: 20, fill: '#fff', stroke: '#000', strokeWidth: 0 },
        {
          type: 'path',
          commands: [
            { kind: 'move', to: [0, 20] },
            { kind: 'line', to: [50, 20] },
          ],
          fill: 'none',
          stroke: '#000',
          strokeWidth: -1,
          arrowEnd: {
            shape: 'test',
            baseSize: 10,
            refX: 10,
            markerWidth: 10,
            markerHeight: 10,
            marker: [{ type: 'rect', x: 0, y: 0, width: 10, height: 10, fill: '#000' }],
          },
        },
      ],
    };

    drawScene(context as unknown as CanvasRenderingContext2D, zeroWidthScene);

    expect(context.calls.filter(call => call.name === 'fill' || call.name === 'fillRect')).toHaveLength(1);
    expect(context.calls.filter(call => call.name === 'stroke' || call.name === 'strokeRect')).toHaveLength(0);
    expect(context.calls.filter(call => call.name === 'scale')).toHaveLength(0);
  });

  it('text-fill-none：文本 fill="none" 不绘制文字', () => {
    const context = createSpyCanvasContext();
    const s: Scene = {
      resources: { paints: [], clips: [] },
      animations: [],
      layout: { x: 0, y: 0, width: 80, height: 40 },
      primitives: [
        { type: 'rect', x: 0, y: 0, width: 20, height: 20, fill: '#123456' },
        {
          type: 'text',
          x: 0,
          y: 0,
          lines: [{ text: 'X' }],
          fontSize: 12,
          align: 'start',
          baseline: 'top',
          lineHeight: 14,
          measuredWidth: 12,
          measuredHeight: 14,
          fill: 'none',
        },
      ],
    };

    drawScene(context as unknown as CanvasRenderingContext2D, s);

    expect(context.calls.some(c => c.name === 'fillText')).toBe(false);
  });
});

describe('drawScene 异常恢复（L-17）', () => {
  it('回调抛错时 save/restore 状态栈保持配平，不污染调用方 context', () => {
    const ctx = createSpyCanvasContext();
    const failingScene: Scene = {
      animations: [],
      layout: { x: 0, y: 0, width: 50, height: 50 },
      resources: {
        paints: [{ kind: 'paint', id: 'img', spec: { kind: 'image', href: 'boom.png' } }],
        clips: [],
      },
      primitives: [
        {
          type: 'rect',
          x: 0,
          y: 0,
          width: 20,
          height: 20,
          opacity: 0.5,
          fill: { kind: 'resourceRef', id: 'img' },
        },
      ],
    };

    expect(() =>
      drawScene(ctx as unknown as CanvasRenderingContext2D, failingScene, {
        getImage: () => {
          throw new Error('image loader boom');
        },
      }),
    ).toThrow('image loader boom');

    const saves = ctx.calls.filter(c => c.name === 'save').length;
    const restores = ctx.calls.filter(c => c.name === 'restore').length;
    expect(saves).toBeGreaterThan(0);
    expect(restores).toBe(saves);
  });
});

describe('Canvas 图片描边与 CSS var() 统一解析', () => {
  it('stroke image 资源使用 getImage + createOffscreen 生成 CanvasPattern 描边；缺少能力时告警跳过', () => {
    const img = { naturalWidth: 20, naturalHeight: 20 } as unknown as CanvasImageSource;
    const off = createSpyCanvasContext();
    (off as unknown as { canvas: object }).canvas = { offscreen: true };
    const ctx = createSpyCanvasContext();
    const imageStrokeScene: Scene = {
      animations: [],
      layout: { x: 0, y: 0, width: 60, height: 40 },
      resources: {
        paints: [{ kind: 'paint', id: 'img-stroke', spec: { kind: 'image', href: 'tex.png', fit: 'contain' } }],
        clips: [],
      },
      primitives: [
        {
          type: 'rect',
          x: 10,
          y: 10,
          width: 30,
          height: 20,
          stroke: { kind: 'resourceRef', id: 'img-stroke' },
          strokeWidth: 4,
        },
      ],
    };

    drawScene(ctx as unknown as CanvasRenderingContext2D, imageStrokeScene, {
      getImage: () => img,
      createOffscreen: () => off as unknown as CanvasRenderingContext2D,
    });

    expect(off.calls.filter(call => call.name === 'drawImage')).toHaveLength(1);
    const patternCalls = ctx.calls.filter(call => call.name === 'createPattern');
    expect(patternCalls).toHaveLength(1);
    expect(patternCalls[0].args[1]).toBe('repeat');
    expect(ctx.calls.filter(call => call.name === 'stroke')).toHaveLength(1);

    const warnings: Array<string> = [];
    const noOffCtx = createSpyCanvasContext();
    drawScene(noOffCtx as unknown as CanvasRenderingContext2D, imageStrokeScene, {
      getImage: () => img,
      onWarn: warning => warnings.push(warning.message),
    });
    expect(noOffCtx.calls.filter(call => call.name === 'stroke')).toHaveLength(0);
    expect(warnings).toEqual([expect.stringContaining('createOffscreen')]);
  });

  it('Canvas 统一解析 var(--name, fallback)、递归变量与 currentColor，无法解析或解析为 none 时跳过', () => {
    const ctx = createSpyCanvasContext();
    const warnings: Array<string> = [];
    const varScene: Scene = {
      animations: [],
      layout: { x: 0, y: 0, width: 100, height: 60 },
      resources: { paints: [], clips: [] },
      primitives: [
        { type: 'rect', x: 0, y: 0, width: 20, height: 20, fill: 'var(--brand)', stroke: 'var(--missing, #123456)' },
        { type: 'rect', x: 30, y: 0, width: 20, height: 20, fill: 'var(--alias, currentColor)' },
        { type: 'rect', x: 60, y: 0, width: 20, height: 20, fill: 'var(--loop-a)' },
        { type: 'rect', x: 80, y: 0, width: 20, height: 20, fill: 'var(--empty-fill)' },
        {
          type: 'text',
          x: 0,
          y: 40,
          lines: [{ text: 'hi' }, { text: 'skip', fill: 'var(--missing-line)' }],
          fontSize: 12,
          align: 'start',
          baseline: 'top',
          lineHeight: 14,
          measuredWidth: 16,
          measuredHeight: 14,
          fill: 'var(--ink, #222222)',
        },
      ],
    };

    drawScene(ctx as unknown as CanvasRenderingContext2D, varScene, {
      currentColor: '#0f172a',
      resolveCssVar: name => {
        if (name === '--brand') return 'var(--primary)';
        if (name === '--primary') return '#2563eb';
        if (name === '--empty-fill') return 'none';
        if (name === '--loop-a') return 'var(--loop-b)';
        if (name === '--loop-b') return 'var(--loop-a)';
        return undefined;
      },
      onWarn: warning => warnings.push(warning.message),
    });

    const fills = ctx.calls
      .filter(call => call.name === 'fill' || call.name === 'fillRect')
      .map(call => call.fillStyle);
    const strokes = ctx.calls
      .filter(call => call.name === 'stroke' || call.name === 'strokeRect')
      .map(call => call.strokeStyle);
    const texts = ctx.calls.filter(call => call.name === 'fillText').map(call => call.fillStyle);

    expect(fills).toEqual(['#2563eb', '#0f172a']);
    expect(strokes).toEqual(['#123456']);
    expect(texts).toEqual(['#222222']);
    expect(warnings).toEqual([
      expect.stringContaining('var(--loop-a)'),
      expect.stringContaining('var(--missing-line)'),
    ]);
  });
});
