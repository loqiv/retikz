import type { ReconcilerDiagnostic } from '@retikz/reconciler';
import type { InputRenderHost, InputRenderRuntimeConfig, RenderTarget, RenderWarning } from '@retikz/render';
import { createRenderTarget } from '@retikz/render';

const positiveFiniteOf = (value: number | undefined): number | undefined =>
  value !== undefined && Number.isFinite(value) && value > 0 ? value : undefined;

/** 将渲染后端降级告警归一化为结构化协调器诊断 */
export const toRenderWarningDiagnostic = (warning: RenderWarning): ReconcilerDiagnostic => ({
  code: 'RENDER_WARNING',
  phase: 'render',
  severity: 'warning',
  message: warning.message,
  owner: `kernel/render/${warning.backend}`,
  cause: warning,
});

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
