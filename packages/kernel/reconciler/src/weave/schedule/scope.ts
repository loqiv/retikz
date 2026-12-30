import type { IRScope } from '@retikz/core';
import { isObjectPropertiesEqual, isJsonStructurallyEqual } from '@retikz/foundation';

import { createExecutionInvariantError, isInheritanceEqual, prepareScopeExecution } from '../../execute';
import { executeWeaveScope, isLocalPolyline, resolveWeaveScope } from '../element';
import type { WeaveReferenceRead, WeaveScopeEntry } from '../shared';
import { doesContextMatch, getOrCreateOwner } from './binding';
import { assembleWeaveOutput, copyPrimitiveZIndices } from './output';
import type { WeaveElementExecution, WeaveExecutionRuntime } from './types';

// 局部端点和偏移各不超过 2^52 时，整数平移及其反投影不会丢失精度
const isExactComponent = (value: number) =>
  Number.isInteger(value) && !Object.is(value, -0) && Math.abs(value) <= 2 ** 52;
const isExactPlacement = (scope: Omit<IRScope, 'children'>) =>
  (scope.position === undefined || (Array.isArray(scope.position) && scope.position.every(isExactComponent))) &&
  (!scope.transforms?.length ||
    (scope.position === undefined &&
      scope.transforms.length === 1 &&
      scope.transforms[0].kind === 'translate' &&
      isExactComponent(scope.transforms[0].x) &&
      isExactComponent(scope.transforms[0].y)));

/** 准备 Scope 子执行环境，返回是否需要通知子项重新检查上下文 */
export const prepareScheduledScope = (
  run: WeaveExecutionRuntime,
  entry: WeaveScopeEntry,
  execution: WeaveElementExecution,
): boolean => {
  const {
    context: { transaction, paths, runtime },
    selection: { canReuse },
    isolatedScope,
  } = run;
  const { frame, executor } = execution;
  const path = paths.get(entry)!;
  const index = path.at(-1) as number;
  const own = transaction.readState(entry).origin.own;
  const owner = getOrCreateOwner(run, entry);
  const isolatedEdit = entry === isolatedScope;

  const warningCount = runtime.state.workspace.diagnosticCollector.warnings.length;
  const canon = resolveWeaveScope(
    execution.runtime,
    { child: own, path },
    frame.context,
    canReuse(entry) ? transaction.readState(entry) : undefined,
  );
  const previous = entry.current;
  const snapshot = previous?.publishedChildren;
  let selected: typeof snapshot;
  let moved = false;
  if (
    isolatedEdit &&
    snapshot &&
    snapshot.entries === transaction.readState(entry).children &&
    !previous.referenceReads.length &&
    canReuse(entry) &&
    doesContextMatch(run, entry, { checkInheritance: false }) &&
    isInheritanceEqual(previous.resolve?.value.inheritance, canon.inheritance)
  ) {
    const { clip: oldClip, ...oldProps } = previous.origin.own;
    const { clip, ...props } = own;
    // ⚡子贡献写入时会使快照失效；只改裁剪无需再逐项比较或复制 children
    if (clip !== oldClip && isJsonStructurallyEqual(oldProps, props)) selected = snapshot;
    else if (snapshot.localPlacement && clip === oldClip && isExactPlacement(own)) {
      const { position: _oldPosition, transforms: _oldTransforms, ...oldRest } = oldProps;
      const { position: _position, transforms: _transforms, ...rest } = props;
      if (isJsonStructurallyEqual(oldRest, rest)) {
        moved = true;
        selected = snapshot;
      }
    }
  }
  const scopeReads: Array<WeaveReferenceRead> = [];
  execution.scopeReads = scopeReads;
  execution.scope = execution.runtime.state.execution.namespaceStack.observeReferences(
    (name, referenceEntry, kind) => scopeReads.push({ name, entry: referenceEntry, kind, readiness: 'prepare' }),
    () =>
      prepareScopeExecution(
        {
          runtime: execution.runtime,
          output: executor.output,
          host: {
            compileChildren: () => {
              throw createExecutionInvariantError('Authored Scope cannot traverse children during update');
            },
          },
        },
        { ir: { ...own, children: [] }, index },
        frame,
        {
          semanticOwner: owner,
          resolvedScope: canon,
          selectChildren:
            selected &&
            (preparation => {
              if (
                scopeReads.length ||
                (!moved &&
                  !isObjectPropertiesEqual(
                    previous?.compile?.context.preparation.preliminaryTransforms,
                    preparation.preliminaryTransforms,
                    { depth: 2 },
                  ))
              )
                return;
              execution.retainedChildren = true;
              return selected.state;
            }),
        },
      ),
  );
  execution.scopeDiagnostics = runtime.state.workspace.diagnosticCollector.warnings.slice(warningCount);

  if (execution.retainedChildren) return false;
  return (
    previous?.origin.own.paintOnly !== own.paintOnly ||
    (!!execution.scope.childFrame.context.paintOnly &&
      !!previous?.compile?.context.preparation.positionTarget !== !!execution.scope.preparation.positionTarget) ||
    !doesContextMatch(run, entry, { checkInheritance: false }) ||
    !isInheritanceEqual(entry.current?.resolve?.value.inheritance, execution.scope.childFrame.context.inheritance) ||
    !isObjectPropertiesEqual(
      entry.current?.compile?.context.preparation.preliminaryTransforms,
      execution.scope.preparation.preliminaryTransforms,
      { depth: 2 },
    )
  );
};

/** 子布局就绪后计算并投影 Scope，把结果留给输出阶段 */
export const projectScheduledScope = (
  run: WeaveExecutionRuntime,
  entry: WeaveScopeEntry,
  execution: WeaveElementExecution,
): void => {
  const {
    context: { transaction },
    selection: { canReuse },
  } = run;
  const steps = execution.scope!;
  const state = transaction.readState(entry);
  const result = executeWeaveScope(
    execution.runtime,
    { child: state.origin.own, context: execution.frame.context, steps },
    {
      preparedDiagnostics: execution.scopeDiagnostics ?? [],
      preparedReads: execution.scopeReads ?? [],
    },
    canReuse(entry) ? state : undefined,
  );
  execution.scopeResult = result;
  steps.project(result.compile.value);
};

/** 投影就绪后发布子图元和分组诊断，不重写已经确定的包络 */
export const publishScheduledScope = (
  run: WeaveExecutionRuntime,
  entry: WeaveScopeEntry,
  execution: WeaveElementExecution,
): void => {
  const {
    context: { transaction, runtime, recordComputed, shouldCaptureProvenance },
    rootExecutor,
  } = run;
  const steps = execution.scope!;
  const state = transaction.editState(entry);
  if (!execution.retainedChildren) {
    // 包络已完成；此后只替换输出收集，不改变其布局事实
    const childOut = steps.childFrame.state;
    childOut.primitives.length = 0;
    childOut.bounds.length = 0;
    childOut.allocations.length = 0;
    childOut.alignmentGuides.length = 0;
    childOut.artifacts.length = 0;
    for (const child of transaction.readState(entry).children) {
      const childState = assembleWeaveOutput(run, child);
      childOut.primitives.push(...childState.primitives);
      childOut.bounds.push(...childState.bounds);
      childOut.allocations.push(...childState.allocations);
      childOut.alignmentGuides.push(...childState.alignmentGuides);
      childOut.artifacts.push(...childState.artifacts);
      copyPrimitiveZIndices(rootExecutor.output, execution.executor.output, childState.primitives);
    }
    let localPlacement = isExactPlacement(state.origin.own);
    const closed =
      (state.origin.own.clip !== undefined || localPlacement) &&
      state.parent.type === 'root' &&
      !shouldCaptureProvenance &&
      state.children.length > 0 &&
      state.children.every(child => {
        if (child.type !== 'node' && child.type !== 'path') return false;
        const leaf = transaction.readState(child);
        const contribution = leaf.contribution;
        if (
          !contribution ||
          leaf.referenceReads.length ||
          contribution.bindings.length ||
          contribution.resources.paints.length ||
          contribution.resources.clips.length ||
          contribution.diagnostics.length
        )
          return false;
        if (child.type === 'node') {
          localPlacement &&= Array.isArray(transaction.readState(child).resolve?.value.layout.position);
          return localPlacement || state.origin.own.clip !== undefined;
        }
        const resolved = transaction.readState(child).resolve?.value;
        return localPlacement && !!resolved && isLocalPolyline(resolved, isExactComponent);
      });
    state.publishedChildren = closed
      ? { entries: state.children, state: steps.childFrame.state, localPlacement }
      : undefined;
  }
  steps.paths();
  steps.dispose();
  const warnings = runtime.state.workspace.diagnosticCollector.warnings;
  const warningCount = warnings.length;
  steps.publish();
  const outputDiagnostics = warnings.slice(warningCount);
  const result = execution.scopeResult!;
  recordComputed(entry, {
    ...result,
    compile: { ...result.compile, value: steps.compiled, outputDiagnostics },
  });
};
