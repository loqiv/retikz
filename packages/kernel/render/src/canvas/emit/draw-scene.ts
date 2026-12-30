import type { Scene } from '@retikz/core';

import { getSceneResourceMap, reportFullRenderTrace } from '../../_shared';
import { createCanvasDrawRuntime } from './_shared';
import type { CanvasDrawEnv, InternalDrawOptions } from './_shared';
import { applySceneCamera } from './animate';
import { drawPrimitive } from './primitives';

/** 将已编译的场景绘制到 2D 上下文（包内支持虚拟时钟覆盖；公开入口在 `canvas/index.ts` 收窄为 `DrawOptions`） */
export const drawScene = (
  context2d: CanvasRenderingContext2D,
  scene: Scene,
  options: InternalDrawOptions = {},
): void => {
  const env: CanvasDrawEnv = { options, resources: getSceneResourceMap(scene) };
  const runtime = createCanvasDrawRuntime(env, context2d, drawPrimitive);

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

  reportFullRenderTrace(options.trace, 'kernel/render/canvas', visited);
};
