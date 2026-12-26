import type { BlendMode, CanonicalDropShadow, PaintValue, PathPrimitive, ScenePrimitive } from '@retikz/core';
import { AnimationProperty } from '@retikz/core';

import { firstLineDy } from '../../_shared';
import { buildPathD } from '../path-d-builder';
import { buildTransform } from '../transform-builder';
import type { SvgNode, SvgStyle } from '../types';
import { compact } from '../utils';
import { shadowHash } from './shadow-defs';

type DominantBaseline = 'text-before-edge' | 'central' | 'text-after-edge' | 'alphabetic';
type ShadowPrimitive = Extract<ScenePrimitive, { type: 'rect' | 'ellipse' | 'path' }>;

/**
 * builder 上下文——容器侧把「全 SVG 共享」的资源 id 回调向下传给 buildPrimitive
 * @description 资源缺省时回退裸 `url(#id)`（无实例前缀）；arrow marker 缺省不引用
 */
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
  /** paint 资源 id → `url(#...)` 引用（加实例前缀避免跨实例撞）；缺省 `url(#id)` */
  paintRefUrl?: (id: string) => string;
  /** clip 资源 id → `url(#...)` 引用（GroupPrimitive.clipRef 物化用）；缺省 `url(#id)` */
  clipRefUrl?: (id: string) => string;
  /** 按投影去重，登记使用该滤镜的局部图元 */
  shadowIdFor?: (shadow: CanonicalDropShadow, primitive: ShadowPrimitive) => string;
  /** 动画装饰回调（document builder 在动画启用时注入）：给带 `animations` 的 prim 挂 CSS / WAAPI；缺省不装饰 */
  decorate?: (node: SvgNode, prim: ScenePrimitive) => SvgNode;
};

/** Scene baseline 名 → SVG dominantBaseline 枚举（top/middle/bottom 对应三种边界基线） */
const baselineToDominant = (b: 'top' | 'middle' | 'bottom' | 'alphabetic'): DominantBaseline => {
  switch (b) {
    case 'top':
      return 'text-before-edge';
    case 'middle':
      return 'central';
    case 'bottom':
      return 'text-after-edge';
    case 'alphabetic':
      return 'alphabetic';
  }
};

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

/** 过滤含 `var(` 的颜色值以保留可写入 SVG 属性的纯色；CSS 变量须改走 inline style */
const paintAttr = (value: string | undefined): string | undefined =>
  value === undefined || value.includes('var(') ? undefined : value;

/** 合并 fill / stroke（PaintValue 解析出的 var 值）的 inline style */
const mergeFillStrokeStyle = (styleFill: string | undefined, styleStroke: string | undefined): SvgStyle | undefined => {
  const out: SvgStyle = {};
  if (styleFill !== undefined) out.fill = styleFill;
  if (styleStroke !== undefined) out.stroke = styleStroke;

  return out.fill !== undefined || out.stroke !== undefined ? out : undefined;
};

/** text / tspan 专用：fill（含 var( 走 style）的 inline style */
const fillOnlyStyle = (fill: string | undefined): SvgStyle | undefined =>
  fill !== undefined && fill.includes('var(') ? { fill } : undefined;

/** 给 SvgNode 可选挂 style（仅在有值时写 style 字段，保持节点干净） */
const withStyle = (node: SvgNode, style: SvgStyle | undefined): SvgNode => (style ? { ...node, style } : node);

/** 将非 `normal` 的 `blendMode` 合并进几何图元 `style` 的 `mix-blend-mode`；省略或 `normal` 时原样返回 */
const mergeBlendStyle = (style: SvgStyle | undefined, blendMode: BlendMode | undefined): SvgStyle | undefined =>
  blendMode === undefined || blendMode === 'normal' ? style : { ...(style ?? {}), 'mix-blend-mode': blendMode };

/** 生成阴影的 `url(#...)` 滤镜引用；未提供 `shadowIdFor` 时回退到按内容哈希生成的不带前缀稳定 id `retikz-shadow-<hash>` */
const shadowFilterRef = (
  primitive: ShadowPrimitive,
  shadowIdFor: SvgPrimitiveBuildContext['shadowIdFor'],
): string | undefined => {
  const { shadow } = primitive;
  if (!shadow) return undefined;
  const id = shadowIdFor ? shadowIdFor(shadow, primitive) : `retikz-shadow-${shadowHash(shadow)}`;
  return `url(#${id})`;
};

/** 将场景图元转换为基础 `SvgNode`（不附加动画装饰）；含 `var(` 的颜色落 `style`，其余落规范 SVG `attrs`，group 递归并跳过空槽位 */
const buildPrimRaw = (p: ScenePrimitive, context: SvgPrimitiveBuildContext): SvgNode => {
  const paintRefUrl = context.paintRefUrl ?? ((id: string) => `url(#${id})`);
  const bindPaint = (paint: PaintValue | undefined): PaintValue | undefined =>
    typeof paint === 'object' && paint.kind === 'contextStroke' && context.contextStroke !== undefined
      ? context.contextStroke
      : paint;

  switch (p.type) {
    case 'rect': {
      const f = paintToSvg(bindPaint(p.fill), paintRefUrl);
      const s = paintToSvg(bindPaint(p.stroke), paintRefUrl);

      return withStyle(
        {
          tag: 'rect',
          attrs: compact({
            'data-retikz-id': p.id,
            x: p.x,
            y: p.y,
            width: p.width,
            height: p.height,
            fill: f.stylePaint === undefined ? (f.attr ?? 'none') : undefined,
            'fill-opacity': p.fillOpacity,
            stroke: s.attr,
            'stroke-opacity': p.strokeOpacity,
            'stroke-width': p.strokeWidth,
            'stroke-dasharray': p.dashPattern?.join(' '),
            'stroke-dashoffset': p.dashOffset,
            'stroke-linecap': p.lineCap,
            'stroke-linejoin': p.lineJoin,
            rx: p.cornerRadius,
            ry: p.cornerRadius,
            opacity: p.opacity,
            filter: shadowFilterRef(p, context.shadowIdFor),
          }),
        },
        mergeBlendStyle(mergeFillStrokeStyle(f.stylePaint, s.stylePaint), p.blendMode),
      );
    }
    case 'ellipse': {
      const transform = p.rotate ? `rotate(${p.rotate} ${p.cx} ${p.cy})` : undefined;
      const f = paintToSvg(bindPaint(p.fill), paintRefUrl);
      const s = paintToSvg(bindPaint(p.stroke), paintRefUrl);

      return withStyle(
        {
          tag: 'ellipse',
          attrs: compact({
            'data-retikz-id': p.id,
            cx: p.cx,
            cy: p.cy,
            rx: p.rx,
            ry: p.ry,
            transform,
            fill: f.stylePaint === undefined ? (f.attr ?? 'none') : undefined,
            'fill-opacity': p.fillOpacity,
            stroke: s.attr,
            'stroke-opacity': p.strokeOpacity,
            'stroke-width': p.strokeWidth,
            'stroke-dasharray': p.dashPattern?.join(' '),
            'stroke-dashoffset': p.dashOffset,
            'stroke-linecap': p.lineCap,
            'stroke-linejoin': p.lineJoin,
            opacity: p.opacity,
            filter: shadowFilterRef(p, context.shadowIdFor),
          }),
        },
        mergeBlendStyle(mergeFillStrokeStyle(f.stylePaint, s.stylePaint), p.blendMode),
      );
    }
    case 'text': {
      // 多行块整体垂直对齐：首行 dy 由 firstLineDy 据 baseline 推算（与 Canvas 共用），其余行逐行 lineHeight
      const firstDy = firstLineDy(p);
      const children: Array<SvgNode> = p.lines.map((line, i) =>
        withStyle(
          {
            tag: 'tspan',
            attrs: compact({
              x: p.x,
              dy: i === 0 ? firstDy : p.lineHeight,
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
          attrs: compact({
            'data-retikz-id': p.id,
            x: p.x,
            y: p.y,
            'font-size': p.fontSize,
            'font-family': p.fontFamily,
            'font-weight': p.fontWeight,
            'font-style': p.fontStyle,
            'text-anchor': p.align,
            'dominant-baseline': baselineToDominant(p.baseline),
            fill: paintAttr(p.fill),
            opacity: p.opacity,
          }),
          children,
        },
        fillOnlyStyle(p.fill),
      );
    }
    case 'path': {
      const f = paintToSvg(bindPaint(p.fill), paintRefUrl);
      const s = paintToSvg(bindPaint(p.stroke), paintRefUrl);

      return withStyle(
        {
          tag: 'path',
          attrs: compact({
            'data-retikz-id': p.id,
            d: buildPathD(p.commands),
            fill: f.stylePaint === undefined ? (f.attr ?? 'none') : undefined,
            'fill-opacity': p.fillOpacity,
            'fill-rule': p.fillRule,
            stroke: s.attr,
            'stroke-opacity': p.strokeOpacity,
            'stroke-width': p.strokeWidth,
            'stroke-dasharray': p.dashPattern?.join(' '),
            'stroke-dashoffset': p.dashOffset,
            'stroke-linecap': p.lineCap,
            'stroke-linejoin': p.lineJoin,
            opacity: p.opacity,
            filter: shadowFilterRef(p, context.shadowIdFor),
          }),
        },
        mergeBlendStyle(mergeFillStrokeStyle(f.stylePaint, s.stylePaint), p.blendMode),
      );
    }
    case 'group': {
      const clipRefUrl = context.clipRefUrl ?? ((id: string) => `url(#${id})`);
      const clipPath = p.clipRef !== undefined ? clipRefUrl(p.clipRef) : undefined;

      const children = buildPrimitiveNodes(p.children, context);

      return {
        tag: 'g',
        attrs: compact({
          'data-retikz-id': p.id,
          transform: buildTransform(p.transforms),
          'clip-path': clipPath,
        }),
        children,
      };
    }
  }
};

const isPathElementAnimation = (property: string): boolean =>
  property === AnimationProperty.PathDraw ||
  property === AnimationProperty.DashOffset ||
  property === AnimationProperty.Stroke ||
  property === AnimationProperty.StrokeWidth ||
  property === AnimationProperty.StrokeOpacity ||
  property === AnimationProperty.Fill ||
  property === AnimationProperty.FillOpacity;

/**
 * Scene primitive → `SvgNode`（含动画装饰）
 * @description 先建静态 base 节点（buildPrimRaw），再经 context.decorate 挂动画（CSS class / WAAPI data /
 *   transform wrapper `<g>`）；无 decorate（动画关闭或无 animations）时原样返回 base
 */
export const buildPrimitive = (primitive: ScenePrimitive, context: SvgPrimitiveBuildContext = {}): SvgNode => {
  context = context.forPrimitive?.(primitive) ?? context;
  let node = buildPrimRaw(primitive, context);
  if (primitive.type === 'path' && context.arrowContentFor && (primitive.arrowStart || primitive.arrowEnd)) {
    const arrows = context.arrowContentFor(primitive);
    const pathTracks = primitive.animations?.filter(track => isPathElementAnimation(track.property));
    const groupTracks = primitive.animations?.filter(track => !isPathElementAnimation(track.property));
    const attrs = compact({
      'data-retikz-id': node.attrs['data-retikz-id'],
      opacity: node.attrs.opacity,
      filter: node.attrs.filter,
    });
    delete node.attrs['data-retikz-id'];
    delete node.attrs.opacity;
    delete node.attrs.filter;
    const pathOwnerId = context.isResourceContent ? context.hostId : (primitive.id ?? context.hostId);
    // 外层 <g> 接管了 data-retikz-id，内层动画路径必须保留 data-retikz-animation-owner 以供按 id 控制与 WAAPI 定位
    if (pathTracks?.length && pathOwnerId !== undefined) {
      node.attrs['data-retikz-animation-owner'] = pathOwnerId;
    }
    const pathNode =
      context.decorate && pathTracks?.length
        ? context.decorate(node, {
            ...primitive,
            id: pathOwnerId,
            animations: pathTracks,
          })
        : node;
    node = { tag: 'g', attrs, children: [pathNode, ...arrows] };
    primitive = { ...primitive, animations: groupTracks };
  }
  if (context.isResourceContent) {
    delete node.attrs['data-retikz-id'];
  }
  const hasAnimations = primitive.animations !== undefined && primitive.animations.length > 0;
  if (hasAnimations && context.hostId !== undefined && (context.isResourceContent || primitive.id === undefined)) {
    node.attrs['data-retikz-animation-owner'] = context.hostId;
  }
  const decorated =
    context.decorate && hasAnimations
      ? context.decorate(
          node,
          context.isResourceContent || primitive.id === undefined ? { ...primitive, id: context.hostId } : primitive,
        )
      : node;
  if (primitive.pointerEvents === 'none') decorated.attrs['pointer-events'] = 'none';

  return decorated;
};

/** 为场景和组构造 SVG 子节点列表 */
export const buildPrimitiveNodes = (
  primitives: ReadonlyArray<ScenePrimitive>,
  context: SvgPrimitiveBuildContext,
): Array<SvgNode> => primitives.map(primitive => buildPrimitive(primitive, context));
