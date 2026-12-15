import { calculatePathBounds, getPathArrowPlacement } from '@retikz/core';
import type {
  BlendMode,
  IRDropShadow,
  IRPaint,
  PaintValue,
  ScenePrimitive,
  CompiledArrowEnd,
  CompiledPatternTile,
  Scene,
  SceneResource,
  TextPrimitive,
} from '@retikz/core';
import { DEG_TO_RAD } from '@retikz/math';
import type { BoundsRect, Position } from '@retikz/math';

import {
  DEFAULT_SHADOW_COLOR,
  parsePaintColor,
  getSceneResourceMap,
  countScenePrimitiveOccurrences,
  firstLineDy,
  getLocalEllipseBounds,
  RenderTracePhase,
  RenderTraceUnit,
} from '../_shared';
import { applyPrimitiveAnimations } from './animate';
import { applySceneCamera } from './camera';
import { buildGradientStrokeStyle, fillObjectGradient } from './gradient-paint';
import { applyClip, applyTransform, buildPath, roundedRectPath } from './path-geometry';
import type { CanvasFeature, CanvasWarning, DrawOptions } from './types';

/** 资源内容继承的绘制上下文，不创建独立 authoring 节点 */
type SceneDrawOptions = DrawOptions & {
  hostId?: string;
  isResourceContent?: boolean;
  contextStroke?: PaintValue;
};

/** Scene 资源按 id 索引（fill resourceRef 查表） */
type ResourceMap = ReadonlyMap<string, SceneResource>;

type CanvasShadowStyle = { offsetX: number; offsetY: number; blur: number };

type ImagePaint = Extract<IRPaint, { kind: 'image' }>;

const warnUnsupported = (options: SceneDrawOptions, feature: CanvasFeature, message: string): void => {
  const warning: CanvasWarning = { feature, message };
  if (options.warnUnsupported) {
    options.warnUnsupported(warning);
    return;
  }

  console.warn(`[retikz/canvas] ${message}`);
};

/**
 * 解析颜色串：`currentColor` → `DrawOptions.currentColor`（缺省保持原串）
 * @description canvas 不继承 CSS `color`，故主题色 `currentColor` 需显式解析；其余颜色原样返回
 */
const resolveColor = (color: string | undefined, options: SceneDrawOptions): string | undefined =>
  color === 'currentColor' && options.currentColor !== undefined ? options.currentColor : color;

const withOpacity = (ctx: CanvasRenderingContext2D, opacity: number | undefined, draw: () => void): void => {
  if (opacity === undefined) {
    draw();
    return;
  }

  ctx.save();
  ctx.globalAlpha *= opacity;
  draw();
  ctx.restore();
};

const applyDash = (
  ctx: CanvasRenderingContext2D,
  dashPattern: Array<number> | undefined,
  dashOffset: number | undefined,
): void => {
  ctx.setLineDash(dashPattern ?? []);
  ctx.lineDashOffset = dashOffset ?? 0;
};

const applyStrokeStyle = (
  ctx: CanvasRenderingContext2D,
  strokeWidth: number | undefined,
  strokeOpacity: number | undefined,
  dashPattern: Array<number> | undefined,
  dashOffset: number | undefined,
): void => {
  if (strokeWidth !== undefined) ctx.lineWidth = strokeWidth;
  if (strokeOpacity !== undefined) ctx.globalAlpha *= strokeOpacity;
  applyDash(ctx, dashPattern, dashOffset);
};

/**
 * 把 shadow 的 user-unit 口径映射到 Canvas shadow* 属性
 * @description Canvas shadowOffset / shadowBlur 不会稳定跟随当前变换；这里显式读取 CTM，让预览缩放 / camera
 *   下的投影尺寸继续贴近 SVG 的 user-space filter 口径。无 getTransform 的宿主保持旧行为
 */
const calculateCanvasShadowStyle = (ctx: CanvasRenderingContext2D, shadow: IRDropShadow): CanvasShadowStyle => {
  const offsetX = shadow.offsetX ?? 0;
  const offsetY = shadow.offsetY ?? 0;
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

  let parsed = parsePaintColor(color);
  if (!parsed) {
    const normalized = resolveCssColor?.(color);
    if (normalized === undefined || normalized === color) return color;
    parsed = parsePaintColor(normalized);
    if (!parsed) return color;
  }

  const { r, g, b, a } = parsed;
  return `rgba(${Math.round(r * 255)}, ${Math.round(g * 255)}, ${Math.round(b * 255)}, ${a * opacity})`;
};

/**
 * 用已解析 IRDropShadow 包裹一段绘制：set `ctx.shadow*`、draw、restore
 * @description `blur` / offset 按当前 Canvas transform 校准到 shadow*；`opacity`（若给）经 CSS 颜色归一后相乘到 color 有效 alpha。
 *   无 shadow → 直接 draw（逐字不变）
 */
const withShadow = (
  ctx: CanvasRenderingContext2D,
  shadow: IRDropShadow | undefined,
  resolveCssColor: ((color: string) => string) | undefined,
  draw: () => void,
): void => {
  if (shadow === undefined) {
    draw();
    return;
  }

  ctx.save();
  const canvasShadow = calculateCanvasShadowStyle(ctx, shadow);
  ctx.shadowOffsetX = canvasShadow.offsetX;
  ctx.shadowOffsetY = canvasShadow.offsetY;
  ctx.shadowBlur = canvasShadow.blur;
  const color = shadow.color ?? DEFAULT_SHADOW_COLOR;
  ctx.shadowColor = applyColorAlpha(color, shadow.opacity, resolveCssColor);
  draw();
  ctx.restore();
};

/**
 * 用 blendMode 包裹一段绘制：set `globalCompositeOperation`、draw、restore（回 `source-over`）
 * @description `normal` / 省略 → 直接 draw（逐字不变）；其余 W3C 分离模式名直接是 canvas GCO 值
 */
const withBlend = (ctx: CanvasRenderingContext2D, blendMode: BlendMode | undefined, draw: () => void): void => {
  if (blendMode === undefined || blendMode === 'normal') {
    draw();
    return;
  }

  ctx.save();
  ctx.globalCompositeOperation = blendMode;
  draw();
  ctx.restore();
};

const ZERO_BBOX: BoundsRect = { x: 0, y: 0, width: 0, height: 0 };

const resolvePaintStyle = (
  ctx: CanvasRenderingContext2D,
  paint: PaintValue | undefined,
  contextStroke: string | undefined,
  options: SceneDrawOptions,
  resources: ResourceMap,
  tilePatterns: Map<string, CanvasPattern | undefined>,
): string | CanvasGradient | CanvasPattern | undefined => {
  if (paint === undefined) return undefined;
  if (typeof paint === 'string') return paint === 'none' ? undefined : resolveColor(paint, options);
  if (paint.kind === 'contextStroke') return resolveColor(contextStroke, options) ?? String(ctx.strokeStyle);

  const resource = resources.get(paint.id);
  if (resource !== undefined && resource.kind === 'paint') {
    if ('tile' in resource) {
      const patternKey = `${paint.id}\u0000${options.currentColor ?? '#000'}`;
      let pattern: CanvasPattern | undefined;
      if (tilePatterns.has(patternKey)) {
        pattern = tilePatterns.get(patternKey);
      } else {
        pattern = buildPattern(ctx, resource.tile, options, resources, tilePatterns);
        tilePatterns.set(patternKey, pattern);
      }
      if (pattern !== undefined) return pattern;
    }
  }

  warnUnsupported(
    options,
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

/**
 * image paint server 填充：clip 到当前形状路径，按 fit 把图片放进 bbox 后 drawImage
 * @description fill 拉伸铺满、contain 等比装入、cover（默认）等比覆盖；均居中。未提供 getImage → 降级告警；
 *   已提供但未就绪（返回 null）→ 本帧静默跳过（加载完由调用方重绘）
 */
const fillImage = (
  ctx: CanvasRenderingContext2D,
  spec: ImagePaint,
  bbox: BoundsRect,
  fillOpacity: number | undefined,
  options: SceneDrawOptions,
): void => {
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
  if (fillOpacity !== undefined) ctx.globalAlpha *= fillOpacity;
  ctx.clip();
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

  ctx.restore();
};

const fillCurrentPath = (
  ctx: CanvasRenderingContext2D,
  fill: PaintValue | undefined,
  stroke: PaintValue | undefined,
  fillOpacity: number | undefined,
  fillRule: CanvasFillRule | undefined,
  options: SceneDrawOptions,
  resources: ResourceMap,
  bbox: BoundsRect,
  tilePatterns: Map<string, CanvasPattern | undefined>,
): void => {
  if (fill !== undefined && typeof fill !== 'string' && fill.kind === 'resourceRef') {
    const resource = resources.get(fill.id);
    if (resource !== undefined && resource.kind === 'paint') {
      if (resource.spec.kind === 'image') {
        fillImage(ctx, resource.spec, bbox, fillOpacity, options);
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

  const fillStyle = resolvePaintStyle(
    ctx,
    fill,
    typeof stroke === 'string' ? stroke : undefined,
    options,
    resources,
    tilePatterns,
  );
  if (fillStyle === undefined) return;
  if (fillOpacity !== undefined) {
    ctx.save();
    ctx.globalAlpha *= fillOpacity;
  }

  ctx.fillStyle = fillStyle;
  ctx.fill(fillRule);
  if (fillOpacity !== undefined) ctx.restore();
};

const strokeCurrentPath = (
  ctx: CanvasRenderingContext2D,
  stroke: PaintValue | undefined,
  strokeOpacity: number | undefined,
  strokeWidth: number | undefined,
  dashPattern: Array<number> | undefined,
  dashOffset: number | undefined,
  options: SceneDrawOptions,
  resources: ResourceMap,
  bbox: BoundsRect,
  gradientPatterns: Map<string, CanvasPattern>,
  tilePatterns: Map<string, CanvasPattern | undefined>,
): void => {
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

  if (!gradientHandled) strokeStyle = resolvePaintStyle(ctx, stroke, undefined, options, resources, tilePatterns);
  if (strokeStyle === undefined) return;
  if (strokeOpacity !== undefined) ctx.save();
  ctx.strokeStyle = strokeStyle;
  applyStrokeStyle(ctx, strokeWidth, strokeOpacity, dashPattern, dashOffset);
  ctx.stroke();
  if (strokeOpacity !== undefined) ctx.restore();
};

const getFontFamily = (fontFamily: string | undefined, options: SceneDrawOptions): string => {
  if (typeof fontFamily === 'string' && fontFamily.trim().length > 0) return fontFamily;
  if (typeof options.defaultFontFamily === 'string' && options.defaultFontFamily.trim().length > 0) {
    return options.defaultFontFamily;
  }

  return 'sans-serif';
};

const buildFont = (
  fontSize: number,
  fontFamily: string | undefined,
  fontWeight: string | number | undefined,
  fontStyle: string | undefined,
  options: SceneDrawOptions,
): string =>
  [fontStyle, fontWeight, `${fontSize}px`, getFontFamily(fontFamily, options)]
    .filter(part => part !== undefined && part !== '')
    .join(' ');

const drawText = (ctx: CanvasRenderingContext2D, p: TextPrimitive, options: SceneDrawOptions): void => {
  ctx.font = buildFont(p.fontSize, p.fontFamily, p.fontWeight, p.fontStyle, options);
  ctx.textAlign = p.align === 'middle' ? 'center' : p.align;
  ctx.textBaseline = p.baseline;

  // 确定 fill 基线：缺省 #000（与 SVG 文本省略 fill 时的默认黑一致），避免继承上一个 prim 残留的脏 fillStyle
  ctx.fillStyle = '#000000';
  if (p.fill !== undefined && p.fill !== 'none') ctx.fillStyle = resolveColor(p.fill, options) ?? p.fill;

  const offset = firstLineDy(p);
  p.lines.forEach((line, index) => {
    const shouldRestore =
      line.opacity !== undefined ||
      line.fontSize !== undefined ||
      line.fontFamily !== undefined ||
      line.fontWeight !== undefined ||
      line.fontStyle !== undefined ||
      line.fill !== undefined;
    if (shouldRestore) ctx.save();
    if (line.opacity !== undefined) ctx.globalAlpha *= line.opacity;
    if (
      line.fontSize !== undefined ||
      line.fontFamily !== undefined ||
      line.fontWeight !== undefined ||
      line.fontStyle !== undefined
    ) {
      ctx.font = buildFont(
        line.fontSize ?? p.fontSize,
        line.fontFamily ?? p.fontFamily,
        line.fontWeight ?? p.fontWeight,
        line.fontStyle ?? p.fontStyle,
        options,
      );
    }

    if (line.fill !== undefined && line.fill !== 'none') ctx.fillStyle = resolveColor(line.fill, options) ?? line.fill;
    if ((line.fill ?? p.fill) !== 'none') {
      ctx.fillText(line.text, p.x, p.y + (index === 0 ? offset : offset + index * p.lineHeight));
    }

    if (shouldRestore) ctx.restore();
  });
};

/**
 * pattern paint server 填充：离屏渲染 motif tile → ctx.createPattern('repeat')
 * @description tile 已由 compile 解析（size / background / rotation / motif 几何）。motif 复用普通图元绘制
 *   画进 size×size 离屏 context；contextStroke / currentColor 走 options.currentColor（缺省黑）。rotation 经
 *   pattern.setTransform 旋转。缺 createOffscreen 工厂返回 undefined（caller 据此降级告警）
 */
const buildPattern = (
  ctx: CanvasRenderingContext2D,
  tile: CompiledPatternTile,
  options: SceneDrawOptions,
  resources: ResourceMap,
  tilePatterns: Map<string, CanvasPattern | undefined>,
): CanvasPattern | undefined => {
  const off = options.createOffscreen?.(tile.size, tile.size) ?? null;
  if (off === null) return undefined;
  if (tile.background !== undefined) {
    off.fillStyle = tile.background;
    off.fillRect(0, 0, tile.size, tile.size);
  }

  const motifColor = options.currentColor ?? '#000';
  const motifOptions: SceneDrawOptions = { ...options, isResourceContent: true, contextStroke: motifColor };

  for (const prim of tile.motif) drawPrim(off, prim, motifOptions, resources, new Map(), tilePatterns);
  const pattern = ctx.createPattern(off.canvas, 'repeat');
  if (pattern === null) return undefined;
  if (tile.rotation) {
    const rad = tile.rotation * DEG_TO_RAD;
    pattern.setTransform({ a: Math.cos(rad), b: Math.sin(rad), c: -Math.sin(rad), d: Math.cos(rad), e: 0, f: 0 });
  }

  return pattern;
};

/**
 * 绘制端点箭头 marker：参考点 (refX, baseSize/2) 贴端点 V、沿切线旋转、按 markerUnits=strokeWidth 缩放
 * @description 复刻 SVG `<marker>` 物化：viewBox `0 0 baseSize baseSize` 经 preserveAspectRatio=none 拉伸到
 *   markerWidth×markerHeight，再乘 strokeWidth（markerUnits）。spec.opacity 叠加到 path opacity 上
 */
const drawArrowMarker = (
  ctx: CanvasRenderingContext2D,
  spec: CompiledArrowEnd,
  vertex: Position,
  angle: number,
  strokeWidth: number,
  pathStroke: PaintValue | undefined,
  options: SceneDrawOptions,
  resources: ResourceMap,
  gradientPatterns: Map<string, CanvasPattern>,
  tilePatterns: Map<string, CanvasPattern | undefined>,
): void => {
  ctx.save();
  if (spec.opacity !== undefined) ctx.globalAlpha *= spec.opacity;

  // marker 在独立坐标系渲染（如 SVG defs marker），描边样式不继承 path 的 lineCap / lineJoin
  ctx.lineCap = 'butt';
  ctx.lineJoin = 'miter';
  ctx.translate(vertex[0], vertex[1]);
  ctx.rotate(angle);
  ctx.scale((spec.markerWidth * strokeWidth) / spec.baseSize, (spec.markerHeight * strokeWidth) / spec.baseSize);
  ctx.translate(-spec.refX, -spec.baseSize / 2);

  const markerOptions: SceneDrawOptions = { ...options, isResourceContent: true, contextStroke: pathStroke };
  for (const prim of spec.marker) drawPrim(ctx, prim, markerOptions, resources, gradientPatterns, tilePatterns);
  ctx.restore();
};

const withPaintEffects = (
  ctx: CanvasRenderingContext2D,
  primitive: Extract<ScenePrimitive, { type: 'rect' | 'ellipse' | 'path' }>,
  options: SceneDrawOptions,
  draw: () => void,
): void =>
  withBlend(ctx, primitive.blendMode, () =>
    withShadow(ctx, primitive.shadow, options.resolveCssColor, () => withOpacity(ctx, primitive.opacity, draw)),
  );

const drawPathArrows = (
  ctx: CanvasRenderingContext2D,
  primitive: Extract<ScenePrimitive, { type: 'path' }>,
  options: SceneDrawOptions,
  resources: ResourceMap,
  gradientPatterns: Map<string, CanvasPattern>,
  tilePatterns: Map<string, CanvasPattern | undefined>,
): void => {
  if (!primitive.arrowStart && !primitive.arrowEnd) return;

  const strokeWidth = primitive.strokeWidth ?? 1;
  if (!(strokeWidth > 0)) return;
  const pathStroke = primitive.stroke;
  if (primitive.arrowStart) {
    const placement = getPathArrowPlacement(primitive.commands, 'start');
    if (placement) {
      drawArrowMarker(
        ctx,
        primitive.arrowStart,
        placement.vertex,
        placement.angle,
        strokeWidth,
        pathStroke,
        options,
        resources,
        gradientPatterns,
        tilePatterns,
      );
    }
  }

  if (primitive.arrowEnd) {
    const placement = getPathArrowPlacement(primitive.commands, 'end');
    if (placement) {
      drawArrowMarker(
        ctx,
        primitive.arrowEnd,
        placement.vertex,
        placement.angle,
        strokeWidth,
        pathStroke,
        options,
        resources,
        gradientPatterns,
        tilePatterns,
      );
    }
  }
};

const drawPrim = (
  ctx: CanvasRenderingContext2D,
  inputPrimitive: ScenePrimitive,
  inputOptions: SceneDrawOptions,
  resources: ResourceMap,
  gradientPatterns: Map<string, CanvasPattern>,
  tilePatterns: Map<string, CanvasPattern | undefined>,
): void => {
  const nextHostId = inputOptions.isResourceContent ? inputOptions.hostId : (inputPrimitive.id ?? inputOptions.hostId);
  const options: SceneDrawOptions =
    nextHostId === inputOptions.hostId ? inputOptions : { ...inputOptions, hostId: nextHostId };

  let primitive = inputPrimitive;
  if (primitive.type !== 'group' && primitive.type !== 'text') {
    const fillIsContext = typeof primitive.fill === 'object' && primitive.fill.kind === 'contextStroke';
    const strokeIsContext = typeof primitive.stroke === 'object' && primitive.stroke.kind === 'contextStroke';
    if (fillIsContext || strokeIsContext) {
      const resolvedContextStroke = options.contextStroke ?? options.currentColor ?? '#000';
      primitive = {
        ...primitive,
        ...(fillIsContext ? { fill: resolvedContextStroke } : {}),
        ...(strokeIsContext ? { stroke: resolvedContextStroke } : {}),
      };
    }
  }

  ctx.save();

  // 在有效时刻应用当前图元的动画轨道（变换、虚线及视觉覆盖）；支持按元素 ID 的独立虚拟时钟，缺省时回退到全局时间与自动播放
  if (primitive.animations !== undefined && primitive.animations.length > 0) {
    const resolution = options.resolvePrimitiveAnimation?.(options.hostId);
    const primTime = resolution?.mode === 'at' ? resolution.time : options.time;
    if (resolution?.mode !== 'skip' && primTime !== undefined) {
      primitive = applyPrimitiveAnimations(ctx, primitive, primTime, {
        warn: message => warnUnsupported(options, 'animation', message),
        includeNonAutoplay: resolution?.mode === 'at' ? resolution.includeNonAutoplay : false,
      });
    }
  }

  switch (primitive.type) {
    case 'rect': {
      ctx.lineCap = primitive.lineCap ?? 'butt';
      ctx.lineJoin = primitive.lineJoin ?? 'miter';
      withPaintEffects(ctx, primitive, options, () => {
        roundedRectPath(ctx, primitive.x, primitive.y, primitive.width, primitive.height, primitive.cornerRadius);
        fillCurrentPath(
          ctx,
          primitive.fill,
          primitive.stroke,
          primitive.fillOpacity,
          undefined,
          options,
          resources,
          primitive,
          tilePatterns,
        );
        strokeCurrentPath(
          ctx,
          primitive.stroke,
          primitive.strokeOpacity,
          primitive.strokeWidth,
          primitive.dashPattern,
          primitive.dashOffset,
          options,
          resources,
          primitive,
          gradientPatterns,
          tilePatterns,
        );
      });
      break;
    }
    case 'ellipse': {
      ctx.lineCap = primitive.lineCap ?? 'butt';
      ctx.lineJoin = primitive.lineJoin ?? 'miter';
      const bbox =
        typeof primitive.fill === 'object' || typeof primitive.stroke === 'object'
          ? getLocalEllipseBounds(primitive)
          : ZERO_BBOX;
      withPaintEffects(ctx, primitive, options, () => {
        const shouldRestore = primitive.rotate !== undefined && primitive.rotate !== 0;
        if (shouldRestore) {
          ctx.save();
          ctx.translate(primitive.cx, primitive.cy);
          ctx.rotate(primitive.rotate! * DEG_TO_RAD);
          ctx.translate(-primitive.cx, -primitive.cy);
        }

        ctx.beginPath();
        ctx.ellipse(primitive.cx, primitive.cy, primitive.rx, primitive.ry, 0, 0, Math.PI * 2);
        fillCurrentPath(
          ctx,
          primitive.fill,
          primitive.stroke,
          primitive.fillOpacity,
          undefined,
          options,
          resources,
          bbox,
          tilePatterns,
        );
        strokeCurrentPath(
          ctx,
          primitive.stroke,
          primitive.strokeOpacity,
          primitive.strokeWidth,
          primitive.dashPattern,
          primitive.dashOffset,
          options,
          resources,
          bbox,
          gradientPatterns,
          tilePatterns,
        );
        if (shouldRestore) ctx.restore();
      });
      break;
    }
    case 'path':
      withPaintEffects(ctx, primitive, options, () => {
        buildPath(ctx, primitive.commands);
        ctx.lineCap = primitive.lineCap ?? 'butt';
        ctx.lineJoin = primitive.lineJoin ?? 'miter';

        // 只有资源画笔可能使用几何盒；空路径仍走退化画笔的诊断分支
        const bbox =
          typeof primitive.fill === 'object' || typeof primitive.stroke === 'object'
            ? (calculatePathBounds(primitive.commands) ?? ZERO_BBOX)
            : ZERO_BBOX;
        fillCurrentPath(
          ctx,
          primitive.fill,
          primitive.stroke,
          primitive.fillOpacity,
          primitive.fillRule,
          options,
          resources,
          bbox,
          tilePatterns,
        );
        strokeCurrentPath(
          ctx,
          primitive.stroke,
          primitive.strokeOpacity,
          primitive.strokeWidth,
          primitive.dashPattern,
          primitive.dashOffset,
          options,
          resources,
          bbox,
          gradientPatterns,
          tilePatterns,
        );
        drawPathArrows(ctx, primitive, options, resources, gradientPatterns, tilePatterns);
      });
      break;
    case 'text':
      withOpacity(ctx, primitive.opacity, () => drawText(ctx, primitive, options));
      break;
    case 'group': {
      if (primitive.transforms !== undefined) {
        for (const transform of primitive.transforms) applyTransform(ctx, transform);
      }
      if (primitive.clipRef !== undefined) {
        const clip = resources.get(primitive.clipRef);
        if (clip !== undefined && clip.kind === 'clip') {
          applyClip(ctx, clip.path);
        } else {
          warnUnsupported(
            options,
            'clip',
            `Canvas renderer: clip resource "${primitive.clipRef}" not found; clip is skipped.`,
          );
        }
      }

      for (const child of primitive.children) drawPrim(ctx, child, options, resources, gradientPatterns, tilePatterns);
      break;
    }
  }

  ctx.restore();
};

/** 绘制已编译 Scene 到 Canvas 2D context */
export const drawScene = (context: CanvasRenderingContext2D, scene: Scene, options: DrawOptions = {}): void => {
  const resources = getSceneResourceMap(scene);
  const gradientPatterns = new Map<string, CanvasPattern>();
  const tilePatterns = new Map<string, CanvasPattern | undefined>();

  // 镜头：给定 time 且 scene 根有 viewBox track 时，先叠一层取景变换（包住全部 prim）
  const rootAnimationTime = options.rootAnimationTime ?? options.time;
  const hasCamera = rootAnimationTime !== undefined && scene.animations.some(t => t.property === 'viewBox');
  if (hasCamera) {
    context.save();
    applySceneCamera(context, scene, rootAnimationTime);
  }

  for (const primitive of scene.primitives)
    drawPrim(context, primitive, options, resources, gradientPatterns, tilePatterns);
  if (hasCamera) context.restore();
  if (options.trace !== undefined) {
    const visited = countScenePrimitiveOccurrences(scene.primitives);
    try {
      options.trace({
        owner: 'kernel/render/canvas',
        phase: RenderTracePhase.Commit,
        unit: RenderTraceUnit.ScenePrimitive,
        outcome: 'full',
        visited,
        reused: 0,
        changed: visited,
      });
    } catch {
      /* 观测失败不影响绘制结果 */
    }
  }
};
