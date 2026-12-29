import type { CanonicalAnimationTrack, PaintValue, PathCommand, PathPrimitive, ScenePrimitive } from '@retikz/core';
import { AnimationProperty } from '@retikz/core';
import { parseStaticCssColor } from '@retikz/foundation';

import { hasCssVar, SvgOutputMode } from '../_shared';
import type { SvgAttrs, SvgNode, SvgStyle } from '../_shared';
import { buildPathArrowNodes } from './arrow';
import { buildPathD } from './path';
import type { ShapePrimitive, SvgEmitContext, SvgEmitRuntime, SvgPrimitiveBuildOptions } from './shared';
import { collectActiveAnimationState, ROOT_SVG_EMIT_CONTEXT, STROKE_ANIMATION_PROPERTIES } from './shared';
import { buildTextNode } from './text';
import { buildTransform } from './transform';

/** 带箭头路径中需留在内层 `<path>` 上执行的动画属性集合（描边集合扩展 `Fill` / `FillOpacity`） */
const PATH_ELEMENT_ANIMATION_PROPERTIES: ReadonlySet<AnimationProperty> = new Set([
  ...STROKE_ANIMATION_PROPERTIES,
  AnimationProperty.Fill,
  AnimationProperty.FillOpacity,
]);

const DEFAULT_SVG_RUNTIME: SvgEmitRuntime = Object.freeze({
  env: Object.freeze({ mode: SvgOutputMode.Hydratable, animate: true }),
});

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

const resolvePathD = (commands: ReadonlyArray<PathCommand>, runtime: SvgEmitRuntime): string => {
  const cache = runtime.store?.pathDCache;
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
  runtime: SvgEmitRuntime,
  context: SvgEmitContext,
): { style: SvgStyle | undefined; opacity: number | undefined; filter: string | undefined } => {
  const { env, store } = runtime;
  const isStatic = env.mode === SvgOutputMode.Static;
  const activeAnimationState = collectActiveAnimationState(primitive.animations, env);
  const { liveProperties } = activeAnimationState;
  const paintRefUrl = store?.paintRefUrl;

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
          ? paintRefUrl(rawFill.id, context.hostId)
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
          ? paintRefUrl(rawStroke.id, context.hostId)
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
      primitive.shadow && store?.shadowIdFor ? `url(#${store.shadowIdFor(primitive.shadow, primitive)})` : undefined,
  };
};

/** 构建 `<path>` 节点；带端头箭头时以 `<g>` 包装并把路径专属轨道与外层组轨道分离 */
const buildPathNode = (
  primitive: PathPrimitive,
  runtime: SvgEmitRuntime,
  context: SvgEmitContext,
): { node: SvgNode; animations: Array<CanonicalAnimationTrack> | undefined } => {
  const { env, state } = runtime;
  const isStatic = env.mode === SvgOutputMode.Static;
  const elementId = isStatic || context.isResourceContent ? undefined : primitive.id;

  if (primitive.arrowStart === undefined && primitive.arrowEnd === undefined) {
    const attrs: SvgAttrs = {};
    if (elementId !== undefined) attrs['data-retikz-id'] = elementId;
    attrs.d = resolvePathD(primitive.commands, runtime);
    const { style, opacity, filter } = applyShapeAppearance(attrs, primitive, runtime, context);
    if (opacity !== undefined) attrs.opacity = opacity;
    if (filter !== undefined) attrs.filter = filter;
    return {
      node: style !== undefined ? { tag: 'path', attrs, style } : { tag: 'path', attrs },
      animations: primitive.animations,
    };
  }

  const innerAttrs: SvgAttrs = { d: resolvePathD(primitive.commands, runtime) };
  const { style, opacity, filter } = applyShapeAppearance(innerAttrs, primitive, runtime, context);
  const arrows = buildPathArrowNodes(primitive, {
    contextStroke: context.contextStroke,
    animate: env.animate,
    isStatic,
    snapshotAt: env.snapshotAt,
    buildMarkerNode: (child, stroke) =>
      buildPrimitiveNode(child, runtime, { hostId: context.hostId, isResourceContent: true, contextStroke: stroke }),
  });
  const pathTracks = primitive.animations?.filter(track => PATH_ELEMENT_ANIMATION_PROPERTIES.has(track.property));
  const groupTracks = primitive.animations?.filter(track => !PATH_ELEMENT_ANIMATION_PROPERTIES.has(track.property));
  const decorate = state?.decorate;
  const isLiveHydratable = !isStatic && env.snapshotAt === undefined && env.animate && decorate !== undefined;
  let innerStyle = style;
  let groupStyle: SvgStyle | undefined;
  if (style?.['mix-blend-mode'] !== undefined) {
    const { 'mix-blend-mode': blendMode, ...restStyle } = style;
    groupStyle = { 'mix-blend-mode': blendMode };
    innerStyle = Object.keys(restStyle).length > 0 ? restStyle : undefined;
  }
  // 外层 <g> 接管了 data-retikz-id，水合实时动画模式下内层动画路径必须保留 data-retikz-animation-owner 以供按 id 控制与 WAAPI 定位
  if (isLiveHydratable && pathTracks?.length && context.hostId !== undefined) {
    innerAttrs['data-retikz-animation-owner'] = context.hostId;
  }
  const innerPath: SvgNode =
    innerStyle !== undefined
      ? { tag: 'path', attrs: innerAttrs, style: innerStyle }
      : { tag: 'path', attrs: innerAttrs };
  const pathNode =
    decorate && pathTracks?.length
      ? decorate(innerPath, {
          ...primitive,
          id: context.hostId,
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

/** 为场景和组构造 SVG 子节点列表 */
export const buildPrimitiveNodes = (
  primitives: ReadonlyArray<ScenePrimitive>,
  runtime: SvgEmitRuntime = DEFAULT_SVG_RUNTIME,
  context: SvgEmitContext = ROOT_SVG_EMIT_CONTEXT,
): Array<SvgNode> => {
  const count = primitives.length;
  const children: Array<SvgNode> = new Array<SvgNode>(count);
  for (let index = 0; index < count; index++) {
    children[index] = buildPrimitiveNode(primitives[index], runtime, context);
  }
  return children;
};

/** 在稳态文档运行时与不可变局部上下文下将单个场景图元构建为 SVG 描述节点 */
export function buildPrimitiveNode(
  primitive: ScenePrimitive,
  runtime: SvgEmitRuntime = DEFAULT_SVG_RUNTIME,
  context: SvgEmitContext = ROOT_SVG_EMIT_CONTEXT,
): SvgNode {
  const { env, state, store } = runtime;
  if (!context.isResourceContent && state?.onVisitPrimitive !== undefined) state.onVisitPrimitive();
  const isStatic = env.mode === SvgOutputMode.Static;
  // ⚡静态模式不需要按宿主隔离动画或动态图案，免去为具名图元分配新 context
  const activeContext: SvgEmitContext =
    isStatic || context.isResourceContent || primitive.id === undefined || primitive.id === context.hostId
      ? context
      : { hostId: primitive.id, isResourceContent: false, contextStroke: context.contextStroke };
  const elementId = isStatic || activeContext.isResourceContent ? undefined : primitive.id;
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
      const { style, opacity, filter } = applyShapeAppearance(attrs, primitive, runtime, activeContext);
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
      const { style, opacity, filter } = applyShapeAppearance(attrs, primitive, runtime, activeContext);
      if (opacity !== undefined) attrs.opacity = opacity;
      if (filter !== undefined) attrs.filter = filter;
      node = style !== undefined ? { tag: 'ellipse', attrs, style } : { tag: 'ellipse', attrs };
      break;
    }
    case 'text': {
      const builtText = buildTextNode(primitive, env, activeContext);
      node = builtText.node;
      textFontInfo = builtText;
      break;
    }
    case 'path': {
      const built = buildPathNode(primitive, runtime, activeContext);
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
          store?.clipRefUrl !== undefined ? store.clipRefUrl(primitive.clipRef) : `url(#${primitive.clipRef})`;
      }
      node = {
        tag: 'g',
        attrs,
        children: buildPrimitiveNodes(primitive.children, runtime, activeContext),
      };
      break;
    }
  }

  const decorate = state?.decorate;
  const hasAnimations = animations !== undefined && animations.length > 0;
  const isLiveHydratable = !isStatic && env.snapshotAt === undefined && env.animate && decorate !== undefined;
  if (
    isLiveHydratable &&
    hasAnimations &&
    activeContext.hostId !== undefined &&
    (activeContext.isResourceContent || primitive.id === undefined)
  ) {
    node.attrs['data-retikz-animation-owner'] = activeContext.hostId;
  }
  const decorated =
    decorate && hasAnimations
      ? decorate(node, {
          ...primitive,
          ...(activeContext.isResourceContent || primitive.id === undefined ? { id: activeContext.hostId } : {}),
          animations,
        })
      : node;
  if (primitive.pointerEvents === 'none') decorated.attrs['pointer-events'] = 'none';
  if (textFontInfo !== undefined && state?.onTextFont !== undefined) {
    state.onTextFont(
      unwrapDecoratedTextNode(decorated),
      textFontInfo.hoistableFontFamily,
      textFontInfo.blocksAutoHoist,
    );
  }

  return decorated;
}

/** 独立构建单个 SVG 图元描述节点（供单图元测试与简单增量补丁直接调用） */
export const buildPrimitive = (primitive: ScenePrimitive, options?: SvgPrimitiveBuildOptions): SvgNode => {
  if (options === undefined) return buildPrimitiveNode(primitive);
  return buildPrimitiveNode(primitive, {
    env: {
      mode: options.mode ?? SvgOutputMode.Hydratable,
      animate: options.animate ?? true,
      snapshotAt: options.snapshotAt,
    },
    state: options,
    store: options,
  });
};
