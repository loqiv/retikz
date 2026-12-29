import type { CanonicalAnimationTrack, PaintValue, PathCommand, PathPrimitive, ScenePrimitive } from '@retikz/core';
import { AnimationProperty } from '@retikz/core';
import { parseStaticCssColor } from '@retikz/foundation';

import { hasCssVar, SvgOutputMode } from '../_shared';
import type { SvgAttrs, SvgNode, SvgStyle } from '../_shared';
import { buildPathD } from './path';
import type { ShapePrimitive, SvgPrimitiveBuildContext } from './shared';
import { collectActiveAnimationState, STROKE_ANIMATION_PROPERTIES } from './shared';
import { buildTextNode } from './text';
import { buildTransform } from './transform';

export type { SvgPrimitiveBuildContext } from './shared';

/** 带箭头路径中需留在内层 `<path>` 上执行的动画属性集合（描边集合扩展 `Fill` / `FillOpacity`） */
const PATH_ELEMENT_ANIMATION_PROPERTIES: ReadonlySet<AnimationProperty> = new Set([
  ...STROKE_ANIMATION_PROPERTIES,
  AnimationProperty.Fill,
  AnimationProperty.FillOpacity,
]);

/** 从可能被动画变换 `<g>` 包装的装饰结果中定位最终的 `<text>` 节点 */
const unwrapDecoratedTextNode = (node: SvgNode): SvgNode => {
  let current = node;
  while (current.tag === 'g' && current.children?.length === 1) {
    const only = current.children[0];
    if (typeof only === 'string') break;
    current = only;
  }
  return current;
};

const bindContextPaint = (
  paint: PaintValue | undefined,
  contextStroke: PaintValue | undefined,
): PaintValue | undefined =>
  typeof paint === 'object' && paint.kind === 'contextStroke' && contextStroke !== undefined ? contextStroke : paint;

/** ⚡3/6 位 `#hex` 纯色恒不透明，跳过 `parseStaticCssColor` 解析 */
const isTransparentStaticColor = (color: string): boolean => {
  if (color.charCodeAt(0) === 35 && (color.length === 7 || color.length === 4)) return false;
  return parseStaticCssColor(color)?.a === 0;
};

const resolvePathD = (commands: ReadonlyArray<PathCommand>, context: SvgPrimitiveBuildContext): string => {
  const cache = context.pathDCache;
  if (cache === undefined) return buildPathD(commands);
  const cached = cache.get(commands);
  if (cached !== undefined) return cached;
  const d = buildPathD(commands);
  cache.set(commands, d);
  return d;
};

/** ⚡向目标 `attrs` 条件直写形状外观属性（填充、描边、混合模式），消除中间 attrs 模板与 `compactSvgAttrs` 拷贝 */
const applyShapeAppearance = (
  attrs: SvgAttrs,
  primitive: ShapePrimitive,
  context: SvgPrimitiveBuildContext,
): { style: SvgStyle | undefined; opacity: number | undefined; filter: string | undefined } => {
  const isStatic = context.mode === SvgOutputMode.Static;
  const activeAnimationState = collectActiveAnimationState(primitive.animations, context);
  const { liveProperties } = activeAnimationState;
  const paintRefUrl = context.paintRefUrl;

  const rawFill = bindContextPaint(primitive.fill, context.contextStroke);
  let fillAttr: string | undefined;
  let fillStylePaint: string | undefined;
  if (typeof rawFill === 'string') {
    if (hasCssVar(rawFill)) fillStylePaint = rawFill;
    else fillAttr = rawFill;
  } else if (rawFill !== undefined) {
    fillAttr =
      rawFill.kind === 'resourceRef'
        ? paintRefUrl !== undefined
          ? paintRefUrl(rawFill.id)
          : `url(#${rawFill.id})`
        : 'context-stroke';
  }

  const rawStroke = bindContextPaint(primitive.stroke, context.contextStroke);
  const isInvisibleStaticStroke =
    isStatic &&
    !activeAnimationState.hasStroke &&
    rawStroke !== undefined &&
    rawStroke !== 'none' &&
    (primitive.strokeOpacity === 0 ||
      (primitive.strokeWidth !== undefined && primitive.strokeWidth <= 0) ||
      (typeof rawStroke === 'string' && isTransparentStaticColor(rawStroke)));
  // hydratable 仅对显式 stroke="none" 裁剪附属 stroke-*（未设 stroke 时保留显式附属属性以守恒宿主描边继承）；static 对未设/none/无视觉描边整组裁剪
  const shouldStripStrokeAttrs =
    !activeAnimationState.hasStroke &&
    (rawStroke === 'none' || (isStatic && (rawStroke === undefined || isInvisibleStaticStroke)));

  let strokeAttr: string | undefined;
  let strokeStylePaint: string | undefined;
  if (shouldStripStrokeAttrs) {
    if (!isStatic && rawStroke === 'none') strokeAttr = 'none';
  } else if (typeof rawStroke === 'string') {
    if (hasCssVar(rawStroke)) strokeStylePaint = rawStroke;
    else strokeAttr = rawStroke;
  } else if (rawStroke !== undefined) {
    strokeAttr =
      rawStroke.kind === 'resourceRef'
        ? paintRefUrl !== undefined
          ? paintRefUrl(rawStroke.id)
          : `url(#${rawStroke.id})`
        : 'context-stroke';
  }

  let style: SvgStyle | undefined;
  if (fillStylePaint !== undefined) {
    style = { fill: fillStylePaint };
  }
  if (strokeStylePaint !== undefined) {
    if (style === undefined) style = { stroke: strokeStylePaint };
    else style.stroke = strokeStylePaint;
  }
  if (primitive.blendMode !== undefined && primitive.blendMode !== 'normal') {
    if (style === undefined) style = { 'mix-blend-mode': primitive.blendMode };
    else style['mix-blend-mode'] = primitive.blendMode;
  }

  if (fillStylePaint === undefined) attrs.fill = fillAttr ?? 'none';
  if (
    primitive.fillOpacity !== undefined &&
    !(isStatic && primitive.fillOpacity === 1 && !liveProperties.has(AnimationProperty.FillOpacity))
  ) {
    attrs['fill-opacity'] = primitive.fillOpacity;
  }
  if (
    primitive.type === 'path' &&
    primitive.fillRule !== undefined &&
    !(isStatic && primitive.fillRule === 'nonzero')
  ) {
    attrs['fill-rule'] = primitive.fillRule;
  }
  if (strokeAttr !== undefined) attrs.stroke = strokeAttr;
  if (!shouldStripStrokeAttrs) {
    if (
      primitive.strokeOpacity !== undefined &&
      !(isStatic && primitive.strokeOpacity === 1 && !liveProperties.has(AnimationProperty.StrokeOpacity))
    ) {
      attrs['stroke-opacity'] = primitive.strokeOpacity;
    }
    if (
      primitive.strokeWidth !== undefined &&
      !(isStatic && primitive.strokeWidth === 1 && !liveProperties.has(AnimationProperty.StrokeWidth))
    ) {
      attrs['stroke-width'] = primitive.strokeWidth;
    }
    if (primitive.dashPattern !== undefined) attrs['stroke-dasharray'] = primitive.dashPattern.join(' ');
    if (primitive.dashOffset !== undefined) attrs['stroke-dashoffset'] = primitive.dashOffset;
    if (primitive.lineCap !== undefined && !(isStatic && primitive.lineCap === 'butt')) {
      attrs['stroke-linecap'] = primitive.lineCap;
    }
    if (primitive.lineJoin !== undefined && !(isStatic && primitive.lineJoin === 'miter')) {
      attrs['stroke-linejoin'] = primitive.lineJoin;
    }
  }

  return {
    style,
    opacity: primitive.opacity === 1 && !liveProperties.has(AnimationProperty.Opacity) ? undefined : primitive.opacity,
    filter:
      primitive.shadow && context.shadowIdFor ? `url(#${context.shadowIdFor(primitive.shadow, primitive)})` : undefined,
  };
};

/** 构建 `<path>` 节点；带端头箭头时以 `<g>` 包装并把路径专属轨道与外层组轨道分离 */
const buildPathNode = (
  primitive: PathPrimitive,
  context: SvgPrimitiveBuildContext,
  elementId: string | undefined,
): { node: SvgNode; animations: Array<CanonicalAnimationTrack> | undefined } => {
  const isStatic = context.mode === SvgOutputMode.Static;
  const arrowContentFor = primitive.arrowStart || primitive.arrowEnd ? context.arrowContentFor : undefined;

  if (!arrowContentFor) {
    const attrs: SvgAttrs = {};
    if (elementId !== undefined) attrs['data-retikz-id'] = elementId;
    attrs.d = resolvePathD(primitive.commands, context);
    const { style, opacity, filter } = applyShapeAppearance(attrs, primitive, context);
    if (opacity !== undefined) attrs.opacity = opacity;
    if (filter !== undefined) attrs.filter = filter;
    return {
      node: style !== undefined ? { tag: 'path', attrs, style } : { tag: 'path', attrs },
      animations: primitive.animations,
    };
  }

  const innerAttrs: SvgAttrs = { d: resolvePathD(primitive.commands, context) };
  const { style, opacity, filter } = applyShapeAppearance(innerAttrs, primitive, context);
  const arrows = arrowContentFor(primitive);
  const pathTracks = primitive.animations?.filter(track => PATH_ELEMENT_ANIMATION_PROPERTIES.has(track.property));
  const groupTracks = primitive.animations?.filter(track => !PATH_ELEMENT_ANIMATION_PROPERTIES.has(track.property));
  const pathOwnerId = context.isResourceContent ? context.hostId : (primitive.id ?? context.hostId);
  const isLiveHydratable =
    !isStatic && context.snapshotAt === undefined && context.animate !== false && context.decorate !== undefined;
  let innerStyle = style;
  let groupStyle: SvgStyle | undefined;
  if (style?.['mix-blend-mode'] !== undefined) {
    const { 'mix-blend-mode': blendMode, ...restStyle } = style;
    groupStyle = { 'mix-blend-mode': blendMode };
    innerStyle = Object.keys(restStyle).length > 0 ? restStyle : undefined;
  }
  // 外层 <g> 接管了 data-retikz-id，水合实时动画模式下内层动画路径必须保留 data-retikz-animation-owner 以供按 id 控制与 WAAPI 定位
  if (isLiveHydratable && pathTracks?.length && pathOwnerId !== undefined) {
    innerAttrs['data-retikz-animation-owner'] = pathOwnerId;
  }
  const innerPath: SvgNode =
    innerStyle !== undefined
      ? { tag: 'path', attrs: innerAttrs, style: innerStyle }
      : { tag: 'path', attrs: innerAttrs };
  const pathNode =
    context.decorate && pathTracks?.length
      ? context.decorate(innerPath, {
          ...primitive,
          id: pathOwnerId,
          animations: pathTracks,
        })
      : innerPath;

  const groupAttrs: SvgAttrs = {};
  if (elementId !== undefined) groupAttrs['data-retikz-id'] = elementId;
  if (opacity !== undefined) groupAttrs.opacity = opacity;
  if (filter !== undefined) groupAttrs.filter = filter;

  return {
    node:
      groupStyle !== undefined
        ? { tag: 'g', attrs: groupAttrs, style: groupStyle, children: [pathNode, ...arrows] }
        : { tag: 'g', attrs: groupAttrs, children: [pathNode, ...arrows] },
    animations: groupTracks,
  };
};

/** 将单个场景图元构建为 SVG 描述节点，并在配置了装饰器时附加动画与箭头包装 */
export const buildPrimitive = (primitive: ScenePrimitive, context: SvgPrimitiveBuildContext = {}): SvgNode => {
  if (context.forPrimitive !== undefined) {
    context = context.forPrimitive(primitive);
  }
  const canMutateContext = context.onVisitPrimitive !== undefined;
  if (!context.isResourceContent && canMutateContext) context.onVisitPrimitive!();
  const prevHostId = context.hostId;
  const effectiveHostId = context.isResourceContent ? prevHostId : (primitive.id ?? prevHostId);
  const changedHostId = canMutateContext && effectiveHostId !== prevHostId;
  if (changedHostId) context.hostId = effectiveHostId;

  try {
    const isStatic = context.mode === SvgOutputMode.Static;
    const elementId = isStatic || context.isResourceContent ? undefined : primitive.id;
    let node: SvgNode;
    let animations = primitive.animations;
    let textFontInfo: Readonly<{ hoistableFontFamily: string | undefined; blocksAutoHoist: boolean }> | undefined;

    switch (primitive.type) {
      case 'rect': {
        const attrs: SvgAttrs = {};
        if (elementId !== undefined) attrs['data-retikz-id'] = elementId;
        attrs.x = primitive.x;
        attrs.y = primitive.y;
        attrs.width = primitive.width;
        attrs.height = primitive.height;
        const { style, opacity, filter } = applyShapeAppearance(attrs, primitive, context);
        if (primitive.cornerRadius) attrs.rx = primitive.cornerRadius;
        if (opacity !== undefined) attrs.opacity = opacity;
        if (filter !== undefined) attrs.filter = filter;
        node = style !== undefined ? { tag: 'rect', attrs, style } : { tag: 'rect', attrs };
        break;
      }
      case 'ellipse': {
        const attrs: SvgAttrs = {};
        if (elementId !== undefined) attrs['data-retikz-id'] = elementId;
        attrs.cx = primitive.cx;
        attrs.cy = primitive.cy;
        attrs.rx = primitive.rx;
        attrs.ry = primitive.ry;
        if (primitive.rotate) {
          const transform = buildTransform([
            { kind: 'rotate', degrees: primitive.rotate, cx: primitive.cx, cy: primitive.cy },
          ]);
          if (transform !== undefined) attrs.transform = transform;
        }
        const { style, opacity, filter } = applyShapeAppearance(attrs, primitive, context);
        if (opacity !== undefined) attrs.opacity = opacity;
        if (filter !== undefined) attrs.filter = filter;
        node = style !== undefined ? { tag: 'ellipse', attrs, style } : { tag: 'ellipse', attrs };
        break;
      }
      case 'text': {
        const builtText = buildTextNode(primitive, context, elementId);
        node = builtText.node;
        textFontInfo = builtText;
        break;
      }
      case 'path': {
        const built = buildPathNode(primitive, context, elementId);
        node = built.node;
        animations = built.animations;
        break;
      }
      case 'group': {
        const attrs: SvgAttrs = {};
        if (elementId !== undefined) attrs['data-retikz-id'] = elementId;
        const transform = buildTransform(primitive.transforms);
        if (transform !== undefined) attrs.transform = transform;
        if (primitive.clipRef !== undefined) {
          attrs['clip-path'] =
            context.clipRefUrl !== undefined ? context.clipRefUrl(primitive.clipRef) : `url(#${primitive.clipRef})`;
        }
        node = {
          tag: 'g',
          attrs,
          children: buildPrimitiveNodes(primitive.children, context),
        };
        break;
      }
    }

    const hasAnimations = animations !== undefined && animations.length > 0;
    const isLiveHydratable =
      !isStatic && context.snapshotAt === undefined && context.animate !== false && context.decorate !== undefined;
    if (
      isLiveHydratable &&
      hasAnimations &&
      effectiveHostId !== undefined &&
      (context.isResourceContent || primitive.id === undefined)
    ) {
      node.attrs['data-retikz-animation-owner'] = effectiveHostId;
    }
    const decorated =
      context.decorate && hasAnimations
        ? context.decorate(node, {
            ...primitive,
            ...(context.isResourceContent || primitive.id === undefined ? { id: effectiveHostId } : {}),
            animations,
          })
        : node;
    if (primitive.pointerEvents === 'none') decorated.attrs['pointer-events'] = 'none';
    if (textFontInfo !== undefined && context.onTextFont !== undefined) {
      context.onTextFont(
        unwrapDecoratedTextNode(decorated),
        textFontInfo.hoistableFontFamily,
        textFontInfo.blocksAutoHoist,
      );
    }

    return decorated;
  } finally {
    if (changedHostId) context.hostId = prevHostId;
  }
};

/** 为场景和组构造 SVG 子节点列表 */
export const buildPrimitiveNodes = (
  primitives: ReadonlyArray<ScenePrimitive>,
  context: SvgPrimitiveBuildContext,
): Array<SvgNode> => {
  const count = primitives.length;
  const children: Array<SvgNode> = new Array<SvgNode>(count);
  for (let index = 0; index < count; index++) {
    children[index] = buildPrimitive(primitives[index], context);
  }
  return children;
};
