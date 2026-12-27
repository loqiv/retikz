import type { IRScene } from '@retikz/core';
import type { InputRenderHost, RendererHost } from '@retikz/render';

import type { InputScene } from '../normalize';
import { isInputScene, normalizeScene } from '../normalize';
import type { SceneInputBindings } from '../runtime';
import { DEFAULT_ID_PREFIX } from '../runtime';
import type { MountOptions } from './view';
import { SceneView } from './view';

/**
 * 从作者输入或完整 IR 挂载场景视图，默认使用 SVG
 * @param container 挂载视图根元素的宿主容器
 * @param source 作者场景输入或完整 Core IR
 * @param options 渲染后端、尺寸、动画与初始事件选项
 * @returns 已挂载的 `SceneView` 视图控制句柄
 */
export function mountSceneView(
  container: Element,
  source: InputScene | IRScene,
  options: MountOptions & { renderer: 'canvas' },
): SceneView<HTMLCanvasElement>;
export function mountSceneView(
  container: Element,
  source: InputScene | IRScene,
  options?: MountOptions & { renderer?: 'svg' },
): SceneView<SVGSVGElement>;
export function mountSceneView(container: Element, source: InputScene | IRScene, options?: MountOptions): SceneView;
export function mountSceneView(
  container: Element,
  source: InputScene | IRScene,
  options: MountOptions = {},
): SceneView {
  let ir: IRScene;
  let bindings: SceneInputBindings | undefined;
  if (isInputScene(source)) {
    const normalized = normalizeScene(source);
    ir = normalized.ir;
    bindings = { contributions: normalized.contributions, runtimeInputs: normalized.runtimeInputs };
  } else {
    ir = source;
  }

  const ownerDocument = container.ownerDocument;
  const { idPrefix = DEFAULT_ID_PREFIX } = options;
  let renderer: InputRenderHost;
  if (options.renderer === 'canvas') {
    const host = ownerDocument.createElement('canvas');
    host.style.objectFit = 'contain';

    renderer = {
      backend: 'canvas',
      host,
      options: { devicePixelRatio: options.canvas?.devicePixelRatio },
    };
  } else {
    const host = ownerDocument.createElementNS('http://www.w3.org/2000/svg', 'svg');
    renderer = { backend: 'svg', host, options: { idPrefix } };
  }

  // 先挂入容器再建立会话首帧，确保 Canvas 首帧可继承容器样式且挂载抛错时不泄漏渲染资源
  container.appendChild(renderer.host);
  try {
    return new SceneView<RendererHost>(ir, options, renderer, bindings);
  } catch (cause) {
    renderer.host.remove();
    throw cause;
  }
}
