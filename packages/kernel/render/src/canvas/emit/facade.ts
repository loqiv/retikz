import type { Scene } from '@retikz/core';

import type { DrawOptions } from './_shared';
import { drawScene as drawSceneInternal } from './draw-scene';
import { hitTest as hitTestInternal } from './hit-test';
import type { HitPoint, HitTestOptions } from './hit-test';

/**
 * 将已编译的场景直接绘制到宿主提供的 Canvas 2D 上下文
 * @description 调用前需由宿主完成坐标系缩放与清空画布；不支持的绘制或动画能力会通过 `options.onWarn` 告警并跳过，不影响其余图元绘制
 * @param context2d 目标 Canvas 2D 绘图上下文
 * @param scene 已编译的场景对象
 * @param options 颜色、图片、离屏画布、动画时刻与追踪配置
 * @throws 场景引用了缺失的绘制或裁剪资源时抛出 `RetikzRenderError`
 */
export const drawScene = (context2d: CanvasRenderingContext2D, scene: Scene, options: DrawOptions = {}): void => {
  drawSceneInternal(context2d, scene, options);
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
export const hitTest = (scene: Scene, point: HitPoint, options: HitTestOptions): string | null =>
  hitTestInternal(scene, point, options);
