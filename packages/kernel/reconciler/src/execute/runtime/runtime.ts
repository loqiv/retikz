import { resolveCompositeInputScope, resolveTheme } from '@retikz/core';
import type { CanonicalTheme, IRScene } from '@retikz/core';

import { CompileProvenanceTracker } from '../provenance';
import type { CompileOptions, ExecuteOptions } from '../types';
import { buildSharedCompileEnv } from './context';
import type { ExecutionCompileContext, SharedCompileEnv } from './context';
import { CompositeCompileState, createCompileEnvironment, createWorkspaceCompileState } from './state';
import type { CompileState } from './state';
import { createCachedTextMeasurer } from './text-cache';

/** 一次树编译的只读根环境、执行上下文与可变执行状态 */
export type CompileRuntime = {
  /** 本次编译期间恒定不变的只读根环境（注册表、宿主服务、舍入与深度限制） */
  readonly env: SharedCompileEnv;
  /** 本次执行及隔离试算可按子树派生的执行上下文 */
  readonly context: ExecutionCompileContext;
  /** 当前编译拥有的可变执行状态 */
  readonly state: CompileState;
};

/** 创建根树编译运行时时的可选执行与复用参数 */
export type CreateCompileRuntimeOptions = ExecuteOptions & {
  /** 跨次复用的共享只读编译环境；省略时按本次 `options` 构建 */
  shared?: SharedCompileEnv;
  /** 仅增量挂载候选收集，发布成功后才启动 */
  deferPathTargets?: (prepare: () => void) => void;
  /** 场景根级已解析主题缓存，避免增量更新重复解析 */
  resolvedTheme?: CanonicalTheme;
};

/** 创建根树 Runtime，每次调用建立独立工作区与组件会话 */
export const createCompileRuntime = (
  ir: IRScene,
  options: Omit<CompileOptions, 'onWarn'>,
  runtimeOptions: CreateCompileRuntimeOptions = {},
): CompileRuntime => {
  const {
    shared = buildSharedCompileEnv(options),
    deferPathTargets,
    resolvedTheme,
    shouldCaptureArtifacts,
    shouldCaptureProvenance,
  } = runtimeOptions;
  const { themeRegistry, compositeRegistry } = shared.registries;
  const theme = resolvedTheme ?? resolveTheme(ir.theme, ['theme'], themeRegistry, compositeRegistry);

  return {
    env: {
      ...shared,
      host: { ...shared.host, measureText: createCachedTextMeasurer(shared.host.measureText) },
    },
    context: {
      deferPathTargets,
      compositeInputs: resolveCompositeInputScope(ir, options.compositeInputs),
      theme,
      padding: options.padding,
      shouldCaptureArtifacts: shouldCaptureArtifacts === true,
    },
    state: {
      composite: new CompositeCompileState(),
      ...createCompileEnvironment(createWorkspaceCompileState(shared), {
        provenanceTracker: shouldCaptureProvenance === true ? new CompileProvenanceTracker() : undefined,
      }),
    },
  };
};
