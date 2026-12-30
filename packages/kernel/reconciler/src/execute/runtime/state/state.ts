import type { CompileOccurrenceLocator, CompileWarning } from '@retikz/core';

import type { CompileProvenanceTracker } from '../../provenance';
import { createDuplicateWarning, withCompileWarningOccurrence } from '../../shared';
import type { CompileRuntime } from '../runtime';
import type { CompositeCompileState } from './composite';
import { NamespaceStack } from './namespace';
import { ScopeTransformComposer } from './transform';
import type { WorkspaceCompileState } from './workspace';

/** 单次树执行独占的名称、来源、变换与当前诊断来源定位 */
type ExecutionCompileState = {
  /** 当前执行的名称注册与查找栈 */
  namespaceStack: NamespaceStack;
  /** 当前执行的可选来源记录 */
  provenanceTracker?: CompileProvenanceTracker;
  /** 当前执行的变换组合缓存 */
  scopeTransformComposer: ScopeTransformComposer;
  /** 当前子元素/任务的显式只读诊断出现位置（不可变派生，无隐式同步栈） */
  readonly warningOccurrence?: CompileOccurrenceLocator;
};

/** 树编译持有的可变状态，按隔离与共享生命周期组织 */
export type CompileState = {
  /** 当前计算独占的资源、诊断与几何工作区 */
  workspace: WorkspaceCompileState;
  /** 当前树执行独占的名称、来源和变换状态 */
  execution: ExecutionCompileState;
  /** 根编译及其试编译共享的组件状态 */
  composite: CompositeCompileState;
};

/** 树执行环境的来源与名称隔离配置 */
type CompileEnvironmentOptions = {
  /** 试编译已 fork 的名称环境；根执行省略时创建 */
  namespaceStack?: NamespaceStack;
  /** 当前执行的来源记录 */
  provenanceTracker?: CompileProvenanceTracker;
};

/** 为当前元素或延迟任务派生不可变的诊断来源视图，不维护隐式同步栈 */
export const withRuntimeOccurrence = (
  runtime: CompileRuntime,
  occurrence: CompileOccurrenceLocator,
): CompileRuntime => {
  if (runtime.state.execution.warningOccurrence === occurrence) return runtime;
  const baseCollector = runtime.state.workspace.diagnosticCollector;
  return {
    ...runtime,
    state: {
      ...runtime.state,
      workspace: {
        ...runtime.state.workspace,
        diagnosticCollector: {
          warnings: baseCollector.warnings,
          collect: (warning: CompileWarning): void => {
            baseCollector.collect(withCompileWarningOccurrence(warning, occurrence));
          },
        },
      },
      execution: {
        ...runtime.state.execution,
        warningOccurrence: occurrence,
      },
    },
  };
};

/** 创建树状态并初始化命名空间栈，不修改传入的基础工作区 */
export const createCompileEnvironment = (
  workspace: WorkspaceCompileState,
  options: CompileEnvironmentOptions = {},
): Pick<CompileState, 'workspace' | 'execution'> => {
  const { namespaceStack, provenanceTracker } = options;
  return {
    workspace,
    execution: {
      namespaceStack:
        namespaceStack ??
        new NamespaceStack({
          rootIdentity: provenanceTracker?.rootNamespace,
          onDuplicate: info =>
            workspace.diagnosticCollector.collect(
              withCompileWarningOccurrence(createDuplicateWarning(info), info.occurrence),
            ),
        }),
      provenanceTracker,
      scopeTransformComposer: new ScopeTransformComposer(),
    },
  };
};
