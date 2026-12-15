import type { Scene } from '@retikz/core';
import { assertPositiveNumber } from '@retikz/foundation';

import { drawScene } from '..';
import type { DrawOptions } from '..';
import { RetikzRenderError, RetikzRenderErrorCode } from '../../error';
import { createCssColorNormalizer, resolveCanvasPixelRatio, sceneFitMatrix } from '../internal';

/** HTMLCanvasElement 渲染选项 */
export type RenderOptions = DrawOptions & {
  /** 渲染前是否清空画布 */
  clear?: boolean;
  /** 设备像素比；缺省读取 `globalThis.devicePixelRatio`，再回退 1 */
  devicePixelRatio?: number;
};

const assertPositiveFinite = (name: string, value: number): void =>
  assertPositiveNumber(
    value,
    name,
    () =>
      new RetikzRenderError(RetikzRenderErrorCode.Canvas, `renderToCanvas: ${name} must be a positive finite number.`),
  );

const readCanvasComputedStyle = (canvas: HTMLCanvasElement): CSSStyleDeclaration | undefined => {
  if (typeof getComputedStyle === 'undefined') return undefined;
  if (typeof Element === 'undefined' || !(canvas instanceof Element)) return undefined;
  return getComputedStyle(canvas);
};

/** 创建 size×size 离屏 2D context（pattern motif tile 用）；无 document 环境返回 null */
const createOffscreenContext = (width: number, height: number): CanvasRenderingContext2D | null => {
  if (typeof document === 'undefined') return null;

  const el = document.createElement('canvas');
  el.width = Math.max(1, Math.ceil(width));
  el.height = Math.max(1, Math.ceil(height));

  return el.getContext('2d');
};

/** 颜色归一器：1×1 离屏 ctx 往返规范 CSS 颜色（懒建一次复用；无 document 环境原样返回） */
const normalizeCssColorViaCanvas = createCssColorNormalizer(() =>
  typeof document === 'undefined' ? null : document.createElement('canvas').getContext('2d'),
);

/** 将 Scene 渲染到 HTMLCanvasElement */
export const renderToCanvas = (canvas: HTMLCanvasElement, scene: Scene, options: RenderOptions = {}): void => {
  const ctx = canvas.getContext('2d');
  if (!ctx)
    throw new RetikzRenderError(RetikzRenderErrorCode.Canvas, 'renderToCanvas: unable to acquire 2d canvas context.');

  const devicePixelRatio = resolveCanvasPixelRatio(
    options.devicePixelRatio === undefined ? globalThis.devicePixelRatio : options.devicePixelRatio,
  );
  if (!Number.isFinite(scene.layout.x)) {
    throw new RetikzRenderError(
      RetikzRenderErrorCode.Canvas,
      'renderToCanvas: scene.layout.x must be a finite number.',
    );
  }

  if (!Number.isFinite(scene.layout.y)) {
    throw new RetikzRenderError(
      RetikzRenderErrorCode.Canvas,
      'renderToCanvas: scene.layout.y must be a finite number.',
    );
  }

  assertPositiveFinite('canvas.width', canvas.width);
  assertPositiveFinite('canvas.height', canvas.height);
  assertPositiveFinite('scene.layout.width', scene.layout.width);
  assertPositiveFinite('scene.layout.height', scene.layout.height);

  const clear = options.clear ?? true;
  if (clear) {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
  }

  ctx.setTransform(
    ...sceneFitMatrix(
      scene.layout,
      canvas.width / devicePixelRatio,
      canvas.height / devicePixelRatio,
      devicePixelRatio,
    ),
  );
  const computedStyle =
    options.defaultFontFamily === undefined || options.currentColor === undefined
      ? readCanvasComputedStyle(canvas)
      : undefined;
  const resolvedFontFamily =
    options.defaultFontFamily ??
    (() => {
      const value = computedStyle?.fontFamily.trim();
      return value && value.length > 0 ? value : undefined;
    })();
  const resolvedCurrentColor =
    options.currentColor ??
    (() => {
      const value = computedStyle?.color.trim();
      return value && value.length > 0 ? value : undefined;
    })();
  const drawOptions = {
    ...options,
    defaultFontFamily: resolvedFontFamily,
    currentColor: resolvedCurrentColor,
    createOffscreen: options.createOffscreen ?? createOffscreenContext,
    resolveCssColor: options.resolveCssColor ?? normalizeCssColorViaCanvas,
  };
  drawScene(ctx, scene, drawOptions);
};
