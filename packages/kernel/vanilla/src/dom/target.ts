import type {
  InputRendererFactory,
  InputRenderRuntimeConfig,
  RendererFactory,
  RenderTarget,
} from '@retikz/render/runtime';
import { createBuiltinRenderer, createRenderTarget } from '@retikz/render/runtime';

const positiveFiniteOf = (value: number | undefined): number | undefined =>
  value !== undefined && Number.isFinite(value) && value > 0 ? value : undefined;

/** 将编译会话的提交接到已有 DOM 根节点，不创建元素或编译会话 */
export const createDomRenderTarget = (
  renderer: InputRendererFactory,
  configuration: () => InputRenderRuntimeConfig,
  rendererFactory: RendererFactory = createBuiltinRenderer,
): RenderTarget => {
  if (renderer.backend === 'svg') return createRenderTarget({ ...renderer, configuration, rendererFactory });
  const devicePixelRatio =
    positiveFiniteOf(renderer.immutableOptions.devicePixelRatio) ?? positiveFiniteOf(globalThis.devicePixelRatio) ?? 1;
  return createRenderTarget({
    ...renderer,
    configuration,
    rendererFactory,
    immutableOptions: {
      ...renderer.immutableOptions,
      devicePixelRatio,
    },
  });
};
