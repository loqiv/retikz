import { calculatePathBounds, calculateSceneEllipseBounds } from '@retikz/core';
import type { ScenePrimitive } from '@retikz/core';
import { DEG_TO_RAD } from '@retikz/math';
import type { BoundsRect } from '@retikz/math';

import { applyPrimitiveAnimations } from '../animate';
import { fillCurrentPath, strokeCurrentPath, warnUnsupported, withOpacity, withPaintEffects } from '../paint';
import type { CanvasDrawState } from '../paint';
import { drawPathArrows } from './arrow';
import { applyClip, applyTransforms, buildCommandPath, buildEllipsePath, buildRectPath } from './path';
import { drawText } from './text';

const ZERO_BBOX: BoundsRect = { x: 0, y: 0, width: 0, height: 0 };

/** 在当前绘制状态下渲染单个场景图元（含动画求值、材质效果、端头箭头与组递归），返回访问到的图元数量 */
export const drawPrimitive = (inputState: CanvasDrawState, inputPrimitive: ScenePrimitive): number => {
  let visited = 1;
  const { ctx, resources } = inputState;
  const nextHostId = inputState.options.isResourceContent
    ? inputState.options.hostId
    : (inputPrimitive.id ?? inputState.options.hostId);
  const state: CanvasDrawState =
    nextHostId === inputState.options.hostId
      ? inputState
      : { ...inputState, options: { ...inputState.options, hostId: nextHostId } };
  const { options } = state;

  let primitive = inputPrimitive;
  if (primitive.type !== 'group' && primitive.type !== 'text') {
    const fillIsContext = typeof primitive.fill === 'object' && primitive.fill.kind === 'contextStroke';
    const strokeIsContext = typeof primitive.stroke === 'object' && primitive.stroke.kind === 'contextStroke';
    if (fillIsContext || strokeIsContext) {
      const resolvedContextStroke = options.contextStroke ?? options.currentColor ?? '#000';
      primitive = {
        ...primitive,
        ...(fillIsContext ? { fill: resolvedContextStroke } : {}),
        ...(strokeIsContext ? { stroke: resolvedContextStroke } : {}),
      };
    }
  }

  ctx.save();
  try {
    // 在有效时刻应用当前图元的动画轨道（变换、虚线及视觉覆盖）；支持按元素 ID 的独立虚拟时钟，缺省时回退到全局时间与自动播放
    if (primitive.animations !== undefined && primitive.animations.length > 0) {
      const resolution = options.resolvePrimitiveAnimation?.(options.hostId);
      const primTime = resolution?.mode === 'at' ? resolution.time : options.time;
      if (resolution?.mode !== 'skip' && primTime !== undefined) {
        primitive = applyPrimitiveAnimations(ctx, primitive, primTime, {
          warn: message => warnUnsupported(options, 'animation', message),
          includeNonAutoplay: resolution?.mode === 'at' ? resolution.includeNonAutoplay : false,
        });
      }
    }

    const prim = primitive;
    switch (prim.type) {
      case 'rect': {
        ctx.lineCap = prim.lineCap ?? 'butt';
        ctx.lineJoin = prim.lineJoin ?? 'miter';
        withPaintEffects(state, prim, () => {
          buildRectPath(ctx, prim);
          fillCurrentPath(state, prim, prim);
          strokeCurrentPath(state, prim, prim);
        });
        break;
      }
      case 'ellipse': {
        ctx.lineCap = prim.lineCap ?? 'butt';
        ctx.lineJoin = prim.lineJoin ?? 'miter';
        const bbox =
          typeof prim.fill === 'object' || typeof prim.stroke === 'object'
            ? calculateSceneEllipseBounds(prim, { ignoreRotate: true })
            : ZERO_BBOX;
        withPaintEffects(state, prim, () => {
          const rotate = prim.rotate;
          const drawEllipse = (): void => {
            buildEllipsePath(ctx, prim);
            fillCurrentPath(state, prim, bbox);
            strokeCurrentPath(state, prim, bbox);
          };
          if (rotate !== undefined && rotate !== 0) {
            ctx.save();
            try {
              ctx.translate(prim.cx, prim.cy);
              ctx.rotate(rotate * DEG_TO_RAD);
              ctx.translate(-prim.cx, -prim.cy);
              drawEllipse();
            } finally {
              ctx.restore();
            }
          } else {
            drawEllipse();
          }
        });
        break;
      }
      case 'path':
        withPaintEffects(state, prim, () => {
          buildCommandPath(ctx, prim.commands);
          ctx.lineCap = prim.lineCap ?? 'butt';
          ctx.lineJoin = prim.lineJoin ?? 'miter';

          // 只有资源画笔可能使用几何盒；空路径仍走退化画笔的诊断分支
          const bbox =
            typeof prim.fill === 'object' || typeof prim.stroke === 'object'
              ? (calculatePathBounds(prim.commands) ?? ZERO_BBOX)
              : ZERO_BBOX;
          fillCurrentPath(state, prim, bbox);
          strokeCurrentPath(state, prim, bbox);
          drawPathArrows(state, prim);
        });
        break;
      case 'text':
        withOpacity(ctx, prim.opacity, () => drawText(ctx, prim, options));
        break;
      case 'group': {
        applyTransforms(ctx, prim.transforms);
        if (prim.clipRef !== undefined) {
          const clip = resources.get(prim.clipRef);
          if (clip !== undefined && clip.kind === 'clip') applyClip(ctx, clip.path);
        }

        for (const child of prim.children) visited += drawPrimitive(state, child);
        break;
      }
    }
  } finally {
    ctx.restore();
  }

  return visited;
};
