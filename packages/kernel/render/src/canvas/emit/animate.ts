import type { CanonicalAnimationTrack, Scene, ScenePrimitive } from '@retikz/core';
import { AnimationProperty, calculatePrimitiveLength } from '@retikz/core';
import { DEG_TO_RAD } from '@retikz/math';

import {
  calculateTransformOrigin,
  evaluateTrack,
  findAnimationSkipReason,
  formatAnimationTriggerKey,
} from '../../_animation';

/** 应用图元动画的回调与调用选项 */
type ApplyPrimitiveAnimationsOptions = {
  /** 报告跳过或无法完整执行的动画能力 */
  warn: (message: string) => void;
  /** 是否施加非自动播（manual / visible / onEvent）track（per-id 激活时为 true；缺省仅自动播） */
  includeNonAutoplay?: boolean;
  /** 按非自动播放触发器键解析独立激活时刻；提供时优先于 `includeNonAutoplay` 粗粒度开关 */
  resolveTriggerTime?: (triggerKey: string) => number | undefined;
  /** 仅施加影响命中几何的变换与描边宽度，跳过颜色/透明度/描边进度等纯视觉属性 */
  geometryOnly?: boolean;
};

/** 按图元缓存需要数值求积的轮廓总长度，避免逐帧重复建表（调用方在消费期间保持图元不可变） */
const primitiveLengthCache = new WeakMap<ScenePrimitive, number>();

const getOrCalculatePrimitiveLength = (primitive: ScenePrimitive): number => {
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

/** 按时刻 `time` 将图元动画轨道应用到 `context2d` 并返回带覆盖值的图元（无覆盖时原样返回）；上下文变换与虚线变更须处于调用方 `save` / `restore` 作用域内 */
export const applyPrimitiveAnimations = (
  context2d: CanvasRenderingContext2D,
  primitive: ScenePrimitive,
  time: number,
  options: ApplyPrimitiveAnimationsOptions,
): ScenePrimitive => {
  const rawTracks = primitive.animations;
  if (rawTracks === undefined || rawTracks.length === 0) return primitive;

  const activeEntries: Array<{ track: CanonicalAnimationTrack; trackTime: number }> = [];
  for (const track of rawTracks) {
    const triggerKey = formatAnimationTriggerKey(track.trigger);
    if (triggerKey === undefined) {
      activeEntries.push({ track, trackTime: time });
    } else if (options.resolveTriggerTime !== undefined) {
      const resolved = options.resolveTriggerTime(triggerKey);
      if (resolved !== undefined) activeEntries.push({ track, trackTime: resolved });
    } else if (options.includeNonAutoplay) {
      activeEntries.push({ track, trackTime: time });
    }
  }

  if (activeEntries.length === 0) return primitive;

  const effectivePrimitive: ScenePrimitive =
    activeEntries.length === rawTracks.length
      ? primitive
      : { ...primitive, animations: activeEntries.map(entry => entry.track) };

  const overrides: Record<string, unknown> = {};
  let hasOverrides = false;
  let groupOpacity: number | undefined;

  for (const { track, trackTime } of activeEntries) {
    const reason = findAnimationSkipReason(effectivePrimitive, track);
    if (reason !== undefined) {
      options.warn(`Canvas animation: ${reason}; skipping (rendering base).`);
      continue;
    }

    const result = evaluateTrack(track, trackTime);
    if (!result) continue;

    const value = result.value;

    switch (track.property) {
      case AnimationProperty.Opacity:
        if (!options.geometryOnly) {
          if (primitive.type === 'group') groupOpacity = Number(value);
          else {
            overrides.opacity = Number(value);
            hasOverrides = true;
          }
        }
        break;
      case AnimationProperty.Fill:
        if (!options.geometryOnly) {
          overrides.fill = value;
          hasOverrides = true;
        }
        break;
      case AnimationProperty.Stroke:
        if (!options.geometryOnly) {
          overrides.stroke = value;
          hasOverrides = true;
        }
        break;
      case AnimationProperty.FillOpacity:
        if (!options.geometryOnly) {
          overrides.fillOpacity = Number(value);
          hasOverrides = true;
        }
        break;
      case AnimationProperty.StrokeOpacity:
        if (!options.geometryOnly) {
          overrides.strokeOpacity = Number(value);
          hasOverrides = true;
        }
        break;
      case AnimationProperty.DashOffset:
        overrides.dashOffset = Number(value);
        hasOverrides = true;
        break;
      case AnimationProperty.StrokeWidth:
        overrides.strokeWidth = Number(value);
        hasOverrides = true;
        break;
      case AnimationProperty.TranslateX:
        context2d.translate(Number(value), 0);
        break;
      case AnimationProperty.TranslateY:
        context2d.translate(0, Number(value));
        break;
      case AnimationProperty.Rotate:
      case AnimationProperty.Scale:
      case AnimationProperty.ScaleX:
      case AnimationProperty.ScaleY: {
        const [ox, oy] = calculateTransformOrigin(primitive, track.origin) ?? [0, 0];
        context2d.translate(ox, oy);
        switch (track.property) {
          case AnimationProperty.Rotate:
            context2d.rotate(Number(value) * DEG_TO_RAD);
            break;
          case AnimationProperty.ScaleX:
            context2d.scale(Number(value), 1);
            break;
          case AnimationProperty.ScaleY:
            context2d.scale(1, Number(value));
            break;
          default:
            context2d.scale(Number(value), Number(value));
            break;
        }

        context2d.translate(-ox, -oy);
        break;
      }
      case AnimationProperty.PathDraw: {
        if (options.geometryOnly) break;
        const v = Number(value);

        // 进度达到 1 时显式清空虚线（与 SVG pathLength=1 / stroke-dasharray=1 的实线完成态对齐，避免带原虚线的路径在末帧跳变或尾部缺口）
        if (v >= 1) {
          overrides.dashPattern = [];
          overrides.dashOffset = 0;
          hasOverrides = true;
          break;
        }
        const length = getOrCalculatePrimitiveLength(primitive);
        overrides.dashPattern = [length];
        overrides.dashOffset = length * (1 - v);
        hasOverrides = true;
        break;
      }
    }
  }

  if (groupOpacity !== undefined) context2d.globalAlpha *= groupOpacity;
  return hasOverrides ? { ...primitive, ...overrides } : primitive;
};

/** 在绘制全部图元前按数组序叠加场景根的 `viewBox` 镜头变换（须处于调用方 `save` / `restore` 内） */
export const applySceneCamera = (
  context2d: CanvasRenderingContext2D,
  scene: Scene,
  time: number,
  includeManual = false,
  resolveCameraTriggerTime?: (triggerKey: string) => number | undefined,
): void => {
  const { x: lx, y: ly, width: lw, height: lh } = scene.layout;

  for (const track of scene.animations) {
    if (track.property !== 'viewBox') continue;
    const triggerKey = formatAnimationTriggerKey(track.trigger);
    let trackTime: number | undefined;
    if (triggerKey === undefined) {
      trackTime = time;
    } else if (resolveCameraTriggerTime !== undefined) {
      trackTime = resolveCameraTriggerTime(triggerKey);
    } else if (includeManual && triggerKey === 'manual') {
      trackTime = time;
    }
    if (trackTime === undefined) continue;

    const result = evaluateTrack(track, trackTime);
    if (!result || !Array.isArray(result.value)) continue;

    const [vx, vy, vw, vh] = result.value as Array<number>;
    if (!vw || !vh) continue;

    const sx = lw / vw;
    const sy = lh / vh;
    context2d.translate(lx - sx * vx, ly - sy * vy);
    context2d.scale(sx, sy);
  }
};
