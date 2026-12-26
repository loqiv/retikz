import {
  calculateArrowMarkerTransforms,
  calculatePathBounds,
  calculateSceneEllipseBounds,
  getPathArrowPlacement,
} from '@retikz/core';
import type { CompiledArrowEnd, PathArrowPlacement, Scene, ScenePrimitive, TextPrimitive } from '@retikz/core';
import { DEG_TO_RAD } from '@retikz/math';
import type { BoundsRect } from '@retikz/math';

import {
  countScenePrimitiveOccurrences,
  firstLineDy,
  getSceneResourceMap,
  RenderTracePhase,
  RenderTraceUnit,
} from '../_shared';
import { applyPrimitiveAnimations } from './animate';
import { applySceneCamera } from './camera';
import type { CanvasDrawState, SceneDrawOptions } from './draw-paint';
import {
  fillCurrentPath,
  resolveColor,
  strokeCurrentPath,
  warnUnsupported,
  withOpacity,
  withPaintEffects,
} from './draw-paint';
import { applyClip, applyTransform, buildPath, roundedRectPath } from './path-geometry';
import type { DrawOptions } from './types';

const ZERO_BBOX: BoundsRect = { x: 0, y: 0, width: 0, height: 0 };

const getFontFamily = (fontFamily: string | undefined, options: SceneDrawOptions): string => {
  if (typeof fontFamily === 'string' && fontFamily.trim().length > 0) return fontFamily;
  if (typeof options.defaultFontFamily === 'string' && options.defaultFontFamily.trim().length > 0) {
    return options.defaultFontFamily;
  }

  return 'sans-serif';
};

const buildFont = (
  fontSize: number,
  fontFamily: string | undefined,
  fontWeight: string | number | undefined,
  fontStyle: string | undefined,
  options: SceneDrawOptions,
): string =>
  [fontStyle, fontWeight, `${fontSize}px`, getFontFamily(fontFamily, options)]
    .filter(part => part !== undefined && part !== '')
    .join(' ');

const drawText = (ctx: CanvasRenderingContext2D, p: TextPrimitive, options: SceneDrawOptions): void => {
  ctx.font = buildFont(p.fontSize, p.fontFamily, p.fontWeight, p.fontStyle, options);
  ctx.textAlign = p.align === 'middle' ? 'center' : p.align;
  ctx.textBaseline = p.baseline;

  // 确定 fill 基线：缺省 #000（与 SVG 文本省略 fill 时的默认黑一致），避免继承上一个 prim 残留的脏 fillStyle
  ctx.fillStyle = '#000000';
  if (p.fill !== undefined && p.fill !== 'none') ctx.fillStyle = resolveColor(p.fill, options) ?? p.fill;

  const offset = firstLineDy(p);
  p.lines.forEach((line, index) => {
    const shouldRestore =
      line.opacity !== undefined ||
      line.fontSize !== undefined ||
      line.fontFamily !== undefined ||
      line.fontWeight !== undefined ||
      line.fontStyle !== undefined ||
      line.fill !== undefined;
    const drawLine = (): void => {
      if (line.opacity !== undefined) ctx.globalAlpha *= line.opacity;
      if (
        line.fontSize !== undefined ||
        line.fontFamily !== undefined ||
        line.fontWeight !== undefined ||
        line.fontStyle !== undefined
      ) {
        ctx.font = buildFont(
          line.fontSize ?? p.fontSize,
          line.fontFamily ?? p.fontFamily,
          line.fontWeight ?? p.fontWeight,
          line.fontStyle ?? p.fontStyle,
          options,
        );
      }

      if (line.fill !== undefined && line.fill !== 'none')
        ctx.fillStyle = resolveColor(line.fill, options) ?? line.fill;
      if ((line.fill ?? p.fill) !== 'none') {
        ctx.fillText(line.text, p.x, p.y + (index === 0 ? offset : offset + index * p.lineHeight));
      }
    };

    if (shouldRestore) {
      ctx.save();
      try {
        drawLine();
      } finally {
        ctx.restore();
      }
    } else {
      drawLine();
    }
  });
};

/** 按 SVG `<marker>` 的 `markerUnits=strokeWidth` 与非等比拉伸语义在路径端点沿切线绘制箭头 marker，并叠加 `spec.opacity` */
const drawArrowMarker = (
  state: CanvasDrawState,
  spec: CompiledArrowEnd,
  placement: PathArrowPlacement,
  path: Extract<ScenePrimitive, { type: 'path' }>,
): void => {
  const { ctx } = state;
  const strokeWidth = path.strokeWidth ?? 1;
  ctx.save();
  try {
    if (spec.opacity !== undefined) ctx.globalAlpha *= spec.opacity;

    // marker 在独立坐标系渲染（如 SVG defs marker），描边样式不继承 path 的 lineCap / lineJoin
    ctx.lineCap = 'butt';
    ctx.lineJoin = 'miter';
    for (const transform of calculateArrowMarkerTransforms(spec, placement, strokeWidth)) {
      applyTransform(ctx, transform);
    }

    const markerState: CanvasDrawState = {
      ...state,
      options: { ...state.options, isResourceContent: true, contextStroke: path.stroke },
    };
    for (const prim of spec.marker) drawPrim(markerState, prim);
  } finally {
    ctx.restore();
  }
};

const drawPathArrows = (state: CanvasDrawState, primitive: Extract<ScenePrimitive, { type: 'path' }>): void => {
  if (!primitive.arrowStart && !primitive.arrowEnd) return;

  const strokeWidth = primitive.strokeWidth ?? 1;
  if (!(strokeWidth > 0)) return;
  if (primitive.arrowStart) {
    const placement = getPathArrowPlacement(primitive.commands, 'start');
    if (placement) drawArrowMarker(state, primitive.arrowStart, placement, primitive);
  }

  if (primitive.arrowEnd) {
    const placement = getPathArrowPlacement(primitive.commands, 'end');
    if (placement) drawArrowMarker(state, primitive.arrowEnd, placement, primitive);
  }
};

const drawPrim = (inputState: CanvasDrawState, inputPrimitive: ScenePrimitive): void => {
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
          roundedRectPath(ctx, prim);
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
          const shouldRestore = prim.rotate !== undefined && prim.rotate !== 0;
          const drawEllipse = (): void => {
            ctx.beginPath();
            ctx.ellipse(prim.cx, prim.cy, prim.rx, prim.ry, 0, 0, Math.PI * 2);
            fillCurrentPath(state, prim, bbox);
            strokeCurrentPath(state, prim, bbox);
          };
          if (shouldRestore) {
            ctx.save();
            try {
              ctx.translate(prim.cx, prim.cy);
              ctx.rotate(prim.rotate! * DEG_TO_RAD);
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
          buildPath(ctx, prim.commands);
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
        if (prim.transforms !== undefined) {
          for (const transform of prim.transforms) applyTransform(ctx, transform);
        }
        if (prim.clipRef !== undefined) {
          const clip = resources.get(prim.clipRef);
          if (clip !== undefined && clip.kind === 'clip') applyClip(ctx, clip.path);
        }

        for (const child of prim.children) drawPrim(state, child);
        break;
      }
    }
  } finally {
    ctx.restore();
  }
};

/**
 * 将已编译的场景直接绘制到宿主提供的 Canvas 2D 上下文
 * @description 调用前需由宿主完成坐标系缩放与清空画布；不支持的绘制或动画能力会通过 `options.warnUnsupported` 告警并跳过，不影响其余图元绘制
 * @param context 目标 Canvas 2D 绘图上下文
 * @param scene 已编译的场景对象
 * @param options 颜色、字体、图片、离屏画布、动画时刻与追踪配置
 * @throws 场景引用了缺失的绘制或裁剪资源时抛出 `RetikzRenderError`
 */
export const drawScene = (context: CanvasRenderingContext2D, scene: Scene, options: DrawOptions = {}): void => {
  const state: CanvasDrawState = {
    ctx: context,
    options,
    resources: getSceneResourceMap(scene),
    gradientPatterns: new Map(),
    tilePatterns: new Map(),
    drawPrimitive: drawPrim,
  };

  // 镜头：给定 time 且 scene 根有 viewBox track 时，先叠一层取景变换（包住全部 prim）
  const rootAnimationTime = options.rootAnimationTime ?? options.time;
  const hasCamera = rootAnimationTime !== undefined && scene.animations.some(t => t.property === 'viewBox');
  if (hasCamera) {
    context.save();
    try {
      applySceneCamera(context, scene, rootAnimationTime);
      for (const primitive of scene.primitives) drawPrim(state, primitive);
    } finally {
      context.restore();
    }
  } else {
    for (const primitive of scene.primitives) drawPrim(state, primitive);
  }

  if (options.trace !== undefined) {
    const visited = countScenePrimitiveOccurrences(scene.primitives);
    try {
      options.trace({
        owner: 'kernel/render/canvas',
        phase: RenderTracePhase.Commit,
        unit: RenderTraceUnit.ScenePrimitive,
        outcome: 'full',
        visited,
        reused: 0,
        changed: visited,
      });
    } catch {
      /* 观测失败不影响绘制结果 */
    }
  }
};
