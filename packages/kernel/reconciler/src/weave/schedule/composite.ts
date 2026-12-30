import { isJsonStructurallyEqual } from '@retikz/foundation';

import { isInheritanceEqual } from '../../execute';
import type { CompositeMemoSlot } from '../../execute';
import { materializeWeaveContribution } from '../contribution';
import type { WeaveCompositeEntry, WeaveReferenceRead } from '../shared';
import { createCompositeElementDispatcher, createWeaveCompositeStage } from './dispatcher';
import type { WeaveElementExecution, WeaveExecutionRuntime } from './types';

/** 计算作者 Composite，并将本次读取事实留在候选工作区 */
export const executeWeaveComposite = (
  run: WeaveExecutionRuntime,
  entry: WeaveCompositeEntry,
  execution: WeaveElementExecution,
): void => {
  const {
    context: { runtime, transaction, paths, shouldCaptureProvenance },
    selection: { canReuse },
    rootExecutor,
    addressed,
  } = run;
  const state = transaction.readState(entry);
  const path = paths.get(entry)!;
  const previous = entry.current;
  const compatible =
    canReuse(entry) &&
    previous?.origin.own.namespace === state.origin.own.namespace &&
    previous.origin.own.type === state.origin.own.type;
  const candidate = transaction.editState(entry);
  candidate.memo = compatible ? previous.memo : undefined;
  candidate.declarations = compatible ? previous.declarations : undefined;
  // 作者仍可对旧声明打补丁。即使新旧类都是纯标签，已编译的子树也不能越过实例类的变化复用
  const current =
    compatible && isJsonStructurallyEqual(previous.origin.own.class, state.origin.own.class)
      ? previous.stage
      : undefined;
  const next = createWeaveCompositeStage();
  candidate.stage = next;
  execution.executor.output.compositeDispatcher = createCompositeElementDispatcher(
    current,
    next,
    state.parent.type === 'root' ? 'root' : 'nested',
  );
  const reads: Array<WeaveReferenceRead> = [];
  execution.reads = reads;
  execution.retained = undefined;
  const namespace = execution.runtime.state.execution.namespaceStack;
  const rootContext = () => {
    const frame = execution.frame.context;
    return [
      frame.transformChains,
      frame.layout,
      frame.pathPrefix,
      frame.skipGeometries === true,
      frame.paintOnly || state.origin.own.paintOnly,
      frame.pointerEvents ?? state.origin.own.pointerEvents,
      frame.collectPaintGeometry,
      slot.layoutSummary,
    ];
  };
  const warningCount = runtime.state.workspace.diagnosticCollector.warnings.length;
  execution.sharedOutput = undefined;
  const slot: CompositeMemoSlot = {
    reuseChildren: (tree, artifact) => {
      const prior = previous?.contribution;
      if (
        !current?.closedContext ||
        !prior ||
        tree !== previous.declarations ||
        state.parent.type !== 'root' ||
        shouldCaptureProvenance ||
        reads.length ||
        previous.referenceReads.length ||
        next.roots.size ||
        next.pages.size ||
        prior.diagnostics.length ||
        runtime.state.workspace.diagnosticCollector.warnings.length !== warningCount ||
        !isInheritanceEqual(slot.entryInheritance, current.closedContext.entryInheritance) ||
        !isJsonStructurallyEqual(rootContext(), current.closedContext.inputs) ||
        prior.bindings.some(binding => namespace.hasLocalName(binding.id))
      )
        return false;
      const publication =
        artifact === undefined && prior.output.artifacts.length === 0
          ? prior
          : {
              ...prior,
              output: { ...prior.output, artifacts: artifact === undefined ? [] : [artifact] },
            };
      materializeWeaveContribution(execution.runtime, rootExecutor.output, publication);
      candidate.stage = current;
      execution.sharedOutput = publication;
      return true;
    },
    history: compatible ? previous.layoutHistory : undefined,
    memo: candidate.memo,
    declarations: candidate.declarations,
    checkOutputOwner: (id: string) => {
      let ids = addressed.get(entry);
      if (!ids) addressed.set(entry, (ids = new Set()));
      ids.add(id);
    },
  };
  execution.bindings = namespace.captureFrameChanges(() =>
    namespace.observeReferences(
      (name, referenceEntry, kind) => reads.push({ name, entry: referenceEntry, kind, readiness: 'prepare' }),
      () =>
        namespace.withProducer(entry, () => {
          execution.semanticOwner = execution.executor.compileChild(
            state.origin.own,
            path.at(-1) as number,
            execution.frame,
            {
              isRoot: state.parent.type === 'root',
              authoredInput: { source: state.origin.own, sourcePath: path, bindings: state.bindings ?? [] },
              memoSlot: slot,
            },
          );
        }),
    ),
  );
  if (
    slot.closedChildren &&
    slot.entryInheritance &&
    state.parent.type === 'root' &&
    !shouldCaptureProvenance &&
    !reads.length
  )
    next.closedContext = { entryInheritance: slot.entryInheritance, inputs: rootContext() };
  candidate.layoutHistory = slot.history;
  candidate.memo = slot.memo;
  candidate.declarations = slot.declarations;
};
