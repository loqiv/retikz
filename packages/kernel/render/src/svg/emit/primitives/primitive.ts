import type { CanonicalAnimationTrack, PaintValue, PathPrimitive, ScenePrimitive } from '@retikz/core';
import { AnimationProperty } from '@retikz/core';
import { parseStaticCssColor } from '@retikz/foundation';

import { compactSvgAttrs, hasCssVar, SvgOutputMode, withStyle } from '../_shared';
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

/** 收集 `rect` / `ellipse` / `path` 共用的填充、描边、混合模式与外层不透明度/投影滤镜 */
const buildShapeAppearance = (
  primitive: ShapePrimitive,
  context: SvgPrimitiveBuildContext,
): { attrs: SvgAttrs; style: SvgStyle | undefined; opacity: number | undefined; filter: string | undefined } => {
  const isStatic = context.mode === SvgOutputMode.Static;
  const activeAnimationState = collectActiveAnimationState(primitive.animations, context);
  const { liveProperties } = activeAnimationState;
  const paintRefUrl = context.paintRefUrl ?? ((id: string) => `url(#${id})`);
  const bindPaint = (paint: PaintValue | undefined): PaintValue | undefined =>
    typeof paint === 'object' && paint.kind === 'contextStroke' && context.contextStroke !== undefined
      ? context.contextStroke
      : paint;
  const paintToSvg = (paint: PaintValue | undefined): { attr: string | undefined; stylePaint: string | undefined } => {
    if (paint === undefined) return { attr: undefined, stylePaint: undefined };
    if (typeof paint === 'string') {
      return hasCssVar(paint) ? { attr: undefined, stylePaint: paint } : { attr: paint, stylePaint: undefined };
    }
    if (paint.kind === 'resourceRef') return { attr: paintRefUrl(paint.id), stylePaint: undefined };
    return { attr: 'context-stroke', stylePaint: undefined };
  };

  const fill = paintToSvg(bindPaint(primitive.fill));
  const rawStroke = bindPaint(primitive.stroke);
  const isInvisibleStaticStroke =
    isStatic &&
    !activeAnimationState.hasStroke &&
    rawStroke !== undefined &&
    rawStroke !== 'none' &&
    (primitive.strokeOpacity === 0 ||
      (primitive.strokeWidth !== undefined && primitive.strokeWidth <= 0) ||
      (typeof rawStroke === 'string' && parseStaticCssColor(rawStroke)?.a === 0));
  // hydratable 仅对显式 stroke="none" 裁剪附属 stroke-*（未设 stroke 时保留显式附属属性以守恒宿主描边继承）；static 对未设/none/无视觉描边整组裁剪
  const shouldStripStrokeAttrs =
    !activeAnimationState.hasStroke &&
    (rawStroke === 'none' || (isStatic && (rawStroke === undefined || isInvisibleStaticStroke)));
  const stroke = shouldStripStrokeAttrs
    ? { attr: !isStatic && rawStroke === 'none' ? 'none' : undefined, stylePaint: undefined }
    : paintToSvg(rawStroke);

  const style: SvgStyle = {};
  if (fill.stylePaint !== undefined) style.fill = fill.stylePaint;
  if (stroke.stylePaint !== undefined) style.stroke = stroke.stylePaint;
  if (primitive.blendMode !== undefined && primitive.blendMode !== 'normal') {
    style['mix-blend-mode'] = primitive.blendMode;
  }

  return {
    attrs: {
      fill: fill.stylePaint === undefined ? (fill.attr ?? 'none') : undefined,
      'fill-opacity':
        isStatic && primitive.fillOpacity === 1 && !liveProperties.has(AnimationProperty.FillOpacity)
          ? undefined
          : primitive.fillOpacity,
      'fill-rule':
        primitive.type === 'path'
          ? isStatic && primitive.fillRule === 'nonzero'
            ? undefined
            : primitive.fillRule
          : undefined,
      stroke: stroke.attr,
      'stroke-opacity': shouldStripStrokeAttrs
        ? undefined
        : isStatic && primitive.strokeOpacity === 1 && !liveProperties.has(AnimationProperty.StrokeOpacity)
          ? undefined
          : primitive.strokeOpacity,
      'stroke-width': shouldStripStrokeAttrs
        ? undefined
        : isStatic && primitive.strokeWidth === 1 && !liveProperties.has(AnimationProperty.StrokeWidth)
          ? undefined
          : primitive.strokeWidth,
      'stroke-dasharray': shouldStripStrokeAttrs ? undefined : primitive.dashPattern?.join(' '),
      'stroke-dashoffset': shouldStripStrokeAttrs ? undefined : primitive.dashOffset,
      'stroke-linecap': shouldStripStrokeAttrs
        ? undefined
        : isStatic && primitive.lineCap === 'butt'
          ? undefined
          : primitive.lineCap,
      'stroke-linejoin': shouldStripStrokeAttrs
        ? undefined
        : isStatic && primitive.lineJoin === 'miter'
          ? undefined
          : primitive.lineJoin,
    },
    style: Object.keys(style).length > 0 ? style : undefined,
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
  const { attrs, style, opacity, filter } = buildShapeAppearance(primitive, context);
  const arrowContentFor = primitive.arrowStart || primitive.arrowEnd ? context.arrowContentFor : undefined;

  if (!arrowContentFor) {
    return {
      node: withStyle(
        {
          tag: 'path',
          attrs: compactSvgAttrs({
            'data-retikz-id': elementId,
            d: buildPathD(primitive.commands),
            ...attrs,
            opacity,
            filter,
          }),
        },
        style,
      ),
      animations: primitive.animations,
    };
  }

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
  const innerPath = withStyle(
    {
      tag: 'path',
      attrs: compactSvgAttrs({
        d: buildPathD(primitive.commands),
        ...attrs,
        'data-retikz-animation-owner': isLiveHydratable && pathTracks?.length ? pathOwnerId : undefined,
      }),
    },
    innerStyle,
  );
  const pathNode =
    context.decorate && pathTracks?.length
      ? context.decorate(innerPath, {
          ...primitive,
          id: pathOwnerId,
          animations: pathTracks,
        })
      : innerPath;

  return {
    node: withStyle(
      {
        tag: 'g',
        attrs: compactSvgAttrs({
          'data-retikz-id': elementId,
          opacity,
          filter,
        }),
        children: [pathNode, ...arrows],
      },
      groupStyle,
    ),
    animations: groupTracks,
  };
};

/** 将单个场景图元构建为 SVG 描述节点，并在配置了装饰器时附加动画与箭头包装 */
export const buildPrimitive = (primitive: ScenePrimitive, context: SvgPrimitiveBuildContext = {}): SvgNode => {
  context = context.forPrimitive?.(primitive) ?? context;
  const isStatic = context.mode === SvgOutputMode.Static;
  const elementId = isStatic || context.isResourceContent ? undefined : primitive.id;
  let node: SvgNode;
  let animations = primitive.animations;
  let textFontInfo: Readonly<{ hoistableFontFamily: string | undefined; blocksAutoHoist: boolean }> | undefined;

  switch (primitive.type) {
    case 'rect': {
      const { attrs, style, opacity, filter } = buildShapeAppearance(primitive, context);
      node = withStyle(
        {
          tag: 'rect',
          attrs: compactSvgAttrs({
            'data-retikz-id': elementId,
            x: primitive.x,
            y: primitive.y,
            width: primitive.width,
            height: primitive.height,
            ...attrs,
            rx: primitive.cornerRadius ? primitive.cornerRadius : undefined,
            opacity,
            filter,
          }),
        },
        style,
      );
      break;
    }
    case 'ellipse': {
      const { attrs, style, opacity, filter } = buildShapeAppearance(primitive, context);
      node = withStyle(
        {
          tag: 'ellipse',
          attrs: compactSvgAttrs({
            'data-retikz-id': elementId,
            cx: primitive.cx,
            cy: primitive.cy,
            rx: primitive.rx,
            ry: primitive.ry,
            transform: primitive.rotate
              ? buildTransform([{ kind: 'rotate', degrees: primitive.rotate, cx: primitive.cx, cy: primitive.cy }])
              : undefined,
            ...attrs,
            opacity,
            filter,
          }),
        },
        style,
      );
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
      const clipRefUrl = context.clipRefUrl ?? ((id: string) => `url(#${id})`);
      node = {
        tag: 'g',
        attrs: compactSvgAttrs({
          'data-retikz-id': elementId,
          transform: buildTransform(primitive.transforms),
          'clip-path': primitive.clipRef !== undefined ? clipRefUrl(primitive.clipRef) : undefined,
        }),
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
    context.hostId !== undefined &&
    (context.isResourceContent || primitive.id === undefined)
  ) {
    node.attrs['data-retikz-animation-owner'] = context.hostId;
  }
  const decorated =
    context.decorate && hasAnimations
      ? context.decorate(node, {
          ...primitive,
          ...(context.isResourceContent || primitive.id === undefined ? { id: context.hostId } : {}),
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
};

/** 为场景和组构造 SVG 子节点列表 */
export const buildPrimitiveNodes = (
  primitives: ReadonlyArray<ScenePrimitive>,
  context: SvgPrimitiveBuildContext,
): Array<SvgNode> => {
  const children: Array<SvgNode> = [];
  for (const primitive of primitives) children.push(buildPrimitive(primitive, context));
  return children;
};
