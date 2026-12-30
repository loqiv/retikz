import { createCanvas } from '@napi-rs/canvas';
import type { Scene } from '@retikz/core';
import { describe, expect, it, vi } from 'vitest';

import { drawScene } from '../../src/canvas';
import { createSpyCanvasContext, stealthSpec } from '../helpers/canvas-context';

type WriteCounts = Partial<Record<string, number>>;

const createWriteCountingContext = () => {
  const base = createSpyCanvasContext();
  const writes: WriteCounts = {};
  const proxy = new Proxy(base, {
    set(target, prop, value) {
      if (typeof prop === 'string') {
        writes[prop] = (writes[prop] ?? 0) + 1;
      }
      return Reflect.set(target, prop, value);
    },
  });
  return { base, proxy: proxy as unknown as CanvasRenderingContext2D, writes };
};

describe('Canvas 2D 单帧状态追踪、按需隔离与矩形快路径（ADR-004）', () => {
  it('T01：连续同色纯矩形仅写一次 fillStyle、仅外围 1 对 save/restore 且走 fillRect', () => {
    const { base, proxy, writes } = createWriteCountingContext();
    const rectScene: Scene = {
      resources: { paints: [], clips: [] },
      animations: [],
      layout: { x: 0, y: 0, width: 200, height: 40 },
      primitives: Array.from({ length: 10 }, (_, index) => ({
        type: 'rect' as const,
        id: `n-${index}`,
        x: index * 15,
        y: 5,
        width: 10,
        height: 8,
        fill: '#2255aa',
      })),
    };

    drawScene(proxy, rectScene);

    expect(writes.fillStyle).toBe(1);
    expect(writes.lineCap ?? 0).toBe(0);
    expect(writes.lineJoin ?? 0).toBe(0);
    expect(writes.strokeStyle ?? 0).toBe(0);
    expect(base.calls.filter(call => call.name === 'save')).toHaveLength(1);
    expect(base.calls.filter(call => call.name === 'restore')).toHaveLength(1);
    expect(base.calls.filter(call => call.name === 'beginPath')).toHaveLength(0);
    expect(base.calls.filter(call => call.name === 'fillRect')).toHaveLength(10);
  });

  it('T02：连续同样式路径去重描边状态与 setLineDash', () => {
    const { base, proxy, writes } = createWriteCountingContext();
    const pathScene: Scene = {
      resources: { paints: [], clips: [] },
      animations: [],
      layout: { x: 0, y: 0, width: 100, height: 100 },
      primitives: Array.from({ length: 5 }, (_, index) => ({
        type: 'path' as const,
        commands: [
          { kind: 'move' as const, to: [0, index * 10] as [number, number] },
          { kind: 'line' as const, to: [50, index * 10] as [number, number] },
        ],
        stroke: '#112233',
        strokeWidth: 2,
        lineCap: 'round' as const,
        lineJoin: 'bevel' as const,
        dashPattern: [4, 2],
        dashOffset: 3,
      })),
    };

    drawScene(proxy, pathScene);

    expect(writes.strokeStyle).toBe(1);
    expect(writes.lineWidth).toBe(1);
    expect(writes.lineCap).toBe(1);
    expect(writes.lineJoin).toBe(1);
    expect(writes.lineDashOffset).toBe(1);
    expect(base.calls.filter(call => call.name === 'setLineDash')).toHaveLength(1);
    expect(base.calls.filter(call => call.name === 'stroke')).toHaveLength(5);
    expect(base.calls.filter(call => call.name === 'save')).toHaveLength(1);
    expect(base.calls.filter(call => call.name === 'restore')).toHaveLength(1);
  });

  it('T03/T04：样式切换与无描边图元交错时不串扰，缺省描边属性正确复位', () => {
    const { base, proxy, writes } = createWriteCountingContext();
    const mixedScene: Scene = {
      resources: { paints: [], clips: [] },
      animations: [],
      layout: { x: 0, y: 0, width: 120, height: 60 },
      primitives: [
        { type: 'rect', x: 0, y: 0, width: 10, height: 10, fill: '#f00' },
        {
          type: 'rect',
          x: 20,
          y: 0,
          width: 10,
          height: 10,
          stroke: '#111',
          strokeWidth: 5,
          lineCap: 'round',
          lineJoin: 'bevel',
          dashPattern: [4, 2],
          dashOffset: 6,
        },
        { type: 'rect', x: 40, y: 0, width: 10, height: 10, fill: '#f00' },
        {
          type: 'path',
          commands: [
            { kind: 'move', to: [60, 0] },
            { kind: 'line', to: [80, 0] },
          ],
          stroke: '#222',
        },
      ],
    };

    drawScene(proxy, mixedScene);

    // 两个无描边同色矩形共享一次 fillStyle 写入
    expect(writes.fillStyle).toBe(1);
    const strokeCalls = base.calls.filter(call => call.name === 'stroke' || call.name === 'strokeRect');
    expect(strokeCalls).toHaveLength(2);
    expect(strokeCalls[0]).toMatchObject({
      strokeStyle: '#111',
      lineWidth: 5,
      lineCap: 'round',
      lineJoin: 'bevel',
      lineDashOffset: 6,
    });
    expect(strokeCalls[1]).toMatchObject({
      strokeStyle: '#222',
      lineWidth: 1,
      lineCap: 'butt',
      lineJoin: 'miter',
      lineDashOffset: 0,
    });
    expect(base.calls.filter(call => call.name === 'setLineDash').map(call => call.args)).toEqual([[[4, 2]], [[]]]);
  });

  it('T05：纯色矩形 → 渐变资源矩形 → 同纯色矩形切换不残留渐变对象', () => {
    const { base, proxy } = createWriteCountingContext();
    const gradientScene: Scene = {
      resources: {
        paints: [
          {
            kind: 'paint',
            id: 'grad',
            spec: {
              kind: 'linearGradient',
              angle: 0,
              stops: [
                { offset: 0, color: '#000' },
                { offset: 1, color: '#fff' },
              ],
            },
          },
        ],
        clips: [],
      },
      animations: [],
      layout: { x: 0, y: 0, width: 100, height: 40 },
      primitives: [
        { type: 'rect', x: 0, y: 0, width: 20, height: 20, fill: '#2255aa' },
        { type: 'rect', x: 30, y: 0, width: 20, height: 20, fill: { kind: 'resourceRef', id: 'grad' } },
        { type: 'rect', x: 60, y: 0, width: 20, height: 20, fill: '#2255aa' },
      ],
    };

    drawScene(proxy, gradientScene);

    const fillCalls = base.calls.filter(call => call.name === 'fill' || call.name === 'fillRect');
    expect(fillCalls.map(call => call.name)).toEqual(['fillRect', 'fill', 'fillRect']);
    expect(fillCalls[0].fillStyle).toBe('#2255aa');
    expect(typeof fillCalls[1].fillStyle).toBe('object');
    expect(fillCalls[2].fillStyle).toBe('#2255aa');
  });

  it('T06：withScope 退出后镜像同步还原，作用域内临时修改的样式不会导致后续图元漏写', () => {
    const { base, proxy } = createWriteCountingContext();
    const scopedScene: Scene = {
      resources: { paints: [], clips: [] },
      animations: [],
      layout: { x: 0, y: 0, width: 120, height: 60 },
      primitives: [
        { type: 'rect', x: 0, y: 0, width: 10, height: 10, fill: '#111111' },
        {
          type: 'group',
          transforms: [{ kind: 'translate', x: 20, y: 0 }],
          children: [{ type: 'rect', x: 0, y: 0, width: 10, height: 10, fill: '#ff0000' }],
        },
        // 若退出 group.withScope 未还原镜像，会误以为当前仍为 #ff0000 而跳过写入，实际 ctx 已恢复为 #111111
        { type: 'rect', x: 40, y: 0, width: 10, height: 10, fill: '#ff0000' },
        {
          type: 'path',
          commands: [
            { kind: 'move', to: [0, 30] },
            { kind: 'line', to: [40, 30] },
          ],
          stroke: '#008800',
          strokeWidth: 4,
          lineCap: 'round',
          arrowEnd: stealthSpec,
        },
        {
          type: 'path',
          commands: [
            { kind: 'move', to: [0, 45] },
            { kind: 'line', to: [40, 45] },
          ],
          stroke: '#008800',
          strokeWidth: 4,
          lineCap: 'round',
        },
      ],
    };

    drawScene(proxy, scopedScene);

    const fillRectCalls = base.calls.filter(call => call.name === 'fillRect');
    expect(fillRectCalls.map(call => call.fillStyle)).toEqual(['#111111', '#ff0000', '#ff0000']);
    const pathStrokes = base.calls.filter(call => call.name === 'stroke');
    expect(pathStrokes).toHaveLength(2);
    expect(pathStrokes[1]).toMatchObject({ strokeStyle: '#008800', lineWidth: 4, lineCap: 'round' });
  });

  it('T07：文本与几何交替绘制及行级覆盖后状态准确还原', () => {
    const { base, proxy } = createWriteCountingContext();
    const textMixedScene: Scene = {
      resources: { paints: [], clips: [] },
      animations: [],
      layout: { x: 0, y: 0, width: 120, height: 80 },
      primitives: [
        { type: 'rect', x: 0, y: 0, width: 10, height: 10, fill: '#f00' },
        {
          type: 'text',
          x: 0,
          y: 20,
          lines: [{ text: 'plain' }],
          fontSize: 12,
          align: 'start',
          baseline: 'top',
          lineHeight: 14,
          measuredWidth: 30,
          measuredHeight: 14,
        },
        {
          type: 'text',
          x: 0,
          y: 40,
          lines: [{ text: 'line1', fill: '#00f', fontWeight: 700 }, { text: 'line2' }],
          fontSize: 12,
          align: 'start',
          baseline: 'top',
          lineHeight: 14,
          measuredWidth: 30,
          measuredHeight: 28,
          fill: '#333',
        },
        { type: 'rect', x: 30, y: 0, width: 10, height: 10, fill: '#f00' },
      ],
    };

    drawScene(proxy, textMixedScene);

    const fillTexts = base.calls.filter(call => call.name === 'fillText');
    expect(fillTexts.map(call => call.fillStyle)).toEqual(['#000000', '#00f', '#333']);
    const fillRects = base.calls.filter(call => call.name === 'fillRect');
    expect(fillRects.map(call => call.fillStyle)).toEqual(['#f00', '#f00']);
  });

  it('T08：保护调用方外部 context2d 预设状态，正常返回与异常退出均完整恢复', () => {
    const { base, proxy } = createWriteCountingContext();
    base.fillStyle = '#abcdef';
    base.strokeStyle = '#654321';
    base.lineWidth = 7;
    base.lineCap = 'square';
    base.globalAlpha = 0.4;

    drawScene(proxy, {
      resources: { paints: [], clips: [] },
      animations: [],
      layout: { x: 0, y: 0, width: 40, height: 40 },
      primitives: [{ type: 'rect', x: 0, y: 0, width: 10, height: 10, fill: '#abcdef', stroke: '#654321' }],
    });

    // 即使外部预设同色，首图元仍显式写入，且退出后宿主预设状态完整还原
    expect(base.fillStyle).toBe('#abcdef');
    expect(base.strokeStyle).toBe('#654321');
    expect(base.lineWidth).toBe(7);
    expect(base.lineCap).toBe('square');
    expect(base.globalAlpha).toBe(0.4);
    expect(base.calls.filter(call => call.name === 'save')).toHaveLength(1);
    expect(base.calls.filter(call => call.name === 'restore')).toHaveLength(1);

    const throwingScene: Scene = {
      resources: { paints: [{ kind: 'paint', id: 'img', spec: { kind: 'image', href: 'err.png' } }], clips: [] },
      animations: [],
      layout: { x: 0, y: 0, width: 40, height: 40 },
      primitives: [{ type: 'rect', x: 0, y: 0, width: 10, height: 10, fill: { kind: 'resourceRef', id: 'img' } }],
    };
    expect(() =>
      drawScene(proxy, throwingScene, {
        getImage: () => {
          throw new Error('boom');
        },
      }),
    ).toThrow('boom');
    expect(base.fillStyle).toBe('#abcdef');
    expect(base.lineWidth).toBe(7);
    expect(base.globalAlpha).toBe(0.4);
    expect(base.calls.filter(call => call.name === 'save')).toHaveLength(
      base.calls.filter(call => call.name === 'restore').length,
    );
  });

  it('T09：离屏 pattern 画布拥有独立状态追踪器，不与主画布互相污染', () => {
    const main = createWriteCountingContext();
    const off = createWriteCountingContext();
    (off.base as unknown as { canvas: object }).canvas = { offscreen: true };

    const patternScene: Scene = {
      resources: {
        paints: [
          {
            kind: 'paint',
            id: 'pat',
            spec: { kind: 'pattern', shape: 'dots', size: 8 },
            tile: {
              size: 8,
              motif: [{ type: 'rect', x: 1, y: 1, width: 4, height: 4, fill: '#2255aa' }],
            },
          },
        ],
        clips: [],
      },
      animations: [],
      layout: { x: 0, y: 0, width: 60, height: 40 },
      primitives: [
        { type: 'rect', x: 0, y: 0, width: 10, height: 10, fill: '#2255aa' },
        { type: 'rect', x: 15, y: 0, width: 20, height: 20, fill: { kind: 'resourceRef', id: 'pat' } },
        { type: 'rect', x: 40, y: 0, width: 10, height: 10, fill: '#2255aa' },
      ],
    };

    drawScene(main.proxy, patternScene, { createOffscreen: () => off.proxy });

    expect(off.writes.fillStyle).toBe(1);
    expect(off.base.calls.find(call => call.name === 'fillRect')?.fillStyle).toBe('#2255aa');
    const mainFills = main.base.calls.filter(call => call.name === 'fill' || call.name === 'fillRect');
    expect(mainFills[0].fillStyle).toBe('#2255aa');
    expect(typeof mainFills[1].fillStyle).toBe('object');
    expect(mainFills[2].fillStyle).toBe('#2255aa');
  });

  it('T10：纯矩形快路径与通用路径绘制在真实像素输出上完全等价', () => {
    const canvasFast = createCanvas(80, 40);
    const ctxFast = canvasFast.getContext('2d');
    const rectScene: Scene = {
      resources: { paints: [], clips: [] },
      animations: [],
      layout: { x: 0, y: 0, width: 80, height: 40 },
      primitives: [
        { type: 'rect', x: 4, y: 4, width: 20, height: 16, fill: '#2255aa' },
        { type: 'rect', x: 30, y: 4, width: 20, height: 16, stroke: '#cc3311', strokeWidth: 2, dashPattern: [4, 2] },
        {
          type: 'rect',
          x: 56,
          y: 4,
          width: 18,
          height: 16,
          fill: '#22aa55',
          fillOpacity: 0.6,
          stroke: '#111111',
          strokeOpacity: 0.8,
          strokeWidth: 2,
          opacity: 0.9,
        },
      ],
    };
    drawScene(ctxFast as unknown as CanvasRenderingContext2D, rectScene);

    const canvasRef = createCanvas(80, 40);
    const ctxRef = canvasRef.getContext('2d');
    ctxRef.fillStyle = '#2255aa';
    ctxRef.beginPath();
    ctxRef.rect(4, 4, 20, 16);
    ctxRef.fill();
    ctxRef.strokeStyle = '#cc3311';
    ctxRef.lineWidth = 2;
    ctxRef.setLineDash([4, 2]);
    ctxRef.beginPath();
    ctxRef.rect(30, 4, 20, 16);
    ctxRef.stroke();
    ctxRef.save();
    ctxRef.globalAlpha = 0.9;
    ctxRef.save();
    ctxRef.globalAlpha *= 0.6;
    ctxRef.fillStyle = '#22aa55';
    ctxRef.beginPath();
    ctxRef.rect(56, 4, 18, 16);
    ctxRef.fill();
    ctxRef.restore();
    ctxRef.save();
    ctxRef.globalAlpha *= 0.8;
    ctxRef.strokeStyle = '#111111';
    ctxRef.lineWidth = 2;
    ctxRef.setLineDash([]);
    ctxRef.beginPath();
    ctxRef.rect(56, 4, 18, 16);
    ctxRef.stroke();
    ctxRef.restore();
    ctxRef.restore();

    expect(Buffer.from(ctxFast.getImageData(0, 0, 80, 40).data)).toEqual(
      Buffer.from(ctxRef.getImageData(0, 0, 80, 40).data),
    );
  });

  it('T11：跨帧调用独立起算镜像，帧间外部篡改 context2d 不产生残留', () => {
    const { base, proxy, writes } = createWriteCountingContext();
    const oneRect: Scene = {
      resources: { paints: [], clips: [] },
      animations: [],
      layout: { x: 0, y: 0, width: 40, height: 40 },
      primitives: [{ type: 'rect', x: 0, y: 0, width: 10, height: 10, fill: '#2255aa' }],
    };

    drawScene(proxy, oneRect);
    base.fillStyle = '#00ff00';
    drawScene(proxy, oneRect);

    expect(writes.fillStyle).toBe(2);
    const fillRectCalls = base.calls.filter(call => call.name === 'fillRect');
    expect(fillRectCalls.map(call => call.fillStyle)).toEqual(['#2255aa', '#2255aa']);
    expect(vi.isMockFunction(proxy.fillRect)).toBe(false);
  });

  it('T12：显式恒等 opacity=1 / fillOpacity=1 / strokeOpacity=1 不触发内层 save/restore 且保持状态缓存命中', () => {
    const { base, proxy, writes } = createWriteCountingContext();
    const sceneWithExplicitOnes: Scene = {
      resources: { paints: [], clips: [] },
      animations: [],
      layout: { x: 0, y: 0, width: 120, height: 80 },
      primitives: [
        {
          type: 'rect',
          x: 0,
          y: 0,
          width: 20,
          height: 10,
          fill: '#2255aa',
          stroke: '#09090b',
          strokeWidth: 1,
          opacity: 1,
          fillOpacity: 1,
          strokeOpacity: 1,
          lineCap: 'butt',
          lineJoin: 'miter',
        },
        {
          type: 'rect',
          x: 30,
          y: 0,
          width: 20,
          height: 10,
          fill: '#2255aa',
          stroke: '#09090b',
          strokeWidth: 1,
          opacity: 1,
          fillOpacity: 1,
          strokeOpacity: 1,
          lineCap: 'butt',
          lineJoin: 'miter',
        },
        {
          type: 'text',
          x: 0,
          y: 30,
          lines: [{ text: 'A', opacity: 1 }],
          fontSize: 16,
          fontFamily: 'system-ui, sans-serif',
          align: 'middle',
          baseline: 'alphabetic',
          lineHeight: 19,
          measuredWidth: 10,
          measuredHeight: 16,
          fill: '#09090b',
          opacity: 1,
        },
        {
          type: 'text',
          x: 30,
          y: 30,
          lines: [{ text: 'B', opacity: 1 }],
          fontSize: 16,
          fontFamily: 'system-ui, sans-serif',
          align: 'middle',
          baseline: 'alphabetic',
          lineHeight: 19,
          measuredWidth: 10,
          measuredHeight: 16,
          fill: '#09090b',
          opacity: 1,
        },
      ],
    };

    drawScene(proxy, sceneWithExplicitOnes);

    // 仅外层保护性 save/restore 1 次
    expect(base.calls.filter(call => call.name === 'save')).toHaveLength(1);
    expect(base.calls.filter(call => call.name === 'restore')).toHaveLength(1);
    // 2 个矩形仅写 1 次描边全套状态；2 个同字体文本仅写 1 次 font/textAlign/textBaseline
    expect(writes.strokeStyle).toBe(1);
    expect(writes.lineWidth).toBe(1);
    expect(writes.font).toBe(1);
    expect(writes.textAlign).toBe(1);
    expect(writes.textBaseline).toBe(1);
    // fillStyle: 矩形 #2255aa 写 1 次 + 文本 #09090b 写 1 次
    expect(writes.fillStyle).toBe(2);
  });

  it('T13：轴对齐线性渐变填充走原生渐变免 save/transform/restore，并同步更新 state.fillStyle 镜像', () => {
    const { base, proxy, writes } = createWriteCountingContext();
    const gradientThenSolid: Scene = {
      resources: {
        paints: [
          {
            kind: 'paint',
            id: 'grad',
            spec: {
              kind: 'linearGradient',
              angle: 90,
              stops: [
                { offset: 0, color: '#dbeafe' },
                { offset: 1, color: '#93c5fd' },
              ],
            },
          },
        ],
        clips: [],
      },
      animations: [],
      layout: { x: 0, y: 0, width: 120, height: 60 },
      primitives: [
        { type: 'rect', x: 0, y: 0, width: 40, height: 20, fill: '#ff0000' },
        { type: 'rect', x: 50, y: 0, width: 40, height: 20, fill: { kind: 'resourceRef', id: 'grad' } },
        { type: 'rect', x: 100, y: 0, width: 10, height: 20, fill: '#ff0000' },
      ],
    };

    drawScene(proxy, gradientThenSolid);

    // 仅外层 1 次 save/restore，无内层 transform
    expect(base.calls.filter(call => call.name === 'save')).toHaveLength(1);
    expect(base.calls.filter(call => call.name === 'transform')).toHaveLength(0);
    // 第 3 个矩形与第 1 个同色 #ff0000，因中间渐变写入了 state.fillStyle，必须重新写回 #ff0000
    expect(writes.fillStyle).toBe(3);
    const fillRects = base.calls.filter(call => call.name === 'fillRect');
    expect(fillRects.map(call => call.fillStyle)).toEqual(['#ff0000', '#ff0000']);
  });
});
