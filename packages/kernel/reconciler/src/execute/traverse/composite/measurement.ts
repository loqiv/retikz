import type {
  CompositeChildHandle,
  CompositeCompileChild,
  CompositeContextKey,
  CompositeLayout,
  CompositeLayoutContext,
  InputLayoutChildEnvironment,
  LayoutChildHandle,
  LayoutChildPlacement,
  LayoutChildProbe,
  LayoutContribution,
  LayoutMeasurementAxis,
  LayoutProposal,
  Transform,
} from '@retikz/core';
import {
  CompileExpansionKind,
  assertCompositeContextKey,
  createContractViolationError,
  isFatalProbeError,
  prepareScopePlacement,
} from '@retikz/core';
import { isJsonStructurallyEqual } from '@retikz/foundation';

import type {
  ChildSlot,
  ChildVariant,
  CompositeReplayDeclaration,
  CompositeReplayWrapper,
  ContextEnvironment,
  LayoutDependencyRecorder,
  LayoutEvidence,
} from '../../runtime';
import { enterContext, LayoutInstance, isLayoutProposalEqual } from '../../runtime';
import { doReferencesMatch, freezeOccurrence, wrapLayoutProbeError } from '../../shared';
import { createTreePositionContext } from '../_shared';
import { measureLocalNode, layoutLocalNode, findNodeMeasurement } from '../leaf';
import { createLayoutChildFailure } from './failure';
import { createCompositeReplayChild } from './handle';
import { contributionOfBounds, projectContribution } from './layout';
import { opaqueDescendantIds } from './output-list';
import type { CompositeProbeContext } from './probe';
import { layoutCompositeChild, probeCompositeLayout } from './probe';
import { cloneLayoutProposal, calculateLayoutSlotSize } from './proposal';

const empty = Object.freeze({ x: 0, y: 0, width: 0, height: 0 });

const invalidEnvironment = (environment: unknown) =>
  environment !== undefined &&
  (typeof environment !== 'object' ||
    environment === null ||
    Array.isArray(environment) ||
    ('scopes' in environment && environment.scopes !== undefined && !Array.isArray(environment.scopes)) ||
    ('transforms' in environment && environment.transforms !== undefined && !Array.isArray(environment.transforms)));

const isChildEnvironmentEqual = (item: ChildVariant, environment?: InputLayoutChildEnvironment) =>
  item.environment === environment ||
  (item.environment !== undefined &&
    environment !== undefined &&
    isJsonStructurallyEqual(item.environment, environment));

/** 按提案与环境查找已记录的直接子项变体 */
const findVariant = (slot: ChildSlot, proposal: LayoutProposal, environment?: InputLayoutChildEnvironment) => {
  for (let item = slot.first; item; item = item.next)
    if (isLayoutProposalEqual(item.proposal, proposal) && isChildEnvironmentEqual(item, environment)) return item;
};

const createVariant = (slot: ChildSlot, proposal: LayoutProposal, environment?: InputLayoutChildEnvironment) => {
  let inputs = slot.inputs;
  if (environment !== undefined) {
    let matchingInputs: ChildSlot['inputs'] | undefined;
    for (let other = slot.first; other; other = other.next) {
      if (isChildEnvironmentEqual(other, environment)) {
        matchingInputs = other.inputs;
        break;
      }
    }
    inputs = matchingInputs ?? { ...inputs };
  }
  const item: ChildVariant = { slot, proposal, environment, inputs, next: slot.first };
  slot.first = item;
  return item;
};

/** 构造直接子项测量与布局查询集合所需的运行环境选项 */
export type ChildQueriesOptions = {
  transformChains: ReadonlyArray<Transform>;
  environment: ContextEnvironment;
  assertActive: () => void;
  getOrCreatePlacementRight: (source: object) => { used: boolean };
  selection?: CompositeLayout<unknown>;
  recorder?: LayoutDependencyRecorder;
};

/** 位置独立于提案；局部求值不创建绘制事务，仅选择或显式视觉、引用查询需要它 */
export const createChildQueries = (
  context: CompositeProbeContext,
  instance: LayoutInstance,
  options: ChildQueriesOptions,
) => {
  const {
    transformChains,
    environment: bindings,
    assertActive: check,
    getOrCreatePlacementRight: right,
    selection,
    recorder,
  } = options;
  const { owner, runtime, key, occurrence } = context;
  const session = runtime.state.composite;
  // 求尺寸时没有放置权，单项包装也无需建立两张句柄表
  type Slot = { placement: LayoutChildPlacement; transaction?: { used: boolean } };
  const placements = selection?.placements;
  const single: Slot | undefined = placements?.length === 1 ? { placement: placements[0] } : undefined;
  let slots: Map<LayoutChildHandle, Slot> | undefined;
  if (placements && placements.length > 1) {
    slots = new Map();
    for (const placement of placements) slots.set(placement.layout, { placement });
  }
  const slotOf = (handle: LayoutChildHandle) =>
    single && single.placement.layout === handle ? single : slots?.get(handle);

  const throwLayoutContractViolation = (message: string): never => {
    throw createContractViolationError(owner.label + ' ' + message);
  };
  const requireChildVariant = (handle: LayoutChildHandle) => {
    if (selection && !slotOf(handle)) return throwLayoutContractViolation('requires a selected direct child layout');
    return (
      instance.variantsByHandle.get(handle) ??
      throwLayoutContractViolation('received a forged layout result or a handle from another callback')
    );
  };
  const assertValidLayout = (layout: CompositeLayout<unknown>) => {
    if (layout.projection && !instance.projections?.has(layout.projection))
      throwLayoutContractViolation('returned a foreign projection');
    const positions = layout.placements && layout.placements.length > 1 ? new Set<object>() : undefined;
    for (const placement of layout.placements ?? []) {
      const item =
        instance.variantsByHandle.get(placement.layout) ?? throwLayoutContractViolation('selected an invalid layout');
      if (positions?.has(item.slot.placement)) throwLayoutContractViolation('may place a direct child at most once');
      positions?.add(item.slot.placement);
    }
  };

  const resolveProbeOccurrence = (item: ChildVariant) => {
    if (item.slot.origin === occurrence && item.slot.locator !== undefined) return item.slot.locator;
    const locator = freezeOccurrence({
      sourcePath: occurrence.sourcePath,
      expansionPath: [...occurrence.expansionPath, { kind: CompileExpansionKind.Probe, index: item.slot.index }],
    });
    item.slot.origin = occurrence;
    item.slot.locator = locator;
    return locator;
  };

  const prepare = (item: ChildVariant) => {
    const {
      inputs,
      slot: { inheritance },
    } = item;
    let chain = transformChains;
    const composer = runtime.state.execution.scopeTransformComposer;
    for (const scope of item.environment?.scopes ?? []) {
      const { preliminaryTransforms, positionTarget } = prepareScopePlacement(
        { type: 'scope', position: scope.position, transforms: scope.transforms && [...scope.transforms] },
        {
          positionContext: createTreePositionContext(runtime, chain, undefined, inheritance),
          irPath: occurrence.sourcePath,
          onWarn: w => {
            throw createContractViolationError(owner.label + ' invalid layout environment: ' + w.message);
          },
        },
      );
      if (!preliminaryTransforms || positionTarget)
        return throwLayoutContractViolation('unresolved layout environment requires a concrete position');
      chain = composer.append(chain, preliminaryTransforms);
    }
    if (item.environment?.transforms?.length) chain = composer.append(chain, item.environment.transforms);
    item.world = chain;
    const target = {
      child: item.slot.child,
      proposal: item.proposal,
      occurrence: resolveProbeOccurrence(item),
    };
    const childContext = { ...context, subtreeContext: enterContext(bindings, inputs.provided) };
    const environment = {
      scopeChain: chain,
      scopeChainApplied: item.environment !== undefined,
      inheritance,
      inputs,
    };
    return { target, childContext, environment };
  };
  const attempt = <T>(item: ChildVariant, run: () => T): LayoutChildProbe<T> => {
    if (item.pending) return throwLayoutContractViolation('recursive layout request');
    item.pending = true;
    try {
      return Object.freeze({ kind: 'resolved' as const, result: run() });
    } catch (error) {
      recorder?.markTransient();
      if (isFatalProbeError(error)) throw error;
      const { child } = item.slot;
      return Object.freeze({
        kind: 'failed' as const,
        failure: createLayoutChildFailure(
          session.failures,
          owner,
          wrapLayoutProbeError(error),
          'namespace' in child ? child.namespace + '.' + child.type : child.type,
          resolveProbeOccurrence(item),
        ),
      });
    } finally {
      item.pending = false;
    }
  };
  const observeWorld = <T>(item: ChildVariant, run: () => T) => {
    const namespace = runtime.state.execution.namespaceStack;
    // localNamespace 为本层声明遮蔽同名目标，仍向外查找未命中的名称
    const previousRefCount = item.references?.length ?? 0;
    let pushed = 0;
    try {
      for (const scope of item.environment?.scopes ?? [])
        if (scope.localNamespace) {
          namespace.pushFrame();
          pushed++;
        }
      return namespace.observeReferences((name, entry, kind) => {
        if (namespace.isExternalRead(name, entry)) (item.references ??= []).push({ name, entry, kind });
      }, run);
    } catch (error) {
      if (item.references !== undefined) {
        if (previousRefCount === 0) item.references = undefined;
        else item.references.length = previousRefCount;
      }
      throw error;
    } finally {
      while (pushed-- > 0) namespace.popFrame();
    }
  };
  const compute = (item: ChildVariant, axis?: LayoutMeasurementAxis) => {
    const {
      slot: { inheritance },
      proposal,
    } = item;
    const child = item.slot.child;
    if ('paintOnly' in child && child.paintOnly)
      return axis ? contributionOfBounds(axis, empty) : { allocationBounds: empty };
    if (
      !('namespace' in child) &&
      child.type === 'node' &&
      (child.position === undefined || Array.isArray(child.position))
    ) {
      if (axis) return contributionOfBounds(axis, measureLocalNode(runtime, child, inheritance, proposal));
      return layoutLocalNode(runtime, child, inheritance, proposal);
    }
    const { childContext, target, environment } = prepare(item);
    if (instance.currentHistory && 'namespace' in child && !session.layoutInstances.has(item.inputs)) {
      const inner = new LayoutInstance();
      inner.previousHistory = instance.previousHistory?.children?.get(item.slot.key);
      session.layoutInstances.set(item.inputs, inner);
    }
    const result = observeWorld(item, () => layoutCompositeChild(childContext, target, environment, axis));
    return result.kind === 'layout' ? result.layout : result.contribution;
  };
  const requireChildSlot = (handle: CompositeChildHandle) =>
    instance.slotsByHandle.get(handle) ??
    throwLayoutContractViolation('requires a direct child handle of this instance');

  // 在已确认因果的主动重证中失败时，只把该次凭据交给紧接的当前回调
  let replayFailure: { item: ChildVariant; axis: LayoutMeasurementAxis; probe: LayoutChildProbe<never> } | undefined;
  let replayedMeasurements: Map<ChildVariant, Set<LayoutMeasurementAxis>> | undefined;
  const measure = (
    position: ChildSlot,
    proposal: LayoutProposal,
    axis: LayoutMeasurementAxis,
    environment: InputLayoutChildEnvironment | undefined,
    replay = false,
  ): LayoutChildProbe<LayoutContribution> => {
    let item = findVariant(position, proposal, environment);
    if (item?.pending) return throwLayoutContractViolation('recursive layout request');
    if (replayFailure && replayFailure.item === item && replayFailure.axis === axis) {
      const { probe } = replayFailure;
      replayFailure = undefined;
      recorder?.markTransient();
      return probe;
    }
    const known = item?.contributions?.[axis];
    if (known) {
      // 主动重证若因后续事件失效，正式回调重读仍需保留本轮真实测量的出处
      const executed = !replay && item !== undefined && (replayedMeasurements?.get(item)?.delete(axis) ?? false);
      recorder?.recordMeasurement(position, proposal, environment, known, executed);
      return Object.freeze({ kind: 'resolved', result: known });
    }
    item ??= createVariant(position, proposal, environment);
    const measured = item;
    const probe = attempt(measured, () => {
      const result = compute(measured, axis);
      if (!('axis' in result) || result.axis !== axis)
        return throwLayoutContractViolation('expected the requested measurement axis');
      const answer = projectContribution(result, measured.proposal);
      (measured.contributions ??= {})[axis] = answer;
      if (replay) {
        const measurements = (replayedMeasurements ??= new Map());
        let axes = measurements.get(measured);
        if (!axes) {
          axes = new Set();
          measurements.set(measured, axes);
        }
        axes.add(axis);
      }
      recorder?.recordMeasurement(position, proposal, environment, answer, true);
      return answer;
    });
    if (probe.kind === 'failed') {
      if (replay) replayFailure = { item: measured, axis, probe };
    }
    return probe;
  };

  const tryMeasureChild: CompositeLayoutContext['tryMeasureChild'] = <TAxis extends LayoutMeasurementAxis>(
    handle: CompositeChildHandle,
    proposal: LayoutProposal,
    axis: TAxis,
    environment?: InputLayoutChildEnvironment,
  ) => {
    check();
    if (!Object.is(axis, 'both') && !Object.is(axis, 'x') && !Object.is(axis, 'y'))
      return throwLayoutContractViolation('invalid measurement axis');
    if (invalidEnvironment(environment)) return throwLayoutContractViolation('invalid layout environment');
    return measure(
      requireChildSlot(handle),
      cloneLayoutProposal(proposal, key, occurrence),
      axis,
      environment,
    ) as LayoutChildProbe<Extract<LayoutContribution, { axis: TAxis }>>;
  };

  let selectionFailure: { item: ChildVariant; probe: LayoutChildProbe<never> } | undefined;
  const select = (
    position: ChildSlot,
    proposal: LayoutProposal,
    environment?: InputLayoutChildEnvironment,
    replay = false,
  ): LayoutChildProbe<LayoutChildHandle> => {
    const item = findVariant(position, proposal, environment) ?? createVariant(position, proposal, environment);
    if (item.pending) return throwLayoutContractViolation('recursive layout request');
    if (selectionFailure?.item === item) {
      const { probe } = selectionFailure;
      selectionFailure = undefined;
      recorder?.markTransient();
      return probe;
    }
    if (item.handle) {
      recorder?.recordSelection(item);
      return Object.freeze({ kind: 'resolved' as const, result: item.handle });
    }
    const probe = attempt(item, () => {
      const answer = compute(item);
      if ('axis' in answer) return throwLayoutContractViolation('cannot select a contribution');
      const slotSize = calculateLayoutSlotSize(answer.allocationBounds, item.proposal);
      item.layout = { ...answer, slotSize };
      const handle = Object.freeze({}) as LayoutChildHandle;
      instance.variantsByHandle.set(handle, item);
      item.handle = handle;
      recorder?.recordSelection(item);
      return handle;
    });
    if (replay && probe.kind === 'failed') selectionFailure = { item, probe };
    return probe;
  };
  const tryLayoutChild: CompositeLayoutContext['tryLayoutChild'] = (handle, proposal, environment) => {
    check();
    if (invalidEnvironment(environment)) return throwLayoutContractViolation('invalid layout environment');
    return select(requireChildSlot(handle), cloneLayoutProposal(proposal, key, occurrence), environment);
  };
  const materialize = (handle: LayoutChildHandle, actual?: ReadonlyArray<Transform>, capture = false) => {
    const item = requireChildVariant(handle);
    // 查询态没有产物权，若曾发布名称，只有世界链相同时才可直接采用该事务
    if (
      item.visual &&
      !capture &&
      (!actual || !item.visual.transaction.namespaceChanges.length || isJsonStructurallyEqual(item.world, actual))
    )
      return item.visual;
    const { childContext, target, environment } = prepare(item);
    const effectiveContext =
      !capture && runtime.context.shouldCaptureArtifacts
        ? { ...childContext, runtime: { ...runtime, context: { ...runtime.context, shouldCaptureArtifacts: false } } }
        : childContext;
    if (actual) {
      environment.scopeChain = actual;
      environment.scopeChainApplied = true;
      return probeCompositeLayout(effectiveContext, target, environment, true);
    }
    const result = observeWorld(item, () => probeCompositeLayout(effectiveContext, target, environment));
    item.visual = result;
    return result;
  };
  const recordProjection = <T>(
    item: ChildVariant,
    projection: Parameters<LayoutDependencyRecorder['recordProjection']>[1],
    value: T,
  ): T => (recorder ? recorder.recordProjection(item, projection, value) : value);
  const measureVisualBounds = (handle: LayoutChildHandle) => {
    check();
    const item = requireChildVariant(handle);
    return recordProjection(item, 'visual', materialize(handle).visualBounds);
  };
  const tryMeasureVisualBounds: CompositeLayoutContext['tryMeasureVisualBounds'] = handle => {
    check();
    return attempt(requireChildVariant(handle), () => measureVisualBounds(handle));
  };
  const privateProjection = (item: ChildVariant, projectionKey: object) => {
    const projection = item.layout!.projection;
    const entry = projection && session.layoutInstances.get(item.inputs)?.projections?.get(projection);
    return entry?.key === projectionKey ? entry.value : undefined;
  };
  const read: Pick<
    CompositeLayoutContext,
    'getAllocationBounds' | 'getAlignmentGuides' | 'getSlotSize' | 'getChildProjection' | 'resolvePathTargets'
  > = {
    getAllocationBounds: handle => {
      check();
      const item = requireChildVariant(handle);
      return recordProjection(item, 'allocationBounds', item.layout!.allocationBounds);
    },
    getAlignmentGuides: handle => {
      check();
      const item = requireChildVariant(handle);
      return recordProjection(item, 'alignmentGuides', item.layout!.alignmentGuides ?? []);
    },
    getSlotSize: handle => {
      check();
      const item = requireChildVariant(handle);
      return recordProjection(item, 'slotSize', item.layout!.slotSize);
    },
    getChildProjection: <T>(handle: LayoutChildHandle, projectionKey: CompositeContextKey<T>) => {
      check();
      assertCompositeContextKey(projectionKey);
      const item = requireChildVariant(handle);
      return recordProjection(item, projectionKey, privateProjection(item, projectionKey) as T | undefined);
    },
    resolvePathTargets: (handle, query) => {
      check();
      recorder?.markTransient();
      return materialize(handle).resolvePathTargets(query);
    },
  };
  let evidence: LayoutEvidence | undefined;
  const getOrCreateLayoutEvidence = (): LayoutEvidence =>
    (evidence ??= {
      environment: bindings,
      measurement: (position, dependency) => {
        const axis = dependency.expected.axis;
        const item = findVariant(position, dependency.proposal, dependency.environment);
        const answer = item?.contributions?.[axis];
        if (answer) return answer;
        // 只使用本轮 Node 已求得的正文尺寸，不从正式槽或其他轴推测成功。
        const child = position.child;
        if ('namespace' in child || child.type !== 'node' || child.paintOnly || !item?.layout) return;
        const measured = findNodeMeasurement(runtime, child, position.inheritance, dependency.proposal);
        if (measured) return projectContribution(contributionOfBounds(axis, measured.size), dependency.proposal);
      },
      replayMeasurement: (position, dependency) => {
        const result = measure(position, dependency.proposal, dependency.expected.axis, dependency.environment, true);
        if (result.kind === 'resolved') return result.result;
      },
      replaySelection: (position, dependency) => select(position, dependency.proposal, dependency.environment, true),
      projection: (position, dependency) => {
        const item = findVariant(position, dependency.proposal, dependency.environment);
        if (!item?.layout) return false;
        const { projection, value } = dependency;
        if (typeof projection !== 'string') return Object.is(privateProjection(item, projection), value);
        if (projection === 'visual') return !!item.visual && isJsonStructurallyEqual(item.visual.visualBounds, value);
        return isJsonStructurallyEqual(
          projection === 'alignmentGuides' ? (item.layout.alignmentGuides ?? []) : item.layout[projection],
          value,
        );
      },
    });
  const placeChild = (handle: LayoutChildHandle): CompositeCompileChild => {
    const item = requireChildVariant(handle);
    const slot = slotOf(handle) ?? throwLayoutContractViolation('cannot place an unselected child');
    const { placement } = slot;
    if (slot.transaction) return throwLayoutContractViolation('placed the same child twice');
    const {
      inputs,
      slot: { scopes, child, inheritance },
    } = item;
    const history = session.layoutInstances.get(inputs)?.currentHistory;
    if (instance.currentHistory && history)
      (instance.currentHistory.children ??= new Map()).set(item.slot.key, history);
    const replay = {};
    const transaction = {
      owner,
      used: false,
      placement: item.slot.placement !== item.slot.handle ? right(item.slot.placement) : undefined,
      declaration: {
        childKey: item.slot.key,
        child,
        proposal: item.proposal,
        scopes,
        environment: placement.environment ?? item.environment,
      },
      nestedIds: opaqueDescendantIds(child),
      // 重放凭证只校验声明位置，不携带子组件自行派生的入口环境
      inheritance,
      emit: (actual: ReadonlyArray<Transform>, shouldCaptureArtifacts: boolean) => {
        if (item.references) {
          const namespace = runtime.state.execution.namespaceStack;
          if (!doReferencesMatch(item.references, namespace))
            throwLayoutContractViolation('placement environment shadows measured reference');
          const composer = runtime.state.execution.scopeTransformComposer;
          const original = composer.compose(item.world ?? []);
          const destination = composer.compose(actual);
          if (
            !isJsonStructurallyEqual(original.forward, destination.forward) ||
            original.rotation !== destination.rotation ||
            original.scaleX !== destination.scaleX ||
            original.scaleY !== destination.scaleY
          )
            throwLayoutContractViolation('placement environment differs from the measured reference frame');
        }
        return materialize(handle, actual, shouldCaptureArtifacts).transaction;
      },
    };
    slot.transaction = transaction;
    session.replayTransactions.set(replay, transaction);
    const transforms = (placement.environment ?? item.environment)?.transforms;
    return createCompositeReplayChild(session, owner, replay, { transforms, clip: placement.clip });
  };
  let placementsByChildKey: Map<string, LayoutChildPlacement> | undefined;
  const restore = (previous: CompositeReplayDeclaration, wrapper?: CompositeReplayWrapper) => {
    if (placementsByChildKey === undefined) {
      placementsByChildKey = new Map();
      for (const placement of placements ?? []) {
        const item = requireChildVariant(placement.layout);
        if (!placementsByChildKey.has(item.slot.key)) {
          placementsByChildKey.set(item.slot.key, placement);
        }
      }
    }
    const placement = placementsByChildKey.get(previous.childKey);
    if (placement === undefined) return throwLayoutContractViolation('missing retained placement');
    const item = requireChildVariant(placement.layout);
    if (!isLayoutProposalEqual(item.proposal, previous.proposal))
      return throwLayoutContractViolation('retained placement requires matching proposal');
    if (
      !isJsonStructurallyEqual(previous.environment, placement.environment ?? item.environment) ||
      !isJsonStructurallyEqual(wrapper?.clip, placement.clip) ||
      !isJsonStructurallyEqual(wrapper?.transforms, (placement.environment ?? item.environment)?.transforms) ||
      !isJsonStructurallyEqual(previous.scopes, item.slot.scopes)
    )
      return throwLayoutContractViolation('retained placement requires matching environment');
    return placeChild(placement.layout);
  };
  const verify = () => {
    for (const placement of placements ?? [])
      if (!slotOf(placement.layout)?.transaction?.used)
        throwLayoutContractViolation('must place every selected child exactly once');
  };
  return {
    restore,
    getOrCreateLayoutEvidence,
    read,
    layout: { tryMeasureChild, tryLayoutChild, tryMeasureVisualBounds },
    output: { measureVisualBounds, placeChild },
    assertValidLayout,
    verify,
  };
};
