import type { Scene } from '@retikz/core';
import { describe, expect, it } from 'vitest';

import { drawScene } from '../../src/canvas';
import { renderToSvgString } from '../../src/svg';
import { createSpyCanvasContext } from '../canvas/draw-scene/helpers';
import { compileTestResult } from '../helpers/compilation';

const scene: Scene = {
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

describe('TeX 下沉了 PathPrimitive 渲染器等价性', () => {
  it('同一局部轮廓保留各自的颜色与小倍率；仅独立 SVG 导出共享几何', () => {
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
    const hydrated = renderToSvgString(compiled, { idPrefix: 'math' });
    expect(hydrated).not.toContain('<use ');
    const svg = renderToSvgString(compiled, { idPrefix: 'math', reusePaths: true });
    expect(svg.match(/<use /g)).toHaveLength(3);
    expect(svg.match(/C 100 720/g)).toHaveLength(1);
    expect(svg).toContain('scale(0.00354 -0.00354)');
    for (const fill of ['red', 'blue', 'green']) expect(svg).toMatch(new RegExp('<use [^>]*fill="' + fill + '"'));
    const ctx = createSpyCanvasContext();
    drawScene(ctx as unknown as CanvasRenderingContext2D, compiled);
    expect(
      ctx.calls.filter(call => call.name === 'scale' && call.args[0] === 0.00354 && call.args[1] === -0.00354),
    ).toHaveLength(3);
    for (const fill of ['red', 'blue', 'green'])
      expect(ctx.calls).toContainEqual(expect.objectContaining({ name: 'fill', fillStyle: fill }));
  });
  it('SVG 保留多通道 paint 与 opacity', () => {
    const svg = renderToSvgString(scene, { idPrefix: 'tex' });

    expect(svg).toContain('fill="crimson"');
    expect(svg).toContain('fill-opacity="0.6"');
    expect(svg).toContain('stroke="royalblue"');
    expect(svg).toContain('stroke-opacity="0.4"');
    expect(svg).toContain('opacity="0.5"');
    expect(svg).toContain('fill-rule="evenodd"');
  });

  it('Canvas 对同一 PathPrimitive 应用 fill / stroke paint 与透明度', () => {
    const context = createSpyCanvasContext();
    drawScene(context as unknown as CanvasRenderingContext2D, scene);

    expect(context.calls.find(call => call.name === 'fill')).toMatchObject({ fillStyle: 'crimson', globalAlpha: 0.3 });
    expect(context.calls.find(call => call.name === 'stroke')).toMatchObject({
      strokeStyle: 'royalblue',
      lineWidth: 2,
      globalAlpha: 0.2,
    });
  });
});

it('编译后的分组不透明度同时达到 SVG 属性和 Canvas alpha', () => {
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
  const svg = renderToSvgString(compiled, { idPrefix: 'opacity' });
  expect(svg).toContain('opacity="0.5"');
  expect(svg).toContain('fill-opacity="0.5"');
  expect(svg).toContain('stroke-opacity="0.8"');
  const context = createSpyCanvasContext();
  drawScene(context as unknown as CanvasRenderingContext2D, compiled);
  expect(context.calls.find(call => call.name === 'fill')?.globalAlpha).toBe(0.25);
  expect(context.calls.find(call => call.name === 'stroke')?.globalAlpha).toBe(0.4);
});
