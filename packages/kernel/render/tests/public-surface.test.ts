import * as canvas from '@retikz/render/canvas';
import * as canvasDom from '@retikz/render/canvas-dom';
import { describe, expect, it } from 'vitest';

import * as animation from '../src/animation';
import * as hydration from '../src/hydration';
import * as runtime from '../src/runtime';
import * as svg from '../src/svg';

describe('Render 公开子入口', () => {
  it('提供帧物化与事件接线入口，不暴露局部组装助手或已删除的死函数', () => {
    expect(canvas).not.toHaveProperty('renderToCanvas');
    expect(canvas).not.toHaveProperty('renderSceneToImage');
    expect(canvasDom).toHaveProperty('renderToCanvas');
    expect(svg).toHaveProperty('buildSvgDocument');
    expect(svg).toHaveProperty('renderToSvgString');
    expect(svg).not.toHaveProperty('buildArrowMarker');
    expect(svg).not.toHaveProperty('buildPrimitive');
    expect(svg).not.toHaveProperty('buildPathD');
    expect(hydration).toHaveProperty('createHydrationController');
    expect(hydration).toHaveProperty('RetikzEvent');
    expect(hydration).not.toHaveProperty('withCanvasAnimationEventHandlers');
    expect(hydration).not.toHaveProperty('locateSvg');
    expect(hydration).not.toHaveProperty('createContextBuilder');
    expect(hydration).not.toHaveProperty('collectCanvasAnimationEventTriggers');
    expect(animation).toHaveProperty('prefersReducedMotion');
    expect(animation).not.toHaveProperty('primHasStroke');
    expect(animation).not.toHaveProperty('bindWaapiDescriptors');
    expect(animation).not.toHaveProperty('evaluateTrack');
    expect(runtime).toHaveProperty('createRenderTarget');
    expect(runtime).not.toHaveProperty('prepareRuntimeConfig');
    expect(runtime).not.toHaveProperty('isRetikzRenderError');
  });
});
