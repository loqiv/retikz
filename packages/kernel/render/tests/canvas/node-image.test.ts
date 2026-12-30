import type { Scene } from '@retikz/core';
import { afterEach, describe, expect, it, onTestFinished, vi } from 'vitest';

import { RetikzRenderErrorCode } from '../../src';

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
  | 'strokeRect'
> & {
  /** 按调用顺序记录的绘制 API 及状态快照 */
  calls: Array<CanvasCall>;
  /** 每次 fillRect 调用时的填充色快照 */
  fillRectStyles: Array<string | CanvasGradient | CanvasPattern>;
  /** 当前模拟填充样式 */
  fillStyle: string | CanvasGradient | CanvasPattern;
  /** 当前模拟全局不透明度 */
  globalAlpha: number;
  /** 当前模拟线宽 */
  lineWidth: number;
  /** 当前模拟描边样式 */
  strokeStyle: string | CanvasGradient | CanvasPattern;
};

type MockCanvasFactory = (width: number, height: number) => unknown;

const contexts: Array<SpyCanvasContext> = [];
const encodes: Array<{
  method: 'encode' | 'toBuffer';
  width: number;
  height: number;
  format: string;
  argsLength: number;
  quality?: number;
}> = [];
let canvasFactoryOverride: MockCanvasFactory | undefined;

const createContext = (): SpyCanvasContext => {
  const calls: Array<CanvasCall> = [];
  const fillRectStyles: Array<string | CanvasGradient | CanvasPattern> = [];
  const record =
    (name: string) =>
    (...args: Array<unknown>) => {
      if (name === 'fillRect') fillRectStyles.push(context.fillStyle);
      calls.push({ name, args });
    };
  const context: SpyCanvasContext = {
    calls,
    fillRectStyles,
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
    strokeRect: record('strokeRect'),
  };
  contexts.push(context);

  return context;
};

vi.mock('@napi-rs/canvas', () => ({
  createCanvas: (width: number, height: number) => {
    if (canvasFactoryOverride !== undefined) return canvasFactoryOverride(width, height);
    const context = createContext();
    return {
      width,
      height,
      getContext: (contextId: string) => (contextId === '2d' ? context : null),
      encode: (format: string, ...rest: Array<number | undefined>) => {
        encodes.push({ method: 'encode', width, height, format, argsLength: 1 + rest.length, quality: rest[0] });
        return new TextEncoder().encode(`retikz:${format}:${width}x${height}`);
      },
    };
  },
}));

afterEach(() => {
  canvasFactoryOverride = undefined;
  contexts.length = 0;
  encodes.length = 0;
});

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
    expect(encodes.at(-1)).toEqual({
      method: 'encode',
      width: 400,
      height: 200,
      format: 'webp',
      argsLength: 2,
      quality: 80,
    });
    expect(contexts[0].calls[0]).toEqual({ name: 'setTransform', args: [1, 0, 0, 1, 0, 0] });
    expect(contexts[0].calls[1]).toEqual({ name: 'fillRect', args: [0, 0, 400, 200] });
    expect(contexts[0].calls[2]).toEqual({ name: 'setTransform', args: [4, 0, 0, 4, -40, -80] });
    expect(contexts[0].calls.some(call => call.name === 'fillRect' && call.args[0] === 10)).toBe(true);
  });

  it('PNG 无损编码不向底层 encode 传递 quality', async () => {
    const { renderSceneToImage } = await import('@retikz/render/canvas-node');

    const bytes = await renderSceneToImage(scene, { width: 100, height: 50 });

    expect(bytes).toBeInstanceOf(Uint8Array);
    expect(new TextDecoder().decode(bytes)).toBe('retikz:png:100x50');
    expect(encodes.at(-1)).toEqual({
      method: 'encode',
      width: 100,
      height: 50,
      format: 'png',
      argsLength: 1,
      quality: undefined,
    });
  });

  it('jpeg 透传 quality，缺少 encode 时回退至 toBuffer 并按 MIME 编码', async () => {
    canvasFactoryOverride = (width, height) => {
      const context = createContext();
      return {
        width,
        height,
        getContext: (contextId: string) => (contextId === '2d' ? context : null),
        toBuffer: (mime: string, ...rest: Array<number | undefined>) => {
          encodes.push({
            method: 'toBuffer',
            width,
            height,
            format: mime,
            argsLength: 1 + rest.length,
            quality: rest[0],
          });
          return new TextEncoder().encode(`buf:${mime}:${width}x${height}`);
        },
      };
    };

    const { renderSceneToImage } = await import('@retikz/render/canvas-node');

    const jpegBytes = await renderSceneToImage(scene, { width: 100, height: 50, format: 'jpeg', quality: 75 });
    expect(new TextDecoder().decode(jpegBytes)).toBe('buf:image/jpeg:100x50');
    expect(encodes.at(-1)).toEqual({
      method: 'toBuffer',
      width: 100,
      height: 50,
      format: 'image/jpeg',
      argsLength: 2,
      quality: 75,
    });

    const pngBytes = await renderSceneToImage(scene, { width: 100, height: 50 });
    expect(new TextDecoder().decode(pngBytes)).toBe('buf:image/png:100x50');
    expect(encodes.at(-1)).toEqual({
      method: 'toBuffer',
      width: 100,
      height: 50,
      format: 'image/png',
      argsLength: 1,
      quality: undefined,
    });
  });

  it('background 解析 var(--...) 与 currentColor，为 none 时跳过背景填充', async () => {
    const { renderSceneToImage } = await import('@retikz/render/canvas-node');

    await renderSceneToImage(scene, {
      width: 100,
      height: 50,
      background: 'var(--bg, #111111)',
      resolveCssVar: name => (name === '--bg' ? '#abcdef' : undefined),
    });
    expect(contexts.at(-1)?.fillRectStyles[0]).toBe('#abcdef');

    await renderSceneToImage(scene, {
      width: 100,
      height: 50,
      background: 'currentColor',
      currentColor: '#223344',
    });
    expect(contexts.at(-1)?.fillRectStyles[0]).toBe('#223344');

    await renderSceneToImage(scene, {
      width: 100,
      height: 50,
      background: 'none',
    });
    expect(
      contexts.at(-1)?.calls.filter(call => call.name === 'fillRect' && call.args[2] === 100 && call.args[3] === 50),
    ).toEqual([]);
  });

  it('非正或非有限 devicePixelRatio 回退为 1', async () => {
    const { renderSceneToImage } = await import('@retikz/render/canvas-node');

    for (const devicePixelRatio of [0, -2, Number.NaN, Number.POSITIVE_INFINITY]) {
      await renderSceneToImage(scene, { width: 100, height: 50, devicePixelRatio });
      expect(encodes.at(-1)).toMatchObject({ width: 100, height: 50 });
    }
  });

  it('画布创建失败、2D 上下文缺失、编码抛错或缺少编码接口时抛出 CanvasNode 错误', async () => {
    const { renderSceneToImage } = await import('@retikz/render/canvas-node');

    const createCause = new Error('native init failed');
    canvasFactoryOverride = () => {
      throw createCause;
    };
    await expect(renderSceneToImage(scene, { width: 100, height: 50 })).rejects.toMatchObject({
      code: RetikzRenderErrorCode.CanvasNode,
      cause: createCause,
    });

    canvasFactoryOverride = (width, height) => ({
      width,
      height,
      getContext: () => null,
    });
    await expect(renderSceneToImage(scene, { width: 100, height: 50 })).rejects.toMatchObject({
      code: RetikzRenderErrorCode.CanvasNode,
    });

    const encodeCause = new Error('codec failed');
    canvasFactoryOverride = (width, height) => ({
      width,
      height,
      getContext: () => createContext(),
      encode: () => Promise.reject(encodeCause),
    });
    await expect(renderSceneToImage(scene, { width: 100, height: 50, format: 'jpeg' })).rejects.toMatchObject({
      code: RetikzRenderErrorCode.CanvasNode,
      cause: encodeCause,
    });

    canvasFactoryOverride = (width, height) => ({
      width,
      height,
      getContext: () => createContext(),
    });
    await expect(renderSceneToImage(scene, { width: 100, height: 50 })).rejects.toMatchObject({
      code: RetikzRenderErrorCode.CanvasNode,
    });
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

    // 失败结果不缓存：恢复模块后再次调用可正常加载并完成导出
    vi.doMock('@napi-rs/canvas', () => ({
      createCanvas: (width: number, height: number) => {
        const context = createContext();
        return {
          width,
          height,
          getContext: (contextId: string) => (contextId === '2d' ? context : null),
          encode: (format: string) => new TextEncoder().encode(`recovered:${format}:${width}x${height}`),
        };
      },
    }));
    const recovered = await renderSceneToImage(scene, { width: 100, height: 50 });
    expect(new TextDecoder().decode(recovered)).toBe('recovered:png:100x50');
  });
});
