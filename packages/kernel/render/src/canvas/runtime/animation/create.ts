import { hasSceneAnimations } from '../../../_animation';
import type { InputRenderRuntimeConfig, RenderAnimationConfig, SceneRuntimeSnapshot } from '../../../_runtime';
import { prepareSceneContent } from '../../../_shared';
import type { CanvasImageResolver } from '../surface';
import { CanvasAnimationController } from './controller';
import type { CanvasAnimationState } from './timeline';

type InputCreateCanvasAnimation = {
  host: HTMLCanvasElement;
  snapshot: SceneRuntimeSnapshot;
  animation: RenderAnimationConfig | undefined;
  getImage: CanvasImageResolver;
  onWarn?: InputRenderRuntimeConfig['onWarn'];
};

/** 创建由共享主时钟与按图元虚拟时钟存储驱动的 Canvas 动画控制器 */
export const createCanvasAnimation = (input: InputCreateCanvasAnimation): CanvasAnimationState | undefined => {
  const { host, snapshot, animation, getImage, onWarn } = input;
  if (animation?.enabled === false || animation?.snapshotAt !== undefined) return undefined;
  prepareSceneContent(snapshot.scene);
  if (!hasSceneAnimations(snapshot.scene)) return undefined;

  const controller = new CanvasAnimationController({ host, snapshot, getImage, onWarn });

  try {
    controller.initialize();
  } catch (cause) {
    try {
      controller.dispose();
    } catch {
      // 忽略初始化回滚清理异常，保持原始异常为主错误
    }

    throw cause;
  }

  return controller;
};
