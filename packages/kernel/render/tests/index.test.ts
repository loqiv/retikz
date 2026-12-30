import type { Scene } from '@retikz/core';
import { SceneSchema } from '@retikz/core';
import type { PerformanceTraceRecord } from '@retikz/foundation';
import * as render from '@retikz/render';
import * as canvas from '@retikz/render/canvas';
import * as canvasDom from '@retikz/render/canvas-dom';
import * as svg from '@retikz/render/svg';
import { describe, expect, it, vi } from 'vitest';

import { RenderTracePhase, RenderTraceUnit } from '../src';
import { mergeRenderHandlers } from '../src';
import { drawScene } from '../src/canvas';
import { RetikzRenderError, RetikzRenderErrorCode } from '../src/error';
import { buildSvgDocument, renderToSvgString, SvgOutputMode } from '../src/svg';
import { createSpyCanvasContext } from './helpers/canvas-context';
import { compileTestResult } from './helpers/compilation';

describe('Render 公开入口与错误契约', () => {
  it('根入口精确聚合公共运行时、水合与动画契约，子路径聚焦各渲染后端且不暴露内部助手', () => {
    expect(Object.keys(render).sort()).toEqual([
      'HydrationController',
      'RenderMode',
      'RenderTracePhase',
      'RenderTraceUnit',
      'RetikzEvent',
      'RetikzRenderError',
      'RetikzRenderErrorCode',
      'calculateDisplaySize',
      'createRenderTarget',
      'mergeRenderHandlers',
      'prefersReducedMotion',
      'shouldEnableAnimation',
      'subscribeReducedMotion',
    ]);
    expect(canvas).not.toHaveProperty('renderToCanvas');
    expect(canvas).not.toHaveProperty('renderSceneToImage');
    expect(canvas).not.toHaveProperty('RenderTracePhase');
    expect(canvas).not.toHaveProperty('RenderTraceUnit');
    expect(canvasDom).toHaveProperty('renderToCanvas');
    expect(svg).toHaveProperty('buildSvgDocument');
    expect(svg).toHaveProperty('renderToSvgString');
    expect(svg).toHaveProperty('SvgOutputMode', SvgOutputMode);
    expect(svg).not.toHaveProperty('RenderTracePhase');
    expect(svg).not.toHaveProperty('RenderTraceUnit');
    expect(svg).not.toHaveProperty('buildPrimitive');
    expect(svg).not.toHaveProperty('buildPathD');
  });

  it('RetikzRenderError 支持默认错误码与显式错误码构造', () => {
    const fallback = new RetikzRenderError('default failure');
    expect(fallback.code).toBe(RetikzRenderErrorCode.Default);
    expect(fallback.message).toBe('default failure');

    const explicit = new RetikzRenderError(RetikzRenderErrorCode.Runtime, 'explicit failure');
    expect(explicit.code).toBe(RetikzRenderErrorCode.Runtime);
    expect(explicit.message).toBe('explicit failure');
  });

  it('mergeRenderHandlers 按 registration 升序合并，跳过 undefined 回调并隔离单个失败', () => {
    const order: Array<number> = [];
    const reported: Array<unknown> = [];
    const failure = new Error('handler failed');
    vi.stubGlobal('reportError', (error: unknown) => {
      reported.push(error);
    });

    try {
      const merged = mergeRenderHandlers([
        { registration: 2, handlers: { box: { click: () => order.push(2) } } },
        {
          registration: 0,
          handlers: {
            box: {
              click: () => {
                order.push(0);
                throw failure;
              },
              doubleClick: undefined,
            },
          },
        },
        { registration: 1, handlers: { box: { click: () => order.push(1) } } },
      ]);

      expect('doubleClick' in merged.box).toBe(false);
      merged.box.click?.({} as Event, {} as render.HydrationContext);

      expect(order).toEqual([0, 1, 2]);
      expect(reported).toEqual([failure]);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe('跨后端性能跟踪契约', () => {
  const tracedScene: Scene = {
    resources: { paints: [], clips: [] },
    animations: [],
    layout: { x: 0, y: 0, width: 40, height: 20 },
    primitives: [
      {
        type: 'group',
        children: [
          { type: 'rect', x: 0, y: 0, width: 10, height: 10 },
          { type: 'rect', x: 20, y: 0, width: 10, height: 10 },
        ],
      },
    ],
  };

  it('SVG 与 Canvas 完整绘制均递归统计 Group 与 child occurrence，且 trace 抛错不影响绘制结果', () => {
    const svgRecords: Array<PerformanceTraceRecord> = [];
    const doc = buildSvgDocument(tracedScene, { idPrefix: 'trace', trace: record => svgRecords.push(record) });
    expect(doc.tag).toBe('svg');
    expect(svgRecords).toEqual([
      {
        owner: 'kernel/render/svg',
        phase: RenderTracePhase.Commit,
        unit: RenderTraceUnit.ScenePrimitive,
        outcome: 'full',
        visited: 3,
        reused: 0,
        changed: 3,
      },
    ]);

    const canvasRecords: Array<PerformanceTraceRecord> = [];
    drawScene(createSpyCanvasContext() as unknown as CanvasRenderingContext2D, tracedScene, {
      trace: record => canvasRecords.push(record),
    });
    expect(canvasRecords).toEqual([
      {
        owner: 'kernel/render/canvas',
        phase: RenderTracePhase.Commit,
        unit: RenderTraceUnit.ScenePrimitive,
        outcome: 'full',
        visited: 3,
        reused: 0,
        changed: 3,
      },
    ]);

    const throwingTrace = () => {
      throw new Error('trace failed');
    };
    expect(() => buildSvgDocument(tracedScene, { idPrefix: 'trace-err', trace: throwingTrace })).not.toThrow();
    expect(() =>
      drawScene(createSpyCanvasContext() as unknown as CanvasRenderingContext2D, tracedScene, { trace: throwingTrace }),
    ).not.toThrow();
  });
});

describe('SVG 与 Canvas 跨后端语义一致性', () => {
  it('分组、矩形和路径的语义标签不进入 SVG 属性，也不改变 Canvas 绘制', () => {
    const scene: Scene = {
      resources: { paints: [], clips: [] },
      animations: [],
      layout: { x: 0, y: 0, width: 60, height: 20 },
      primitives: [
        {
          type: 'group',
          classes: ['retikz-zone'],
          transforms: [{ kind: 'translate', x: 0, y: 2 }],
          children: [
            { type: 'rect', classes: ['retikz-box'], x: 0, y: 0, width: 20, height: 10, fill: 'red' },
            {
              type: 'path',
              classes: ['retikz-line'],
              commands: [
                { kind: 'move', to: [20, 5] },
                { kind: 'line', to: [60, 5] },
              ],
              stroke: 'blue',
            },
          ],
        },
      ],
    };
    for (const mode of [SvgOutputMode.Static, SvgOutputMode.Hydratable]) {
      const markup = renderToSvgString(scene, { idPrefix: 'classes', mode });
      expect(markup).toMatch(/<g\b/);
      expect(markup).toContain('<rect');
      expect(markup).toContain('<path');
      expect(markup).not.toMatch(/\sclass(?:es)?=|retikz-(?:zone|box|line)/);
    }

    const context = createSpyCanvasContext();
    drawScene(context as unknown as CanvasRenderingContext2D, scene);
    expect(context.calls.map(call => call.name)).toEqual(expect.arrayContaining(['fillRect', 'lineTo', 'stroke']));
  });

  it('省略 fill 的几何图元在 SVG 输出 fill="none"，与 Canvas 跳过填充一致；文本保留缺省黑色', () => {
    const strokeOnlyScene: Scene = {
      resources: { paints: [], clips: [] },
      animations: [],
      layout: { x: 0, y: 0, width: 100, height: 60 },
      primitives: [
        { type: 'rect', x: 0, y: 0, width: 20, height: 20, stroke: '#111' },
        { type: 'ellipse', cx: 40, cy: 10, rx: 8, ry: 6, stroke: '#222' },
        {
          type: 'path',
          commands: [
            { kind: 'move', to: [60, 0] },
            { kind: 'line', to: [80, 0] },
            { kind: 'line', to: [70, 20] },
            { kind: 'close' },
          ],
          stroke: '#333',
        },
        {
          type: 'text',
          x: 0,
          y: 40,
          lines: [{ text: 'label' }],
          fontSize: 12,
          align: 'start',
          baseline: 'alphabetic',
          lineHeight: 14,
          measuredWidth: 30,
          measuredHeight: 14,
        },
      ],
    };

    const doc = buildSvgDocument(strokeOnlyScene, { idPrefix: 'no-fill' });
    const [rect, ellipse, path, text] = (doc.children ?? []).filter(
      (child): child is svg.SvgNode => typeof child !== 'string',
    );
    expect(rect.attrs.fill).toBe('none');
    expect(ellipse.attrs.fill).toBe('none');
    expect(path.attrs.fill).toBe('none');
    expect(text.attrs.fill).toBeUndefined();

    const ctx = createSpyCanvasContext();
    drawScene(ctx as unknown as CanvasRenderingContext2D, strokeOnlyScene);
    expect(ctx.calls.filter(call => call.name === 'fill' || call.name === 'fillRect')).toHaveLength(0);
    expect(ctx.calls.filter(call => call.name === 'stroke' || call.name === 'strokeRect')).toHaveLength(3);
    expect(ctx.calls.filter(call => call.name === 'fillText')).toHaveLength(1);
  });

  it('复合非交换 transform 动画与多镜头叠加顺序在 SVG 与 Canvas 一致', () => {
    const animatedScene: Scene = {
      resources: { paints: [], clips: [] },
      animations: [
        {
          property: 'viewBox',
          duration: 100,
          keyframes: [
            { at: 0, value: [10, 0, 100, 100] },
            { at: 1, value: [10, 0, 100, 100] },
          ],
        },
        {
          property: 'viewBox',
          duration: 100,
          keyframes: [
            { at: 0, value: [0, 0, 50, 50] },
            { at: 1, value: [0, 0, 50, 50] },
          ],
        },
      ],
      layout: { x: 0, y: 0, width: 100, height: 100 },
      primitives: [
        {
          type: 'rect',
          x: 0,
          y: 0,
          width: 10,
          height: 10,
          fill: '#000',
          animations: [
            {
              property: 'translateX',
              duration: 100,
              keyframes: [
                { at: 0, value: 10 },
                { at: 1, value: 10 },
              ],
            },
            {
              property: 'scale',
              origin: [0, 0],
              duration: 100,
              keyframes: [
                { at: 0, value: 2 },
                { at: 1, value: 2 },
              ],
            },
          ],
        },
      ],
    };

    // SVG 截帧：先声明的轨道位于最外层 <g>（translate 在外、scale 在内），与 Canvas 先 translate 再 scale 矩阵乘积一致
    const doc = buildSvgDocument(animatedScene, { idPrefix: 'order', snapshotAt: 50 });
    const outerCamera = doc.children?.[0] as svg.SvgNode;
    const innerCamera = outerCamera.children?.[0] as svg.SvgNode;
    expect(outerCamera.style?.transform).toContain('translate(-10px, 0px) scale(1, 1)');
    expect(innerCamera.style?.transform).toContain('translate(0px, 0px) scale(2, 2)');

    const outerPrim = innerCamera.children?.[0] as svg.SvgNode;
    const innerPrim = outerPrim.children?.[0] as svg.SvgNode;
    expect(outerPrim.style?.transform).toBe('translate(10px, 0)');
    expect(innerPrim.style?.transform).toBe('scale(2)');

    // Canvas：按轨道顺序先施加 camera[0] 再 camera[1]，以及先 translateX 再 scale
    const ctx = createSpyCanvasContext();
    drawScene(ctx as unknown as CanvasRenderingContext2D, animatedScene, { time: 50 });
    const ops = ctx.calls
      .filter(call => call.name === 'translate' || call.name === 'scale')
      .map(call => `${call.name}(${call.args.join(',')})`);
    expect(ops).toEqual([
      'translate(-10,0)',
      'scale(1,1)',
      'translate(0,0)',
      'scale(2,2)',
      'translate(10,0)',
      'translate(0,0)',
      'scale(2,2)',
      'translate(0,0)',
    ]);
  });

  it('TeX 下沉路径保留独立颜色与缩放；仅独立 SVG 导出共享重复几何', () => {
    const compiled = compileTestResult(
      { version: 1, type: 'scene', children: [{ type: 'node', position: [10, 10], text: '$x$' }] },
      {
        lowerTex: () => ({
          width: 20,
          height: 10,
          depth: 2,
          paths: ['red', 'blue', 'green'].map((value, index) => ({
            fill: { kind: 'color', value },
            stroke: { kind: 'none' },
            transforms: [
              { kind: 'translate', x: index * 5, y: 8 },
              { kind: 'scale', x: 0.00354, y: -0.00354 },
            ],
            commands: [
              { kind: 'move', to: [0, 0] },
              { kind: 'cubic', control1: [100, 720], control2: [420, 820], to: [520, 600] },
              { kind: 'quad', control: [720, 120], to: [250, 105] },
              { kind: 'line', to: [100, 110] },
              { kind: 'close' },
            ],
          })),
        }),
      },
    ).scene;

    expect(renderToSvgString(compiled, { idPrefix: 'math' })).not.toContain('<use ');
    const sharedSvg = renderToSvgString(compiled, { idPrefix: 'math', mode: SvgOutputMode.Static });
    expect(sharedSvg.match(/<use /g)).toHaveLength(3);
    expect(sharedSvg.match(/C 100 720/g)).toHaveLength(1);
    expect(sharedSvg).toContain('scale(0.00354 -0.00354)');
    for (const fill of ['red', 'blue', 'green']) expect(sharedSvg).toMatch(new RegExp(`<use [^>]*fill="${fill}"`));

    const ctx = createSpyCanvasContext();
    drawScene(ctx as unknown as CanvasRenderingContext2D, compiled);
    expect(
      ctx.calls.filter(call => call.name === 'scale' && call.args[0] === 0.00354 && call.args[1] === -0.00354),
    ).toHaveLength(3);
    for (const fill of ['red', 'blue', 'green'])
      expect(ctx.calls).toContainEqual(expect.objectContaining({ name: 'fill', fillStyle: fill }));
  });

  it('多通道 paint、分组 opacity 与 fillRule 在 SVG 与 Canvas 等价', () => {
    const multiChannelScene: Scene = {
      resources: { paints: [], clips: [] },
      animations: [],
      layout: { x: 0, y: 0, width: 20, height: 20 },
      primitives: [
        {
          type: 'path',
          commands: [
            { kind: 'move', to: [0, 0] },
            { kind: 'line', to: [10, 0] },
          ],
          fill: 'crimson',
          fillOpacity: 0.6,
          stroke: 'royalblue',
          strokeWidth: 2,
          strokeOpacity: 0.4,
          opacity: 0.5,
          fillRule: 'evenodd',
        },
      ],
    };

    const svgOut = renderToSvgString(multiChannelScene, { idPrefix: 'tex' });
    expect(svgOut).toContain('fill="crimson"');
    expect(svgOut).toContain('fill-opacity="0.6"');
    expect(svgOut).toContain('stroke="royalblue"');
    expect(svgOut).toContain('stroke-opacity="0.4"');
    expect(svgOut).toContain('opacity="0.5"');
    expect(svgOut).toContain('fill-rule="evenodd"');

    const ctx = createSpyCanvasContext();
    drawScene(ctx as unknown as CanvasRenderingContext2D, multiChannelScene);
    expect(ctx.calls.find(call => call.name === 'fill')).toMatchObject({ fillStyle: 'crimson', globalAlpha: 0.3 });
    expect(ctx.calls.find(call => call.name === 'stroke')).toMatchObject({
      strokeStyle: 'royalblue',
      lineWidth: 2,
      globalAlpha: 0.2,
    });

    const compiled = compileTestResult({
      version: 1,
      type: 'scene',
      children: [
        {
          type: 'path',
          style: { fill: 'crimson', stroke: 'royalblue', opacity: { overall: 0.5, fill: 0.5, stroke: 0.8 } },
          children: [
            { type: 'step', kind: 'move', to: [0, 0] },
            { type: 'step', kind: 'line', to: [20, 0] },
            { type: 'step', kind: 'line', to: [10, 20] },
            { type: 'step', kind: 'cycle' },
          ],
        },
      ],
    }).scene;
    const compiledSvg = renderToSvgString(compiled, { idPrefix: 'opacity' });
    expect(compiledSvg).toContain('opacity="0.5"');
    expect(compiledSvg).toContain('fill-opacity="0.5"');
    expect(compiledSvg).toContain('stroke-opacity="0.8"');
    const compiledCtx = createSpyCanvasContext();
    drawScene(compiledCtx as unknown as CanvasRenderingContext2D, compiled);
    expect(compiledCtx.calls.find(call => call.name === 'fill')?.globalAlpha).toBe(0.25);
    expect(compiledCtx.calls.find(call => call.name === 'stroke')?.globalAlpha).toBe(0.4);
  });

  it('箭头绘制资源与矩形/椭圆描边线帽连接在 SVG 与 Canvas 保持一致', () => {
    const source = SceneSchema.parse({
      type: 'scene',
      version: 1,
      children: [
        {
          type: 'path',
          arrow: {
            end: {
              shape: 'stealth',
              fill: {
                kind: 'linearGradient',
                stops: [
                  { offset: 0, color: 'red' },
                  { offset: 1, color: 'blue' },
                ],
              },
              stroke: 'black',
              lineCap: 'round',
              lineJoin: 'bevel',
              dashPattern: [2, 1],
            },
          },
          children: [
            { type: 'step', kind: 'move', to: [0, 0] },
            { type: 'step', kind: 'line', to: [100, 0] },
          ],
        },
      ],
    });
    const compiled = compileTestResult(source).scene;
    const resource = compiled.resources.paints[0];
    expect(resource).toBeDefined();
    const arrowSvg = renderToSvgString(compiled, { idPrefix: 'style-test' });
    expect(arrowSvg).toContain(`fill="url(#retikz-paint-style-test-${resource.id})"`);
    expect(arrowSvg).toContain('stroke-linecap="round"');
    expect(arrowSvg).toContain('stroke-linejoin="bevel"');
    const arrowCtx = createSpyCanvasContext();
    drawScene(arrowCtx as unknown as CanvasRenderingContext2D, compiled);
    expect(arrowCtx.calls.some(call => call.name === 'createLinearGradient')).toBe(true);
    expect(arrowCtx.calls.filter(call => call.name === 'stroke').at(-1)).toMatchObject({
      lineCap: 'round',
      lineJoin: 'bevel',
    });

    const shapesScene: Scene = {
      resources: { paints: [], clips: [] },
      animations: [],
      layout: { x: 0, y: 0, width: 100, height: 100 },
      primitives: [
        {
          type: 'rect',
          x: 0,
          y: 0,
          width: 20,
          height: 20,
          stroke: 'red',
          strokeWidth: 2,
          dashPattern: [2, 1],
          lineCap: 'round',
          lineJoin: 'bevel',
        },
        {
          type: 'ellipse',
          cx: 50,
          cy: 50,
          rx: 10,
          ry: 20,
          stroke: 'blue',
          strokeWidth: 2,
          dashPattern: [2, 1],
          lineCap: 'square',
          lineJoin: 'round',
        },
      ],
    };
    const shapesSvg = renderToSvgString(shapesScene, { idPrefix: 'shapes' });
    expect(shapesSvg).toContain('stroke-linecap="round"');
    expect(shapesSvg).toContain('stroke-linecap="square"');
    expect(shapesSvg).toContain('stroke-linejoin="bevel"');
    const shapesCtx = createSpyCanvasContext();
    drawScene(shapesCtx as unknown as CanvasRenderingContext2D, shapesScene);
    expect(shapesCtx.calls.filter(call => call.name === 'stroke' || call.name === 'strokeRect')).toMatchObject([
      { lineCap: 'round', lineJoin: 'bevel' },
      { lineCap: 'square', lineJoin: 'round' },
    ]);
  });

  it('Pattern tile.background 为唯一底色事实源：SVG 与 Canvas 均仅绘制一次底色', () => {
    const compiled = compileTestResult({
      version: 1,
      type: 'scene',
      children: [
        {
          type: 'node',
          position: [0, 0],
          style: { fill: { kind: 'pattern', shape: 'lines', size: 8, background: 'rgba(0, 0, 255, 0.5)' } },
        },
      ],
    }).scene;

    const patternResource = compiled.resources.paints.find(p => 'tile' in p);
    expect(patternResource && 'tile' in patternResource ? patternResource.tile.background : undefined).toBe(
      'rgba(0, 0, 255, 0.5)',
    );
    expect(patternResource && 'tile' in patternResource ? patternResource.tile.motif.map(m => m.type) : []).toEqual([
      'path',
    ]);

    const doc = buildSvgDocument(compiled, { idPrefix: 'pat-bg' });
    const defs = (doc.children ?? []).find(
      (child): child is svg.SvgNode => typeof child !== 'string' && child.tag === 'defs',
    );
    const patternNode = (defs?.children ?? []).find(
      (child): child is svg.SvgNode => typeof child !== 'string' && child.tag === 'pattern',
    );
    const patternChildren = (patternNode?.children ?? []) as Array<svg.SvgNode>;
    expect(patternChildren.map(child => child.tag)).toEqual(['rect', 'path']);
    expect(patternChildren[0]?.attrs.fill).toBe('rgba(0, 0, 255, 0.5)');

    const off = createSpyCanvasContext();
    (off as unknown as { canvas: object }).canvas = { offscreen: true };
    const ctx = createSpyCanvasContext();
    drawScene(ctx as unknown as CanvasRenderingContext2D, compiled, {
      createOffscreen: () => off as unknown as CanvasRenderingContext2D,
    });
    expect(off.calls.filter(call => call.name === 'fillRect')).toHaveLength(1);
    expect(off.calls.filter(call => call.name === 'fill')).toHaveLength(0);
    expect(off.calls.filter(call => call.name === 'stroke')).toHaveLength(1);
  });

  it('带文本与旋转节点的绘制通道动画下沉至形状图元：SVG 与 Canvas 均正常播放且零告警', () => {
    const compiled = compileTestResult({
      version: 1,
      type: 'scene',
      children: [
        {
          type: 'node',
          id: 'badge',
          position: [0, 0],
          text: 'OK',
          rotate: 15,
          style: { fill: '#ff0000', stroke: '#111111' },
          animations: [
            {
              property: 'fill',
              duration: 400,
              keyframes: [
                { at: 0, value: '#ff0000' },
                { at: 1, value: '#0000ff' },
              ],
            },
            {
              property: 'opacity',
              duration: 400,
              trigger: 'manual',
              keyframes: [
                { at: 0, value: 0 },
                { at: 1, value: 1 },
              ],
            },
          ],
        },
      ],
    }).scene;

    const svgWarnings: Array<unknown> = [];
    const svgOut = renderToSvgString(compiled, {
      idPrefix: 'labeled-anim',
      onWarn: warning => svgWarnings.push(warning),
    });
    expect(svgWarnings).toEqual([]);
    expect(svgOut).toContain('@keyframes');
    expect(svgOut).toContain('fill:#0000ff');
    expect(svgOut).toContain('data-retikz-animation-owner="badge"');

    const canvasWarnings: Array<unknown> = [];
    const ctx = createSpyCanvasContext();
    drawScene(ctx as unknown as CanvasRenderingContext2D, compiled, {
      time: 400,
      onWarn: warning => canvasWarnings.push(warning),
    });
    expect(canvasWarnings).toEqual([]);
    expect(ctx.calls.find(call => call.name === 'fill' || call.name === 'fillRect')?.fillStyle).toBe('#0000ff');
  });
});
