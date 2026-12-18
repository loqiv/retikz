import type { ScenePrimitive } from '@retikz/core';
import { AnimationProperty, commandEndpoint } from '@retikz/core';
import { DEG_TO_RAD } from '@retikz/math';

import {
  animationSkipReason,
  calculateTransformOrigin,
  evaluateTrack,
  isAutoplayTrigger,
} from '../animation/_internal';

/** 应用动画所需的子集选项 */
type AnimateContext = {
  /** 报告跳过或无法完整执行的动画能力 */
  warn: (message: string) => void;
  /** 是否施加非自动播（manual / visible / onEvent）track（per-id 激活时为 true；缺省仅自动播） */
  includeNonAutoplay?: boolean;
};

const distance = (a: [number, number], b: [number, number]): number => Math.hypot(a[0] - b[0], a[1] - b[1]);

/** 近似路径总弧长（pathDraw 揭示用）：path 累加弦长、arc 用弧长、rect/ellipse 用周长 */
const approximateLength = (primitive: ScenePrimitive): number => {
  if (primitive.type === 'rect') return 2 * (Math.abs(primitive.width) + Math.abs(primitive.height));
  if (primitive.type === 'ellipse') {
    const a = primitive.rx;
    const b = primitive.ry;
    return Math.PI * (3 * (a + b) - Math.sqrt((3 * a + b) * (a + 3 * b)));
  }

  if (primitive.type !== 'path') return 0;

  let length = 0;
  let previous: [number, number] | null = null;

  for (const command of primitive.commands) {
    if (command.kind === 'close') continue;
    if (command.kind === 'arc') {
      length += command.radius * Math.abs((command.endAngle - command.startAngle) * DEG_TO_RAD);
      previous = commandEndpoint(command);
      continue;
    }

    const end = commandEndpoint(command);
    if (end === null) continue;
    if (previous && command.kind !== 'move') length += distance(previous, end);
    previous = end;
  }

  return length;
};

/**
 * 给时刻 time 把 primitive 的 tracks 应用到 canvasContext，返回带覆盖值的 primitive（无覆盖则原样返回）
 * @description canvasContext 变更（transform / lineDashOffset）须在调用方的 save/restore 作用域内调用
 */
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

        // 进度达到 1 时直接按完整静态描边绘制，避免近似弧长低估导致尾部出现缺口
        if (v >= 1) break;
        const length = approximateLength(primitive);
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
