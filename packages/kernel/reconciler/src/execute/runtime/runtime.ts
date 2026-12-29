import { resolveCompositeInputScope, resolveTheme } from '@retikz/core';
import type { CanonicalTheme, IRScene } from '@retikz/core';

import { CompileProvenanceTracker } from '../provenance';
import type { CompileOptions, ExecuteOptions } from '../types';
import { createSharedCompileContext } from './context';
import type { CompileContext } from './context';
import { CompositeCompileState, createCompileEnvironment, createWorkspaceCompileState } from './state';
import type { CompileState } from './state';
import { createCachedTextMeasurer } from './text-cache';

/** 一次树编译的稳定环境与可变执行状态 */
export type CompileRuntime = {
  /** 当前编译拥有的状态 */
  state: CompileState;
  /** 编译期间不修改的输入环境 */
  context: CompileContext;
};

/** 创建根树 Runtime，每次调用建立独立工作区与组件会话 */
export const createCompileRuntime = (
  ir: IRScene,
  options: Omit<CompileOptions, 'onWarn'>,
  executeOptions: ExecuteOptions = {},
  shared = createSharedCompileContext(options),
  deferPathTargets?: (prepare: () => void) => void,
  resolvedTheme?: CanonicalTheme,
): CompileRuntime => {
  const theme = resolvedTheme ?? resolveTheme(ir.theme, ['theme'], shared.registries.themeRegistry);

  return {
    context: {
      ...shared,
      deferPathTargets,
      host: { ...shared.host, measureText: createCachedTextMeasurer(shared.host.measureText) },
      compositeInputs: resolveCompositeInputScope(ir, options.compositeInputs),
      theme,
      padding: options.padding,
      shouldCaptureArtifacts: executeOptions.shouldCaptureArtifacts === true,
    },
    state: {
      composite: new CompositeCompileState(),
      ...createCompileEnvironment(createWorkspaceCompileState(shared), {
        provenanceTracker: executeOptions.shouldCaptureProvenance === true ? new CompileProvenanceTracker() : undefined,
      }),
    },
  };
};
