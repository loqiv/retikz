import type {
  CompositeChildHandle,
  CompositeContextKey,
  CompositeLayout,
  CompositeLayoutContext,
  InputLayoutChildEnvironment,
  LayoutChildHandle,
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
  ContextEnvironment,
  LayoutDependencyRecorder,
  LayoutEvidence,
} from '../../runtime';
import { LayoutInstance, enterContext } from '../../runtime';
import { freezeOccurrence, wrapLayoutProbeError } from '../../shared';
import { createTreePositionContext } from '../_shared';
import { findNodeMeasurement, layoutLocalNode, measureLocalNode } from '../leaf';
import { createLayoutChildFailure } from './failure';
import { contributionOfBounds, projectContribution } from './layout';
import { createChildPlacementHelpers, createVariant, findVariant, invalidEnvironment } from './measurement-variant';
import type { PlacementSlot } from './measurement-variant';
import type { CompositeProbeContext } from './probe';
import { layoutCompositeChild, probeCompositeLayout } from './probe';
import { calculateLayoutSlotSize, cloneLayoutProposal } from './proposal';

const empty = Object.freeze({ x: 0, y: 0, width: 0, height: 0 });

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
  const placements = selection?.placements;
  const single: PlacementSlot | undefined = placements?.length === 1 ? { placement: placements[0] } : undefined;
  let slots: Map<LayoutChildHandle, PlacementSlot> | undefined;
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
      const sourcePath = resolveProbeOccurrence(item).sourcePath;
      if (axis) return contributionOfBounds(axis, measureLocalNode(runtime, child, inheritance, proposal, sourcePath));
      return layoutLocalNode(runtime, child, inheritance, proposal, sourcePath);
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
  const { placeChild, restore, verify } = createChildPlacementHelpers({
    context,
    instance,
    placements,
    slotOf,
    requireChildVariant,
    throwLayoutContractViolation,
    right,
    materialize,
  });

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
