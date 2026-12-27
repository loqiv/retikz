import type { Scene } from '@retikz/core';
import type { SceneImageRenderOptions } from '@retikz/render/canvas-node';
import { describe, expect, it, onTestFinished, vi } from 'vitest';

type CanvasCall = {
  /** 记录的 Canvas API 方法名 */
  name: string;
  /** 调用时按顺序传入的参数 */
  args: Array<unknown>;
};

type SpyCanvasContext = Pick<
  CanvasRenderingContext2D,
  | 'beginPath'
  | 'clearRect'
  | 'fill'
  | 'fillRect'
  | 'fillText'
  | 'rect'
  | 'restore'
  | 'save'
  | 'setLineDash'
  | 'setTransform'
  | 'stroke'
> & {
  /** 按调用顺序记录的绘制 API 及状态快照 */
  calls: Array<CanvasCall>;
  /** 当前模拟填充样式 */
  fillStyle: string | CanvasGradient | CanvasPattern;
  /** 当前模拟全局不透明度 */
  globalAlpha: number;
  /** 当前模拟线宽 */
  lineWidth: number;
  /** 当前模拟描边样式 */
  strokeStyle: string | CanvasGradient | CanvasPattern;
};

const contexts: Array<SpyCanvasContext> = [];

const encodes: Array<{ width: number; height: number; format: string; argsLength: number; quality?: number }> = [];

const createContext = (): SpyCanvasContext => {
  const calls: Array<CanvasCall> = [];
  const record =
    (name: string) =>
    (...args: Array<unknown>) =>
      calls.push({ name, args });
  const context: SpyCanvasContext = {
    calls,
    fillStyle: '#000',
    globalAlpha: 1,
    lineWidth: 1,
    strokeStyle: '#000',
    beginPath: record('beginPath'),
    clearRect: record('clearRect'),
    fill: record('fill'),
    fillRect: record('fillRect'),
    fillText: record('fillText'),
    rect: record('rect'),
    restore: record('restore'),
    save: record('save'),
    setLineDash: record('setLineDash'),
    setTransform: record('setTransform'),
    stroke: record('stroke'),
  };
  contexts.push(context);

  return context;
};

vi.mock('@napi-rs/canvas', () => ({
  createCanvas: (width: number, height: number) => {
    const context = createContext();
    return {
      width,
      height,
      getContext: (contextId: string) => (contextId === '2d' ? context : null),
      encode: (format: string, ...rest: Array<number | undefined>) => {
        encodes.push({ width, height, format, argsLength: 1 + rest.length, quality: rest[0] });
        return new TextEncoder().encode(`retikz:${format}:${width}x${height}`);
      },
    };
  },
}));

const scene: Scene = {
  resources: { paints: [], clips: [] },
  animations: [],
  layout: { x: 10, y: 20, width: 100, height: 50 },
  primitives: [{ type: 'rect', x: 10, y: 20, width: 12, height: 8, fill: '#f00' }],
};

describe('renderSceneToImage', () => {
  it('将 Scene 渲染到编码的 Node 画布图像缓冲区中', { timeout: 15_000 }, async () => {
    const { renderSceneToImage } = await import('@retikz/render/canvas-node');

    const bytes = await renderSceneToImage(scene, {
      width: 200,
      height: 100,
      devicePixelRatio: 2,
      format: 'webp',
      quality: 80,
      background: '#fff',
    });

    expect(bytes).toBeInstanceOf(Uint8Array);
    expect(new TextDecoder().decode(bytes)).toBe('retikz:webp:400x200');
    expect(encodes.at(-1)).toEqual({ width: 400, height: 200, format: 'webp', argsLength: 2, quality: 80 });
    expect(contexts[0].calls[0]).toEqual({ name: 'setTransform', args: [1, 0, 0, 1, 0, 0] });
    expect(contexts[0].calls[1]).toEqual({ name: 'fillRect', args: [0, 0, 400, 200] });
    expect(contexts[0].calls[2]).toEqual({ name: 'setTransform', args: [4, 0, 0, 4, -40, -80] });
    expect(contexts[0].calls.map(call => call.name)).toContain('rect');
    expect(contexts[0].calls.map(call => call.name)).toContain('fill');
  });

  it('PNG 无损编码不传递 quality，且类型层互斥 png 与 quality', async () => {
    const { renderSceneToImage } = await import('@retikz/render/canvas-node');

    const bytes = await renderSceneToImage(scene, { width: 100, height: 50 });

    expect(bytes).toBeInstanceOf(Uint8Array);
    expect(new TextDecoder().decode(bytes)).toBe('retikz:png:100x50');
    expect(encodes.at(-1)).toEqual({ width: 100, height: 50, format: 'png', argsLength: 1, quality: undefined });

    // 静态契约：省略 format（默认 png）或显式 format: 'png' 均不允许传 quality
    // @ts-expect-error PNG 格式不支持 quality
    const invalidDefaultPng: SceneImageRenderOptions = {
      width: 100,
      height: 50,
      quality: 80,
    };
    // @ts-expect-error PNG 格式不支持 quality
    const invalidExplicitPng: SceneImageRenderOptions = {
      width: 100,
      height: 50,
      format: 'png',
      quality: 80,
    };
    void invalidDefaultPng;
    void invalidExplicitPng;
  });

  it('在加载可选对等点之前验证输出尺寸', async () => {
    const { renderSceneToImage } = await import('@retikz/render/canvas-node');

    await expect(renderSceneToImage(scene, { width: 0, height: 100 })).rejects.toThrow(
      /width must be a positive finite number/,
    );
  });

  it('缺少可选 peer @napi-rs/canvas 时抛出带 missing-peer 详情的 RetikzRenderError', async () => {
    const loadCause = new Error("Cannot find package '@napi-rs/canvas'");
    vi.resetModules();
    vi.doMock('@napi-rs/canvas', () => {
      throw loadCause;
    });
    onTestFinished(() => {
      vi.doUnmock('@napi-rs/canvas');
      vi.resetModules();
    });

    const { renderSceneToImage } = await import('@retikz/render/canvas-node');
    await expect(renderSceneToImage(scene, { width: 100, height: 50 })).rejects.toMatchObject({
      code: 'RENDER_CANVAS_NODE_ERROR',
      details: { reason: 'missing-peer', peer: '@napi-rs/canvas' },
      cause: expect.any(Error),
    });
  });
});
