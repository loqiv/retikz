import type {
  CompositeCompileChild,
  InputLayoutChildEnvironment,
  LayoutChildHandle,
  LayoutChildPlacement,
  LayoutProposal,
  Transform,
} from '@retikz/core';
import { isJsonStructurallyEqual } from '@retikz/foundation';

import type {
  ChildSlot,
  ChildVariant,
  CompositeReplayDeclaration,
  CompositeReplayWrapper,
  LayoutInstance,
} from '../../runtime';
import { isLayoutProposalEqual } from '../../runtime';
import { doReferencesMatch } from '../../shared';
import { createCompositeReplayChild } from './handle';
import { opaqueDescendantIds } from './output-list';
import type { CompositeProbeContext } from './probe';
import type { ProbeCompositeLayoutResult } from './probe';

/** 选中放置项与对应一次性重放事务的槽位记录 */
export type PlacementSlot = {
  placement: LayoutChildPlacement;
  transaction?: { used: boolean };
};

/** 校验可选的直接子项布局环境对象结构 */
export const invalidEnvironment = (environment: unknown): boolean =>
  environment !== undefined &&
  (typeof environment !== 'object' ||
    environment === null ||
    Array.isArray(environment) ||
    ('scopes' in environment && environment.scopes !== undefined && !Array.isArray(environment.scopes)) ||
    ('transforms' in environment && environment.transforms !== undefined && !Array.isArray(environment.transforms)));

/** 比较直接子项变体的放置环境是否等价 */
export const isChildEnvironmentEqual = (item: ChildVariant, environment?: InputLayoutChildEnvironment): boolean =>
  item.environment === environment ||
  (item.environment !== undefined &&
    environment !== undefined &&
    isJsonStructurallyEqual(item.environment, environment));

/** 按提案与环境查找已记录的直接子项变体 */
export const findVariant = (
  slot: ChildSlot,
  proposal: LayoutProposal,
  environment?: InputLayoutChildEnvironment,
): ChildVariant | undefined => {
  for (let item = slot.first; item; item = item.next)
    if (isLayoutProposalEqual(item.proposal, proposal) && isChildEnvironmentEqual(item, environment)) return item;
};

/** 在槽位链表头创建并登记新的直接子项变体 */
export const createVariant = (
  slot: ChildSlot,
  proposal: LayoutProposal,
  environment?: InputLayoutChildEnvironment,
): ChildVariant => {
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

/** 创建选中直接子项的重放放置、恢复与完备性校验器 */
export const createChildPlacementHelpers = (options: {
  context: CompositeProbeContext;
  instance: LayoutInstance;
  placements: ReadonlyArray<LayoutChildPlacement> | undefined;
  slotOf: (handle: LayoutChildHandle) => PlacementSlot | undefined;
  requireChildVariant: (handle: LayoutChildHandle) => ChildVariant;
  throwLayoutContractViolation: (message: string) => never;
  right: (source: object) => { used: boolean };
  materialize: (
    handle: LayoutChildHandle,
    actual?: ReadonlyArray<Transform>,
    capture?: boolean,
  ) => ProbeCompositeLayoutResult;
}) => {
  const {
    context,
    instance,
    placements,
    slotOf,
    requireChildVariant,
    throwLayoutContractViolation,
    right,
    materialize,
  } = options;
  const { owner, runtime } = context;
  const session = runtime.state.composite;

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

  return { placeChild, restore, verify };
};
