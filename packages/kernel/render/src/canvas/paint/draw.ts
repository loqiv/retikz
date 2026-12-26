import type {
  BlendMode,
  CanonicalDropShadow,
  CompiledPatternTile,
  IRPaint,
  PaintValue,
  ScenePrimitive,
  SceneResource,
} from '@retikz/core';
import { parseStaticCssColor } from '@retikz/foundation';
import { DEG_TO_RAD } from '@retikz/math';
import type { BoundsRect } from '@retikz/math';

import type { RenderWarning, RenderWarningFeature } from '../../_shared';
import type { CanvasDrawRuntime, DrawOptions } from '../_shared';
import { buildGradientStrokeStyle, fillObjectGradient } from './gradient';

type ResourceMap = ReadonlyMap<string, SceneResource>;
type PaintedPrimitive = Extract<ScenePrimitive, { type: 'rect' | 'ellipse' | 'path' }>;
type CanvasShadowStyle = { offsetX: number; offsetY: number; blur: number };
type ImagePaint = Extract<IRPaint, { kind: 'image' }>;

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

  console.warn(`[retikz/canvas] ${message}`);
};

/** 解析颜色串：将 `currentColor` 显式映射为调用方传入的 `currentColor`（缺省或其余颜色原样返回） */
export const resolveColor = (color: string | undefined, currentColor: string | undefined): string | undefined =>
  color === 'currentColor' && currentColor !== undefined ? currentColor : color;

export const withOpacity = (
  context2d: CanvasRenderingContext2D,
  opacity: number | undefined,
  draw: () => void,
): void => {
  if (opacity === undefined) {
    draw();
    return;
  }

  context2d.save();
  try {
    context2d.globalAlpha *= opacity;
    draw();
  } finally {
    context2d.restore();
  }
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

/** 用已解析 `CanonicalDropShadow` 包裹绘制（按 CTM 校准偏移与模糊，并将 `opacity` 乘入颜色 alpha）；无 shadow 时直接执行 `draw` */
const withShadow = (
  context2d: CanvasRenderingContext2D,
  shadow: CanonicalDropShadow | undefined,
  draw: () => void,
): void => {
  if (shadow === undefined) {
    draw();
    return;
  }

  context2d.save();
  try {
    const canvasShadow = calculateCanvasShadowStyle(context2d, shadow);
    context2d.shadowOffsetX = canvasShadow.offsetX;
    context2d.shadowOffsetY = canvasShadow.offsetY;
    context2d.shadowBlur = canvasShadow.blur;
    context2d.shadowColor = applyColorAlpha(shadow.color, shadow.opacity);
    draw();
  } finally {
    context2d.restore();
  }
};

/** 用 `blendMode` 包裹绘制（设置并恢复 `globalCompositeOperation`）；`normal` 或省略时直接执行 `draw` */
const withBlend = (context2d: CanvasRenderingContext2D, blendMode: BlendMode | undefined, draw: () => void): void => {
  if (blendMode === undefined || blendMode === 'normal') {
    draw();
    return;
  }

  context2d.save();
  try {
    context2d.globalCompositeOperation = blendMode;
    draw();
  } finally {
    context2d.restore();
  }
};

export const withPaintEffects = (
  context2d: CanvasRenderingContext2D,
  primitive: PaintedPrimitive,
  draw: () => void,
): void =>
  withBlend(context2d, primitive.blendMode, () =>
    withShadow(context2d, primitive.shadow, () => withOpacity(context2d, primitive.opacity, draw)),
  );

const hasAnimatedPaintRef = (
  paint: PaintValue | undefined,
  resources: ResourceMap,
  visitedPatterns: Set<string>,
): boolean => {
  if (typeof paint !== 'object' || paint.kind !== 'resourceRef' || visitedPatterns.has(paint.id)) return false;
  const resource = resources.get(paint.id);
  if (resource === undefined || resource.kind !== 'paint' || !('tile' in resource)) return false;
  visitedPatterns.add(paint.id);
  return hasAnimatedContent(resource.tile.motif, resources, visitedPatterns);
};

/** 递归检测 motif（含嵌套 group、箭头 marker 与嵌套 pattern）是否传递包含动画 */
const hasAnimatedContent = (
  primitives: ReadonlyArray<ScenePrimitive>,
  resources: ResourceMap,
  visitedPatterns: Set<string>,
): boolean =>
  primitives.some(prim => {
    if (prim.animations !== undefined && prim.animations.length > 0) return true;
    if (prim.type === 'group') return hasAnimatedContent(prim.children, resources, visitedPatterns);
    if (prim.type === 'text') return false;
    if (
      hasAnimatedPaintRef(prim.fill, resources, visitedPatterns) ||
      hasAnimatedPaintRef(prim.stroke, resources, visitedPatterns)
    ) {
      return true;
    }
    if (prim.type === 'path') {
      if (prim.arrowStart && hasAnimatedContent(prim.arrowStart.marker, resources, visitedPatterns)) return true;
      if (prim.arrowEnd && hasAnimatedContent(prim.arrowEnd.marker, resources, visitedPatterns)) return true;
    }
    return false;
  });

/** 在离屏画布渲染 motif tile 并构造重复 `CanvasPattern`；缺 `createOffscreen` 时返回 `undefined` 供上层告警 */
const buildPattern = (runtime: CanvasDrawRuntime, tile: CompiledPatternTile): CanvasPattern | undefined => {
  const { context2d, options, drawPrimitive } = runtime;
  const off = options.createOffscreen?.(tile.size, tile.size) ?? null;
  if (off === null) return undefined;
  if (tile.background !== undefined) {
    const background = resolveColor(tile.background, options.currentColor);
    if (background !== undefined && background !== 'none') {
      off.fillStyle = background;
      off.fillRect(0, 0, tile.size, tile.size);
    }
  }

  const motifColor = options.currentColor ?? '#000';
  const motifRuntime: CanvasDrawRuntime = {
    ...runtime,
    context2d: off,
    gradientPatternCache: new Map(),
    isResourceContent: true,
    contextStroke: motifColor,
  };

  for (const prim of tile.motif) drawPrimitive(motifRuntime, prim);
  const pattern = context2d.createPattern(off.canvas, 'repeat');
  if (pattern === null) return undefined;
  if (tile.rotation) {
    const rad = tile.rotation * DEG_TO_RAD;
    pattern.setTransform({ a: Math.cos(rad), b: Math.sin(rad), c: -Math.sin(rad), d: Math.cos(rad), e: 0, f: 0 });
  }

  return pattern;
};

const resolvePaintStyle = (
  runtime: CanvasDrawRuntime,
  paint: PaintValue | undefined,
  contextStroke: string | undefined,
): string | CanvasGradient | CanvasPattern | undefined => {
  if (paint === undefined) return undefined;
  if (typeof paint === 'string')
    return paint === 'none' ? undefined : resolveColor(paint, runtime.options.currentColor);
  if (paint.kind === 'contextStroke')
    return resolveColor(contextStroke, runtime.options.currentColor) ?? String(runtime.context2d.strokeStyle);

  const resource = runtime.resources.get(paint.id);
  if (resource !== undefined && resource.kind === 'paint' && 'tile' in resource) {
    const animated = hasAnimatedContent(resource.tile.motif, runtime.resources, new Set([paint.id]));
    const patternKey = animated
      ? `${paint.id}\u0000${runtime.options.currentColor ?? '#000'}\u0000${runtime.hostId ?? ''}`
      : `${paint.id}\u0000${runtime.options.currentColor ?? '#000'}`;
    let pattern: CanvasPattern | undefined;
    if (runtime.tilePatternCache.has(patternKey)) {
      pattern = runtime.tilePatternCache.get(patternKey);
    } else {
      pattern = buildPattern(runtime, resource.tile);
      runtime.tilePatternCache.set(patternKey, pattern);
    }
    if (pattern !== undefined) return pattern;
  }

  warnUnsupported(
    runtime.options.onWarn,
    'paint',
    `Canvas renderer does not support paint resource "${paint.id}" yet; paint is skipped.`,
  );

  return undefined;
};

/** 按 `fit`（fill / contain / cover，默认 cover 居中）在当前路径裁剪区内绘制 image paint server */
const fillImage = (
  runtime: CanvasDrawRuntime,
  spec: ImagePaint,
  bbox: BoundsRect,
  fillOpacity: number | undefined,
  fillRule: CanvasFillRule | undefined,
): void => {
  const { context2d, options } = runtime;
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

  context2d.save();
  try {
    if (fillOpacity !== undefined) context2d.globalAlpha *= fillOpacity;
    if (fillRule !== undefined) context2d.clip(fillRule);
    else context2d.clip();
    const dimensions = img as { naturalWidth?: number; naturalHeight?: number; width?: number; height?: number };
    const iw = dimensions.naturalWidth || dimensions.width || 0;
    const ih = dimensions.naturalHeight || dimensions.height || 0;
    const fit = spec.fit ?? 'cover';
    if (fit === 'fill' || iw <= 0 || ih <= 0) {
      context2d.drawImage(img, bbox.x, bbox.y, bbox.width, bbox.height);
    } else {
      const scale =
        fit === 'contain' ? Math.min(bbox.width / iw, bbox.height / ih) : Math.max(bbox.width / iw, bbox.height / ih);
      const dw = iw * scale;
      const dh = ih * scale;
      context2d.drawImage(img, bbox.x + (bbox.width - dw) / 2, bbox.y + (bbox.height - dh) / 2, dw, dh);
    }
  } finally {
    context2d.restore();
  }
};

export const fillCurrentPath = (runtime: CanvasDrawRuntime, primitive: PaintedPrimitive, bbox: BoundsRect): void => {
  const { context2d, options, resources } = runtime;
  const { fill, stroke, fillOpacity } = primitive;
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
          context2d,
          spec: resource.spec,
          bbox,
          fillOpacity,
          drawFill: () => context2d.fill(fillRule),
          resolveStopColor: (color, opacity) =>
            applyColorAlpha(resolveColor(color, options.currentColor) ?? color, opacity),
          warn: message => warnUnsupported(options.onWarn, 'paint', message),
        });
        return;
      }
    }
  }

  const fillStyle = resolvePaintStyle(runtime, fill, typeof stroke === 'string' ? stroke : undefined);
  if (fillStyle === undefined) return;
  if (fillOpacity !== undefined) {
    context2d.save();
    try {
      context2d.globalAlpha *= fillOpacity;
      context2d.fillStyle = fillStyle;
      context2d.fill(fillRule);
    } finally {
      context2d.restore();
    }
    return;
  }

  context2d.fillStyle = fillStyle;
  context2d.fill(fillRule);
};

export const strokeCurrentPath = (runtime: CanvasDrawRuntime, primitive: PaintedPrimitive, bbox: BoundsRect): void => {
  const { context2d, options, resources, gradientPatternCache } = runtime;
  const { stroke, strokeOpacity, strokeWidth, dashPattern, dashOffset } = primitive;
  // Canvas 会忽略 <= 0 或非有限值的 lineWidth 并沿用当前线宽描边
  if (strokeWidth !== undefined && !(strokeWidth > 0)) return;
  let strokeStyle: string | CanvasGradient | CanvasPattern | undefined;
  let gradientHandled = false;
  if (stroke !== undefined && typeof stroke !== 'string' && stroke.kind === 'resourceRef') {
    const resource = resources.get(stroke.id);
    if (
      resource?.kind === 'paint' &&
      (resource.spec.kind === 'linearGradient' ||
        resource.spec.kind === 'radialGradient' ||
        resource.spec.kind === 'conicGradient')
    ) {
      gradientHandled = true;
      const miterLimit = Number.isFinite(context2d.miterLimit) ? context2d.miterLimit : 10;
      const effectiveStrokeWidth = strokeWidth ?? context2d.lineWidth;
      const outset = (effectiveStrokeWidth / 2) * (context2d.lineJoin === 'miter' ? miterLimit : 1);
      strokeStyle = buildGradientStrokeStyle({
        context2d,
        spec: resource.spec,
        bbox,
        createOffscreen: options.createOffscreen,
        outset,
        cache: gradientPatternCache,
        cacheKey: stroke.id,
        resolveStopColor: (color, opacity) =>
          applyColorAlpha(resolveColor(color, options.currentColor) ?? color, opacity),
        warn: message => warnUnsupported(options.onWarn, 'paint', message),
      });
    }
  }

  if (!gradientHandled) strokeStyle = resolvePaintStyle(runtime, stroke, undefined);
  if (strokeStyle === undefined) return;
  const resolvedStrokeStyle = strokeStyle;

  const paintStroke = (): void => {
    context2d.strokeStyle = resolvedStrokeStyle;
    if (strokeWidth !== undefined) context2d.lineWidth = strokeWidth;
    if (strokeOpacity !== undefined) context2d.globalAlpha *= strokeOpacity;
    context2d.setLineDash(dashPattern ?? []);
    context2d.lineDashOffset = dashOffset ?? 0;
    context2d.stroke();
  };

  if (strokeOpacity !== undefined) {
    context2d.save();
    try {
      paintStroke();
    } finally {
      context2d.restore();
    }
    return;
  }

  paintStroke();
};
