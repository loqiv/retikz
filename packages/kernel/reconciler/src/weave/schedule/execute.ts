import type { AnyCompositeDefinition, IRChild } from '@retikz/core';
import { createContractViolationError, projectPublishedReference } from '@retikz/core';
import { createIdAllocator } from '@retikz/foundation';

import {
  CompileElementExecutor,
  assembleCompileSubtree,
  assembleCoordinate,
  assembleNode,
  assemblePaths,
  createExecutionInvariantError,
  doReferencesMatch,
  finalizeSceneCompilation,
  queuePathChild,
  slicePostTransforms,
  withRuntimeOccurrence,
} from '../../execute';
import type { CompileNamespaceKey } from '../../execute';
import { captureWeaveContribution, materializeWeaveContribution, materializeWeaveOutput } from '../contribution';
import { executeWeaveCoordinate, executeWeaveNode, executeWeavePath } from '../element';
import type { WeaveEntry, WeaveRoot, WeaveScopeEntry } from '../shared';
import {
  doesContextMatch,
  getOrCreateNamespace,
  initializeWeaveExecution,
  lookupWeaveReference,
  scopeFacts,
} from './binding';
import { executeWeaveComposite } from './composite';
import {
  notifyWeaveConsumers,
  notifyWeaveEntry,
  prepareWeaveDependencies,
  prepareWeaveEntry,
  prepareWeaveProjection,
} from './dependency';
import {
  appendExecutionOutput,
  appendWeaveOutput,
  assembleWeaveOutput,
  collectDeclarationsIfChanged,
  collectWeaveEntryLayout,
} from './output';
import { WeaveTaskQueue } from './queue';
import { collectWeaveRootBlocks } from './root-output';
import { prepareScheduledScope, projectScheduledScope, publishScheduledScope } from './scope';
import { outputTaskAddress, prepareTaskAddress } from './task';
import type { WeaveTaskAddress } from './task';
import type { WeaveExecutionContext, WeaveExecutionRuntime, WeaveExecutionSelection } from './types';

const consumeEntry = (run: WeaveExecutionRuntime, entry: WeaveEntry): void => {
  run.selection.pending.delete(entry);
};

/** 执行条目输出阶段，完成延迟路径回填与贡献落盘 */
const executeOutputPhase = (run: WeaveExecutionRuntime, entry: WeaveEntry): void => {
  const {
    context: { runtime, transaction, paths, recordComputed, writeContribution },
    selection: { canReuse },
    executions,
    queue,
  } = run;
  const composer = runtime.state.execution.scopeTransformComposer;
  const tracker = runtime.state.execution.provenanceTracker;
  const path = paths.get(entry)!;
  const index = path.at(-1) as number;

  queue.executeTask(prepareTaskAddress(entry));
  const execution = executions.get(entry)!;

  if (entry.type === 'composite') {
    if (execution.retained !== undefined) {
      const retainedContribution = execution.retained;
      const outputReads = transaction
        .readState(entry)
        .referenceReads.filter(read => read.readiness === 'output' && read.entry?.producer !== entry);
      const valid =
        doesContextMatch(run, entry, { checkFinalParent: true }) &&
        doReferencesMatch(outputReads, {
          lookupReference: name => lookupWeaveReference(run, entry, name, true),
        });
      for (const field of Object.values(execution.frame.state)) field.length = 0;
      if (valid) {
        const state = transaction.readState(entry);
        const parent = execution.frame.context.compileOwner;
        execution.semanticOwner =
          parent === undefined
            ? undefined
            : tracker?.createOwner(state.origin.own, index, parent, false, getOrCreateNamespace(run, entry));
        appendWeaveOutput(
          execution.frame.state,
          materializeWeaveOutput(
            execution.runtime,
            execution.executor.output,
            retainedContribution,
            execution.semanticOwner,
          ),
        );
      } else {
        executeWeaveComposite(run, entry, execution);
      }
    }
    const parent = transaction.readState(entry).parent;
    if (parent.type !== 'root') {
      prepareWeaveProjection(run, parent);
      const steps = scopeFacts(run, parent);
      const post = slicePostTransforms(steps.transforms, steps.preparation.preliminaryTransforms);
      for (const geometry of execution.frame.state.publications) {
        const projected = projectPublishedReference(geometry, steps.context.transformChains, post);
        execution.runtime.state.execution.namespaceStack.replacePublishedGeometry(geometry, projected);
      }
      for (const deferred of execution.frame.state.paths)
        deferred.scopeChain = composer.insert(deferred.scopeChain, steps.context.transformChains.length, post);
    }
  }

  if (entry.type === 'scope') {
    prepareWeaveProjection(run, entry);
    publishScheduledScope(run, entry, execution);
  }

  if (entry.type === 'path' && execution.retained === undefined) {
    const namespace = execution.runtime.state.execution.namespaceStack;
    namespace.withPhase('resolving', () => {
      const state = transaction.readState(entry);
      const pendingPath = execution.frame.state.paths[0];
      const scopedRuntime = withRuntimeOccurrence(execution.runtime, pendingPath.occurrence);
      namespace.withProducer(entry, () => {
        const result = executeWeavePath(scopedRuntime, pendingPath, canReuse(entry) ? state : undefined);
        recordComputed(entry, result);
        assemblePaths(scopedRuntime, execution.executor.output, [pendingPath], [result.compile.value]);
      });
      execution.frame.state.paths.length = 0;
    });
  }

  if (execution.sharedOutput) {
    writeContribution(entry, { ...execution.sharedOutput, bindings: execution.bindings }, execution.reads ?? []);
    consumeEntry(run, entry);
    return;
  }

  if (entry.type === 'composite' && execution.reads !== undefined) {
    const reads = execution.reads;
    execution.runtime.state.execution.namespaceStack.observeReferences(
      (name, referenceEntry, kind) => reads.push({ name, entry: referenceEntry, kind, readiness: 'output' }),
      () => execution.executor.finishPrimitives(execution.frame.state),
    );
  } else if (entry.type !== 'node' || execution.frame.state.primitives.length > 1) {
    execution.executor.finishPrimitives(execution.frame.state);
  }

  if (entry.type !== 'scope' && execution.retained === undefined) {
    writeContribution(
      entry,
      captureWeaveContribution(
        { runtime: execution.runtime, output: execution.executor.output, state: execution.frame.state },
        {
          bindings: execution.bindings,
          resources:
            entry.type === 'composite'
              ? {
                  paints: runtime.state.workspace.paintRegistry.getResources(),
                  clips: runtime.state.workspace.clipRegistry.getResources(),
                }
              : (transaction.readState(entry).compile?.resources ?? { paints: [], clips: [] }),
          occurrence: { sourcePath: path, expansionPath: [] },
          isLeaf: entry.type !== 'composite',
          semanticOwner: execution.semanticOwner,
        },
      ),
      execution.reads ?? transaction.readState(entry).referenceReads,
    );
  }
  consumeEntry(run, entry);
};

/** 收集 Scope 子布局并完成包络投影 */
const executeProjectPhase = (run: WeaveExecutionRuntime, entry: WeaveScopeEntry): void => {
  const {
    context: { transaction },
    executions,
    queue,
  } = run;
  queue.executeTask(prepareTaskAddress(entry));
  const execution = executions.get(entry)!;
  const steps = execution.scope!;
  if (!execution.retainedChildren)
    for (const child of transaction.readState(entry).children) {
      if (child.type === 'path') continue;
      if (child.type === 'scope') prepareWeaveProjection(run, child);
      else prepareWeaveEntry(run, child);
      const includeLayouts = !steps.childFrame.context.skipGeometries;
      if (executions.has(child))
        appendExecutionOutput(
          steps.childFrame.state,
          executions.get(child)!,
          execution.executor.output,
          includeLayouts,
        );
      else
        appendWeaveOutput(steps.childFrame.state, collectWeaveEntryLayout(run, child, includeLayouts), includeLayouts);
    }
  projectScheduledScope(run, entry, execution);
};

/** 执行条目准备或基础编译阶段，并核对可复用旧贡献 */
const executePreparePhase = (run: WeaveExecutionRuntime, entry: WeaveEntry): void => {
  const {
    context: { runtime, transaction, paths, recordComputed },
    selection: { canReuse, pending },
  } = run;
  const tracker = runtime.state.execution.provenanceTracker;
  const path = paths.get(entry)!;
  const index = path.at(-1) as number;

  prepareWeaveDependencies(run, entry);
  const execution = initializeWeaveExecution(run, entry);
  const { executor, frame } = execution;
  const state = transaction.readState(entry);

  if (entry.type === 'scope') {
    if (prepareScheduledScope(run, entry, execution)) {
      for (const child of transaction.readState(entry).children) notifyWeaveEntry(run, child);
    }
    return;
  }

  let contribution = pending.get(entry)?.check;
  const namespace = execution.runtime.state.execution.namespaceStack;
  if (contribution !== undefined && !doesContextMatch(run, entry, { checkFinalParent: entry.type === 'path' }))
    contribution = undefined;
  if (contribution !== undefined) {
    const prepareReads = transaction
      .readState(entry)
      .referenceReads.filter(read => read.readiness === 'prepare' && read.entry?.producer !== entry);
    if (doReferencesMatch(prepareReads, namespace)) {
      execution.bindings = contribution.bindings;
      execution.bindingsReady = true;
      if (entry.type === 'composite') {
        execution.retained = contribution;
        for (const geometry of contribution.output.geometries) frame.state.geometries.push(geometry);
        for (const publication of contribution.output.publications) frame.state.publications.push(publication);
        for (const primitive of contribution.output.primitives) frame.state.primitives.push(primitive);
        for (const artifact of contribution.output.artifacts) frame.state.artifacts.push(artifact);
        return;
      }
      const outputReads = transaction
        .readState(entry)
        .referenceReads.filter(read => read.readiness === 'output' && read.entry?.producer !== entry);
      if (
        !doReferencesMatch(outputReads, {
          lookupReference: name => lookupWeaveReference(run, entry, name, true),
        })
      )
        contribution = undefined;
    } else contribution = undefined;
  }

  if (entry.type === 'composite') {
    executeWeaveComposite(run, entry, execution);
  } else {
    const occurrence = { sourcePath: path, expansionPath: [] };
    execution.semanticOwner =
      frame.context.compileOwner === undefined
        ? undefined
        : tracker?.createOwner(
            state.origin.own as IRChild,
            index,
            frame.context.compileOwner,
            false,
            namespace.identity,
          );
    const scopedRuntime = withRuntimeOccurrence(execution.runtime, occurrence);
    execution.bindings = namespace.captureFrameChanges(() =>
      namespace.withProducer(entry, () => {
        if (contribution !== undefined) {
          execution.retained = contribution;
          appendWeaveOutput(
            frame.state,
            materializeWeaveContribution(scopedRuntime, executor.output, contribution, execution.semanticOwner),
          );
          return;
        }
        switch (entry.type) {
          case 'coordinate': {
            const own = transaction.readState(entry).origin.own;
            if (frame.context.paintOnly && !frame.context.collectPaintGeometry) {
              const target = transaction.editState(entry);
              target.resolve = undefined;
              target.compile = undefined;
              execution.reads = [];
              return;
            }
            const result = executeWeaveCoordinate(
              scopedRuntime,
              own,
              path,
              frame.context,
              canReuse(entry) ? transaction.readState(entry) : undefined,
            );
            recordComputed(entry, result);
            assembleCoordinate(scopedRuntime, own, index, frame, result.compile.value);
            break;
          }
          case 'node': {
            const own = transaction.readState(entry).origin.own;
            const result = executeWeaveNode(
              scopedRuntime,
              own,
              path,
              frame.context,
              canReuse(entry) ? transaction.readState(entry) : undefined,
            );
            recordComputed(entry, result);
            assembleNode(
              { runtime: scopedRuntime, output: executor.output },
              { ir: own, irPath: path, semanticOwner: execution.semanticOwner },
              frame,
              result.compile.value,
            );
            break;
          }
          default:
            queuePathChild(
              { runtime: scopedRuntime, output: executor.output },
              transaction.readState(entry).origin.own,
              frame,
              { index, occurrence, semanticOwner: execution.semanticOwner },
            );
            break;
        }
      }),
    );
  }
  execution.bindingsReady = true;
};

/** 分发队列中的单个任务阶段 */
const executeScheduledTask = (run: WeaveExecutionRuntime, task: WeaveTaskAddress): void => {
  if (task.phase === 'output') {
    executeOutputPhase(run, task.entry);
    return;
  }
  if (task.entry.type === 'scope' && task.phase === 'project') {
    executeProjectPhase(run, task.entry);
    return;
  }
  executePreparePhase(run, task.entry);
};

/** 执行已选择的候选任务，首屏与更新共用条目计算和组装 */
export const executeWeaveCompilation = <TComposite extends AnyCompositeDefinition>(
  executionContext: WeaveExecutionContext,
  selection: WeaveExecutionSelection,
) => {
  const { source, runtime, root, names } = executionContext;
  const { pending } = selection;
  const isolatedScope =
    pending.size === 1 && !executionContext.indexesChanged && !executionContext.shouldCaptureProvenance
      ? pending.keys().next().value
      : undefined;
  const initialEntry = pending.size === 1 ? pending.keys().next().value : undefined;
  const initialParent = initialEntry?.current?.parent;
  const layoutParent =
    initialEntry !== undefined &&
    initialParent?.type === 'scope' &&
    initialParent.current?.dependencies.has(initialEntry)
      ? initialParent
      : undefined;

  const namespaces = new Map<WeaveRoot | WeaveScopeEntry, CompileNamespaceKey>();
  namespaces.set(root, runtime.state.execution.namespaceStack.identity);
  const rootExecutor = new CompileElementExecutor(source.children, runtime, {
    compileSubtree: assembleCompileSubtree,
    shouldSkipAllocation: true,
    skipRootGeometries: true,
  });
  const initialFrame = rootExecutor.createRootFrame();
  const rootFrame = { ...initialFrame, context: { ...initialFrame.context, compositeInput: undefined } };

  const queue = new WeaveTaskQueue(
    task => executeScheduledTask(run, task),
    task => notifyWeaveConsumers(run, task),
  );
  const run: WeaveExecutionRuntime = {
    context: executionContext,
    selection,
    isolatedScope,
    layoutParent,
    rootExecutor,
    rootFrame,
    scopeIds: createIdAllocator('compile/scope'),
    executions: new Map(),
    namespaces,
    owners: new Map(),
    assembled: new Map(),
    changedOutputs: new Set(),
    checking: new Set(),
    checked: new Set(),
    previousCandidates: new Map(),
    addressed: new Map(),
    queue,
  };

  for (const entry of pending.keys()) {
    queue.request(prepareTaskAddress(entry));
    queue.request(outputTaskAddress(entry));
  }
  queue.flush();
  if (root.current !== null) {
    for (const entry of run.executions.keys()) queue.executeTask(outputTaskAddress(entry));
    queue.flush();
  }
  for (const [entry, ids] of run.addressed)
    for (const id of ids) {
      if (names.shadowsOutput(entry, id))
        throw createContractViolationError('output id belongs to another author: ' + id);
    }
  collectDeclarationsIfChanged(run);
  const blocks = collectWeaveRootBlocks(executionContext, run.executions.keys(), rootFrame.state, entry =>
    appendWeaveOutput(rootFrame.state, assembleWeaveOutput(run, entry)),
  );
  if (pending.size !== 0) throw createExecutionInvariantError('Weave computations did not reach output readiness');
  return finalizeSceneCompilation<TComposite>(
    source,
    runtime,
    blocks ?? rootExecutor.finishDrawing(rootFrame.state),
    executionContext.capture?.(entry => {
      const state = run.executions.get(entry)?.frame.state ?? run.assembled.get(entry);
      const primitive = state?.primitives[0];
      return primitive?.type === 'group' ? primitive : undefined;
    }),
  );
};
