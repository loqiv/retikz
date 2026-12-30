import type { Scene } from '@retikz/core';

import { hitTestCanvasElement, renderCanvasElement } from './emit';
import type { DrawOptions, HitPoint, HitTestOptions } from './emit';

/** 浏览器 `HTMLCanvasElement` 渲染选项 */
export type RenderOptions = DrawOptions & {
  /**
   * 渲染前是否清空整个画布
   * @default true
   */
  clear?: boolean;
};

/**
 * 将已编译的场景渲染到浏览器 `<canvas>` 元素
 * @description 自动按目标画布的物理像素尺寸（`canvas.width × canvas.height`）居中适配场景布局，并默认从宿主计算样式继承 `color` 与 CSS 自定义属性；文本字体按场景图元配置解析（缺省回退 `sans-serif`）。若需高分屏倍率缩放，由调用方先按 `devicePixelRatio` 设置画布缓冲宽高
 * @param canvas 目标 HTML 画布元素，宽高须为正有限数
 * @param scene 已编译的场景对象
 * @param options 清空画布、动画时刻及底层绘制选项
 * @throws 无法获取 2D 上下文、画布或场景布局尺寸非法，或场景资源无效时抛出 `RetikzRenderError`
 */
export const renderToCanvas = (canvas: HTMLCanvasElement, scene: Scene, options: RenderOptions = {}): void => {
  renderCanvasElement(canvas, scene, options);
};

/**
 * 在浏览器环境中对场景执行坐标命中测试，返回最上层带 `id` 的元素 ID
 * @description 未传入 `context2d` 时会懒创建并复用一个离屏画布上下文；在无 `document` 环境中返回 `null`
 * @param scene 待测试的场景对象
 * @param point 场景坐标系中的目标点
 * @param options 可选的 2D 上下文与描边容差配置
 * @returns 命中的元素 ID；未命中或当前环境不可点测时返回 `null`
 */
export const hitTest = (scene: Scene, point: HitPoint, options?: Partial<HitTestOptions>): string | null =>
  hitTestCanvasElement(scene, point, options);
