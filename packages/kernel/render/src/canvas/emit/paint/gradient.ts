import type { IRPaint } from '@retikz/core';
import { DEFAULT_EPSILON, DEG_TO_RAD, isPositiveBoundsRect, normalizeDegrees } from '@retikz/math';
import type { BoundsRect } from '@retikz/math';

import { gradientLineFromAngle } from '../../../_shared';
import type { ResolvedGradientMeta } from '../_shared';
import type { CanvasStateTracker } from '../state';

/** Canvas 支持的 gradient paint */
type GradientPaint = Extract<IRPaint, { kind: 'linearGradient' | 'radialGradient' | 'conicGradient' }>;

type InputGradientCommon = {
  /** 目标 Canvas 2D 上下文 */
  context2d: CanvasRenderingContext2D;
  /** 渐变定义 */
  spec: GradientPaint;
  /** 渐变映射的局部几何 bbox */
  bbox: BoundsRect;
  /** 解析 stop 的 currentColor 与 opacity */
  resolveStopColor: (color: string, opacity: number | undefined) => string;
  /** 上报 paint 降级 */
  warn: (message: string) => void;
};

/** 已构建 current path 上执行 gradient fill 的输入 */
type InputGradientFill = InputGradientCommon & {
  /** 当前帧的状态追踪器，轴对齐原生渐变快路径经其同步 fillStyle */
  state: CanvasStateTracker;
  /** 本次填充透明度 */
  fillOpacity: number | undefined;
  /** 单帧预解析的色标与线性渐变角度线，命中时免重复颜色解析与三角计算 */
  meta?: ResolvedGradientMeta;
  /** 执行一次 current path fill */
  drawFill: () => void;
};

/** gradient stroke style 构建输入 */
type InputGradientStroke = InputGradientCommon & {
  /** 创建离屏 Canvas context 的宿主工厂 */
  createOffscreen: ((width: number, height: number) => CanvasRenderingContext2D | null) | undefined;
  /** 描边相对几何 bbox 的最大外扩 */
  outset: number;
  /** 单次 drawScene 内复用纹理 pattern 的缓存 */
  cache: Map<string, CanvasPattern>;
  /** paint resource 的稳定缓存前缀 */
  cacheKey: string;
};

const MAX_TEXTURE_EDGE = 2048;

const MAX_TEXTURE_PIXELS = 1_048_576;

const GUTTER_PIXELS = 2;

const warnInvalidBBox = (warn: (message: string) => void): void => {
  warn('Canvas renderer received a degenerate objectBoundingBox gradient; paint is skipped.');
};

const addStops = (
  gradient: CanvasGradient,
  spec: GradientPaint,
  resolveStopColor: InputGradientCommon['resolveStopColor'],
  resolvedStopColors?: ReadonlyArray<string>,
): CanvasGradient => {
  for (let index = 0; index < spec.stops.length; index++) {
    const stop = spec.stops[index];
    gradient.addColorStop(
      stop.offset,
      resolvedStopColors !== undefined ? resolvedStopColors[index] : resolveStopColor(stop.color, stop.opacity),
    );
  }
  return gradient;
};

/** ⚡按资源 ID 在单帧内缓存已解析的渐变色标与线性角度线，避免同渐变多图元重复解析颜色与三角函数 */
export const resolveGradientMeta = (
  cache: Map<string, ResolvedGradientMeta>,
  resourceId: string,
  spec: GradientPaint,
  resolveStopColor: InputGradientCommon['resolveStopColor'],
): ResolvedGradientMeta => {
  const cached = cache.get(resourceId);
  if (cached !== undefined) return cached;
  const stops = spec.stops.map(stop => resolveStopColor(stop.color, stop.opacity));
  const meta: ResolvedGradientMeta =
    spec.kind === 'linearGradient' ? { stops, line: gradientLineFromAngle(spec.angle) } : { stops };
  cache.set(resourceId, meta);
  return meta;
};

type InputBuildUnitGradient = {
  context2d: CanvasRenderingContext2D;
  spec: GradientPaint;
  resolveStopColor: InputGradientCommon['resolveStopColor'];
  warn: InputGradientCommon['warn'];
  resolvedStopColors?: ReadonlyArray<string>;
  cachedLine?: ResolvedGradientMeta['line'];
};

type InputBuildNativeGradient = InputBuildUnitGradient & {
  bbox: BoundsRect;
};

/** 在当前 context 的单位方框坐标中创建 gradient */
const buildUnitGradient = (input: InputBuildUnitGradient): CanvasGradient | undefined => {
  const { context2d, spec, resolveStopColor, warn, resolvedStopColors, cachedLine } = input;
  let gradient: CanvasGradient;

  switch (spec.kind) {
    case 'linearGradient': {
      const line = cachedLine ?? gradientLineFromAngle(spec.angle);
      gradient = context2d.createLinearGradient(line.x1, line.y1, line.x2, line.y2);
      break;
    }
    case 'radialGradient': {
      const [cx, cy] = spec.center ?? [0.5, 0.5];
      gradient = context2d.createRadialGradient(cx, cy, 0, cx, cy, spec.radius ?? 0.5);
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
      gradient = createConicGradient.call(context2d, (spec.angle ?? 0) * DEG_TO_RAD, cx, cy);
      break;
    }
  }

  return addStops(gradient, spec, resolveStopColor, resolvedStopColors);
};

/** 在 user-space bbox 中创建无需纹理的原生 gradient */
const buildNativeGradient = (input: InputBuildNativeGradient): CanvasGradient | undefined => {
  const { context2d, spec, bbox, resolveStopColor, warn, resolvedStopColors, cachedLine } = input;
  let gradient: CanvasGradient;

  switch (spec.kind) {
    case 'linearGradient': {
      const line = cachedLine ?? gradientLineFromAngle(spec.angle);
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

  return addStops(gradient, spec, resolveStopColor, resolvedStopColors);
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
  const { context2d, state, spec, bbox, fillOpacity, meta, drawFill, resolveStopColor, warn } = input;
  if (!isPositiveBoundsRect(bbox)) {
    warnInvalidBBox(warn);
    return;
  }

  // ⚡轴对齐线性渐变或正方形盒在 user-space 直接建原生渐变，跳过 save/transform/restore 与单位方框变换
  if (!shouldUseGradientTexture(spec, bbox)) {
    const gradient = buildNativeGradient({
      context2d,
      spec,
      bbox,
      resolveStopColor,
      warn,
      resolvedStopColors: meta?.stops,
      cachedLine: meta?.line,
    });
    if (gradient === undefined) return;
    if (fillOpacity !== undefined && fillOpacity !== 1) {
      state.withScope(() => {
        context2d.globalAlpha *= fillOpacity;
        state.setFillStyle(gradient);
        drawFill();
      });
    } else {
      state.setFillStyle(gradient);
      drawFill();
    }
    return;
  }

  context2d.save();
  try {
    context2d.transform(bbox.width, 0, 0, bbox.height, bbox.x, bbox.y);
    const gradient = buildUnitGradient({
      context2d,
      spec,
      resolveStopColor,
      warn,
      resolvedStopColors: meta?.stops,
      cachedLine: meta?.line,
    });
    if (gradient !== undefined) {
      if (fillOpacity !== undefined && fillOpacity !== 1) context2d.globalAlpha *= fillOpacity;
      context2d.fillStyle = gradient;
      drawFill();
    }
  } finally {
    context2d.restore();
  }
};

/** 构建保持 objectBoundingBox 映射且不缩放描边几何的 Canvas stroke style */
export const buildGradientStrokeStyle = (input: InputGradientStroke): CanvasGradient | CanvasPattern | undefined => {
  const { context2d, spec, bbox, resolveStopColor, warn, outset: configuredOutset, cacheKey, cache } = input;
  if (!isPositiveBoundsRect(bbox)) {
    warnInvalidBBox(warn);
    return undefined;
  }

  if (!shouldUseGradientTexture(spec, bbox)) {
    return buildNativeGradient({ context2d, spec, bbox, resolveStopColor, warn });
  }

  if (input.createOffscreen === undefined) {
    warn(
      'Canvas renderer cannot preserve objectBoundingBox gradient mapping without an offscreen context; native approximation is used.',
    );
    return buildNativeGradient({ context2d, spec, bbox, resolveStopColor, warn });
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
    return buildNativeGradient({ context2d, spec, bbox, resolveStopColor, warn });
  }

  const resolvedStops = spec.stops.map(stop => resolveStopColor(stop.color, stop.opacity));
  const patternKey = JSON.stringify([
    cacheKey,
    spec,
    resolvedStops,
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
  const cached = cache.get(patternKey);
  if (cached !== undefined) return cached;

  const offscreen = input.createOffscreen(size.width, size.height) ?? null;
  if (offscreen === null) {
    warn(
      'Canvas renderer cannot preserve objectBoundingBox gradient mapping without an offscreen context; native approximation is used.',
    );
    return buildNativeGradient({ context2d, spec, bbox, resolveStopColor, warn });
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
    const gradient = buildUnitGradient({
      context2d: offscreen,
      spec,
      resolveStopColor,
      warn,
      resolvedStopColors: resolvedStops,
    });
    if (gradient !== undefined) {
      offscreen.fillStyle = gradient;
      offscreen.fillRect(domainX, domainY, domainWidth, domainHeight);
      builtGradient = true;
    }
  } finally {
    offscreen.restore();
  }
  if (!builtGradient) return buildNativeGradient({ context2d, spec, bbox, resolveStopColor, warn });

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
  cache.set(patternKey, pattern);

  return pattern;
};
