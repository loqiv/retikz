import { calculateArrowMarkerTransforms, calculateSceneTextBounds, getPathArrowPlacement } from '@retikz/core';
import type { PaintValue, Scene, ScenePrimitive } from '@retikz/core';

import { getSceneResourceMap } from '../../_shared';
import type { PrimitiveAnimationResolution } from './_shared';
import { applyPrimitiveAnimations, applySceneCamera } from './animate';
import { applyTransforms, buildCommandPath, buildEllipsePath, buildRectPath } from './primitives';

/** 命中测试坐标点（场景坐标系） */
export type HitPoint = {
  /** 场景横坐标 */
  x: number;
  /** 场景纵坐标 */
  y: number;
};

/** 命中测试配置 */
export type HitTestOptions = {
  /**
   * 描边命中容差（绘图坐标单位）
   * @description 指定描边命中判定的半宽（总判定宽度为 `2 * strokeTolerance`）；省略时取图元 `strokeWidth / 2`
   */
  strokeTolerance?: number;
  /** 用于构建路径并执行点测的宿主 2D 绘图上下文 */
  context2d: CanvasRenderingContext2D;
  /** 可选动画采样时刻（毫秒）；传入时按该时刻的变换后几何执行点测 */
  time?: number;
  /** 场景根镜头动画的独立采样时刻（毫秒）；省略时复用 `time` */
  rootAnimationTime?: number;
  /** 是否允许场景根镜头采样 `manual` 触发轨道 */
  includeManualCamera?: boolean;
  /** 按场景根镜头非自动播放触发器键解析有效采样时刻 */
  resolveCameraTriggerTime?: (triggerKey: string) => number | undefined;
  /** 按图元 ID 解析独立动画采样模式与时刻 */
  resolvePrimitiveAnimation?: (id: string | undefined) => PrimitiveAnimationResolution;
};

/** 在当前变换下构建图元点测路径；文本使用基础契约的已度量矩形 */
const buildPrimPath = (context2d: CanvasRenderingContext2D, prim: ScenePrimitive): boolean => {
  switch (prim.type) {
    case 'rect':
      buildRectPath(context2d, prim);
      return true;
    case 'ellipse':
      buildEllipsePath(context2d, prim, true);
      return true;
    case 'path':
      buildCommandPath(context2d, prim.commands);
      return true;
    case 'text': {
      const bounds = calculateSceneTextBounds(prim);
      context2d.beginPath();
      context2d.rect(bounds.x, bounds.y, bounds.width, bounds.height);
      return true;
    }
    case 'group':
      return false;
  }
};

/** 在当前变换栈下对单图元先测填充区再测描边线；描边判定按 `2 * (strokeTolerance ?? strokeWidth / 2)` 设置 `lineWidth` */
const hitPrim = (
  context2d: CanvasRenderingContext2D,
  prim: ScenePrimitive,
  point: HitPoint,
  strokeTolerance: number | undefined,
): boolean => {
  if (!buildPrimPath(context2d, prim)) return false;

  const hasFill =
    prim.type === 'group'
      ? false
      : prim.type === 'text'
        ? prim.lines.some(line => (line.fill ?? prim.fill) !== 'none')
        : prim.fill !== undefined && prim.fill !== 'none';
  if (hasFill && context2d.isPointInPath(point.x, point.y, prim.type === 'path' ? prim.fillRule : undefined))
    return true;
  if (prim.type === 'text' || prim.type === 'group') return false;

  const hasStroke =
    prim.stroke !== undefined && prim.stroke !== 'none' && (prim.strokeWidth === undefined || prim.strokeWidth > 0);
  if (!hasStroke) return false;

  const halfWidth = strokeTolerance ?? (prim.strokeWidth ?? 1) / 2;
  if (!(halfWidth > 0)) return false;

  context2d.save();
  try {
    context2d.lineWidth = 2 * halfWidth;
    context2d.lineCap = prim.lineCap ?? 'butt';
    context2d.lineJoin = prim.lineJoin ?? 'miter';
    context2d.setLineDash(prim.dashPattern ?? []);
    context2d.lineDashOffset = prim.dashOffset ?? 0;

    return context2d.isPointInStroke(point.x, point.y);
  } finally {
    context2d.restore();
  }
};

/**
 * 在场景坐标系中执行 Canvas 命中测试，返回最上层带有 `id` 的图元或其祖先 ID
 * @description 按渲染逆序（后绘制的在上）遍历场景，依次检测填充区与描边区，跳过 `pointerEvents: 'none'` 及其子树
 * @param scene 待测试的场景对象
 * @param point 场景坐标系中的目标点
 * @param options 2D 绘图上下文与可选描边容差配置
 * @returns 命中的元素 ID；空白区域返回 `null`
 * @throws 场景引用了无效的资源内容时抛出 `RetikzRenderError`
 */
export const hitTest = (scene: Scene, point: HitPoint, options: HitTestOptions): string | null => {
  const resourceMap = getSceneResourceMap(scene);
  const { context2d, strokeTolerance, time, includeManualCamera, resolveCameraTriggerTime, resolvePrimitiveAnimation } =
    options;
  const rootAnimationTime = options.rootAnimationTime ?? time;
  const noopWarn = () => undefined;

  // 按渲染逆序从上往下测试，命中即返回最近的带 ID 祖先
  const hitTestPrimitive = (
    inputPrim: ScenePrimitive,
    nearestId: string | undefined,
    isResourceContent = false,
    contextStroke?: PaintValue,
  ): string | null => {
    if (inputPrim.pointerEvents === 'none') return null;

    let resolvedInputPrim = inputPrim;
    if (resolvedInputPrim.type !== 'group' && resolvedInputPrim.type !== 'text') {
      const fillIsContext =
        typeof resolvedInputPrim.fill === 'object' && resolvedInputPrim.fill.kind === 'contextStroke';
      const strokeIsContext =
        typeof resolvedInputPrim.stroke === 'object' && resolvedInputPrim.stroke.kind === 'contextStroke';
      if (fillIsContext || strokeIsContext) {
        const inherited = contextStroke ?? 'none';
        resolvedInputPrim = {
          ...resolvedInputPrim,
          ...(fillIsContext ? { fill: inherited } : {}),
          ...(strokeIsContext ? { stroke: inherited } : {}),
        };
      }
    }

    const selfId = isResourceContent ? nearestId : (resolvedInputPrim.id ?? nearestId);
    const resolution =
      resolvedInputPrim.animations !== undefined && resolvedInputPrim.animations.length > 0
        ? resolvePrimitiveAnimation?.(selfId)
        : undefined;
    const primTime = resolution?.mode === 'at' ? resolution.time : time;
    const shouldAnimate =
      resolvedInputPrim.animations !== undefined &&
      resolvedInputPrim.animations.length > 0 &&
      resolution?.mode !== 'skip' &&
      primTime !== undefined;

    const testBody = (prim: ScenePrimitive): string | null => {
      if (prim.type === 'group') {
        context2d.save();
        try {
          applyTransforms(context2d, prim.transforms);
          const resource = prim.clipRef !== undefined ? resourceMap.get(prim.clipRef) : undefined;
          if (resource?.kind === 'clip') {
            buildCommandPath(context2d, resource.path.commands);
            if (!context2d.isPointInPath(point.x, point.y, resource.path.fillRule)) return null;
          }

          for (let i = prim.children.length - 1; i >= 0; i--) {
            const result = hitTestPrimitive(prim.children[i], selfId, isResourceContent, contextStroke);
            if (result !== null) return result;
          }

          return null;
        } finally {
          context2d.restore();
        }
      }

      if (selfId === undefined) return null;

      if (prim.type === 'path' && (prim.arrowEnd !== undefined || prim.arrowStart !== undefined)) {
        const arrowStrokeWidth = prim.strokeWidth ?? 1;
        if (arrowStrokeWidth > 0) {
          const hitArrow = (spec: typeof prim.arrowEnd, end: 'start' | 'end'): string | null => {
            if (!spec) return null;
            const placement = getPathArrowPlacement(prim.commands, end);
            if (!placement) return null;
            context2d.save();
            try {
              applyTransforms(context2d, calculateArrowMarkerTransforms(spec, placement, arrowStrokeWidth));
              for (let index = spec.marker.length - 1; index >= 0; index--) {
                const result = hitTestPrimitive(spec.marker[index], selfId, true, prim.stroke);
                if (result !== null) return result;
              }
              return null;
            } finally {
              context2d.restore();
            }
          };

          const endResult = hitArrow(prim.arrowEnd, 'end');
          if (endResult !== null) return endResult;
          const startResult = hitArrow(prim.arrowStart, 'start');
          if (startResult !== null) return startResult;
        }
      }
      return hitPrim(context2d, prim, point, strokeTolerance) ? selfId : null;
    };

    if (!shouldAnimate) return testBody(resolvedInputPrim);

    context2d.save();
    try {
      const animated = applyPrimitiveAnimations(context2d, resolvedInputPrim, primTime, {
        warn: noopWarn,
        includeNonAutoplay: resolution?.mode === 'at' ? resolution.includeNonAutoplay : false,
        resolveTriggerTime: resolution?.mode === 'at' ? resolution.resolveTriggerTime : undefined,
        geometryOnly: true,
      });
      return testBody(animated);
    } finally {
      context2d.restore();
    }
  };

  const hasCamera = rootAnimationTime !== undefined && scene.animations.some(track => track.property === 'viewBox');
  context2d.save();
  try {
    // 复位宿主已有变换矩阵，确保在场景坐标系内执行点测且不污染调用方状态
    const setTransform = (
      context2d as { setTransform?: (a: number, b: number, c: number, d: number, e: number, f: number) => void }
    ).setTransform;
    if (typeof setTransform === 'function') setTransform.call(context2d, 1, 0, 0, 1, 0, 0);
    if (hasCamera) {
      applySceneCamera(context2d, scene, rootAnimationTime, includeManualCamera, resolveCameraTriggerTime);
    }
    for (let i = scene.primitives.length - 1; i >= 0; i--) {
      const result = hitTestPrimitive(scene.primitives[i], undefined);
      if (result !== null) return result;
    }
    return null;
  } finally {
    context2d.restore();
  }
};
