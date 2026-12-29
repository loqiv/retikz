import type { Scene } from '@retikz/core';

import { getSceneResourceMap, RenderTracePhase, RenderTraceUnit } from '../../_shared';
import type { CanvasDrawRuntime, DrawOptions, InternalDrawOptions } from './_shared';
import { applySceneCamera } from './animate';
import { drawPrimitive } from './primitives';
import { createCanvasStateTracker } from './state';

/** 带内部虚拟时钟覆盖能力的 Canvas 场景绘制入口（包内供 Canvas 运行时与测试消费） */
export const drawSceneWithClock = (
  context2d: CanvasRenderingContext2D,
  scene: Scene,
  options: InternalDrawOptions = {},
): void => {
  const runtime: CanvasDrawRuntime = {
    context2d,
    state: createCanvasStateTracker(context2d),
    options,
    resources: getSceneResourceMap(scene),
    gradientPatternCache: new Map(),
    gradientMetaCache: new Map(),
    tilePatternCache: new Map(),
    drawPrimitive,
  };

  // 镜头：给定 time 且 scene 根有 viewBox track 时，先叠一层取景变换（包住全部图元）
  const rootAnimationTime = options.rootAnimationTime ?? options.time;
  const hasCamera = rootAnimationTime !== undefined && scene.animations.some(t => t.property === 'viewBox');
  let visited = 0;
  if (scene.primitives.length > 0) {
    // 外围以单次 save/restore 保护调用方传入的宿主上下文状态与变换
    context2d.save();
    try {
      if (hasCamera) {
        applySceneCamera(
          context2d,
          scene,
          rootAnimationTime,
          options.includeManualCamera,
          options.resolveCameraTriggerTime,
        );
      }
      for (const primitive of scene.primitives) visited += drawPrimitive(runtime, primitive);
    } finally {
      context2d.restore();
    }
  }

  if (options.trace !== undefined) {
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

/**
 * 将已编译的场景直接绘制到宿主提供的 Canvas 2D 上下文
 * @description 调用前需由宿主完成坐标系缩放与清空画布；不支持的绘制或动画能力会通过 `options.onWarn` 告警并跳过，不影响其余图元绘制
 * @param context2d 目标 Canvas 2D 绘图上下文
 * @param scene 已编译的场景对象
 * @param options 颜色、字体、图片、离屏画布、动画时刻与追踪配置
 * @throws 场景引用了缺失的绘制或裁剪资源时抛出 `RetikzRenderError`
 */
export const drawScene = (context2d: CanvasRenderingContext2D, scene: Scene, options: DrawOptions = {}): void => {
  drawSceneWithClock(context2d, scene, options);
};
