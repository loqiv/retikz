import { calculatePathBounds, calculateSceneEllipseBounds } from '@retikz/core';
import type { CanonicalDropShadow, CompiledArrowEnd, ScenePrimitive } from '@retikz/core';
import type { BoundsRect } from '@retikz/math';

import { createCanvasDrawRuntime } from '../_shared';
import type { CanvasDrawRuntime } from '../_shared';
import { applyColorAlpha, resolveColor } from './color';

type PaintedPrimitive = Extract<ScenePrimitive, { type: 'rect' | 'ellipse' | 'path' }>;

type CanvasShadowStyle = { offsetX: number; offsetY: number; blur: number };

const MAX_OFFSCREEN_DIM = 4096;
const MAX_OFFSCREEN_PIXELS = 16_777_216;
const OFFSCREEN_AA_PAD_PX = 2;

/** 读取当前 CTM 将 user-unit 阴影参数校准为 Canvas `shadowOffset` / `shadowBlur`（与 SVG user-space filter 对齐）；无 `getTransform` 时按原值返回 */
const calculateCanvasShadowStyle = (
  context2d: CanvasRenderingContext2D,
  shadow: CanonicalDropShadow,
): CanvasShadowStyle => {
  const { offsetX, offsetY } = shadow;
  const blur = shadow.blur ?? 0;
  const getTransform = (context2d as { getTransform?: () => DOMMatrix | undefined }).getTransform;
  if (typeof getTransform !== 'function') {
    return { offsetX, offsetY, blur };
  }

  const transform = getTransform.call(context2d);
  if (transform === undefined) {
    return { offsetX, offsetY, blur };
  }

  const scaleX = Math.hypot(transform.a, transform.b);
  const scaleY = Math.hypot(transform.c, transform.d);
  const blurScale = Math.sqrt(scaleX * scaleY);
  const calibratedBlurScale = Number.isFinite(blurScale) && blurScale > 0 ? blurScale : 1;

  return {
    offsetX: transform.a * offsetX + transform.c * offsetY,
    offsetY: transform.b * offsetX + transform.d * offsetY,
    blur: blur * calibratedBlurScale,
  };
};

/** 判断同时具有可见填充与可见描边的图元是否应走离屏合成以对齐 SVG 组透明度语义 */
const hasBothFillAndStroke = (primitive: PaintedPrimitive): boolean =>
  primitive.fill !== undefined &&
  primitive.fill !== 'none' &&
  primitive.fillOpacity !== 0 &&
  primitive.stroke !== undefined &&
  primitive.stroke !== 'none' &&
  primitive.strokeOpacity !== 0 &&
  !(primitive.strokeWidth !== undefined && !(primitive.strokeWidth > 0));

const calculatePrimitiveLocalBounds = (primitive: PaintedPrimitive): BoundsRect | undefined => {
  switch (primitive.type) {
    case 'rect':
      return { x: primitive.x, y: primitive.y, width: primitive.width, height: primitive.height };
    case 'ellipse':
      return calculateSceneEllipseBounds(primitive);
    case 'path':
      return calculatePathBounds(primitive.commands);
  }
};

/** 计算端点箭头在用户坐标下的最大外扩半径（与 `drawPathArrows` 缩放一致，覆盖任意旋转角与 `refX` 偏移） */
const calculateArrowOutset = (arrow: CompiledArrowEnd | undefined, strokeWidth: number): number => {
  if (arrow === undefined) return 0;
  const width = arrow.markerWidth * strokeWidth;
  const height = arrow.markerHeight * strokeWidth;
  const refShift = Math.abs(arrow.refX) * (width / Math.max(1, arrow.baseSize));
  return Math.hypot(width + refShift, height);
};

/** 尝试将同时含填充与描边的半透明图元先离屏合成，再一次性贴回主画布；无离屏、无变换或尺寸超限时返回 `false` 走直接绘制 */
const tryCompositeTranslucentPrimitive = (
  runtime: CanvasDrawRuntime,
  primitive: PaintedPrimitive,
  opacity: number,
  shadowStyle: CanvasShadowStyle | undefined,
  draw: (targetRuntime: CanvasDrawRuntime) => void,
  applyHostEffects: () => void,
): boolean => {
  if (!(opacity > 0 && opacity < 1) || !hasBothFillAndStroke(primitive)) return false;

  const { context2d, tracker } = runtime.state;
  const createOffscreen = runtime.env.options.createOffscreen;
  const getTransform = (context2d as { getTransform?: () => DOMMatrix | undefined }).getTransform;
  if (
    typeof createOffscreen !== 'function' ||
    typeof getTransform !== 'function' ||
    typeof context2d.drawImage !== 'function' ||
    typeof context2d.setTransform !== 'function'
  ) {
    return false;
  }

  const ctm = getTransform.call(context2d);
  const local = calculatePrimitiveLocalBounds(primitive);
  if (ctm === undefined || local === undefined) return false;

  const strokeWidth = primitive.strokeWidth ?? 1;
  const miterLimit = Number.isFinite(context2d.miterLimit) ? context2d.miterLimit : 10;
  const miterFactor = (primitive.lineJoin ?? 'miter') === 'miter' ? miterLimit : 1;
  let outset = (strokeWidth / 2) * miterFactor;
  if (primitive.type === 'path') {
    outset = Math.max(
      outset,
      calculateArrowOutset(primitive.arrowStart, strokeWidth),
      calculateArrowOutset(primitive.arrowEnd, strokeWidth),
    );
  }

  const x0 = local.x - outset;
  const y0 = local.y - outset;
  const x1 = local.x + local.width + outset;
  const y1 = local.y + local.height + outset;
  const corners: ReadonlyArray<readonly [number, number]> = [
    [x0, y0],
    [x1, y0],
    [x1, y1],
    [x0, y1],
  ];

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const [cx, cy] of corners) {
    const px = ctm.a * cx + ctm.c * cy + ctm.e;
    const py = ctm.b * cx + ctm.d * cy + ctm.f;
    if (px < minX) minX = px;
    if (py < minY) minY = py;
    if (px > maxX) maxX = px;
    if (py > maxY) maxY = py;
  }
  if (!Number.isFinite(minX) || !Number.isFinite(minY) || !Number.isFinite(maxX) || !Number.isFinite(maxY)) {
    return false;
  }

  // 在设备像素空间补 2px 抗锯齿余量，避免高倍率缩放时在局部坐标系成倍膨胀
  minX -= OFFSCREEN_AA_PAD_PX;
  minY -= OFFSCREEN_AA_PAD_PX;
  maxX += OFFSCREEN_AA_PAD_PX;
  maxY += OFFSCREEN_AA_PAD_PX;

  // 若启用投影，按投影偏移与模糊半径放宽视口裁剪边界，防止视口外侧投射入屏的阴影被截断
  const shadowBlurPad = shadowStyle !== undefined ? Math.ceil(Math.abs(shadowStyle.blur) * 3) : 0;
  const shadowLeftMargin = shadowStyle !== undefined ? Math.max(0, shadowStyle.offsetX) + shadowBlurPad : 0;
  const shadowRightMargin = shadowStyle !== undefined ? Math.max(0, -shadowStyle.offsetX) + shadowBlurPad : 0;
  const shadowTopMargin = shadowStyle !== undefined ? Math.max(0, shadowStyle.offsetY) + shadowBlurPad : 0;
  const shadowBottomMargin = shadowStyle !== undefined ? Math.max(0, -shadowStyle.offsetY) + shadowBlurPad : 0;

  const canvas = (context2d as { canvas?: { width?: number; height?: number } }).canvas;
  if (canvas?.width !== undefined && canvas.width > 0) {
    minX = Math.max(-shadowLeftMargin, minX);
    maxX = Math.min(canvas.width + shadowRightMargin, maxX);
  }
  if (canvas?.height !== undefined && canvas.height > 0) {
    minY = Math.max(-shadowTopMargin, minY);
    maxY = Math.min(canvas.height + shadowBottomMargin, maxY);
  }

  const ox = Math.floor(minX);
  const oy = Math.floor(minY);
  const ow = Math.ceil(maxX) - ox;
  const oh = Math.ceil(maxY) - oy;
  if (ow <= 0 || oh <= 0) return true;
  if (ow > MAX_OFFSCREEN_DIM || oh > MAX_OFFSCREEN_DIM || ow * oh > MAX_OFFSCREEN_PIXELS) return false;

  const off = createOffscreen(ow, oh);
  if (off === null || typeof off.setTransform !== 'function') return false;
  const offCanvas = (off as { canvas?: CanvasImageSource }).canvas;
  if (offCanvas == null) return false;

  const offRuntime = createCanvasDrawRuntime(
    runtime.env,
    off,
    runtime.state.drawPrimitive,
    runtime.store.tilePatternCache,
  );
  off.setTransform(ctm.a, ctm.b, ctm.c, ctm.d, ctm.e - ox, ctm.f - oy);
  draw(offRuntime);

  tracker.withScope(() => {
    applyHostEffects();
    context2d.globalAlpha *= opacity;
    context2d.setTransform(1, 0, 0, 1, 0, 0);
    context2d.drawImage(offCanvas, ox, oy);
  });
  return true;
};

/** 在独立上下文作用域内叠加不透明度并执行绘制回调 */
export const withOpacity = (runtime: CanvasDrawRuntime, opacity: number | undefined, draw: () => void): void => {
  if (opacity === undefined || opacity === 1) {
    draw();
    return;
  }

  const { context2d, tracker } = runtime.state;
  tracker.withScope(() => {
    context2d.globalAlpha *= opacity;
    draw();
  });
};

/** 按混合模式、投影滤镜与整体不透明度的外到内顺序以单次按需作用域包裹图元绘制；同时含填充与描边的半透明图元按需走离屏合成 */
export const withPaintEffects = (
  runtime: CanvasDrawRuntime,
  primitive: PaintedPrimitive,
  draw: (targetRuntime: CanvasDrawRuntime) => void,
): void => {
  const { blendMode, shadow, opacity } = primitive;
  const hasBlend = blendMode !== undefined && blendMode !== 'normal';
  let shadowColor: string | undefined;
  if (shadow !== undefined && shadow.opacity !== 0) {
    const resolvedColor = resolveColor(shadow.color, runtime.env.options);
    if (resolvedColor !== undefined && resolvedColor.trim().toLowerCase() !== 'none') {
      shadowColor = applyColorAlpha(resolvedColor, shadow.opacity);
    }
  }
  const hasOpacity = opacity !== undefined && opacity !== 1;

  if (!hasBlend && shadowColor === undefined && !hasOpacity) {
    draw(runtime);
    return;
  }

  const { context2d, tracker } = runtime.state;
  const shadowStyle =
    shadow !== undefined && shadowColor !== undefined ? calculateCanvasShadowStyle(context2d, shadow) : undefined;
  const applyHostEffects = (): void => {
    if (hasBlend) context2d.globalCompositeOperation = blendMode;
    if (shadowStyle !== undefined && shadowColor !== undefined) {
      context2d.shadowOffsetX = shadowStyle.offsetX;
      context2d.shadowOffsetY = shadowStyle.offsetY;
      context2d.shadowBlur = shadowStyle.blur;
      context2d.shadowColor = shadowColor;
    }
  };

  if (
    hasOpacity &&
    tryCompositeTranslucentPrimitive(runtime, primitive, opacity, shadowStyle, draw, applyHostEffects)
  ) {
    return;
  }

  tracker.withScope(() => {
    applyHostEffects();
    if (hasOpacity) context2d.globalAlpha *= opacity;
    draw(runtime);
  });
};
