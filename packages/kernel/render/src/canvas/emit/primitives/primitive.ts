import { calculatePathBounds, calculateSceneEllipseBounds } from '@retikz/core';
import type { ScenePrimitive } from '@retikz/core';
import { DEG_TO_RAD } from '@retikz/math';
import type { BoundsRect } from '@retikz/math';

import {
  deriveCanvasDrawContext,
  resolveActivePrimitiveAnimation,
  resolveContextStrokePrimitive,
  ROOT_CANVAS_DRAW_CONTEXT,
} from '../_shared';
import type { CanvasDrawContext, CanvasDrawRuntime } from '../_shared';
import { applyPrimitiveAnimations } from '../animate';
import {
  drawSolidRect,
  fillCurrentPath,
  strokeCurrentPath,
  warnUnsupported,
  withOpacity,
  withPaintEffects,
} from '../paint';
import { drawPathArrows } from './arrow';
import { buildCommandPath, buildEllipsePath, buildRectPath } from './path';
import { drawText } from './text';
import { applyTransforms } from './transform';

const ZERO_BBOX: BoundsRect = { x: 0, y: 0, width: 0, height: 0 };

/** ⚡热路径内联判定图元是否需要 paint effect 作用域，无效果时跳过 withPaintEffects 闭包分配 */
const needsPaintEffects = (prim: Extract<ScenePrimitive, { type: 'rect' | 'ellipse' | 'path' }>): boolean =>
  (prim.blendMode !== undefined && prim.blendMode !== 'normal') ||
  prim.shadow !== undefined ||
  (prim.opacity !== undefined && prim.opacity !== 1);

const drawEllipsePrimitive = (
  runtime: CanvasDrawRuntime,
  prim: Extract<ScenePrimitive, { type: 'ellipse' }>,
  bbox: BoundsRect,
  context: CanvasDrawContext,
): void => {
  const { context2d, tracker } = runtime.state;
  const rotate = prim.rotate;
  if (rotate !== undefined && rotate !== 0) {
    tracker.withScope(() => {
      context2d.translate(prim.cx, prim.cy);
      context2d.rotate(rotate * DEG_TO_RAD);
      context2d.translate(-prim.cx, -prim.cy);
      buildEllipsePath(context2d, prim);
      fillCurrentPath(runtime, prim, bbox, context);
      strokeCurrentPath(runtime, prim, bbox, context);
    });
  } else {
    buildEllipsePath(context2d, prim);
    fillCurrentPath(runtime, prim, bbox, context);
    strokeCurrentPath(runtime, prim, bbox, context);
  }
};

const drawPathPrimitive = (
  runtime: CanvasDrawRuntime,
  prim: Extract<ScenePrimitive, { type: 'path' }>,
  context: CanvasDrawContext,
): void => {
  buildCommandPath(runtime.state.context2d, prim.commands);
  // 只有资源画笔可能使用几何盒；空路径仍走退化画笔的诊断分支
  const bbox =
    typeof prim.fill === 'object' || typeof prim.stroke === 'object'
      ? (calculatePathBounds(prim.commands) ?? ZERO_BBOX)
      : ZERO_BBOX;
  fillCurrentPath(runtime, prim, bbox, context);
  strokeCurrentPath(runtime, prim, bbox, context);
  drawPathArrows(runtime, prim, context);
};

const renderPrimitiveBody = (runtime: CanvasDrawRuntime, prim: ScenePrimitive, context: CanvasDrawContext): number => {
  const { context2d, tracker } = runtime.state;
  const { resources } = runtime.env;
  let visited = 1;

  switch (prim.type) {
    case 'rect': {
      const isDirectRect =
        !(prim.cornerRadius !== undefined && prim.cornerRadius > 0) &&
        typeof prim.fill !== 'object' &&
        typeof prim.stroke !== 'object';
      if (isDirectRect) {
        if (needsPaintEffects(prim)) {
          withPaintEffects(runtime, prim, target => drawSolidRect(target, prim, context));
        } else {
          drawSolidRect(runtime, prim, context);
        }
      } else if (needsPaintEffects(prim)) {
        withPaintEffects(runtime, prim, target => {
          buildRectPath(target.state.context2d, prim);
          fillCurrentPath(target, prim, prim, context);
          strokeCurrentPath(target, prim, prim, context);
        });
      } else {
        buildRectPath(context2d, prim);
        fillCurrentPath(runtime, prim, prim, context);
        strokeCurrentPath(runtime, prim, prim, context);
      }
      break;
    }
    case 'ellipse': {
      const bbox =
        typeof prim.fill === 'object' || typeof prim.stroke === 'object'
          ? calculateSceneEllipseBounds(prim, { ignoreRotate: true })
          : ZERO_BBOX;
      if (needsPaintEffects(prim)) {
        withPaintEffects(runtime, prim, target => drawEllipsePrimitive(target, prim, bbox, context));
      } else {
        drawEllipsePrimitive(runtime, prim, bbox, context);
      }
      break;
    }
    case 'path':
      if (needsPaintEffects(prim)) {
        withPaintEffects(runtime, prim, target => drawPathPrimitive(target, prim, context));
      } else {
        drawPathPrimitive(runtime, prim, context);
      }
      break;
    case 'text':
      if (prim.opacity !== undefined && prim.opacity !== 1) {
        withOpacity(runtime, prim.opacity, () => drawText(runtime, prim));
      } else {
        drawText(runtime, prim);
      }
      break;
    case 'group': {
      const hasTransforms = prim.transforms !== undefined && prim.transforms.length > 0;
      const clip = prim.clipRef !== undefined ? resources.get(prim.clipRef) : undefined;
      const hasClip = clip !== undefined && clip.kind === 'clip';
      if (hasTransforms || hasClip) {
        tracker.withScope(() => {
          if (hasTransforms) applyTransforms(context2d, prim.transforms);
          if (hasClip) {
            buildCommandPath(context2d, clip.path.commands);
            context2d.clip(clip.path.fillRule);
          }
          for (const child of prim.children) visited += drawPrimitive(runtime, child, context);
        });
      } else {
        for (const child of prim.children) visited += drawPrimitive(runtime, child, context);
      }
      break;
    }
  }

  return visited;
};

/** 在稳态绘制运行时与不可变局部上下文下渲染单个场景图元（含动画求值、材质效果、端头箭头与组递归） */
export function drawPrimitive(
  runtime: CanvasDrawRuntime,
  inputPrimitive: ScenePrimitive,
  context: CanvasDrawContext = ROOT_CANVAS_DRAW_CONTEXT,
): number {
  const activeContext = deriveCanvasDrawContext(context, inputPrimitive.id);
  const primitive = resolveContextStrokePrimitive(inputPrimitive, activeContext.contextStroke);
  const { options } = runtime.env;
  const activeAnimation = resolveActivePrimitiveAnimation(primitive, activeContext.hostId, options);

  // 在有效时刻应用当前图元的动画轨道（变换、虚线及视觉覆盖）；支持按元素 ID 的独立虚拟时钟，缺省时回退到全局时间与自动播放
  if (activeAnimation !== undefined) {
    return runtime.state.tracker.withScope(() => {
      const animated = applyPrimitiveAnimations(runtime.state.context2d, primitive, activeAnimation.time, {
        warn: message => warnUnsupported(options.onWarn, 'animation', message),
        includeNonAutoplay: activeAnimation.includeNonAutoplay,
        resolveTriggerTime: activeAnimation.resolveTriggerTime,
      });
      return renderPrimitiveBody(runtime, animated, activeContext);
    });
  }

  return renderPrimitiveBody(runtime, primitive, activeContext);
}
