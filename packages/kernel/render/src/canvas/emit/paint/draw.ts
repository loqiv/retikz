import type { CanonicalDropShadow, CompiledPatternTile, IRPaint, PaintValue, ScenePrimitive } from '@retikz/core';
import { DEG_TO_RAD, isPositiveBoundsRect } from '@retikz/math';
import type { BoundsRect } from '@retikz/math';

import { hasAnimatedPatternResource } from '../../../_shared';
import { createCanvasDrawRuntime } from '../_shared';
import type { CanvasDrawContext, CanvasDrawRuntime } from '../_shared';
import { applyColorAlpha, resolveColor, resolveGradientStopColor, warnUnsupported } from './color';
import { buildGradientStrokeStyle, fillObjectGradient } from './gradient';

type PaintedPrimitive = Extract<ScenePrimitive, { type: 'rect' | 'ellipse' | 'path' }>;

type CanvasShadowStyle = { offsetX: number; offsetY: number; blur: number };

type ImagePaint = Extract<IRPaint, { kind: 'image' }>;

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

/** 在离屏画布渲染 motif tile 并构造重复 `CanvasPattern`；缺 `createOffscreen` 时返回 `undefined` 供上层告警 */
const buildPattern = (
  runtime: CanvasDrawRuntime,
  tile: CompiledPatternTile,
  context: CanvasDrawContext,
): CanvasPattern | undefined => {
  const { options } = runtime.env;
  const bitmapSize = Math.max(1, Math.ceil(tile.size));
  const off = options.createOffscreen?.(bitmapSize, bitmapSize) ?? null;
  if (off === null) return undefined;

  const needsScaleCompensation = tile.size > 0 && bitmapSize !== tile.size;
  const motifColor = options.currentColor ?? '#000';
  const motifRuntime = createCanvasDrawRuntime(
    runtime.env,
    off,
    runtime.state.drawPrimitive,
    runtime.store.tilePatternCache,
  );
  const motifContext: CanvasDrawContext = {
    hostId: context.hostId,
    isResourceContent: true,
    contextStroke: motifColor,
  };

  const drawTileContents = (): void => {
    if (tile.background !== undefined) {
      const background = resolveColor(tile.background, options);
      if (background !== undefined && background !== 'none') {
        motifRuntime.state.tracker.setFillStyle(background);
        off.fillRect(0, 0, tile.size, tile.size);
      }
    }
    for (const prim of tile.motif) runtime.state.drawPrimitive(motifRuntime, prim, motifContext);
  };

  if (needsScaleCompensation) {
    const scale = bitmapSize / tile.size;
    motifRuntime.state.tracker.withScope(() => {
      off.scale(scale, scale);
      drawTileContents();
    });
  } else {
    drawTileContents();
  }

  const pattern = runtime.state.context2d.createPattern(off.canvas, 'repeat');
  if (pattern === null) return undefined;
  if (tile.rotation || needsScaleCompensation) {
    const invScale = needsScaleCompensation ? tile.size / bitmapSize : 1;
    const rad = (tile.rotation ?? 0) * DEG_TO_RAD;
    const cos = Math.cos(rad) * invScale;
    const sin = Math.sin(rad) * invScale;
    if (typeof pattern.setTransform === 'function') {
      pattern.setTransform({ a: cos, b: sin, c: -sin, d: cos, e: 0, f: 0 });
    }
  }

  return pattern;
};

/** 将纯色或图案材质资源解析为 Canvas 2D 可直接赋值的画笔样式；不支持的资源类型告警并跳过 */
const resolvePaintStyle = (
  runtime: CanvasDrawRuntime,
  paint: PaintValue | undefined,
  context: CanvasDrawContext,
): string | CanvasGradient | CanvasPattern | undefined => {
  const { options, resources } = runtime.env;
  if (paint === undefined) return undefined;
  if (typeof paint === 'string') {
    if (paint === 'none') return undefined;
    const resolved = resolveColor(paint, options);
    return resolved === undefined || resolved === 'none' ? undefined : resolved;
  }
  if (paint.kind !== 'resourceRef') return undefined;

  const resource = resources.get(paint.id);
  if (resource !== undefined && resource.kind === 'paint' && 'tile' in resource) {
    const animated = hasAnimatedPatternResource(paint.id, resources);
    const patternKey = animated
      ? `${paint.id}\u0000${options.currentColor ?? '#000'}\u0000${context.hostId ?? ''}`
      : `${paint.id}\u0000${options.currentColor ?? '#000'}`;
    let pattern: CanvasPattern | undefined;
    if (runtime.store.tilePatternCache.has(patternKey)) {
      pattern = runtime.store.tilePatternCache.get(patternKey);
    } else {
      pattern = buildPattern(runtime, resource.tile, context);
      runtime.store.tilePatternCache.set(patternKey, pattern);
    }
    if (pattern !== undefined) return pattern;
  }

  warnUnsupported(
    options.onWarn,
    'paint',
    `Canvas renderer does not support paint resource "${paint.id}" yet; paint is skipped.`,
  );

  return undefined;
};

/** 按 `fit`（fill / contain / cover，默认 cover 居中）计算图片在目标矩形内的绘制框 */
const calculateImageFitRect = (img: CanvasImageSource, bbox: BoundsRect, fit: ImagePaint['fit']): BoundsRect => {
  const dimensions = img as { naturalWidth?: number; naturalHeight?: number; width?: number; height?: number };
  const iw = dimensions.naturalWidth || dimensions.width || 0;
  const ih = dimensions.naturalHeight || dimensions.height || 0;
  const resolvedFit = fit ?? 'cover';
  if (resolvedFit === 'fill' || iw <= 0 || ih <= 0) {
    return { x: bbox.x, y: bbox.y, width: bbox.width, height: bbox.height };
  }
  const scale =
    resolvedFit === 'contain'
      ? Math.min(bbox.width / iw, bbox.height / ih)
      : Math.max(bbox.width / iw, bbox.height / ih);
  const dw = iw * scale;
  const dh = ih * scale;
  return { x: bbox.x + (bbox.width - dw) / 2, y: bbox.y + (bbox.height - dh) / 2, width: dw, height: dh };
};

/** 按 `fit`（fill / contain / cover，默认 cover 居中）在当前路径裁剪区内绘制 image paint server */
const fillImage = (
  runtime: CanvasDrawRuntime,
  spec: ImagePaint,
  bbox: BoundsRect,
  fillOpacity: number | undefined,
  fillRule: CanvasFillRule | undefined,
): void => {
  const { context2d, tracker } = runtime.state;
  const { options } = runtime.env;
  const img = options.getImage?.(spec.href) ?? null;
  if (img === null) {
    if (options.getImage === undefined) {
      warnUnsupported(
        options.onWarn,
        'paint',
        `Canvas renderer requires a getImage loader to render image paint "${spec.href}"; fill is skipped.`,
      );
    }

    return;
  }

  tracker.withScope(() => {
    if (fillOpacity !== undefined) context2d.globalAlpha *= fillOpacity;
    if (fillRule !== undefined) context2d.clip(fillRule);
    else context2d.clip();
    const dest = calculateImageFitRect(img, bbox, spec.fit);
    context2d.drawImage(img, dest.x, dest.y, dest.width, dest.height);
  });
};

/** 将 image paint 按 `fit` 与描边外扩盒离屏栅格化为 `CanvasPattern` 供描边复用 */
const buildImageStrokeStyle = (
  runtime: CanvasDrawRuntime,
  spec: ImagePaint,
  bbox: BoundsRect,
  outset: number,
): CanvasPattern | undefined => {
  const { context2d } = runtime.state;
  const { options } = runtime.env;
  const img = options.getImage?.(spec.href) ?? null;
  if (img === null) {
    if (options.getImage === undefined) {
      warnUnsupported(
        options.onWarn,
        'paint',
        `Canvas renderer requires a getImage loader to render image paint "${spec.href}"; stroke is skipped.`,
      );
    }
    return undefined;
  }

  const positiveBBox = isPositiveBoundsRect(bbox);
  const pad = Math.max(0, Number.isFinite(outset) ? outset : 0);
  const targetBox: BoundsRect = positiveBBox
    ? bbox
    : {
        x: bbox.x - pad,
        y: bbox.y - pad,
        width: bbox.width + pad * 2,
        height: bbox.height + pad * 2,
      };
  if (!(targetBox.width > 0 && targetBox.height > 0)) return undefined;

  const tileW = Math.max(1, Math.ceil(targetBox.width));
  const tileH = Math.max(1, Math.ceil(targetBox.height));
  const off = options.createOffscreen?.(tileW, tileH) ?? null;
  if (off === null) {
    warnUnsupported(
      options.onWarn,
      'paint',
      `Canvas renderer requires createOffscreen to render image stroke "${spec.href}"; stroke is skipped.`,
    );
    return undefined;
  }

  const scaleX = tileW / targetBox.width;
  const scaleY = tileH / targetBox.height;
  const dest = calculateImageFitRect(img, targetBox, spec.fit);
  off.save();
  try {
    off.drawImage(
      img,
      (dest.x - targetBox.x) * scaleX,
      (dest.y - targetBox.y) * scaleY,
      dest.width * scaleX,
      dest.height * scaleY,
    );
  } finally {
    off.restore();
  }

  const pattern = context2d.createPattern(off.canvas, positiveBBox ? 'repeat' : 'no-repeat');
  if (pattern === null) return undefined;
  if (typeof pattern.setTransform === 'function') {
    pattern.setTransform({
      a: targetBox.width / tileW,
      b: 0,
      c: 0,
      d: targetBox.height / tileH,
      e: targetBox.x,
      f: targetBox.y,
    });
  }
  return pattern;
};

/** 按图元描边样式批量同步当前帧状态追踪器（无闭包分配，供普通与透明描边共用） */
const applyStrokeStyle = (
  tracker: CanvasDrawRuntime['state']['tracker'],
  primitive: PaintedPrimitive,
  strokeStyle: string | CanvasGradient | CanvasPattern,
  effectiveStrokeWidth: number,
): void => {
  tracker.setStrokeStyle(strokeStyle);
  tracker.setLineWidth(effectiveStrokeWidth);
  tracker.setLineCap(primitive.lineCap ?? 'butt');
  tracker.setLineJoin(primitive.lineJoin ?? 'miter');
  tracker.setLineDash(primitive.dashPattern);
  tracker.setLineDashOffset(primitive.dashOffset ?? 0);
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

/** 按混合模式、投影滤镜与整体不透明度的外到内顺序以单次按需作用域包裹图元绘制 */
export const withPaintEffects = (runtime: CanvasDrawRuntime, primitive: PaintedPrimitive, draw: () => void): void => {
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
    draw();
    return;
  }

  const { context2d, tracker } = runtime.state;
  tracker.withScope(() => {
    if (hasBlend) context2d.globalCompositeOperation = blendMode;
    if (shadow !== undefined && shadowColor !== undefined) {
      const canvasShadow = calculateCanvasShadowStyle(context2d, shadow);
      context2d.shadowOffsetX = canvasShadow.offsetX;
      context2d.shadowOffsetY = canvasShadow.offsetY;
      context2d.shadowBlur = canvasShadow.blur;
      context2d.shadowColor = shadowColor;
    }
    if (hasOpacity) context2d.globalAlpha *= opacity;
    draw();
  });
};

/** 按图元填充配置绘制当前上下文路径（支持纯色、渐变、图片与图案材质） */
export const fillCurrentPath = (
  runtime: CanvasDrawRuntime,
  primitive: PaintedPrimitive,
  bbox: BoundsRect,
  context: CanvasDrawContext,
): void => {
  const { context2d, tracker } = runtime.state;
  const { options, resources } = runtime.env;
  const { fill, fillOpacity } = primitive;
  const fillRule = primitive.type === 'path' ? primitive.fillRule : undefined;
  if (fill !== undefined && typeof fill !== 'string' && fill.kind === 'resourceRef') {
    const resource = resources.get(fill.id);
    if (resource !== undefined && resource.kind === 'paint') {
      if (resource.spec.kind === 'image') {
        fillImage(runtime, resource.spec, bbox, fillOpacity, fillRule);
        return;
      }

      if (
        resource.spec.kind === 'linearGradient' ||
        resource.spec.kind === 'radialGradient' ||
        resource.spec.kind === 'conicGradient'
      ) {
        fillObjectGradient({
          runtime,
          resourceId: fill.id,
          spec: resource.spec,
          bbox,
          fillOpacity,
          fillRule,
          resolveStopColor: (color, opacity) => resolveGradientStopColor(color, opacity, options),
          warn: message => warnUnsupported(options.onWarn, 'paint', message),
        });
        return;
      }
    }
  }

  const fillStyle = resolvePaintStyle(runtime, fill, context);
  if (fillStyle === undefined) return;
  if (fillOpacity !== undefined && fillOpacity !== 1) {
    tracker.withScope(() => {
      context2d.globalAlpha *= fillOpacity;
      tracker.setFillStyle(fillStyle);
      context2d.fill(fillRule);
    });
    return;
  }

  tracker.setFillStyle(fillStyle);
  context2d.fill(fillRule);
};

/** 对无圆角且不依赖路径状态的纯色矩形直接执行 `fillRect` / `strokeRect`，跳过路径构造 */
export const drawSolidRect = (
  runtime: CanvasDrawRuntime,
  primitive: Extract<PaintedPrimitive, { type: 'rect' }>,
  context: CanvasDrawContext,
): void => {
  const { context2d, tracker } = runtime.state;
  const { x, y, width, height, fill, fillOpacity, stroke, strokeOpacity, strokeWidth } = primitive;

  const fillStyle = resolvePaintStyle(runtime, fill, context);
  if (fillStyle !== undefined) {
    if (fillOpacity !== undefined && fillOpacity !== 1) {
      tracker.withScope(() => {
        context2d.globalAlpha *= fillOpacity;
        tracker.setFillStyle(fillStyle);
        context2d.fillRect(x, y, width, height);
      });
    } else {
      tracker.setFillStyle(fillStyle);
      context2d.fillRect(x, y, width, height);
    }
  }

  if (strokeWidth !== undefined && !(strokeWidth > 0)) return;
  const strokeStyle = resolvePaintStyle(runtime, stroke, context);
  if (strokeStyle === undefined) return;

  const effectiveStrokeWidth = strokeWidth ?? 1;
  if (strokeOpacity !== undefined && strokeOpacity !== 1) {
    tracker.withScope(() => {
      context2d.globalAlpha *= strokeOpacity;
      applyStrokeStyle(tracker, primitive, strokeStyle, effectiveStrokeWidth);
      context2d.strokeRect(x, y, width, height);
    });
  } else {
    applyStrokeStyle(tracker, primitive, strokeStyle, effectiveStrokeWidth);
    context2d.strokeRect(x, y, width, height);
  }
};

/** 按图元描边配置绘制当前上下文路径（含渐变描边、虚线与缺省线宽复位） */
export const strokeCurrentPath = (
  runtime: CanvasDrawRuntime,
  primitive: PaintedPrimitive,
  bbox: BoundsRect,
  context: CanvasDrawContext,
): void => {
  const { context2d, tracker } = runtime.state;
  const { options, resources } = runtime.env;
  const { stroke, strokeOpacity, strokeWidth } = primitive;
  if (strokeWidth !== undefined && !(strokeWidth > 0)) return;
  const effectiveStrokeWidth = strokeWidth ?? 1;
  const lineJoin = primitive.lineJoin ?? 'miter';
  let strokeStyle: string | CanvasGradient | CanvasPattern | undefined;
  let resourceHandled = false;
  if (stroke !== undefined && typeof stroke !== 'string' && stroke.kind === 'resourceRef') {
    const resource = resources.get(stroke.id);
    if (resource?.kind === 'paint') {
      const miterLimit = Number.isFinite(context2d.miterLimit) ? context2d.miterLimit : 10;
      const outset = (effectiveStrokeWidth / 2) * (lineJoin === 'miter' ? miterLimit : 1);
      if (resource.spec.kind === 'image') {
        resourceHandled = true;
        strokeStyle = buildImageStrokeStyle(runtime, resource.spec, bbox, outset);
      } else if (
        resource.spec.kind === 'linearGradient' ||
        resource.spec.kind === 'radialGradient' ||
        resource.spec.kind === 'conicGradient'
      ) {
        resourceHandled = true;
        strokeStyle = buildGradientStrokeStyle({
          runtime,
          resourceId: stroke.id,
          spec: resource.spec,
          bbox,
          outset,
          resolveStopColor: (color, opacity) => resolveGradientStopColor(color, opacity, options),
          warn: message => warnUnsupported(options.onWarn, 'paint', message),
        });
      }
    }
  }

  if (!resourceHandled) strokeStyle = resolvePaintStyle(runtime, stroke, context);
  if (strokeStyle === undefined) return;

  if (strokeOpacity !== undefined && strokeOpacity !== 1) {
    tracker.withScope(() => {
      context2d.globalAlpha *= strokeOpacity;
      applyStrokeStyle(tracker, primitive, strokeStyle, effectiveStrokeWidth);
      context2d.stroke();
    });
    return;
  }

  applyStrokeStyle(tracker, primitive, strokeStyle, effectiveStrokeWidth);
  context2d.stroke();
};
