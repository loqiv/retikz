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

import { buildGradientStrokeStyle, fillObjectGradient } from './gradient-paint';
import type { CanvasFeature, CanvasWarning, DrawOptions } from './types';

/** 资源内容继承的绘制上下文，不创建独立 authoring 节点 */
export type SceneDrawOptions = DrawOptions & {
  hostId?: string;
  isResourceContent?: boolean;
  contextStroke?: PaintValue;
};

/** Scene 资源按 id 索引（fill / stroke / clip 查表） */
type ResourceMap = ReadonlyMap<string, SceneResource>;

/** 单次 Canvas 绘制共享上下文与缓存 */
export type CanvasDrawState = Readonly<{
  ctx: CanvasRenderingContext2D;
  options: SceneDrawOptions;
  resources: ResourceMap;
  gradientPatterns: Map<string, CanvasPattern>;
  tilePatterns: Map<string, CanvasPattern | undefined>;
  drawPrimitive: (state: CanvasDrawState, primitive: ScenePrimitive) => void;
}>;

type PaintedPrimitive = Extract<ScenePrimitive, { type: 'rect' | 'ellipse' | 'path' }>;
type CanvasShadowStyle = { offsetX: number; offsetY: number; blur: number };
type ImagePaint = Extract<IRPaint, { kind: 'image' }>;

export const warnUnsupported = (options: SceneDrawOptions, feature: CanvasFeature, message: string): void => {
  const warning: CanvasWarning = { backend: 'canvas', feature, message };
  const handler = options.onWarn ?? options.warnUnsupported;
  if (handler) {
    handler(warning);
    return;
  }

  console.warn(`[retikz/canvas] ${message}`);
};

/** 解析颜色串：将 `currentColor` 显式映射为 `DrawOptions.currentColor`（缺省或其余颜色原样返回） */
export const resolveColor = (color: string | undefined, options: SceneDrawOptions): string | undefined =>
  color === 'currentColor' && options.currentColor !== undefined ? options.currentColor : color;

export const withOpacity = (ctx: CanvasRenderingContext2D, opacity: number | undefined, draw: () => void): void => {
  if (opacity === undefined) {
    draw();
    return;
  }

  ctx.save();
  try {
    ctx.globalAlpha *= opacity;
    draw();
  } finally {
    ctx.restore();
  }
};

/** 读取当前 CTM 将 user-unit 阴影参数校准为 Canvas `shadowOffset` / `shadowBlur`（与 SVG user-space filter 对齐）；无 `getTransform` 时按原值返回 */
const calculateCanvasShadowStyle = (ctx: CanvasRenderingContext2D, shadow: CanonicalDropShadow): CanvasShadowStyle => {
  const { offsetX, offsetY } = shadow;
  const blur = shadow.blur ?? 0;
  const getTransform = (ctx as { getTransform?: () => DOMMatrix | undefined }).getTransform;
  if (typeof getTransform !== 'function') {
    return { offsetX, offsetY, blur };
  }

  const transform = getTransform.call(ctx);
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

/** 将独立 opacity 乘入静态颜色的 alpha；只有无法静态解析时才询问宿主 */
const applyColorAlpha = (
  color: string,
  opacity: number | undefined,
  resolveCssColor: ((color: string) => string) | undefined,
): string => {
  if (opacity === undefined || opacity >= 1) return color;

  let parsed = parseStaticCssColor(color);
  if (!parsed) {
    const normalized = resolveCssColor?.(color);
    if (normalized === undefined || normalized === color) return color;
    parsed = parseStaticCssColor(normalized);
    if (!parsed) return color;
  }

  const { r, g, b, a } = parsed;
  return `rgba(${Math.round(r * 255)}, ${Math.round(g * 255)}, ${Math.round(b * 255)}, ${a * opacity})`;
};

/** 用已解析 `CanonicalDropShadow` 包裹绘制（按 CTM 校准偏移与模糊，并将 `opacity` 乘入颜色 alpha）；无 shadow 时直接执行 `draw` */
const withShadow = (
  ctx: CanvasRenderingContext2D,
  shadow: CanonicalDropShadow | undefined,
  resolveCssColor: ((color: string) => string) | undefined,
  draw: () => void,
): void => {
  if (shadow === undefined) {
    draw();
    return;
  }

  ctx.save();
  try {
    const canvasShadow = calculateCanvasShadowStyle(ctx, shadow);
    ctx.shadowOffsetX = canvasShadow.offsetX;
    ctx.shadowOffsetY = canvasShadow.offsetY;
    ctx.shadowBlur = canvasShadow.blur;
    ctx.shadowColor = applyColorAlpha(shadow.color, shadow.opacity, resolveCssColor);
    draw();
  } finally {
    ctx.restore();
  }
};

/** 用 `blendMode` 包裹绘制（设置并恢复 `globalCompositeOperation`）；`normal` 或省略时直接执行 `draw` */
const withBlend = (ctx: CanvasRenderingContext2D, blendMode: BlendMode | undefined, draw: () => void): void => {
  if (blendMode === undefined || blendMode === 'normal') {
    draw();
    return;
  }

  ctx.save();
  try {
    ctx.globalCompositeOperation = blendMode;
    draw();
  } finally {
    ctx.restore();
  }
};

export const withPaintEffects = (state: CanvasDrawState, primitive: PaintedPrimitive, draw: () => void): void =>
  withBlend(state.ctx, primitive.blendMode, () =>
    withShadow(state.ctx, primitive.shadow, state.options.resolveCssColor, () =>
      withOpacity(state.ctx, primitive.opacity, draw),
    ),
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
const buildPattern = (state: CanvasDrawState, tile: CompiledPatternTile): CanvasPattern | undefined => {
  const { ctx, options, resources, tilePatterns, drawPrimitive } = state;
  const off = options.createOffscreen?.(tile.size, tile.size) ?? null;
  if (off === null) return undefined;
  if (tile.background !== undefined) {
    const background = resolveColor(tile.background, options);
    if (background !== undefined && background !== 'none') {
      off.fillStyle = background;
      off.fillRect(0, 0, tile.size, tile.size);
    }
  }

  const motifColor = options.currentColor ?? '#000';
  const motifState: CanvasDrawState = {
    ctx: off,
    options: { ...options, isResourceContent: true, contextStroke: motifColor },
    resources,
    gradientPatterns: new Map(),
    tilePatterns,
    drawPrimitive,
  };

  for (const prim of tile.motif) drawPrimitive(motifState, prim);
  const pattern = ctx.createPattern(off.canvas, 'repeat');
  if (pattern === null) return undefined;
  if (tile.rotation) {
    const rad = tile.rotation * DEG_TO_RAD;
    pattern.setTransform({ a: Math.cos(rad), b: Math.sin(rad), c: -Math.sin(rad), d: Math.cos(rad), e: 0, f: 0 });
  }

  return pattern;
};

const resolvePaintStyle = (
  state: CanvasDrawState,
  paint: PaintValue | undefined,
  contextStroke: string | undefined,
): string | CanvasGradient | CanvasPattern | undefined => {
  if (paint === undefined) return undefined;
  if (typeof paint === 'string') return paint === 'none' ? undefined : resolveColor(paint, state.options);
  if (paint.kind === 'contextStroke')
    return resolveColor(contextStroke, state.options) ?? String(state.ctx.strokeStyle);

  const resource = state.resources.get(paint.id);
  if (resource !== undefined && resource.kind === 'paint' && 'tile' in resource) {
    const animated = hasAnimatedContent(resource.tile.motif, state.resources, new Set([paint.id]));
    const patternKey = animated
      ? `${paint.id}\u0000${state.options.currentColor ?? '#000'}\u0000${state.options.hostId ?? ''}`
      : `${paint.id}\u0000${state.options.currentColor ?? '#000'}`;
    let pattern: CanvasPattern | undefined;
    if (state.tilePatterns.has(patternKey)) {
      pattern = state.tilePatterns.get(patternKey);
    } else {
      pattern = buildPattern(state, resource.tile);
      state.tilePatterns.set(patternKey, pattern);
    }
    if (pattern !== undefined) return pattern;
  }

  warnUnsupported(
    state.options,
    'paint',
    `Canvas renderer does not support paint resource "${paint.id}" yet; paint is skipped.`,
  );

  return undefined;
};

/** 取图片源的固有尺寸（HTMLImageElement 用 naturalWidth，其余回退 width/height） */
const imageNaturalSize = (img: CanvasImageSource): { w: number; h: number } => {
  const dimensions = img as { naturalWidth?: number; naturalHeight?: number; width?: number; height?: number };
  return {
    w: dimensions.naturalWidth || dimensions.width || 0,
    h: dimensions.naturalHeight || dimensions.height || 0,
  };
};

/** 按 `fit`（fill / contain / cover，默认 cover 居中）在当前路径裁剪区内绘制 image paint server */
const fillImage = (
  state: CanvasDrawState,
  spec: ImagePaint,
  bbox: BoundsRect,
  fillOpacity: number | undefined,
  fillRule: CanvasFillRule | undefined,
): void => {
  const { ctx, options } = state;
  const img = options.getImage?.(spec.href) ?? null;
  if (img === null) {
    if (options.getImage === undefined) {
      warnUnsupported(
        options,
        'paint',
        `Canvas renderer requires a getImage loader to render image paint "${spec.href}"; fill is skipped.`,
      );
    }

    return;
  }

  ctx.save();
  try {
    if (fillOpacity !== undefined) ctx.globalAlpha *= fillOpacity;
    if (fillRule !== undefined) ctx.clip(fillRule);
    else ctx.clip();
    const { w: iw, h: ih } = imageNaturalSize(img);
    const fit = spec.fit ?? 'cover';
    if (fit === 'fill' || iw <= 0 || ih <= 0) {
      ctx.drawImage(img, bbox.x, bbox.y, bbox.width, bbox.height);
    } else {
      const scale =
        fit === 'contain' ? Math.min(bbox.width / iw, bbox.height / ih) : Math.max(bbox.width / iw, bbox.height / ih);
      const dw = iw * scale;
      const dh = ih * scale;
      ctx.drawImage(img, bbox.x + (bbox.width - dw) / 2, bbox.y + (bbox.height - dh) / 2, dw, dh);
    }
  } finally {
    ctx.restore();
  }
};

export const fillCurrentPath = (state: CanvasDrawState, primitive: PaintedPrimitive, bbox: BoundsRect): void => {
  const { ctx, options, resources } = state;
  const { fill, stroke, fillOpacity } = primitive;
  const fillRule = primitive.type === 'path' ? primitive.fillRule : undefined;
  if (fill !== undefined && typeof fill !== 'string' && fill.kind === 'resourceRef') {
    const resource = resources.get(fill.id);
    if (resource !== undefined && resource.kind === 'paint') {
      if (resource.spec.kind === 'image') {
        fillImage(state, resource.spec, bbox, fillOpacity, fillRule);
        return;
      }

      if (
        resource.spec.kind === 'linearGradient' ||
        resource.spec.kind === 'radialGradient' ||
        resource.spec.kind === 'conicGradient'
      ) {
        fillObjectGradient({
          ctx,
          spec: resource.spec,
          bbox,
          fillOpacity,
          drawFill: () => ctx.fill(fillRule),
          resolveStopColor: (color, opacity) =>
            applyColorAlpha(resolveColor(color, options) ?? color, opacity, options.resolveCssColor),
          warn: message => warnUnsupported(options, 'paint', message),
        });
        return;
      }
    }
  }

  const fillStyle = resolvePaintStyle(state, fill, typeof stroke === 'string' ? stroke : undefined);
  if (fillStyle === undefined) return;
  if (fillOpacity !== undefined) {
    ctx.save();
    try {
      ctx.globalAlpha *= fillOpacity;
      ctx.fillStyle = fillStyle;
      ctx.fill(fillRule);
    } finally {
      ctx.restore();
    }
    return;
  }

  ctx.fillStyle = fillStyle;
  ctx.fill(fillRule);
};

export const strokeCurrentPath = (state: CanvasDrawState, primitive: PaintedPrimitive, bbox: BoundsRect): void => {
  const { ctx, options, resources, gradientPatterns } = state;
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
      const miterLimit = Number.isFinite(ctx.miterLimit) ? ctx.miterLimit : 10;
      const effectiveStrokeWidth = strokeWidth ?? ctx.lineWidth;
      const outset = (effectiveStrokeWidth / 2) * (ctx.lineJoin === 'miter' ? miterLimit : 1);
      strokeStyle = buildGradientStrokeStyle({
        ctx,
        spec: resource.spec,
        bbox,
        createOffscreen: options.createOffscreen,
        outset,
        cache: gradientPatterns,
        cacheKey: stroke.id,
        resolveStopColor: (color, opacity) =>
          applyColorAlpha(resolveColor(color, options) ?? color, opacity, options.resolveCssColor),
        warn: message => warnUnsupported(options, 'paint', message),
      });
    }
  }

  if (!gradientHandled) strokeStyle = resolvePaintStyle(state, stroke, undefined);
  if (strokeStyle === undefined) return;

  const paintStroke = (): void => {
    ctx.strokeStyle = strokeStyle!;
    if (strokeWidth !== undefined) ctx.lineWidth = strokeWidth;
    if (strokeOpacity !== undefined) ctx.globalAlpha *= strokeOpacity;
    ctx.setLineDash(dashPattern ?? []);
    ctx.lineDashOffset = dashOffset ?? 0;
    ctx.stroke();
  };

  if (strokeOpacity !== undefined) {
    ctx.save();
    try {
      paintStroke();
    } finally {
      ctx.restore();
    }
    return;
  }

  paintStroke();
};
