import type { Scene } from '@retikz/core';
import { assertPositiveNumber } from '@retikz/foundation';

import { drawScene } from '..';
import type { DrawOptions } from '..';
import { RetikzRenderError, RetikzRenderErrorCode } from '../../error';
import { createCssColorNormalizer, getCanvasPixelRatio, sceneFitMatrix } from '../viewport';

/** 浏览器 `HTMLCanvasElement` 渲染选项 */
export type RenderOptions = DrawOptions & {
  /**
   * 渲染前是否清空整个画布
   * @default true
   */
  clear?: boolean;
  /**
   * 位图像素与 CSS 像素的缩放比
   * @description 省略时读取 `globalThis.devicePixelRatio`，无效值回退为 `1`
   */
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

/** 创建指定尺寸的离屏 2D 上下文；无 `document` 环境返回 `null` */
const createOffscreenContext = (width: number, height: number): CanvasRenderingContext2D | null => {
  if (typeof document === 'undefined') return null;

  const el = document.createElement('canvas');
  el.width = Math.max(1, Math.ceil(width));
  el.height = Math.max(1, Math.ceil(height));

  return el.getContext('2d');
};

/** 复用离屏画布将 CSS 颜色归一化为标准颜色串；无 `document` 环境原样返回 */
const formatCssColorViaCanvas = createCssColorNormalizer(() =>
  typeof document === 'undefined' ? null : document.createElement('canvas').getContext('2d'),
);

/**
 * 将已编译的场景渲染到浏览器 `<canvas>` 元素
 * @description 自动按画布尺寸与设备像素比居中适配场景布局，并默认从宿主计算样式继承 `color` 与 `font-family`
 * @param canvas 目标 HTML 画布元素，宽高须为正有限数
 * @param scene 已编译的场景对象
 * @param options 清空画布、像素比、动画时刻及底层绘制选项
 * @throws 无法获取 2D 上下文、画布或场景布局尺寸非法，或场景资源无效时抛出 `RetikzRenderError`
 */
export const renderToCanvas = (canvas: HTMLCanvasElement, scene: Scene, options: RenderOptions = {}): void => {
  const ctx = canvas.getContext('2d');
  if (!ctx)
    throw new RetikzRenderError(RetikzRenderErrorCode.Canvas, 'renderToCanvas: unable to acquire 2d canvas context.');

  const devicePixelRatio = getCanvasPixelRatio(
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
    resolveCssColor: options.resolveCssColor ?? formatCssColorViaCanvas,
  };
  drawScene(ctx, scene, drawOptions);
};
