import type { IRAnimationOrigin, IRAnimationTrack, ScenePrimitive } from '@retikz/core';
import { AnimationProperty, CenterAnchor, calculateSceneEllipseBounds, isDirectionalAnchor, rect } from '@retikz/core';
import type { Position } from '@retikz/math';

/** transform 类通道列表（落 transform，需支点 origin） */
const TRANSFORM_ANIMATION_PROPERTIES = [
  AnimationProperty.TranslateX,
  AnimationProperty.TranslateY,
  AnimationProperty.Rotate,
  AnimationProperty.Scale,
  AnimationProperty.ScaleX,
  AnimationProperty.ScaleY,
] as const;

/** transform 类通道索引 */
const TRANSFORM_PROPERTIES = new Set<string>(TRANSFORM_ANIMATION_PROPERTIES);

/** 变换通道动画属性联合 */
export type TransformAnimationProperty = (typeof TRANSFORM_ANIMATION_PROPERTIES)[number];

/** 仅包含变换通道的动画轨道 */
export type TransformAnimationTrack = Extract<IRAnimationTrack, { property: TransformAnimationProperty }>;

/** 通道分类：css 直属 / transform / pathDraw 揭示 / viewBox 镜头 */
export type PropertyClass = 'css' | 'transform' | 'pathDraw' | 'viewBox';

/** 把 property 名归类 */
export const classifyProperty = (property: AnimationProperty): PropertyClass => {
  if (TRANSFORM_PROPERTIES.has(property)) return 'transform';
  switch (property) {
    case AnimationProperty.PathDraw:
      return 'pathDraw';
    case AnimationProperty.ViewBox:
      return 'viewBox';
    default:
      return 'css';
  }
};

/** 收窄轨道为变换通道，使关键帧数值与属性名保持精确类型 */
export const isTransformTrack = (track: IRAnimationTrack): track is TransformAnimationTrack =>
  TRANSFORM_PROPERTIES.has(track.property);

/**
 * 将变换动画支点解析为绘图坐标系中的坐标点（供缩放与旋转动画使用）
 * @description 坐标元组 `[x, y]` 直接使用；命名锚点换算为矩形或椭圆的包围盒对应点；省略时取几何中心。对于无直接几何尺寸的图元或无法识别的锚点返回 `undefined`，由各渲染后端使用默认支点
 * @param primitive 目标场景图元
 * @param origin 动画轨道配置的支点
 * @returns 解析后的二维坐标；无法解析时返回 `undefined`
 */
export const calculateTransformOrigin = (
  primitive: ScenePrimitive,
  origin: IRAnimationOrigin | undefined,
): Position | undefined => {
  if (Array.isArray(origin)) return [origin[0], origin[1]];

  if (primitive.type !== 'rect' && primitive.type !== 'ellipse') return undefined;

  const { x, y, width, height } =
    primitive.type === 'rect' ? primitive : calculateSceneEllipseBounds(primitive, { ignoreRotate: true });
  if (origin === undefined || origin === CenterAnchor.Center) return [x + width / 2, y + height / 2];
  if (!isDirectionalAnchor(origin)) return undefined;

  // 从局部左上角计算偏移，避免先加半宽再减半宽损失原点精度。
  const [dx, dy] = rect.anchor({ x: width / 2, y: height / 2, width, height }, origin);
  return [x + dx, y + dy];
};

/** 图元是否带描边（pathDraw 揭示需描边） */
const hasPrimitiveStroke = (primitive: ScenePrimitive): boolean =>
  'stroke' in primitive && primitive.stroke !== undefined && primitive.stroke !== 'none';

/**
 * track 是否「自动播放」触发器（`load` / 缺省）
 * @description Canvas 后端按 trigger 过滤：rAF 共享时钟只施加 auto track；`visible` / `manual` / `{onEvent}`
 *   不被自动播（否则同元素的 manual track 会随 load track 一起跑，违 trigger 语义）。SVG 后端按元素 DOM
 *   逐 track 接 WAAPI / IO，不走本判定。Canvas 的 visible/manual/onEvent 通过 per-id 虚拟时钟激活
 */
export const isAutoplayTrigger = (track: IRAnimationTrack): boolean =>
  track.trigger === undefined || track.trigger === 'load';

/** 返回动画目标不适用或通道冲突的原因 */
export const animationSkipReason = (primitive: ScenePrimitive, track: IRAnimationTrack): string | undefined => {
  const property = track.property;
  if (property === 'viewBox') return 'viewBox is scene-root only';
  if (property === 'pathDraw') return hasPrimitiveStroke(primitive) ? undefined : 'pathDraw requires a stroked element';
  if (
    property === 'dashOffset' &&
    hasPrimitiveStroke(primitive) &&
    primitive.animations?.some(item => item.property === 'pathDraw')
  )
    return 'dashOffset conflicts with pathDraw; pathDraw takes priority';
  if (classifyProperty(property) === 'transform' || property === 'opacity') return undefined;
  if (primitive.type === 'group') return `group property "${property}" cannot be inherited by children`;
  if (primitive.type === 'text' && property !== 'fill')
    return `${property} is not supported on ${primitive.type} primitives`;
  return undefined;
};
