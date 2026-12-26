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
  shadowIdFor?: (shadow: CanonicalDropShadow, primitive: ShadowPrimitive) => string;
  /** 动画启用时为带动画轨道的图元附加样式类、交互数据或外层变换分组 */
  decorate?: (node: SvgNode, prim: ScenePrimitive) => SvgNode;
};

/** 将场景文本基线枚举映射为 SVG `dominant-baseline` 属性值 */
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

/** 合并含 CSS 变量的填充与描边内联样式 */
const mergeFillStrokeStyle = (styleFill: string | undefined, styleStroke: string | undefined): SvgStyle | undefined => {
  const out: SvgStyle = {};
  if (styleFill !== undefined) out.fill = styleFill;
  if (styleStroke !== undefined) out.stroke = styleStroke;

  return out.fill !== undefined || out.stroke !== undefined ? out : undefined;
};

/** 为含 CSS 变量的文本填充色构造内联样式对象 */
const fillOnlyStyle = (fill: string | undefined): SvgStyle | undefined =>
  fill !== undefined && fill.includes('var(') ? { fill } : undefined;

/** 仅在存在内联样式时为 SVG 节点附加 `style` 字段 */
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

/** 将单个场景图元构建为 SVG 描述节点，并在配置了装饰器时附加动画与箭头包装 */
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
