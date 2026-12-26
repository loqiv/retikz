import type { Scene, ScenePrimitive } from '@retikz/core';
import { AnimationProperty, calculatePrimitiveLength } from '@retikz/core';
import { DEG_TO_RAD } from '@retikz/math';

import { animationSkipReason, calculateTransformOrigin, evaluateTrack, isAutoplayTrigger } from '../_animation';

/** 应用动画所需的子集选项 */
type AnimateContext = {
  /** 报告跳过或无法完整执行的动画能力 */
  warn: (message: string) => void;
  /** 是否施加非自动播（manual / visible / onEvent）track（per-id 激活时为 true；缺省仅自动播） */
  includeNonAutoplay?: boolean;
};

/** 按图元缓存需要数值求积的轮廓总长度，避免逐帧重复建表（调用方在消费期间保持图元不可变） */
const primitiveLengthCache = new WeakMap<ScenePrimitive, number>();

const cachedPrimitiveLength = (primitive: ScenePrimitive): number => {
  if (
    primitive.type !== 'path' &&
    !(primitive.type === 'ellipse' && Math.abs(primitive.rx) !== Math.abs(primitive.ry))
  ) {
    return calculatePrimitiveLength(primitive);
  }
  const cached = primitiveLengthCache.get(primitive);
  if (cached !== undefined) return cached;
  const length = calculatePrimitiveLength(primitive);
  primitiveLengthCache.set(primitive, length);
  return length;
};

/** 按时刻 `time` 将图元动画轨道应用到 `canvasContext` 并返回带覆盖值的图元（无覆盖时原样返回）；上下文变换与虚线变更须处于调用方 `save` / `restore` 作用域内 */
export const applyPrimitiveAnimations = (
  canvasContext: CanvasRenderingContext2D,
  primitive: ScenePrimitive,
  time: number,
  context: AnimateContext,
): ScenePrimitive => {
  const overrides: Record<string, unknown> = {};
  let groupOpacity: number | undefined;

  for (const track of primitive.animations ?? []) {
    // 按 trigger 过滤：默认只施加 auto（load/缺省）track；manual / onEvent / visible 仅在该 id 被 per-id 激活时播
    if (!isAutoplayTrigger(track) && !context.includeNonAutoplay) continue;

    const reason = animationSkipReason(primitive, track);
    if (reason !== undefined) {
      context.warn(`Canvas animation: ${reason}; skipping (rendering base).`);
      continue;
    }

    const result = evaluateTrack(track, time);
    if (!result) continue;

    const value = result.value;

    switch (track.property) {
      case AnimationProperty.Opacity:
        if (primitive.type === 'group') groupOpacity = Number(value);
        else overrides.opacity = Number(value);
        break;
      case AnimationProperty.Fill:
        overrides.fill = value;
        break;
      case AnimationProperty.Stroke:
        overrides.stroke = value;
        break;
      case AnimationProperty.FillOpacity:
        overrides.fillOpacity = Number(value);
        break;
      case AnimationProperty.StrokeOpacity:
        overrides.strokeOpacity = Number(value);
        break;
      case AnimationProperty.DashOffset:
        overrides.dashOffset = Number(value);
        break;
      case AnimationProperty.StrokeWidth:
        overrides.strokeWidth = Number(value);
        break;
      case AnimationProperty.TranslateX:
        canvasContext.translate(Number(value), 0);
        break;
      case AnimationProperty.TranslateY:
        canvasContext.translate(0, Number(value));
        break;
      case AnimationProperty.Rotate:
      case AnimationProperty.Scale:
      case AnimationProperty.ScaleX:
      case AnimationProperty.ScaleY: {
        const [ox, oy] = calculateTransformOrigin(primitive, track.origin) ?? [0, 0];
        canvasContext.translate(ox, oy);
        switch (track.property) {
          case AnimationProperty.Rotate:
            canvasContext.rotate(Number(value) * DEG_TO_RAD);
            break;
          case AnimationProperty.ScaleX:
            canvasContext.scale(Number(value), 1);
            break;
          case AnimationProperty.ScaleY:
            canvasContext.scale(1, Number(value));
            break;
          default:
            canvasContext.scale(Number(value), Number(value));
            break;
        }

        canvasContext.translate(-ox, -oy);
        break;
      }
      case AnimationProperty.PathDraw: {
        const v = Number(value);

        // 进度达到 1 时直接按完整静态描边绘制，避免浮点误差导致尾部出现缺口
        if (v >= 1) break;
        const length = cachedPrimitiveLength(primitive);
        overrides.dashPattern = [length];
        overrides.dashOffset = length * (1 - v);
        canvasContext.lineDashOffset = length * (1 - v);
        break;
      }
    }
  }

  if (groupOpacity !== undefined) canvasContext.globalAlpha *= groupOpacity;
  return Object.keys(overrides).length > 0 ? { ...primitive, ...overrides } : primitive;
};

/** 在绘制全部图元前按数组序叠加场景根的自动播放 `viewBox` 镜头变换（须处于调用方 `save` / `restore` 内）；非自动播放镜头交由 per-id 激活路径 */
export const applySceneCamera = (ctx: CanvasRenderingContext2D, scene: Scene, time: number): void => {
  const { x: lx, y: ly, width: lw, height: lh } = scene.layout;

  for (const track of scene.animations) {
    if (track.property !== 'viewBox' || !isAutoplayTrigger(track)) continue;

    const result = evaluateTrack(track, time);
    if (!result || !Array.isArray(result.value)) continue;

    const [vx, vy, vw, vh] = result.value as Array<number>;
    if (!vw || !vh) continue;

    const sx = lw / vw;
    const sy = lh / vh;
    ctx.translate(lx - sx * vx, ly - sy * vy);
    ctx.scale(sx, sy);
  }
};
