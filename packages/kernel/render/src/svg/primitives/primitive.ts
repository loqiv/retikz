import type {
  CanonicalDropShadow,
  IRAnimationTrack,
  PaintValue,
  PathPrimitive,
  ScenePrimitive,
  TextPrimitive,
} from '@retikz/core';
import { AnimationProperty } from '@retikz/core';

import { firstLineDy } from '../../_shared';
import { compactSvgAttrs } from '../_shared';
import type { SvgAttrs, SvgNode, SvgStyle } from '../_shared';
import { buildPathD } from './path';
import { buildTransform } from './transform';

type ShapePrimitive = Extract<ScenePrimitive, { type: 'rect' | 'ellipse' | 'path' }>;

/** 图元构建上下文，由文档容器注入共享资源引用与动画装饰回调；未提供引用解析器时回退到无前缀 `url(#id)` */
export type SvgPrimitiveBuildContext = {
  /** 文档容器定位箭头后，复用普通图元绘制内容 */
  arrowContentFor?: (primitive: PathPrimitive) => Array<SvgNode>;
  /** 资源局部绘制上下文中最近路径的描边 */
  contextStroke?: PaintValue;
  /** 解析主树图元所属的宿主上下文 */
  forPrimitive?: (primitive: ScenePrimitive) => SvgPrimitiveBuildContext;
  /** 资源内容不将局部身份写入宿主 DOM 索引 */
  isResourceContent?: boolean;
  /** 资源使用处继承的播放宿主 */
  hostId?: string;
  /** 将填充资源 ID 解析为带实例前缀的 `url(#...)` 引用；省略时回退到无前缀引用 */
  paintRefUrl?: (id: string) => string;
  /** 将裁剪资源 ID 解析为带实例前缀的 `url(#...)` 引用；省略时回退到无前缀引用 */
  clipRefUrl?: (id: string) => string;
  /** 按投影去重，登记使用该滤镜的局部图元 */
  shadowIdFor?: (shadow: CanonicalDropShadow, primitive: ShapePrimitive) => string;
  /** 动画启用时为带动画轨道的图元附加样式类、交互数据或外层变换分组 */
  decorate?: (node: SvgNode, prim: ScenePrimitive) => SvgNode;
};

const DOMINANT_BASELINES = {
  top: 'text-before-edge',
  middle: 'central',
  bottom: 'text-after-edge',
  alphabetic: 'alphabetic',
} as const;

const PATH_ELEMENT_ANIMATION_PROPERTIES: ReadonlySet<AnimationProperty> = new Set([
  AnimationProperty.PathDraw,
  AnimationProperty.DashOffset,
  AnimationProperty.Stroke,
  AnimationProperty.StrokeWidth,
  AnimationProperty.StrokeOpacity,
  AnimationProperty.Fill,
  AnimationProperty.FillOpacity,
]);

/** 仅在存在内联样式时为 SVG 节点附加 `style` 字段 */
const withStyle = (node: SvgNode, style: SvgStyle | undefined): SvgNode => (style ? { ...node, style } : node);

/** 将 `PaintValue` 映射为 SVG 属性或 inline style；含 `var(` 的颜色走 style，资源引用转为 `url(#...)`，`contextStroke` 转为 `context-stroke` */
const paintToSvg = (
  paint: PaintValue | undefined,
  paintRefUrl: (id: string) => string,
): { attr: string | undefined; stylePaint: string | undefined } => {
  if (paint === undefined) return { attr: undefined, stylePaint: undefined };
  if (typeof paint === 'string') {
    return paint.includes('var(') ? { attr: undefined, stylePaint: paint } : { attr: paint, stylePaint: undefined };
  }
  if (paint.kind === 'resourceRef') return { attr: paintRefUrl(paint.id), stylePaint: undefined };
  return { attr: 'context-stroke', stylePaint: undefined };
};

/** 收集 `rect` / `ellipse` / `path` 共用的填充、描边、混合模式与外层不透明度/投影滤镜 */
const buildShapeAppearance = (
  primitive: ShapePrimitive,
  context: SvgPrimitiveBuildContext,
): { attrs: SvgAttrs; style: SvgStyle | undefined; opacity: number | undefined; filter: string | undefined } => {
  const paintRefUrl = context.paintRefUrl ?? ((id: string) => `url(#${id})`);
  const bindPaint = (paint: PaintValue | undefined): PaintValue | undefined =>
    typeof paint === 'object' && paint.kind === 'contextStroke' && context.contextStroke !== undefined
      ? context.contextStroke
      : paint;
  const fill = paintToSvg(bindPaint(primitive.fill), paintRefUrl);
  const stroke = paintToSvg(bindPaint(primitive.stroke), paintRefUrl);
  const style: SvgStyle = {};
  if (fill.stylePaint !== undefined) style.fill = fill.stylePaint;
  if (stroke.stylePaint !== undefined) style.stroke = stroke.stylePaint;
  if (primitive.blendMode !== undefined && primitive.blendMode !== 'normal') {
    style['mix-blend-mode'] = primitive.blendMode;
  }

  return {
    attrs: {
      fill: fill.stylePaint === undefined ? (fill.attr ?? 'none') : undefined,
      'fill-opacity': primitive.fillOpacity,
      'fill-rule': primitive.type === 'path' ? primitive.fillRule : undefined,
      stroke: stroke.attr,
      'stroke-opacity': primitive.strokeOpacity,
      'stroke-width': primitive.strokeWidth,
      'stroke-dasharray': primitive.dashPattern?.join(' '),
      'stroke-dashoffset': primitive.dashOffset,
      'stroke-linecap': primitive.lineCap,
      'stroke-linejoin': primitive.lineJoin,
    },
    style: Object.keys(style).length > 0 ? style : undefined,
    opacity: primitive.opacity,
    filter:
      primitive.shadow && context.shadowIdFor ? `url(#${context.shadowIdFor(primitive.shadow, primitive)})` : undefined,
  };
};

/** 构建多行 `<text>` 及子 `<tspan>` 描述节点；含 `var(` 的文本填充色改走内联 style */
const buildTextNode = (primitive: TextPrimitive, elementId: string | undefined): SvgNode => {
  const paintAttr = (value: string | undefined): string | undefined =>
    value === undefined || value.includes('var(') ? undefined : value;
  const fillOnlyStyle = (fill: string | undefined): SvgStyle | undefined =>
    fill !== undefined && fill.includes('var(') ? { fill } : undefined;
  // 多行块整体垂直对齐：首行 dy 由 firstLineDy 据 baseline 推算（与 Canvas 共用），其余行逐行 lineHeight
  const firstDy = firstLineDy(primitive);
  const children: Array<SvgNode> = primitive.lines.map((line, i) =>
    withStyle(
      {
        tag: 'tspan',
        attrs: compactSvgAttrs({
          x: primitive.x,
          dy: i === 0 ? firstDy : primitive.lineHeight,
          fill: paintAttr(line.fill),
          // 浏览器对 <tspan> 不应用 opacity（非渲染组），用 fill-opacity 才能真正生效（Canvas 端经 globalAlpha 等效）
          'fill-opacity': line.opacity,
          'font-size': line.fontSize,
          'font-family': line.fontFamily,
          'font-weight': line.fontWeight,
          'font-style': line.fontStyle,
        }),
        children: [line.text],
      },
      fillOnlyStyle(line.fill),
    ),
  );

  return withStyle(
    {
      tag: 'text',
      attrs: compactSvgAttrs({
        'data-retikz-id': elementId,
        x: primitive.x,
        y: primitive.y,
        'font-size': primitive.fontSize,
        'font-family': primitive.fontFamily,
        'font-weight': primitive.fontWeight,
        'font-style': primitive.fontStyle,
        'text-anchor': primitive.align,
        'dominant-baseline': DOMINANT_BASELINES[primitive.baseline],
        fill: paintAttr(primitive.fill),
        opacity: primitive.opacity,
      }),
      children,
    },
    fillOnlyStyle(primitive.fill),
  );
};

/** 构建 `<path>` 节点；带端头箭头时以 `<g>` 包装并把路径专属轨道与外层组轨道分离 */
const buildPathNode = (
  primitive: PathPrimitive,
  context: SvgPrimitiveBuildContext,
  elementId: string | undefined,
): { node: SvgNode; animations: Array<IRAnimationTrack> | undefined } => {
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
  // 外层 <g> 接管了 data-retikz-id，内层动画路径必须保留 data-retikz-animation-owner 以供按 id 控制与 WAAPI 定位
  const innerPath = withStyle(
    {
      tag: 'path',
      attrs: compactSvgAttrs({
        d: buildPathD(primitive.commands),
        ...attrs,
        'data-retikz-animation-owner': pathTracks?.length ? pathOwnerId : undefined,
      }),
    },
    style,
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
    node: {
      tag: 'g',
      attrs: compactSvgAttrs({
        'data-retikz-id': elementId,
        opacity,
        filter,
      }),
      children: [pathNode, ...arrows],
    },
    animations: groupTracks,
  };
};

/** 将单个场景图元构建为 SVG 描述节点，并在配置了装饰器时附加动画与箭头包装 */
export const buildPrimitive = (primitive: ScenePrimitive, context: SvgPrimitiveBuildContext = {}): SvgNode => {
  context = context.forPrimitive?.(primitive) ?? context;
  const elementId = context.isResourceContent ? undefined : primitive.id;
  let node: SvgNode;
  let animations = primitive.animations;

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
            rx: primitive.cornerRadius,
            ry: primitive.cornerRadius,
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
            transform: primitive.rotate ? `rotate(${primitive.rotate} ${primitive.cx} ${primitive.cy})` : undefined,
            ...attrs,
            opacity,
            filter,
          }),
        },
        style,
      );
      break;
    }
    case 'text':
      node = buildTextNode(primitive, elementId);
      break;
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
  if (hasAnimations && context.hostId !== undefined && (context.isResourceContent || primitive.id === undefined)) {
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
