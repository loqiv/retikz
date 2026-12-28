import type { Scene } from '@retikz/core';
import type { Awaitable } from '@retikz/foundation';

import { assertCanvasPositiveNumber, assertCanvasSceneLayout, getCanvasPixelRatio, sceneFitMatrix } from '../_shared';
import { isRetikzRenderError, RetikzRenderError, RetikzRenderErrorCode } from '../error';
import { drawScene, resolveColor } from './emit';
import type { DrawOptions } from './emit';

/** Node Canvas 支持的图片编码格式 */
type CanvasNodeImageFormat = 'png' | 'jpeg' | 'webp';

/** Node Canvas 图片渲染的共享基础选项 */
type SceneImageBaseOptions = DrawOptions & {
  /** 输出图片的 CSS 像素宽度，须为正有限数 */
  width: number;
  /** 输出图片的 CSS 像素高度，须为正有限数 */
  height: number;
  /**
   * 位图像素与 CSS 像素的缩放比；非正或非有限值回退为 `1`
   * @default 1
   */
  devicePixelRatio?: number;
  /** 绘制前填充整张位图的背景色；省略时保持透明背景 */
  background?: string;
};

/** Node Canvas 按格式区分的编码选项（PNG 无损不支持 `quality`） */
type SceneImageFormatOptions =
  | {
      /**
       * 输出图片的编码格式（PNG 无损不支持 `quality`）
       * @default 'png'
       */
      format?: 'png';
      quality?: never;
    }
  | {
      /** 输出图片的有损编码格式 */
      format: 'jpeg' | 'webp';
      /** JPEG / WebP 编码质量，具体取值范围由 `@napi-rs/canvas` 决定 */
      quality?: number;
    };

/** 将场景渲染为 Node 图片字节序列时的配置选项 */
export type SceneImageRenderOptions = SceneImageBaseOptions & SceneImageFormatOptions;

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
  encode?: (format: CanvasNodeImageFormat, quality?: number) => Awaitable<Uint8Array>;
  toBuffer?: (mimeType: string, quality?: number) => Uint8Array;
};

type NapiCanvasModule = {
  createCanvas: (width: number, height: number) => NapiCanvas;
};

let resolvedCanvasModule: NapiCanvasModule | undefined;
let pendingCanvasModule: Promise<NapiCanvasModule> | undefined;

const loadCanvas = (): Promise<NapiCanvasModule> => {
  if (pendingCanvasModule !== undefined) return pendingCanvasModule;
  const packageName = '@napi-rs/canvas';
  const pending = (import(packageName) as Promise<NapiCanvasModule>).then(
    module => {
      resolvedCanvasModule = module;
      return module;
    },
    (error: unknown) => {
      pendingCanvasModule = undefined;
      throw new RetikzRenderError(
        RetikzRenderErrorCode.CanvasNode,
        'renderSceneToImage: install optional peer dependency @napi-rs/canvas to use @retikz/render/canvas-node.',
        {
          cause: error,
          details: { reason: 'missing-peer', peer: '@napi-rs/canvas' },
        },
      );
    },
  );
  pendingCanvasModule = pending;
  return pending;
};

const encodeCanvas = async (
  canvas: NapiCanvas,
  format: CanvasNodeImageFormat,
  quality: number | undefined,
): Promise<Uint8Array> => {
  try {
    if (typeof canvas.encode === 'function') {
      return format === 'png' ? await canvas.encode(format) : await canvas.encode(format, quality);
    }

    if (typeof canvas.toBuffer === 'function') {
      return format === 'png'
        ? canvas.toBuffer(MIME_BY_FORMAT[format])
        : canvas.toBuffer(MIME_BY_FORMAT[format], quality);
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
 * 在 Node 环境中将已编译的场景绘制并编码为图片字节序列
 * @description 依赖可选对等依赖 `@napi-rs/canvas`；输出尺寸与场景布局会在动态加载该依赖之前完成校验
 * @param scene 已编译的场景对象
 * @param options 输出尺寸、像素比、图片格式、背景色及底层绘制选项
 * @returns 编码后的图片 `Uint8Array`（在 Node 下即底层返回的 `Buffer` 视图）
 * @throws 尺寸或布局非法、未安装 `@napi-rs/canvas`、无法获取 2D 上下文或编码接口缺失时拒绝并抛出 `RetikzRenderError`
 */
export const renderSceneToImage = async (scene: Scene, options: SceneImageRenderOptions): Promise<Uint8Array> => {
  assertCanvasPositiveNumber('width', options.width, VALIDATION_TARGET);
  assertCanvasPositiveNumber('height', options.height, VALIDATION_TARGET);
  assertCanvasSceneLayout(scene, VALIDATION_TARGET);
  const devicePixelRatio = getCanvasPixelRatio(options.devicePixelRatio);
  const scaledWidth = options.width * devicePixelRatio;
  const scaledHeight = options.height * devicePixelRatio;
  assertCanvasPositiveNumber('width * devicePixelRatio', scaledWidth, VALIDATION_TARGET);
  assertCanvasPositiveNumber('height * devicePixelRatio', scaledHeight, VALIDATION_TARGET);
  const format = options.format ?? 'png';
  const canvasApi = resolvedCanvasModule ?? (await loadCanvas());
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

  return encodeCanvas(canvas, format, format === 'png' ? undefined : options.quality);
};
