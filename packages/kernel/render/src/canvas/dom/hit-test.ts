import type { Scene } from '@retikz/core';

import * as canvas from '..';
import type { HitPoint, HitTestOptions } from '..';

let fallbackContext: CanvasRenderingContext2D | null | undefined;

/**
 * 在浏览器环境中对场景执行坐标命中测试，返回最上层带 `id` 的元素 ID
 * @description 未传入 `context2d` 时会懒创建并复用一个离屏画布上下文；在无 `document` 环境中返回 `null`
 * @param scene 待测试的场景对象
 * @param point 场景坐标系中的目标点
 * @param options 可选的 2D 上下文与描边容差配置
 * @returns 命中的元素 ID；未命中或当前环境不可点测时返回 `null`
 */
export const hitTest = (scene: Scene, point: HitPoint, options?: Partial<HitTestOptions>): string | null => {
  if (!options?.context2d && fallbackContext === undefined) {
    fallbackContext = typeof document === 'undefined' ? null : document.createElement('canvas').getContext('2d');
  }
  const context2d = options?.context2d ?? fallbackContext;
  return context2d ? canvas.hitTest(scene, point, { ...options, context2d }) : null;
};
