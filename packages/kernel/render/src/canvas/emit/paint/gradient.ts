import type { IRPaint } from '@retikz/core';
import { DEFAULT_EPSILON, DEG_TO_RAD, isPositiveBoundsRect, normalizeDegrees } from '@retikz/math';
import type { BoundsRect } from '@retikz/math';

import { gradientLineFromAngle } from '../../../_shared';
import type { CanvasDrawRuntime, PreparedCanvasGradient } from '../_shared';

/** Canvas 支持的 gradient paint */
type GradientPaint = Extract<IRPaint, { kind: 'linearGradient' | 'radialGradient' | 'conicGradient' }>;

type StopColorResolver = (color: string, opacity: number | undefined) => string;

/** 已构建 current path 上执行 gradient fill 的输入 */
type InputGradientFill = {
  runtime: CanvasDrawRuntime;
  resourceId: string;
  spec: GradientPaint;
  bbox: BoundsRect;
  fillOpacity: number | undefined;
  fillRule: CanvasFillRule | undefined;
  resolveStopColor: StopColorResolver;
  warn: (message: string) => void;
};

/** gradient stroke style 构建输入 */
type InputGradientStroke = {
  runtime: CanvasDrawRuntime;
  resourceId: string;
  spec: GradientPaint;
  bbox: BoundsRect;
  outset: number;
  resolveStopColor: StopColorResolver;
  warn: (message: string) => void;
};

type InputBuildGradient = {
  context2d: CanvasRenderingContext2D;
  spec: GradientPaint;
  bbox: BoundsRect;
  resolveStopColor: StopColorResolver;
  warn: (message: string) => void;
  prepared?: PreparedCanvasGradient;
};

const UNIT_BBOX: BoundsRect = Object.freeze({ x: 0, y: 0, width: 1, height: 1 });
const MAX_TEXTURE_EDGE = 2048;
const MAX_TEXTURE_PIXELS = 1_048_576;
const GUTTER_PIXELS = 2;

const warnInvalidBBox = (warn: (message: string) => void): void => {
  warn('Canvas renderer received a degenerate objectBoundingBox gradient; paint is skipped.');
};

/** ⚡按资源 ID 在单帧内缓存已解析的渐变色标与线性角度线，避免同渐变多图元重复解析颜色与三角函数 */
const prepareCanvasGradient = (
  cache: Map<string, PreparedCanvasGradient>,
  resourceId: string,
  spec: GradientPaint,
  resolveStopColor: StopColorResolver,
): PreparedCanvasGradient => {
  const cached = cache.get(resourceId);
  if (cached !== undefined) return cached;
  const stops = spec.stops.map(stop => resolveStopColor(stop.color, stop.opacity));
  const prepared: PreparedCanvasGradient =
    spec.kind === 'linearGradient' ? { stops, line: gradientLineFromAngle(spec.angle) } : { stops };
  cache.set(resourceId, prepared);
  return prepared;
};

/** 在目标上下文的指定 bbox 坐标系中创建原生渐变（单位空间传入 `UNIT_BBOX`） */
const buildGradient = (input: InputBuildGradient): CanvasGradient | undefined => {
  const { context2d, spec, bbox, resolveStopColor, warn, prepared } = input;
  let gradient: CanvasGradient;

  switch (spec.kind) {
    case 'linearGradient': {
      const line = prepared?.line ?? gradientLineFromAngle(spec.angle);
      gradient = context2d.createLinearGradient(
        bbox.x + line.x1 * bbox.width,
        bbox.y + line.y1 * bbox.height,
        bbox.x + line.x2 * bbox.width,
        bbox.y + line.y2 * bbox.height,
      );
      break;
    }
    case 'radialGradient': {
      const [cx, cy] = spec.center ?? [0.5, 0.5];
      const x = bbox.x + cx * bbox.width;
      const y = bbox.y + cy * bbox.height;
      gradient = context2d.createRadialGradient(
        x,
        y,
        0,
        x,
        y,
        (spec.radius ?? 0.5) * Math.max(bbox.width, bbox.height),
      );
      break;
    }
    case 'conicGradient': {
      const createConicGradient = (
        context2d as { createConicGradient?: (startAngle: number, x: number, y: number) => CanvasGradient }
      ).createConicGradient;
      if (typeof createConicGradient !== 'function') {
        warn('Canvas renderer does not support conicGradient paint on this host; paint is skipped.');
        return undefined;
      }

      const [cx, cy] = spec.center ?? [0.5, 0.5];
      gradient = createConicGradient.call(
        context2d,
        (spec.angle ?? 0) * DEG_TO_RAD,
        bbox.x + cx * bbox.width,
        bbox.y + cy * bbox.height,
      );
      break;
    }
  }

  const resolvedStops = prepared?.stops;
  for (let index = 0; index < spec.stops.length; index++) {
    const stop = spec.stops[index];
    const stopColor = resolvedStops !== undefined ? resolvedStops[index] : resolveStopColor(stop.color, stop.opacity);
    try {
      gradient.addColorStop(stop.offset, stopColor);
    } catch {
      warn(
        `Canvas renderer could not parse gradient stop color "${stopColor}"; falling back to transparent for this stop.`,
      );
      gradient.addColorStop(stop.offset, 'transparent');
    }
  }
  return gradient;
};

const shouldUseGradientTexture = (spec: GradientPaint, bbox: BoundsRect): boolean => {
  const bboxScale = Math.max(Math.abs(bbox.width), Math.abs(bbox.height));
  if (Math.abs(bbox.width - bbox.height) <= 1e-7 * bboxScale) return false;
  if (spec.kind !== 'linearGradient') return true;

  const angle = normalizeDegrees(spec.angle ?? 0);

  return ![0, 90, 180, 270, 360].some(axis => Math.abs(angle - axis) <= 1e-7);
};

const calculateTextureSize = (width: number, height: number): { width: number; height: number } | undefined => {
  const factor = Math.min(
    1,
    MAX_TEXTURE_EDGE / width,
    MAX_TEXTURE_EDGE / height,
    Math.sqrt(MAX_TEXTURE_PIXELS / (width * height)),
  );
  const resolvedWidth = Math.floor(width * factor);
  const resolvedHeight = Math.floor(height * factor);

  return resolvedWidth >= 2 && resolvedHeight >= 2 ? { width: resolvedWidth, height: resolvedHeight } : undefined;
};

/** 在已构建的 current path 上按 objectBoundingBox 语义执行一次 gradient fill */
export const fillObjectGradient = (input: InputGradientFill): void => {
  const { runtime, resourceId, spec, bbox, fillOpacity, fillRule, resolveStopColor, warn } = input;
  if (!isPositiveBoundsRect(bbox)) {
    warnInvalidBBox(warn);
    return;
  }

  const { context2d, tracker } = runtime.state;
  const prepared = prepareCanvasGradient(runtime.store.preparedGradientCache, resourceId, spec, resolveStopColor);

  // ⚡轴对齐线性渐变或正方形盒在 user-space 直接建原生渐变，跳过 save/transform/restore 与单位方框变换
  if (!shouldUseGradientTexture(spec, bbox)) {
    const gradient = buildGradient({ context2d, spec, bbox, resolveStopColor, warn, prepared });
    if (gradient === undefined) return;
    if (fillOpacity !== undefined && fillOpacity !== 1) {
      tracker.withScope(() => {
        context2d.globalAlpha *= fillOpacity;
        tracker.setFillStyle(gradient);
        context2d.fill(fillRule);
      });
    } else {
      tracker.setFillStyle(gradient);
      context2d.fill(fillRule);
    }
    return;
  }

  context2d.save();
  try {
    context2d.transform(bbox.width, 0, 0, bbox.height, bbox.x, bbox.y);
    const gradient = buildGradient({ context2d, spec, bbox: UNIT_BBOX, resolveStopColor, warn, prepared });
    if (gradient !== undefined) {
      if (fillOpacity !== undefined && fillOpacity !== 1) context2d.globalAlpha *= fillOpacity;
      context2d.fillStyle = gradient;
      context2d.fill(fillRule);
    }
  } finally {
    context2d.restore();
  }
};

/** 构建保持 objectBoundingBox 映射且不缩放描边几何的 Canvas stroke style */
export const buildGradientStrokeStyle = (input: InputGradientStroke): CanvasGradient | CanvasPattern | undefined => {
  const { runtime, resourceId, spec, bbox, outset: configuredOutset, resolveStopColor, warn } = input;
  if (!isPositiveBoundsRect(bbox)) {
    warnInvalidBBox(warn);
    return undefined;
  }

  const { context2d } = runtime.state;
  const { createOffscreen } = runtime.env.options;
  const { gradientPatternCache, preparedGradientCache } = runtime.store;
  const buildNativeFallback = (): CanvasGradient | undefined =>
    buildGradient({ context2d, spec, bbox, resolveStopColor, warn });

  if (!shouldUseGradientTexture(spec, bbox)) return buildNativeFallback();

  if (createOffscreen === undefined) {
    warn(
      'Canvas renderer cannot preserve objectBoundingBox gradient mapping without an offscreen context; native approximation is used.',
    );
    return buildNativeFallback();
  }

  const getTransform = (context2d as { getTransform?: () => DOMMatrix }).getTransform;
  const transform = typeof getTransform === 'function' ? getTransform.call(context2d) : undefined;
  const deviceScaleX = transform ? Math.hypot(transform.a, transform.b) : 1;
  const deviceScaleY = transform ? Math.hypot(transform.c, transform.d) : 1;
  if (!Number.isFinite(deviceScaleX) || !Number.isFinite(deviceScaleY)) {
    warn('Canvas renderer received a non-finite transform while building gradient stroke paint; paint is skipped.');
    return undefined;
  }

  if (deviceScaleX <= DEFAULT_EPSILON || deviceScaleY <= DEFAULT_EPSILON) return undefined;

  const outset = Math.max(0, Number.isFinite(configuredOutset) ? configuredOutset : 0);
  const coverageX = outset + GUTTER_PIXELS / deviceScaleX;
  const coverageY = outset + GUTTER_PIXELS / deviceScaleY;
  const domainX = -coverageX / bbox.width;
  const domainY = -coverageY / bbox.height;
  const domainWidth = 1 - 2 * domainX;
  const domainHeight = 1 - 2 * domainY;
  const rawWidth = Math.max(2, Math.ceil(bbox.width * domainWidth * deviceScaleX));
  const rawHeight = Math.max(2, Math.ceil(bbox.height * domainHeight * deviceScaleY));
  const size = calculateTextureSize(rawWidth, rawHeight);
  if (size === undefined) {
    warn('Canvas renderer cannot allocate a stable objectBoundingBox gradient texture; native approximation is used.');
    return buildNativeFallback();
  }

  const prepared = prepareCanvasGradient(preparedGradientCache, resourceId, spec, resolveStopColor);
  const patternKey = JSON.stringify([
    resourceId,
    spec,
    prepared.stops,
    bbox.x,
    bbox.y,
    bbox.width,
    bbox.height,
    outset,
    size.width,
    size.height,
    domainX,
    domainY,
    domainWidth,
    domainHeight,
  ]);
  const cached = gradientPatternCache.get(patternKey);
  if (cached !== undefined) return cached;

  const offscreen = createOffscreen(size.width, size.height) ?? null;
  if (offscreen === null) {
    warn(
      'Canvas renderer cannot preserve objectBoundingBox gradient mapping without an offscreen context; native approximation is used.',
    );
    return buildNativeFallback();
  }

  offscreen.save();
  let builtGradient = false;
  try {
    offscreen.setTransform(
      size.width / domainWidth,
      0,
      0,
      size.height / domainHeight,
      (-domainX * size.width) / domainWidth,
      (-domainY * size.height) / domainHeight,
    );
    const gradient = buildGradient({ context2d: offscreen, spec, bbox: UNIT_BBOX, resolveStopColor, warn, prepared });
    if (gradient !== undefined) {
      offscreen.fillStyle = gradient;
      offscreen.fillRect(domainX, domainY, domainWidth, domainHeight);
      builtGradient = true;
    }
  } finally {
    offscreen.restore();
  }
  if (!builtGradient) return buildNativeFallback();

  const pattern = context2d.createPattern(offscreen.canvas, 'no-repeat');
  if (pattern === null) return undefined;

  pattern.setTransform({
    a: (bbox.width * domainWidth) / size.width,
    b: 0,
    c: 0,
    d: (bbox.height * domainHeight) / size.height,
    e: bbox.x + domainX * bbox.width,
    f: bbox.y + domainY * bbox.height,
  });
  gradientPatternCache.set(patternKey, pattern);

  return pattern;
};
