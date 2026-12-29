import type { Scene } from '@retikz/core';

import { assertCanvasPositiveNumber, assertCanvasSceneLayout, calculateSceneFitMatrix } from '../../_shared';
import { RetikzRenderError, RetikzRenderErrorCode } from '../../error';
import type { InternalDrawOptions } from './_shared';
import { drawSceneWithClock } from './draw-scene';
import { hitTestWithClock } from './hit-test';
import type { HitPoint, InternalHitTestOptions } from './hit-test';

/** 内部浏览器 `<canvas>` 渲染选项（含虚拟时钟覆盖字段） */
export type InternalRenderCanvasOptions = InternalDrawOptions & {
  /**
   * 渲染前是否清空整个画布
   * @default true
   */
  clear?: boolean;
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

/** 将场景渲染到浏览器 `<canvas>` 元素（包内供公开 `renderToCanvas` 与 Canvas 运行时共用） */
export const renderCanvasElement = (
  canvas: HTMLCanvasElement,
  scene: Scene,
  options: InternalRenderCanvasOptions = {},
): void => {
  const context2d = canvas.getContext('2d');
  if (!context2d)
    throw new RetikzRenderError(RetikzRenderErrorCode.Canvas, 'renderToCanvas: unable to acquire 2d canvas context.');

  assertCanvasPositiveNumber('canvas.width', canvas.width, VALIDATION_TARGET);
  assertCanvasPositiveNumber('canvas.height', canvas.height, VALIDATION_TARGET);
  assertCanvasSceneLayout(scene, VALIDATION_TARGET);

  const clear = options.clear ?? true;
  if (clear) {
    context2d.setTransform(1, 0, 0, 1, 0, 0);
    context2d.clearRect(0, 0, canvas.width, canvas.height);
  }

  context2d.setTransform(...calculateSceneFitMatrix(scene.layout, canvas.width, canvas.height, 1));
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
  const resolvedCurrentColor =
    options.currentColor ??
    (() => {
      const value = readComputedStyle()?.color.trim();
      return value && value.length > 0 ? value : undefined;
    })();
  // ⚡单帧局部缓存 getPropertyValue 结果，避免同帧内数百上千图元重复跨 DOM 读取相同 CSS 自定义属性
  const cssVarCache = options.resolveCssVar === undefined ? new Map<string, string | undefined>() : undefined;
  const resolvedCssVar =
    options.resolveCssVar ??
    ((name: string) => {
      if (cssVarCache!.has(name)) return cssVarCache!.get(name);
      const value = readComputedStyle()?.getPropertyValue(name).trim();
      const resolved = value && value.length > 0 ? value : undefined;
      cssVarCache!.set(name, resolved);
      return resolved;
    });
  drawSceneWithClock(context2d, scene, {
    ...options,
    currentColor: resolvedCurrentColor,
    resolveCssVar: resolvedCssVar,
    createOffscreen: options.createOffscreen ?? createOffscreenContext,
  });
};

/** 在浏览器环境中执行场景坐标命中测试（包内供公开 `hitTest` 与 Canvas 运行时共用） */
export const hitTestCanvasElement = (
  scene: Scene,
  point: HitPoint,
  options?: Partial<InternalHitTestOptions>,
): string | null => {
  if (!options?.context2d && fallbackHitTestContext === undefined) {
    fallbackHitTestContext = typeof document === 'undefined' ? null : document.createElement('canvas').getContext('2d');
  }
  const context2d = options?.context2d ?? fallbackHitTestContext;
  return context2d ? hitTestWithClock(scene, point, { ...options, context2d }) : null;
};
