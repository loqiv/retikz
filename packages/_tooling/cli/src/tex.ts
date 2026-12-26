import type { TexLowerer } from '@retikz/core';

import { RetikzCliError, RetikzCliErrorCode } from './core/error.js';

/** CLI 侧接收的轻量 TeX 降级诊断摘要 */
export type CliTexDiagnostic = Readonly<{
  kind: string;
  source: string;
  message: string;
}>;

/** 仅在请求公式或探测环境时加载可选 peer；与安装包使用同一解析与初始化路径 */
export const loadTex = async (onDiagnostic?: (diagnostic: CliTexDiagnostic) => void): Promise<TexLowerer> => {
  try {
    const { createMathJaxLowerTex } = await import('@retikz/tex');
    return await createMathJaxLowerTex({ profile: 'math', onDiagnostic });
  } catch (cause) {
    const reason = cause instanceof Error ? cause.message : String(cause);
    throw new RetikzCliError({
      code: RetikzCliErrorCode.Default,
      message: 'Cannot initialize TeX. Install compatible @retikz/tex and mathjax-full packages. ' + reason,
      details: { receiptCode: 'TEX_UNAVAILABLE', exitCode: 4 },
      cause,
    });
  }
};
