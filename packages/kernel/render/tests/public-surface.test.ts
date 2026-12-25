import * as render from '@retikz/render';
import * as canvas from '@retikz/render/canvas';
import * as canvasDom from '@retikz/render/canvas-dom';
import * as svg from '@retikz/render/svg';
import { describe, expect, it } from 'vitest';

describe('Render 公开入口', () => {
  it('根入口精确聚合公共运行时、水合与动画契约，子路径聚焦各渲染后端且不暴露内部助手', () => {
    expect(Object.keys(render).sort()).toEqual([
      'RenderCachePolicy',
      'RenderTracePhase',
      'RenderTraceUnit',
      'RendererCapability',
      'RetikzEvent',
      'RetikzRenderError',
      'RetikzRenderErrorCode',
      'calculateDisplaySize',
      'createBuiltinRenderer',
      'createHydrationController',
      'createRenderTarget',
      'defineRenderer',
      'isRenderer',
      'mergeRenderHandlers',
      'prefersReducedMotion',
      'shouldEnableAnimation',
      'subscribeReducedMotion',
    ]);
    expect(canvas).not.toHaveProperty('renderToCanvas');
    expect(canvas).not.toHaveProperty('renderSceneToImage');
    expect(canvasDom).toHaveProperty('renderToCanvas');
    expect(svg).toHaveProperty('buildSvgDocument');
    expect(svg).toHaveProperty('renderToSvgString');
    expect(svg).not.toHaveProperty('buildArrowMarker');
    expect(svg).not.toHaveProperty('buildPrimitive');
    expect(svg).not.toHaveProperty('buildPathD');
  });

  it.each(['runtime', 'hydration', 'animation'])('拒绝已移除的旧子路径 @retikz/render/%s', async subpath => {
    await expect(import(/* @vite-ignore */ `@retikz/render/${subpath}`)).rejects.toThrow();
  });
});
