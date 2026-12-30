import type { WithRequiredProperties } from '@retikz/foundation';
import type { CurveSegment, Position } from '@retikz/math';

import type { CanonicalAnimationTrack, PathCommand } from '../../contract';
import { AnimationProperty, AnimationTransformProperty } from '../../schemas';

type CurvedCommand = Exclude<PathCommand, { kind: 'move' | 'line' | 'close' }>;

const GROUP_ANIMATION_PROPERTIES: ReadonlySet<string> = new Set([
  AnimationProperty.Opacity,
  ...Object.values(AnimationTransformProperty),
]);

/** 按组级（变换与整体不透明度）与图元绘制通道拆分元素动画轨道，避免绘制属性挂到 `group` 后被渲染器跳过 */
export const partitionGroupElementAnimations = (
  animations: ReadonlyArray<CanonicalAnimationTrack> | undefined,
): {
  group: Array<CanonicalAnimationTrack>;
  primitive: Array<CanonicalAnimationTrack>;
} => {
  const group: Array<CanonicalAnimationTrack> = [];
  const primitive: Array<CanonicalAnimationTrack> = [];
  if (animations === undefined) return { group, primitive };
  for (const track of animations) {
    if (GROUP_ANIMATION_PROPERTIES.has(track.property)) group.push(track);
    else primitive.push(track);
  }
  return { group, primitive };
};

/** 收窄含可选 overall 缓存字段的阶段产物，避免缓存命中时浅拷贝 */
export const hasPreparedOverall = <TPrepared extends { overall?: unknown }>(
  prepared: TPrepared | undefined,
): prepared is WithRequiredProperties<TPrepared, 'overall'> => prepared?.overall !== undefined;

/** 将 Scene 曲线命令转换为可求极值和弧长度量的 Math 曲线段 */
export const toPathCurveSegment = (command: CurvedCommand, from: Position): CurveSegment => {
  switch (command.kind) {
    case 'quad':
      return { kind: 'quadraticBezier', from, control: command.control, to: command.to };
    case 'cubic':
      return { kind: 'cubicBezier', from, control1: command.control1, control2: command.control2, to: command.to };
    case 'arc':
      return {
        kind: 'arc',
        center: command.center,
        radius: command.radius,
        startAngleDeg: command.startAngle,
        endAngleDeg: command.endAngle,
        counterClockwise: command.counterClockwise,
      };
    default:
      return {
        kind: 'ellipseArc',
        center: command.center,
        radiusX: command.radiusX,
        radiusY: command.radiusY,
        rotationDeg: command.rotation,
        startAngleDeg: command.startAngle,
        endAngleDeg: command.endAngle,
        counterClockwise: command.counterClockwise,
      };
  }
};
