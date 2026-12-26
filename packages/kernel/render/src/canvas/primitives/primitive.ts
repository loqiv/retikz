import { calculatePathBounds, calculateSceneEllipseBounds } from '@retikz/core';
import type { ScenePrimitive } from '@retikz/core';
import { DEG_TO_RAD } from '@retikz/math';
import type { BoundsRect } from '@retikz/math';

import type { CanvasDrawRuntime } from '../_shared';
import { applyPrimitiveAnimations } from '../animate';
import { fillCurrentPath, strokeCurrentPath, warnUnsupported, withOpacity, withPaintEffects } from '../paint';
import { drawPathArrows } from './arrow';
import { buildCommandPath, buildEllipsePath, buildRectPath } from './path';
import { drawText } from './text';
import { applyTransforms } from './transform';

const ZERO_BBOX: BoundsRect = { x: 0, y: 0, width: 0, height: 0 };

/** 在当前绘制运行时下渲染单个场景图元（含动画求值、材质效果、端头箭头与组递归），返回访问到的图元数量 */
export const drawPrimitive = (inputRuntime: CanvasDrawRuntime, inputPrimitive: ScenePrimitive): number => {
  let visited = 1;
  const { context2d, resources } = inputRuntime;
  const nextHostId = inputRuntime.isResourceContent ? inputRuntime.hostId : (inputPrimitive.id ?? inputRuntime.hostId);
  const runtime: CanvasDrawRuntime =
    nextHostId === inputRuntime.hostId ? inputRuntime : { ...inputRuntime, hostId: nextHostId };
  const { options } = runtime;

  let primitive = inputPrimitive;
  if (primitive.type !== 'group' && primitive.type !== 'text') {
    const fillIsContext = typeof primitive.fill === 'object' && primitive.fill.kind === 'contextStroke';
    const strokeIsContext = typeof primitive.stroke === 'object' && primitive.stroke.kind === 'contextStroke';
    if (fillIsContext || strokeIsContext) {
      const resolvedContextStroke = runtime.contextStroke ?? options.currentColor ?? '#000';
      primitive = {
        ...primitive,
        ...(fillIsContext ? { fill: resolvedContextStroke } : {}),
        ...(strokeIsContext ? { stroke: resolvedContextStroke } : {}),
      };
    }
  }

  context2d.save();
  try {
    // 在有效时刻应用当前图元的动画轨道（变换、虚线及视觉覆盖）；支持按元素 ID 的独立虚拟时钟，缺省时回退到全局时间与自动播放
    if (primitive.animations !== undefined && primitive.animations.length > 0) {
      const resolution = options.resolvePrimitiveAnimation?.(runtime.hostId);
      const primTime = resolution?.mode === 'at' ? resolution.time : options.time;
      if (resolution?.mode !== 'skip' && primTime !== undefined) {
        primitive = applyPrimitiveAnimations(context2d, primitive, primTime, {
          warn: message => warnUnsupported(options.onWarn, 'animation', message),
          includeNonAutoplay: resolution?.mode === 'at' ? resolution.includeNonAutoplay : false,
          resolveTriggerTime: resolution?.mode === 'at' ? resolution.resolveTriggerTime : undefined,
        });
      }
    }

    const prim = primitive;
    switch (prim.type) {
      case 'rect': {
        context2d.lineCap = prim.lineCap ?? 'butt';
        context2d.lineJoin = prim.lineJoin ?? 'miter';
        withPaintEffects(context2d, prim, () => {
          buildRectPath(context2d, prim);
          fillCurrentPath(runtime, prim, prim);
          strokeCurrentPath(runtime, prim, prim);
        });
        break;
      }
      case 'ellipse': {
        context2d.lineCap = prim.lineCap ?? 'butt';
        context2d.lineJoin = prim.lineJoin ?? 'miter';
        const bbox =
          typeof prim.fill === 'object' || typeof prim.stroke === 'object'
            ? calculateSceneEllipseBounds(prim, { ignoreRotate: true })
            : ZERO_BBOX;
        withPaintEffects(context2d, prim, () => {
          const rotate = prim.rotate;
          const drawEllipse = (): void => {
            buildEllipsePath(context2d, prim);
            fillCurrentPath(runtime, prim, bbox);
            strokeCurrentPath(runtime, prim, bbox);
          };
          if (rotate !== undefined && rotate !== 0) {
            context2d.save();
            try {
              context2d.translate(prim.cx, prim.cy);
              context2d.rotate(rotate * DEG_TO_RAD);
              context2d.translate(-prim.cx, -prim.cy);
              drawEllipse();
            } finally {
              context2d.restore();
            }
          } else {
            drawEllipse();
          }
        });
        break;
      }
      case 'path':
        withPaintEffects(context2d, prim, () => {
          buildCommandPath(context2d, prim.commands);
          context2d.lineCap = prim.lineCap ?? 'butt';
          context2d.lineJoin = prim.lineJoin ?? 'miter';

          // 只有资源画笔可能使用几何盒；空路径仍走退化画笔的诊断分支
          const bbox =
            typeof prim.fill === 'object' || typeof prim.stroke === 'object'
              ? (calculatePathBounds(prim.commands) ?? ZERO_BBOX)
              : ZERO_BBOX;
          fillCurrentPath(runtime, prim, bbox);
          strokeCurrentPath(runtime, prim, bbox);
          drawPathArrows(runtime, prim);
        });
        break;
      case 'text':
        withOpacity(context2d, prim.opacity, () => drawText(context2d, prim, options));
        break;
      case 'group': {
        applyTransforms(context2d, prim.transforms);
        if (prim.clipRef !== undefined) {
          const clip = resources.get(prim.clipRef);
          if (clip !== undefined && clip.kind === 'clip') {
            buildCommandPath(context2d, clip.path.commands);
            context2d.clip(clip.path.fillRule);
          }
        }

        for (const child of prim.children) visited += drawPrimitive(runtime, child);
        break;
      }
    }
  } finally {
    context2d.restore();
  }

  return visited;
};
