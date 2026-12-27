import type { Buffer } from 'node:buffer';

import type { Scene } from '@retikz/core';
import type { Awaitable } from '@retikz/foundation';

import { assertCanvasPositiveNumber, assertCanvasSceneLayout, getCanvasPixelRatio, sceneFitMatrix } from '../_shared';
import { drawScene } from '../canvas';
import type { DrawOptions } from '../canvas';
import { resolveColor } from '../canvas/paint';
import { isRetikzRenderError, RetikzRenderError, RetikzRenderErrorCode } from '../error';

/** Node Canvas 支持的图片编码格式 */
export type CanvasNodeImageFormat = 'png' | 'jpeg' | 'webp';

/** 将场景渲染为 Node 图片缓冲区时的配置选项 */
export type SceneImageRenderOptions = DrawOptions & {
  /** 输出图片的 CSS 像素宽度，须为正有限数 */
  width: number;
  /** 输出图片的 CSS 像素高度，须为正有限数 */
  height: number;
  /**
   * 位图像素与 CSS 像素的缩放比；非正或非有限值回退为 `1`
   * @default 1
   */
  devicePixelRatio?: number;
  /**
   * 输出图片的编码格式
   * @default 'png'
   */
  format?: CanvasNodeImageFormat;
  /** JPEG / WebP 编码质量，具体取值范围由 `@napi-rs/canvas` 决定 */
  quality?: number;
  /** 绘制前填充整张位图的背景色；省略时保持透明背景 */
  background?: string;
};

const VALIDATION_TARGET = { owner: 'renderSceneToImage', code: RetikzRenderErrorCode.CanvasNode } as const;

const MIME_BY_FORMAT: Record<CanvasNodeImageFormat, string> = {
  png: 'image/png',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
};

type NapiCanvas = {
  width: number;
  height: number;
  getContext: (contextId: '2d') => CanvasRenderingContext2D | null;
  encode?: (format: CanvasNodeImageFormat, quality?: number) => Awaitable<Buffer>;
  toBuffer?: (mimeType: string, quality?: number) => Buffer;
};

type NapiCanvasModule = {
  createCanvas: (width: number, height: number) => NapiCanvas;
};

const loadCanvas = async (): Promise<NapiCanvasModule> => {
  try {
    const packageName = '@napi-rs/canvas';
    return (await import(packageName)) as NapiCanvasModule;
  } catch (error) {
    throw new RetikzRenderError(
      RetikzRenderErrorCode.CanvasNode,
      'renderSceneToImage: install optional peer dependency @napi-rs/canvas to use @retikz/render/canvas-node.',
      {
        cause: error,
        details: { reason: 'missing-peer', peer: '@napi-rs/canvas' },
      },
    );
  }
};

const encodeCanvas = async (
  canvas: NapiCanvas,
  format: CanvasNodeImageFormat,
  quality: number | undefined,
): Promise<Buffer> => {
  try {
    if (typeof canvas.encode === 'function') {
      return await canvas.encode(format, quality);
    }

    if (typeof canvas.toBuffer === 'function') {
      return canvas.toBuffer(MIME_BY_FORMAT[format], quality);
    }
  } catch (error) {
    if (isRetikzRenderError(error)) throw error;
    throw new RetikzRenderError(
      RetikzRenderErrorCode.CanvasNode,
      `renderSceneToImage: failed to encode canvas as ${format}.`,
      { cause: error },
    );
  }

  throw new RetikzRenderError(
    RetikzRenderErrorCode.CanvasNode,
    'renderSceneToImage: @napi-rs/canvas canvas does not expose encode() or toBuffer().',
  );
};

/**
 * 在 Node 环境中将已编译的场景绘制并编码为图片二进制缓冲区
 * @description 依赖可选对等依赖 `@napi-rs/canvas`；输出尺寸与场景布局会在动态加载该依赖之前完成校验
 * @param scene 已编译的场景对象
 * @param options 输出尺寸、像素比、图片格式、背景色及底层绘制选项
 * @returns 编码后的图片 `Buffer`
 * @throws 尺寸或布局非法、未安装 `@napi-rs/canvas`、无法获取 2D 上下文或编码接口缺失时拒绝并抛出 `RetikzRenderError`
 */
export const renderSceneToImage = async (scene: Scene, options: SceneImageRenderOptions): Promise<Buffer> => {
  assertCanvasPositiveNumber('width', options.width, VALIDATION_TARGET);
  assertCanvasPositiveNumber('height', options.height, VALIDATION_TARGET);
  assertCanvasSceneLayout(scene, VALIDATION_TARGET);
  const devicePixelRatio = getCanvasPixelRatio(options.devicePixelRatio);
  const scaledWidth = options.width * devicePixelRatio;
  const scaledHeight = options.height * devicePixelRatio;
  assertCanvasPositiveNumber('width * devicePixelRatio', scaledWidth, VALIDATION_TARGET);
  assertCanvasPositiveNumber('height * devicePixelRatio', scaledHeight, VALIDATION_TARGET);
  const format = options.format ?? 'png';
  const canvasApi = await loadCanvas();
  const bitmapWidth = Math.max(1, Math.ceil(scaledWidth));
  const bitmapHeight = Math.max(1, Math.ceil(scaledHeight));
  let canvas: NapiCanvas;
  let context2d: CanvasRenderingContext2D | null;
  try {
    canvas = canvasApi.createCanvas(bitmapWidth, bitmapHeight);
    context2d = canvas.getContext('2d');
  } catch (error) {
    if (isRetikzRenderError(error)) throw error;
    throw new RetikzRenderError(
      RetikzRenderErrorCode.CanvasNode,
      'renderSceneToImage: failed to create @napi-rs/canvas surface.',
      { cause: error },
    );
  }
  if (!context2d)
    throw new RetikzRenderError(
      RetikzRenderErrorCode.CanvasNode,
      'renderSceneToImage: unable to acquire 2d canvas context.',
    );

  const currentColor = options.currentColor ?? '#000000';
  if (options.background !== undefined) {
    const resolvedBackground = resolveColor(options.background, {
      currentColor,
      resolveCssVar: options.resolveCssVar,
      onWarn: options.onWarn,
    });
    if (resolvedBackground !== undefined && resolvedBackground !== 'none') {
      context2d.setTransform(1, 0, 0, 1, 0, 0);
      context2d.fillStyle = resolvedBackground;
      context2d.fillRect(0, 0, bitmapWidth, bitmapHeight);
    }
  }

  context2d.setTransform(...sceneFitMatrix(scene.layout, options.width, options.height, devicePixelRatio));
  drawScene(context2d, scene, {
    ...options,
    defaultFontFamily: options.defaultFontFamily ?? 'sans-serif',
    currentColor,
    createOffscreen:
      options.createOffscreen ??
      ((width: number, height: number) =>
        canvasApi.createCanvas(Math.max(1, Math.ceil(width)), Math.max(1, Math.ceil(height))).getContext('2d')),
  });

  return encodeCanvas(canvas, format, options.quality);
};
