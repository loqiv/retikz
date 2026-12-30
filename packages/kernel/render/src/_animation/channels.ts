import type { IRAnimationOrigin, CanonicalAnimationTrack, ScenePrimitive } from '@retikz/core';
import { AnimationTransformProperty, CenterAnchor, isDirectionalAnchor, rect } from '@retikz/core';
import type { Position } from '@retikz/math';

import { calculatePrimitiveGeometryBounds } from '../_shared';

/** transform 类通道索引 */
const TRANSFORM_PROPERTIES = new Set<string>(Object.values(AnimationTransformProperty));

/** 仅包含变换通道的动画轨道 */
type TransformAnimationTrack = Extract<CanonicalAnimationTrack, { property: AnimationTransformProperty }>;

/** 收窄轨道为变换通道，使关键帧数值与属性名保持精确类型 */
export const isTransformTrack = (track: CanonicalAnimationTrack): track is TransformAnimationTrack =>
  TRANSFORM_PROPERTIES.has(track.property);

/** 将变换动画支点解析为图元局部坐标系中的二维点；无法解析时返回 `undefined` */
export const calculateTransformOrigin = (
  primitive: ScenePrimitive,
  origin: IRAnimationOrigin | undefined,
): Position | undefined => {
  if (Array.isArray(origin)) return [origin[0], origin[1]];

  const bounds = calculatePrimitiveGeometryBounds(primitive);
  if (bounds === undefined) return undefined;

  const { x, y, width, height } = bounds;
  if (origin === undefined || origin === CenterAnchor.Center) return [x + width / 2, y + height / 2];
  if (!isDirectionalAnchor(origin)) return undefined;

  // 从局部左上角计算偏移，避免先加半宽再减半宽损失原点精度
  const [dx, dy] = rect.anchor({ x: width / 2, y: height / 2, width, height }, origin);
  return [x + dx, y + dy];
};

/** 判断轨道是否为自动播放触发器（省略 `trigger` 或显式设为 `'load'`） */
export const isAutoplayTrigger = (track: CanonicalAnimationTrack): boolean =>
  track.trigger === undefined || track.trigger === 'load';

/** 为非自动播放轨道生成稳定的触发器键；自动播放轨道返回 `undefined` */
export const formatAnimationTriggerKey = (trigger: CanonicalAnimationTrack['trigger']): string | undefined => {
  if (trigger === undefined || trigger === 'load') return undefined;
  if (trigger === 'manual' || trigger === 'visible') return trigger;
  return `event:${trigger.onEvent}`;
};

/** 返回动画目标不适用或通道冲突的原因 */
export const findAnimationSkipReason = (
  primitive: ScenePrimitive,
  track: CanonicalAnimationTrack,
): string | undefined => {
  const property = track.property;
  if (property === 'viewBox') return 'viewBox is scene-root only';
  const hasStroke = 'stroke' in primitive && primitive.stroke !== undefined && primitive.stroke !== 'none';
  if (property === 'pathDraw') return hasStroke ? undefined : 'pathDraw requires a stroked element';
  if (property === 'dashOffset' && hasStroke && primitive.animations?.some(item => item.property === 'pathDraw'))
    return 'dashOffset conflicts with pathDraw; pathDraw takes priority';
  if (TRANSFORM_PROPERTIES.has(property) || property === 'opacity') return undefined;
  if (primitive.type === 'group') return `group property "${property}" cannot be inherited by children`;
  if (primitive.type === 'text' && property !== 'fill')
    return `${property} is not supported on ${primitive.type} primitives`;
  return undefined;
};
