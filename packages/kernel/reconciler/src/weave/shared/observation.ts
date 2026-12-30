import { createBoundaryStore } from '@retikz/core';
import type { CompileWarning, SceneResources, PaintRegistry, ClipRegistry, ReferenceReadKind } from '@retikz/core';

import type { CompileRuntime, NamespaceEntry } from '../../execute';
import { withCompileWarningOccurrence } from '../../execute';
import type { WeaveReferenceRead } from './types';

/** 本次计算使用的资源和诊断，读取事实通过独立数组交给节点持有 */
export type WeaveObservationFacts = {
  /** 本次实际登记或导入的资源 */
  resources: SceneResources;
  /** 本轮工作区收集的计算诊断 */
  diagnostics: ReadonlyArray<CompileWarning>;
};

/** 本次计算使用的资源、诊断与引用读取观测句柄 */
export type WeaveObservation = {
  runtime: CompileRuntime;
  reads: Array<WeaveReferenceRead>;
  diagnostics: Array<CompileWarning>;
  read: (name: string, entry: NamespaceEntry | undefined, kind: ReferenceReadKind) => number;
  facts: () => WeaveObservationFacts;
};

/** 捕获计算的资源、诊断及指定阶段的读取，计算和候选状态回写由调用方负责 */
export const createWeaveObservation = (
  runtime: CompileRuntime,
  readiness: WeaveReferenceRead['readiness'] = 'prepare',
): WeaveObservation => {
  const reads: Array<WeaveReferenceRead> = [];
  const diagnostics: Array<CompileWarning> = [];
  const workspace = runtime.state.workspace;
  const occurrence = runtime.state.execution.warningOccurrence;
  // ⚡仅在登记首个资源时分配集合
  let resourceIds: Set<string> | undefined;
  const retainResource = (id: string): string => {
    (resourceIds ??= new Set()).add(id);
    return id;
  };
  const selectedIds = (ids?: ReadonlySet<string>) =>
    ids === undefined ? resourceIds : new Set([...ids].filter(id => resourceIds?.has(id)));
  const paintRegistry: PaintRegistry = {
    register: paint => {
      const value = workspace.paintRegistry.register(paint);
      if (typeof value === 'object' && value.kind === 'resourceRef') retainResource(value.id);
      return value;
    },
    importResource: resource => {
      const value = workspace.paintRegistry.importResource(resource);
      retainResource(value.id);
      return value;
    },
    getResources: ids => (resourceIds ? workspace.paintRegistry.getResources(selectedIds(ids)) : []),
  };
  const clipRegistry: ClipRegistry = {
    lower: workspace.clipRegistry.lower,
    register: clip => retainResource(workspace.clipRegistry.register(clip)),
    registerPath: clip => retainResource(workspace.clipRegistry.registerPath(clip)),
    importResource: resource => retainResource(workspace.clipRegistry.importResource(resource)),
    getResources: ids => (resourceIds ? workspace.clipRegistry.getResources(selectedIds(ids)) : []),
  };
  const local: CompileRuntime = {
    ...runtime,
    state: {
      ...runtime.state,
      workspace: {
        ...workspace,
        boundaryStore: createBoundaryStore(),
        paintRegistry,
        clipRegistry,
        diagnosticCollector: {
          warnings: diagnostics,
          collect: warning => {
            const bound = withCompileWarningOccurrence(warning, occurrence);
            diagnostics.push(bound);
            workspace.diagnosticCollector.collect(bound);
          },
        },
      },
    },
  };
  return {
    runtime: local,
    reads,
    diagnostics,
    read: (name: string, entry: NamespaceEntry | undefined, kind: ReferenceReadKind) =>
      reads.push({ name, entry, kind, readiness }),
    facts: (): WeaveObservationFacts => ({
      resources: { paints: paintRegistry.getResources(), clips: clipRegistry.getResources() },
      diagnostics,
    }),
  };
};
