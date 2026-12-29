import { calculatePathBounds, calculateSceneEllipseBounds } from '@retikz/core';
import type { ScenePrimitive } from '@retikz/core';
import { DEG_TO_RAD } from '@retikz/math';
import type { BoundsRect } from '@retikz/math';

import type { CanvasDrawRuntime } from '../_shared';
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
): void => {
  const { context2d, state } = runtime;
  const rotate = prim.rotate;
  if (rotate !== undefined && rotate !== 0) {
    state.withScope(() => {
      context2d.translate(prim.cx, prim.cy);
      context2d.rotate(rotate * DEG_TO_RAD);
      context2d.translate(-prim.cx, -prim.cy);
      buildEllipsePath(context2d, prim);
      fillCurrentPath(runtime, prim, bbox);
      strokeCurrentPath(runtime, prim, bbox);
    });
  } else {
    buildEllipsePath(context2d, prim);
    fillCurrentPath(runtime, prim, bbox);
    strokeCurrentPath(runtime, prim, bbox);
  }
};

const drawPathPrimitive = (runtime: CanvasDrawRuntime, prim: Extract<ScenePrimitive, { type: 'path' }>): void => {
  buildCommandPath(runtime.context2d, prim.commands);
  // 只有资源画笔可能使用几何盒；空路径仍走退化画笔的诊断分支
  const bbox =
    typeof prim.fill === 'object' || typeof prim.stroke === 'object'
      ? (calculatePathBounds(prim.commands) ?? ZERO_BBOX)
      : ZERO_BBOX;
  fillCurrentPath(runtime, prim, bbox);
  strokeCurrentPath(runtime, prim, bbox);
  drawPathArrows(runtime, prim);
};

const renderPrimitiveBody = (runtime: CanvasDrawRuntime, prim: ScenePrimitive): number => {
  const { context2d, state, resources } = runtime;
  let visited = 1;

  switch (prim.type) {
    case 'rect': {
      const isDirectRect =
        !(prim.cornerRadius !== undefined && prim.cornerRadius > 0) &&
        typeof prim.fill !== 'object' &&
        typeof prim.stroke !== 'object';
      if (isDirectRect) {
        if (needsPaintEffects(prim)) {
          withPaintEffects(runtime, prim, () => drawSolidRect(runtime, prim));
        } else {
          drawSolidRect(runtime, prim);
        }
      } else if (needsPaintEffects(prim)) {
        withPaintEffects(runtime, prim, () => {
          buildRectPath(context2d, prim);
          fillCurrentPath(runtime, prim, prim);
          strokeCurrentPath(runtime, prim, prim);
        });
      } else {
        buildRectPath(context2d, prim);
        fillCurrentPath(runtime, prim, prim);
        strokeCurrentPath(runtime, prim, prim);
      }
      break;
    }
    case 'ellipse': {
      const bbox =
        typeof prim.fill === 'object' || typeof prim.stroke === 'object'
          ? calculateSceneEllipseBounds(prim, { ignoreRotate: true })
          : ZERO_BBOX;
      if (needsPaintEffects(prim)) {
        withPaintEffects(runtime, prim, () => drawEllipsePrimitive(runtime, prim, bbox));
      } else {
        drawEllipsePrimitive(runtime, prim, bbox);
      }
      break;
    }
    case 'path':
      if (needsPaintEffects(prim)) {
        withPaintEffects(runtime, prim, () => drawPathPrimitive(runtime, prim));
      } else {
        drawPathPrimitive(runtime, prim);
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
        state.withScope(() => {
          if (hasTransforms) applyTransforms(context2d, prim.transforms);
          if (hasClip) {
            buildCommandPath(context2d, clip.path.commands);
            context2d.clip(clip.path.fillRule);
          }
          for (const child of prim.children) visited += drawPrimitive(runtime, child);
        });
      } else {
        for (const child of prim.children) visited += drawPrimitive(runtime, child);
      }
      break;
    }
  }

  return visited;
};

/** 在当前绘制运行时下渲染单个场景图元（含动画求值、材质效果、端头箭头与组递归），返回访问到的图元数量 */
export const drawPrimitive = (runtime: CanvasDrawRuntime, inputPrimitive: ScenePrimitive): number => {
  const prevHostId = runtime.hostId;
  const nextHostId = runtime.isResourceContent ? prevHostId : (inputPrimitive.id ?? prevHostId);
  const changedHostId = nextHostId !== prevHostId;
  if (changedHostId) runtime.hostId = nextHostId;

  try {
    let primitive = inputPrimitive;
    if (primitive.type !== 'group' && primitive.type !== 'text') {
      const fillIsContext = typeof primitive.fill === 'object' && primitive.fill.kind === 'contextStroke';
      const strokeIsContext = typeof primitive.stroke === 'object' && primitive.stroke.kind === 'contextStroke';
      if (fillIsContext || strokeIsContext) {
        const resolvedContextStroke = runtime.contextStroke ?? 'none';
        primitive = {
          ...primitive,
          ...(fillIsContext ? { fill: resolvedContextStroke } : {}),
          ...(strokeIsContext ? { stroke: resolvedContextStroke } : {}),
        };
      }
    }

    const { options, context2d, state } = runtime;
    // 在有效时刻应用当前图元的动画轨道（变换、虚线及视觉覆盖）；支持按元素 ID 的独立虚拟时钟，缺省时回退到全局时间与自动播放
    if (primitive.animations !== undefined && primitive.animations.length > 0) {
      const resolution = options.resolvePrimitiveAnimation?.(runtime.hostId);
      const primTime = resolution?.mode === 'at' ? resolution.time : options.time;
      if (resolution?.mode !== 'skip' && primTime !== undefined) {
        return state.withScope(() => {
          const animated = applyPrimitiveAnimations(context2d, primitive, primTime, {
            warn: message => warnUnsupported(options.onWarn, 'animation', message),
            includeNonAutoplay: resolution?.mode === 'at' ? resolution.includeNonAutoplay : false,
            resolveTriggerTime: resolution?.mode === 'at' ? resolution.resolveTriggerTime : undefined,
          });
          return renderPrimitiveBody(runtime, animated);
        });
      }
    }

    return renderPrimitiveBody(runtime, primitive);
  } finally {
    if (changedHostId) runtime.hostId = prevHostId;
  }
};
