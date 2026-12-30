import type {
  CanonicalScopeInheritance,
  CompileOccurrenceLocator,
  CompileWarning,
  CompositeArtifact,
  CompositeCompileChild,
  CompositeLayout,
  CompositeLayoutContext,
  CompositeLayoutResult,
  CompositeOutput,
  CompositeOutputContext,
  CompositeResolution,
  CompositeStructureContext,
  IRComposite,
  LayoutMeasurementAxis,
} from '@retikz/core';
import {
  BuiltinCompileWarningCode,
  assertClassValue,
  bindComposite,
  createContractViolationError,
  createLayoutProbeRecoverableError,
  dedupeClassNames,
  guardProviderOutput,
  isFatalProbeError,
  isLayoutProbeRecoverableError,
  naturalLayoutProposal,
  resolveComposite,
  resolveScopeInheritance,
  safeErrorMessage,
  safeThrownDetail,
} from '@retikz/core';
import type { JsonValue, PropertyPath } from '@retikz/foundation';
import { cloneAndFreezeJson, formatPropertyPath } from '@retikz/foundation';

import { RetikzReconcilerError, RetikzReconcilerErrorCode } from '../../../error';
import type { CompileRuntime, CompositeEntry, CompositeReplayDeclaration, CompositeReplayWrapper } from '../../runtime';
import { LayoutDependencyRecorder, LayoutInstance, isLayoutProposalEqual } from '../../runtime';
import { buildCompileChildPath, formatCompileOccurrence, freezeCompileArtifact } from '../../shared';
import type { SubtreeCompileFrame } from '../subtree';
import { createCompositeCallbackContext } from './context';
import { createCompositeDeclarations } from './declarations';
import { snapshotAlignmentGuides, snapshotAllocationBounds } from './layout';
import { reportOutputKeyWarnings } from './output-list';
import type { CompositeProbeContext, CompositeProbeEnvironment, CompositeProbeTarget } from './probe';
import type { CompositeMemoSlot } from './types';

const EMPTY_CLASSES: ReadonlyArray<string> = Object.freeze([]);

const wrapCompositeCallbackError = (
  thrown: unknown,
  providerKey: string,
  occurrence: CompileOccurrenceLocator,
): unknown => {
  if (isFatalProbeError(thrown) || isLayoutProbeRecoverableError(thrown)) return thrown;

  return createLayoutProbeRecoverableError(safeErrorMessage(thrown, 'Composite callback threw a non-Error value'), {
    cause: thrown,
    providerKey,
    occurrence,
  });
};

/** 校验并快照组件 `compose` 回调输出，构建声明列表与重复 key 告警，并复制冻结显式布局及领域产物供后续预检与物化消费 */
const snapshotCompositeCompileResult = (
  output: {
    callbackResult: CompositeOutput<JsonValue, object>;
    selected: CompositeLayout<unknown>;
    restore: (probe: CompositeReplayDeclaration, wrapper?: CompositeReplayWrapper) => CompositeCompileChild;
    verify: (() => void) | undefined;
  },
  context: {
    definition: Pick<CompositeResolution, 'artifactSchema' | 'namespace' | 'type'>;
    probe: Pick<CompositeProbeContext, 'runtime' | 'owner' | 'key' | 'occurrence'>;
    paintOnly?: SubtreeCompileFrame['context']['paintOnly'];
  },
  memoSlot?: CompositeMemoSlot,
) => {
  const { callbackResult, selected, restore, verify } = output;
  const {
    definition,
    probe: { runtime, owner, key, occurrence },
    paintOnly,
  } = context;
  return guardProviderOutput(owner.label, () => {
    const { allocationBounds, alignmentGuides } = paintOnly ? {} : selected;
    const artifact = !paintOnly && runtime.context.shouldCaptureArtifacts ? callbackResult.artifact : undefined;
    if ('allocationBounds' in callbackResult || 'alignmentGuides' in callbackResult)
      throw createContractViolationError('Output cannot revise selected layout.');
    if (!('children' in callbackResult) && !('patches' in callbackResult))
      throw createContractViolationError(owner.label + ' must return children or patches');
    const children = callbackResult.children ?? [];
    const declarations = createCompositeDeclarations(runtime.state.composite, owner, id =>
      memoSlot?.checkOutputOwner?.(id),
    );
    if (callbackResult.patches !== undefined && (!memoSlot?.declarations || 'children' in callbackResult))
      throw createContractViolationError(
        owner.label + ' cannot return patches without an exclusive committed baseline',
      );
    const tree =
      callbackResult.patches !== undefined
        ? declarations.patch(memoSlot!.declarations!, callbackResult.patches)
        : memoSlot || owner.keys || declarations.hasOutputIdentity(children)
          ? declarations.list(children)
          : undefined;
    if (tree)
      reportOutputKeyWarnings(tree, message =>
        runtime.state.workspace.diagnosticCollector.collect({
          code: BuiltinCompileWarningCode.DuplicateSiblingKey,
          message,
          path: occurrence.sourcePath,
        }),
      );
    if (memoSlot) memoSlot.declarations = tree;

    // 领域产物快照：检查产物声明，复制并冻结 JSON 值，记录组件类型和来源位置
    let compositeArtifact: CompositeArtifact | undefined;
    if (runtime.context.shouldCaptureArtifacts && artifact !== undefined) {
      if (definition.artifactSchema === undefined) {
        throw createContractViolationError(`Composite '${key}' returned artifact without artifactSchema.`);
      }

      let frozenArtifact: JsonValue;

      try {
        frozenArtifact = cloneAndFreezeJson(artifact, `Composite '${key}' artifact`);
      } catch (cause) {
        const detail = safeThrownDetail(cause);
        throw createContractViolationError(`${owner.label} returned a non-JSON artifact: ${detail}`, { cause });
      }

      compositeArtifact = freezeCompileArtifact({
        namespace: definition.namespace,
        type: definition.type,
        occurrence,
        value: frozenArtifact,
      });
    }

    // 汇总完整输出快照，交给后续输出预检和物化阶段消费
    return {
      restore,
      verify,
      tree,
      assertNestedOwnership: declarations.assertNestedOwnership,
      freshReplays: declarations.freshReplays,
      hasPlacements: !!selected.placements?.length,
      canBorrowChildren: declarations.canBorrowChildren,
      children,
      explicitAllocation: allocationBounds,
      explicitAlignmentGuides: alignmentGuides,
      compositeArtifact,
    };
  });
};

/** 组件三阶段求值完成后的输出快照 */
export type CompositeCompileSnapshot = ReturnType<typeof snapshotCompositeCompileResult>;

/** 查找并解析组件定义，未注册时告警跳过或终止当前隔离试算 */
export const resolveCompositeEntry = (
  runtime: CompileRuntime,
  target: {
    ir: IRComposite;
    irPath: PropertyPath;
    occurrence: CompileOccurrenceLocator;
    inheritance: CanonicalScopeInheritance;
  },
  options: { compositeDepth: number; probe?: boolean },
): CompositeEntry | undefined => {
  const { ir, irPath, occurrence, inheritance } = target;
  const { compositeDepth, probe } = options;
  const binding = bindComposite(ir, runtime.env.registries.compositeRegistry);
  const { key } = binding;
  if (binding.kind === 'unregistered') {
    if (ir.class !== undefined) assertClassValue(ir.class, [...occurrence.sourcePath, 'class']);
    if (probe === true) {
      throw createLayoutProbeRecoverableError(
        `No composite registered for '${key}' at ${formatCompileOccurrence(occurrence)}`,
        { providerKey: key, occurrence },
      );
    }

    runtime.state.workspace.diagnosticCollector.collect({
      code: BuiltinCompileWarningCode.CompositeNotRegistered,
      message: `No composite registered for '${key}'; the node is skipped.`,
      path: irPath,
    });

    return;
  }

  // 检查展开深度，并按定义的 schema 解析组件输入，交给同一定义的编译回调
  if (compositeDepth >= runtime.env.limits.maxCompositeDepth) {
    throw new RetikzReconcilerError(
      RetikzReconcilerErrorCode.Compile,
      `COMPOSITE_NEST_TOO_DEEP: composite expansion exceeded ${runtime.env.limits.maxCompositeDepth} levels at ${formatPropertyPath(occurrence.sourcePath)}`,
    );
  }

  const entryInheritance =
    ir.class === undefined
      ? inheritance
      : resolveScopeInheritance({ class: ir.class }, inheritance, undefined, occurrence.sourcePath);
  return {
    ...resolveComposite(binding, occurrence.sourcePath, runtime.state.composite),
    entryInheritance,
    classes: dedupeClassNames(ir.class) ?? EMPTY_CLASSES,
    selfKey: binding.defaultsSchema === undefined ? undefined : `${binding.namespace}:${binding.type}`,
  };
};

type CompositeLayoutOptions = {
  irPath: PropertyPath;
  measurementAxis?: LayoutMeasurementAxis;
  memoSlot?: CompositeMemoSlot;
};

/** 同一声明只执行一次结构回调，选择只依赖对应提案的局部布局 */
const layoutComposite = (
  callable: CompositeEntry,
  frame: Pick<SubtreeCompileFrame, 'context'>,
  context: CompositeProbeContext,
  instance: LayoutInstance,
  options: CompositeLayoutOptions,
): CompositeLayoutResult<unknown> => {
  const { irPath, measurementAxis, memoSlot } = options;
  const { owner, key, occurrence } = context;
  if (memoSlot || instance.previousHistory || context.host.compositeDispatcher)
    instance.beginHistory(callable.layout, memoSlot?.history ?? instance.previousHistory);
  if (memoSlot) memoSlot.history = instance.currentHistory;
  let warnings: Array<CompileWarning> | undefined;
  const recorder = new LayoutDependencyRecorder(instance.currentHistory !== undefined);
  const local = {
    ...context,
    checkWarning: (warning: CompileWarning) => {
      context.checkWarning?.(warning);
      if (warnings?.includes(warning)) return;
      (warnings ??= []).push(warning);
      recorder.recordWarning(warning);
    },
  };
  const stable = !!instance.currentHistory && !memoSlot?.memo && !frame.context.compositeInput?.bindings.length;
  if (!instance.structure && stable) instance.reuseStructure(callable, frame.context.inheritance);
  if (!instance.structure) {
    const structure = createCompositeCallbackContext(callable, frame, local, instance, {
      irPath,
      phase: 'structure',
    });
    try {
      instance.structure = {
        value: callable.prepare(callable.ir, structure.view as CompositeStructureContext, memoSlot?.memo),
        warnings,
      };
      if (stable && !structure.didReadStructureContext())
        instance.rememberStructure(callable, frame.context.inheritance);
    } finally {
      structure.finish();
    }
  }
  const proposal = frame.context.layout?.childProposal ?? naturalLayoutProposal;
  const previous = instance.layouts.find(item => isLayoutProposalEqual(item.proposal, proposal));
  if (previous && !measurementAxis) return { kind: 'layout', layout: previous.layout };
  warnings = undefined;
  const stage = createCompositeCallbackContext(callable, frame, local, instance, {
    irPath,
    phase: 'layout',
    recorder,
  });
  try {
    if (!measurementAxis && stable && instance.previousHistory?.selected) {
      const retained = instance.reuseLayout(proposal, stage.queries!.getOrCreateLayoutEvidence());
      if (retained) return { kind: 'layout', layout: retained };
    }
    const dependencies = recorder.begin(frame.context.inheritance);
    const callbackResult = callable.layout(
      instance.structure.value,
      measurementAxis ? { kind: 'contribution', proposal, axis: measurementAxis } : { kind: 'layout', proposal },
      stage.view as CompositeLayoutContext,
    );
    return guardProviderOutput(owner.label, () => {
      const { kind } = callbackResult;
      if (kind === 'contribution') {
        if (measurementAxis === undefined)
          throw createContractViolationError(`${owner.label} returned a contribution during full layout`);
        const contribution = { ...callbackResult.contribution };
        if (contribution.axis !== measurementAxis)
          throw createContractViolationError(`${owner.label} returned a different contribution axis`);
        if (
          (contribution.axis !== 'y' && (!Number.isFinite(contribution.width) || contribution.width < 0)) ||
          (contribution.axis !== 'x' && (!Number.isFinite(contribution.height) || contribution.height < 0))
        )
          throw createContractViolationError(`${owner.label} returned an invalid contribution size`);
        return {
          kind: 'contribution' as const,
          contribution: Object.freeze(contribution),
        };
      }
      if (measurementAxis !== undefined || !Object.is(kind, 'layout'))
        throw createContractViolationError(owner.label + ' returned the wrong layout result kind');
      const { layout } = callbackResult;
      if (!('outputInput' in layout)) throw createContractViolationError(owner.label + ' must declare outputInput');
      const { alignmentGuides, placements } = layout;
      const snapshot = Object.freeze({
        outputInput: layout.outputInput,
        projection: layout.projection,
        allocationBounds: snapshotAllocationBounds(layout.allocationBounds, key, occurrence),
        alignmentGuides: alignmentGuides && snapshotAlignmentGuides(alignmentGuides, owner.label),
        placements: placements && Object.freeze(placements.map(p => Object.freeze({ ...p }))),
      });
      stage.queries!.assertValidLayout(snapshot);
      instance.layouts.push({ proposal, layout: snapshot, warnings, dependencies });
      return { kind: 'layout' as const, layout: snapshot };
    });
  } finally {
    recorder.end();
    stage.finish();
  }
};

/** 串联 `prepare`、`layout` 与 `compose` 三阶段回调，并产出已校验的输出快照 */
export const evaluateCompositeCallback = (
  callable: CompositeEntry,
  frame: Pick<SubtreeCompileFrame, 'context'>,
  irPath: PropertyPath,
  context: CompositeProbeContext,
  options: { memoSlot?: CompositeMemoSlot; probe?: boolean } = {},
): CompositeCompileSnapshot => {
  const { memoSlot, probe } = options;
  const inputs = frame.context.compositeInput;
  const instances = context.runtime.state.composite.layoutInstances;
  const instance = (inputs && instances.get(inputs)) ?? new LayoutInstance();
  if (inputs) {
    instance.entry = callable;
    instances.set(inputs, instance);
  }
  try {
    const answer = layoutComposite(callable, frame, context, instance, { irPath, memoSlot });
    if (answer.kind !== 'layout') throw createContractViolationError('Formal output requires a layout');
    const selected = answer.layout;
    // Scope 转交的局部请求到此结束，不执行未选中子树的输出、产物或补丁
    if (context.runtime.context.layoutOnly === 'bounds')
      return snapshotCompositeCompileResult(
        {
          callbackResult: { children: [] },
          selected,
          restore: () => {
            throw createContractViolationError('Measurement cannot place a child');
          },
          verify: undefined,
        },
        {
          definition: callable,
          probe: context,
          paintOnly: frame.context.paintOnly,
        },
      );
    // 局部回调此前只记录诊断，仅在正式采用该答案的工作区发布对应的两组
    instance.promoteLayout(selected);
    const publish = context.runtime.state.workspace.diagnosticCollector.collect;
    instance.structure?.warnings?.forEach(publish);
    instance.layouts.find(candidate => candidate.layout === selected)?.warnings?.forEach(publish);
    const stage = createCompositeCallbackContext(callable, frame, context, instance, {
      irPath,
      phase: 'output',
      selection: selected,
      canPatch: memoSlot?.declarations !== undefined,
    });
    const view = stage.view as CompositeOutputContext;
    try {
      const output = callable.compose(instance.structure!.value, selected, view, memoSlot?.memo);
      if (memoSlot) memoSlot.memo = output.memo;

      return snapshotCompositeCompileResult(
        {
          callbackResult: output,
          selected,
          restore: stage.queries!.restore,
          verify: stage.queries!.verify,
        },
        {
          definition: callable,
          probe: context,
          paintOnly: frame.context.paintOnly,
        },
        memoSlot,
      );
    } finally {
      stage.finish();
    }
  } catch (thrown) {
    if (probe !== true) throw thrown;
    throw wrapCompositeCallbackError(thrown, context.key, context.occurrence);
  }
};

/** 纯贡献只需要调用环境；隐式占位保留已经声明的输出，交给隔离遍历一次性汇总 */
export const prepareCompositeMeasurement = (
  parent: CompositeProbeContext,
  { child, proposal, occurrence }: CompositeProbeTarget & { child: IRComposite },
  environment: CompositeProbeEnvironment,
  axis: LayoutMeasurementAxis | undefined,
  checkWarning: NonNullable<CompositeProbeContext['checkWarning']>,
) => {
  const compositeDepth = parent.compositeDepth + 1;
  const { inputs, inheritance, scopeChain } = environment;
  const irPath = buildCompileChildPath([], 0);
  const instances = parent.runtime.state.composite.layoutInstances;
  const input = inputs ?? { source: child, bindings: [] };
  const instance = instances.get(input) ?? new LayoutInstance();
  const callable =
    instance.entry ??
    resolveCompositeEntry(
      parent.runtime,
      { ir: child, irPath, occurrence, inheritance },
      { compositeDepth, probe: true },
    );
  if (!callable) throw createContractViolationError('Missing composite in isolated layout.');
  const { key } = callable;
  const owner = { label: "Composite '" + key + "' at " + formatCompileOccurrence(occurrence) };
  const runtime = parent.runtime.context.shouldCaptureArtifacts
    ? { ...parent.runtime, context: { ...parent.runtime.context, shouldCaptureArtifacts: false } }
    : parent.runtime;
  const context: CompositeProbeContext = {
    runtime,
    host: parent.host,
    owner,
    key,
    occurrence,
    compositeDepth,
    subtreeContext: parent.subtreeContext,
    checkWarning,
    prepareMeasurement: prepareCompositeMeasurement,
  };
  const frame = {
    context: {
      compositeInput: input,
      inheritance: callable.entryInheritance,
      pathPrefix: [],
      transformChains: scopeChain,
      subtreeContext: parent.subtreeContext,
      layout: { childProposal: proposal },
    },
  };
  instance.entry = callable;
  instances.set(input, instance);
  try {
    return layoutComposite(callable, frame, context, instance, { irPath, measurementAxis: axis });
  } catch (thrown) {
    throw wrapCompositeCallbackError(thrown, context.key, context.occurrence);
  }
};
