import type { CanonicalDropShadow, CompiledPatternTile, IRPaint, PaintValue, ScenePrimitive } from '@retikz/core';
import { parseStaticCssColor } from '@retikz/foundation';
import { DEG_TO_RAD, isPositiveBoundsRect } from '@retikz/math';
import type { BoundsRect } from '@retikz/math';

import { hasAnimatedPatternResource } from '../../../_shared';
import type { RenderWarning, RenderWarningFeature } from '../../../_shared';
import { createCanvasDrawRuntime } from '../_shared';
import type { CanvasDrawContext, CanvasDrawRuntime, DrawOptions } from '../_shared';
import { buildGradientStrokeStyle, fillObjectGradient, resolveGradientMeta } from './gradient';

type PaintedPrimitive = Extract<ScenePrimitive, { type: 'rect' | 'ellipse' | 'path' }>;
type CanvasShadowStyle = { offsetX: number; offsetY: number; blur: number };
type ImagePaint = Extract<IRPaint, { kind: 'image' }>;
type ColorResolveOptions = Pick<DrawOptions, 'currentColor' | 'resolveCssVar' | 'onWarn'>;

const MAX_CSS_VAR_DEPTH = 16;
const EMPTY_VAR_SET: ReadonlySet<string> = new Set();

/** 上报 Canvas 渲染器不支持或降级的能力告警；未提供 `onWarn` 时仅在开发环境回退 `console.warn` */
export const warnUnsupported = (
  onWarn: DrawOptions['onWarn'],
  feature: RenderWarningFeature,
  message: string,
): void => {
  const warning: RenderWarning = { backend: 'canvas', feature, message };
  if (onWarn) {
    onWarn(warning);
    return;
  }

  if (__DEV__) console.warn(`[retikz/canvas] ${message}`);
};

/** 查找颜色串中下一个独立 `var(` 出现位置（忽略 ASCII 大小写），未找到返回 `-1` */
const findCssVarStart = (value: string, fromIndex = 0): number => {
  if (!value.includes('(')) return -1;
  const lower = value.toLowerCase();
  let index = lower.indexOf('var(', fromIndex);
  while (index !== -1) {
    if (index === 0 || !/[a-z0-9_-]/i.test(lower[index - 1])) return index;
    index = lower.indexOf('var(', index + 4);
  }
  return -1;
};

/** 解析从 `start` 开始的平衡括号 `var(--name[, fallback])` 片段 */
const parseCssVarCall = (
  value: string,
  start: number,
): { end: number; name: string; fallback?: string } | undefined => {
  let depth = 0;
  let commaIndex = -1;
  let end = -1;
  for (let i = start + 3; i < value.length; i += 1) {
    const ch = value[i];
    if (ch === '(') {
      depth += 1;
    } else if (ch === ')') {
      depth -= 1;
      if (depth === 0) {
        end = i;
        break;
      }
    } else if (ch === ',' && depth === 1 && commaIndex === -1) {
      commaIndex = i;
    }
  }
  if (end === -1) return undefined;
  const name = (commaIndex === -1 ? value.slice(start + 4, end) : value.slice(start + 4, commaIndex)).trim();
  if (!name.startsWith('--') || name.length <= 2) return undefined;
  const fallback = commaIndex === -1 ? undefined : value.slice(commaIndex + 1, end).trim();
  return { end, name, fallback };
};

/** 递归展开颜色表达式中的全部 `var(--name[, fallback])`；存在循环、超深或无可用回退时返回 `undefined` */
const expandCssVars = (
  value: string,
  resolveCssVar: DrawOptions['resolveCssVar'],
  seen: ReadonlySet<string>,
  depth: number,
): string | undefined => {
  if (depth > MAX_CSS_VAR_DEPTH) return undefined;
  let cursor = 0;
  let output = '';
  while (cursor < value.length) {
    const start = findCssVarStart(value, cursor);
    if (start === -1) {
      output += value.slice(cursor);
      break;
    }
    output += value.slice(cursor, start);
    const parsed = parseCssVarCall(value, start);
    if (parsed === undefined) return undefined;

    let replacement: string | undefined;
    if (!seen.has(parsed.name)) {
      const resolved = resolveCssVar?.(parsed.name)?.trim();
      if (resolved !== undefined && resolved.length > 0) {
        const nextSeen = new Set(seen);
        nextSeen.add(parsed.name);
        replacement = expandCssVars(resolved, resolveCssVar, nextSeen, depth + 1);
      }
    }
    if (replacement === undefined && parsed.fallback !== undefined && parsed.fallback.length > 0) {
      replacement = expandCssVars(parsed.fallback, resolveCssVar, seen, depth + 1);
    }
    if (replacement === undefined) return undefined;

    output += replacement;
    cursor = parsed.end + 1;
  }

  const trimmed = output.trim();
  return trimmed.length > 0 ? trimmed : undefined;
};

/** 解析颜色串：统一展开 `var(--name[, fallback])` 并解析 `currentColor`；无法解析的变量触发 `'paint'` 告警并返回 `undefined` */
export const resolveColor = (color: string | undefined, options: ColorResolveOptions): string | undefined => {
  if (color === undefined) return undefined;
  let resolved = color;
  if (findCssVarStart(color) !== -1) {
    const expanded = expandCssVars(color, options.resolveCssVar, EMPTY_VAR_SET, 0);
    if (expanded === undefined) {
      warnUnsupported(
        options.onWarn,
        'paint',
        `Canvas renderer could not resolve CSS variable color "${color}"; paint is skipped.`,
      );
      return undefined;
    }
    resolved = expanded;
  }
  return resolved === 'currentColor' && options.currentColor !== undefined ? options.currentColor : resolved;
};

/** 在独立上下文作用域内叠加不透明度并执行绘制回调 */
export const withOpacity = (runtime: CanvasDrawRuntime, opacity: number | undefined, draw: () => void): void => {
  // ⚡跳过恒等 opacity=1，避免无意义 save/restore 击穿单帧状态镜像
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

/** 将独立 opacity 乘入静态颜色的 alpha；无法静态解析时保留原色串 */
const applyColorAlpha = (color: string, opacity: number | undefined): string => {
  if (opacity === undefined || opacity >= 1) return color;

  const parsed = parseStaticCssColor(color);
  if (!parsed) return color;

  const { r, g, b, a } = parsed;
  return `rgba(${Math.round(r * 255)}, ${Math.round(g * 255)}, ${Math.round(b * 255)}, ${a * opacity})`;
};

/** 按混合模式、投影滤镜与整体不透明度的外到内顺序以单次按需作用域包裹图元绘制 */
export const withPaintEffects = (runtime: CanvasDrawRuntime, primitive: PaintedPrimitive, draw: () => void): void => {
  const { blendMode, shadow, opacity } = primitive;
  const hasBlend = blendMode !== undefined && blendMode !== 'normal';
  let shadowColor: string | undefined;
  if (shadow !== undefined) {
    const resolvedColor = resolveColor(shadow.color, runtime.env.options);
    if (resolvedColor !== undefined && resolvedColor !== 'none') {
      shadowColor = applyColorAlpha(resolvedColor, shadow.opacity);
    }
  }
  // ⚡跳过恒等 opacity=1，避免常规图元误入 save/restore 击穿状态追踪器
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
        const resolveStopColor = (color: string, opacity: number | undefined): string =>
          applyColorAlpha(resolveColor(color, options) ?? 'transparent', opacity);
        const meta = resolveGradientMeta(runtime.store.gradientMetaCache, fill.id, resource.spec, resolveStopColor);
        fillObjectGradient({
          context2d,
          state: tracker,
          spec: resource.spec,
          bbox,
          fillOpacity,
          meta,
          drawFill: () => context2d.fill(fillRule),
          resolveStopColor,
          warn: message => warnUnsupported(options.onWarn, 'paint', message),
        });
        return;
      }
    }
  }

  const fillStyle = resolvePaintStyle(runtime, fill, context);
  if (fillStyle === undefined) return;
  // ⚡跳过恒等 fillOpacity=1，避免无意义 save/restore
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
  const { x, y, width, height, fill, fillOpacity, stroke, strokeOpacity, strokeWidth, dashPattern, dashOffset } =
    primitive;

  const fillStyle = resolvePaintStyle(runtime, fill, context);
  if (fillStyle !== undefined) {
    // ⚡跳过恒等 fillOpacity=1，避免无意义 save/restore 击穿状态缓存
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
  const lineCap = primitive.lineCap ?? 'butt';
  const lineJoin = primitive.lineJoin ?? 'miter';
  // ⚡跳过恒等 strokeOpacity=1，直接复用单帧状态缓存而不建 paintStroke 闭包与作用域
  if (strokeOpacity !== undefined && strokeOpacity !== 1) {
    tracker.withScope(() => {
      tracker.setStrokeStyle(strokeStyle);
      tracker.setLineWidth(effectiveStrokeWidth);
      tracker.setLineCap(lineCap);
      tracker.setLineJoin(lineJoin);
      context2d.globalAlpha *= strokeOpacity;
      tracker.setLineDash(dashPattern);
      tracker.setLineDashOffset(dashOffset ?? 0);
      context2d.strokeRect(x, y, width, height);
    });
  } else {
    tracker.setStrokeStyle(strokeStyle);
    tracker.setLineWidth(effectiveStrokeWidth);
    tracker.setLineCap(lineCap);
    tracker.setLineJoin(lineJoin);
    tracker.setLineDash(dashPattern);
    tracker.setLineDashOffset(dashOffset ?? 0);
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
  const { gradientPatternCache } = runtime.store;
  const { stroke, strokeOpacity, strokeWidth, dashPattern, dashOffset } = primitive;
  // Canvas 会忽略 <= 0 或非有限值的 lineWidth 并沿用当前线宽描边
  if (strokeWidth !== undefined && !(strokeWidth > 0)) return;
  const effectiveStrokeWidth = strokeWidth ?? 1;
  const lineCap = primitive.lineCap ?? 'butt';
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
          context2d,
          spec: resource.spec,
          bbox,
          createOffscreen: options.createOffscreen,
          outset,
          cache: gradientPatternCache,
          cacheKey: stroke.id,
          resolveStopColor: (color, opacity) => applyColorAlpha(resolveColor(color, options) ?? 'transparent', opacity),
          warn: message => warnUnsupported(options.onWarn, 'paint', message),
        });
      }
    }
  }

  if (!resourceHandled) strokeStyle = resolvePaintStyle(runtime, stroke, context);
  if (strokeStyle === undefined) return;

  // ⚡跳过恒等 strokeOpacity=1，直接写入单帧状态镜像并避免 paintStroke 闭包分配
  if (strokeOpacity !== undefined && strokeOpacity !== 1) {
    tracker.withScope(() => {
      tracker.setStrokeStyle(strokeStyle);
      tracker.setLineWidth(effectiveStrokeWidth);
      tracker.setLineCap(lineCap);
      tracker.setLineJoin(lineJoin);
      context2d.globalAlpha *= strokeOpacity;
      tracker.setLineDash(dashPattern);
      tracker.setLineDashOffset(dashOffset ?? 0);
      context2d.stroke();
    });
    return;
  }

  tracker.setStrokeStyle(strokeStyle);
  tracker.setLineWidth(effectiveStrokeWidth);
  tracker.setLineCap(lineCap);
  tracker.setLineJoin(lineJoin);
  tracker.setLineDash(dashPattern);
  tracker.setLineDashOffset(dashOffset ?? 0);
  context2d.stroke();
};
