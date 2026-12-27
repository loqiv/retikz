import type { Scene } from '@retikz/core';

import { assertCanvasPositiveNumber, assertCanvasSceneLayout, getCanvasPixelRatio, sceneFitMatrix } from '../_shared';
import { drawScene, hitTest as canvasHitTest } from '../canvas';
import type { DrawOptions, HitPoint, HitTestOptions } from '../canvas';
import { RetikzRenderError, RetikzRenderErrorCode } from '../error';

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

const VALIDATION_TARGET = { owner: 'renderToCanvas', code: RetikzRenderErrorCode.Canvas } as const;

let fallbackHitTestContext: CanvasRenderingContext2D | null | undefined;

/** 创建指定尺寸的离屏 2D 上下文；无 `document` 环境返回 `null` */
const createOffscreenContext = (width: number, height: number): CanvasRenderingContext2D | null => {
  if (typeof document === 'undefined') return null;

  const el = document.createElement('canvas');
  el.width = Math.max(1, Math.ceil(width));
  el.height = Math.max(1, Math.ceil(height));

  return el.getContext('2d');
};

/**
 * 将已编译的场景渲染到浏览器 `<canvas>` 元素
 * @description 自动按画布尺寸与设备像素比居中适配场景布局，并默认从宿主计算样式继承 `color` 与 `font-family`
 * @param canvas 目标 HTML 画布元素，宽高须为正有限数
 * @param scene 已编译的场景对象
 * @param options 清空画布、像素比、动画时刻及底层绘制选项
 * @throws 无法获取 2D 上下文、画布或场景布局尺寸非法，或场景资源无效时抛出 `RetikzRenderError`
 */
export const renderToCanvas = (canvas: HTMLCanvasElement, scene: Scene, options: RenderOptions = {}): void => {
  const context2d = canvas.getContext('2d');
  if (!context2d)
    throw new RetikzRenderError(RetikzRenderErrorCode.Canvas, 'renderToCanvas: unable to acquire 2d canvas context.');

  const devicePixelRatio = getCanvasPixelRatio(
    options.devicePixelRatio === undefined ? globalThis.devicePixelRatio : options.devicePixelRatio,
  );
  assertCanvasPositiveNumber('canvas.width', canvas.width, VALIDATION_TARGET);
  assertCanvasPositiveNumber('canvas.height', canvas.height, VALIDATION_TARGET);
  assertCanvasSceneLayout(scene, VALIDATION_TARGET);

  const clear = options.clear ?? true;
  if (clear) {
    context2d.setTransform(1, 0, 0, 1, 0, 0);
    context2d.clearRect(0, 0, canvas.width, canvas.height);
  }

  context2d.setTransform(
    ...sceneFitMatrix(
      scene.layout,
      canvas.width / devicePixelRatio,
      canvas.height / devicePixelRatio,
      devicePixelRatio,
    ),
  );
  let cachedComputedStyle: CSSStyleDeclaration | null | undefined;
  const readComputedStyle = (): CSSStyleDeclaration | undefined => {
    if (cachedComputedStyle === undefined) {
      cachedComputedStyle =
        typeof getComputedStyle !== 'undefined' && typeof Element !== 'undefined' && canvas instanceof Element
          ? getComputedStyle(canvas)
          : null;
    }
    return cachedComputedStyle ?? undefined;
  };
  const resolvedFontFamily =
    options.defaultFontFamily ??
    (() => {
      const value = readComputedStyle()?.fontFamily.trim();
      return value && value.length > 0 ? value : undefined;
    })();
  const resolvedCurrentColor =
    options.currentColor ??
    (() => {
      const value = readComputedStyle()?.color.trim();
      return value && value.length > 0 ? value : undefined;
    })();
  const resolvedCssVar =
    options.resolveCssVar ??
    ((name: string) => {
      const value = readComputedStyle()?.getPropertyValue(name).trim();
      return value && value.length > 0 ? value : undefined;
    });
  const drawOptions = {
    ...options,
    defaultFontFamily: resolvedFontFamily,
    currentColor: resolvedCurrentColor,
    resolveCssVar: resolvedCssVar,
    createOffscreen: options.createOffscreen ?? createOffscreenContext,
  };
  drawScene(context2d, scene, drawOptions);
};

/**
 * 在浏览器环境中对场景执行坐标命中测试，返回最上层带 `id` 的元素 ID
 * @description 未传入 `context2d` 时会懒创建并复用一个离屏画布上下文；在无 `document` 环境中返回 `null`
 * @param scene 待测试的场景对象
 * @param point 场景坐标系中的目标点
 * @param options 可选的 2D 上下文与描边容差配置
 * @returns 命中的元素 ID；未命中或当前环境不可点测时返回 `null`
 */
export const hitTest = (scene: Scene, point: HitPoint, options?: Partial<HitTestOptions>): string | null => {
  if (!options?.context2d && fallbackHitTestContext === undefined) {
    fallbackHitTestContext = typeof document === 'undefined' ? null : document.createElement('canvas').getContext('2d');
  }
  const context2d = options?.context2d ?? fallbackHitTestContext;
  return context2d ? canvasHitTest(scene, point, { ...options, context2d }) : null;
};
