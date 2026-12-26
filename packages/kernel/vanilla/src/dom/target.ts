import type { InputRenderHost, InputRenderRuntimeConfig, RenderTarget } from '@retikz/render';
import { createRenderTarget } from '@retikz/render';

const positiveFiniteOf = (value: number | undefined): number | undefined =>
  value !== undefined && Number.isFinite(value) && value > 0 ? value : undefined;

/** 将编译会话的提交接到已有 DOM 根节点，不创建元素或编译会话 */
export const createDomRenderTarget = (
  renderer: InputRenderHost,
  configuration: () => InputRenderRuntimeConfig,
): RenderTarget => {
  if (renderer.backend === 'svg') return createRenderTarget({ ...renderer, configuration });
  const devicePixelRatio =
    positiveFiniteOf(renderer.options?.devicePixelRatio) ?? positiveFiniteOf(globalThis.devicePixelRatio) ?? 1;
  return createRenderTarget({
    ...renderer,
    configuration,
    options: {
      ...renderer.options,
      devicePixelRatio,
    },
  });
};
