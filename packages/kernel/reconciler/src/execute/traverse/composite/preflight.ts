import type { IRClip } from '@retikz/core';
import { createContractViolationError, guardProviderOutput, resolveClip } from '@retikz/core';

import type { CompileRuntime, CompositeCompileOwner, CompositeReplay, SelectedPlacement } from '../../runtime';
import { isCompositeOutputHandle, requireOwnedHandle } from './handle';
import type { PreparedCompositeOutputs, PreparedReplay, PreparedRuntimeOutput } from './types';

/** 预检完整输出树并在成功后消费句柄 */
export const preflightCompositeOutputs = (
  runtime: CompileRuntime,
  outputs: ReadonlyArray<unknown>,
  owner: CompositeCompileOwner,
): PreparedCompositeOutputs => {
  const preparedOutputs = new Map<object, PreparedRuntimeOutput>();
  const preparedReplays = new Map<CompositeReplay, PreparedReplay>();
  const entriesToConsume: Array<{ used: boolean }> = [];
  const transactionsToConsume: Array<SelectedPlacement> = [];

  const placements = new Set<{ used: boolean }>();
  const place = (placement: { used: boolean }) => {
    if (placement.used || placements.has(placement))
      throw createContractViolationError(owner.label + ' cannot place the same bound child more than once.');
    placements.add(placement);
  };

  const lowerClip = (clip: IRClip | undefined) =>
    clip === undefined || runtime.context.layoutOnly !== undefined
      ? undefined
      : runtime.state.workspace.clipRegistry.lower(
          resolveClip(clip, {
            clipRegistry: runtime.env.registries.clipRegistry,
            irPath: ['clip'],
          }),
        );

  const visitHandle = (handle: unknown): void => {
    const entry = requireOwnedHandle(runtime.state.composite.outputChildren, handle, owner, {
      article: 'an',
      label: 'output child',
    });
    const handleObject = handle as object;

    if (entry.used) {
      throw createContractViolationError(`${owner.label} received an output child that was already consumed.`);
    }

    if (preparedOutputs.has(handleObject)) {
      throw createContractViolationError(`${owner.label} received the same output child more than once.`);
    }

    entriesToConsume.push(entry);
    if (entry.child.kind === 'bound') {
      place(entry.placement ?? entry);
      preparedOutputs.set(handleObject, { output: entry.child });
      return;
    }

    if (entry.child.kind === 'scope') {
      const { props } = entry.child;
      const scopeClipPath = lowerClip(guardProviderOutput(owner.label, () => props.clip));
      preparedOutputs.set(handleObject, {
        output: entry.child,
        ...(scopeClipPath === undefined ? {} : { scopeClipPath }),
      });

      for (const child of entry.child.children) if (isCompositeOutputHandle(runtime, child)) visitHandle(child);

      return;
    }

    preparedOutputs.set(handleObject, { output: entry.child });
    const transaction = requireOwnedHandle(runtime.state.composite.replayTransactions, entry.child.replay, owner, {
      article: 'a',
      label: 'replay token',
    });

    if (transaction.placement) place(transaction.placement);
    if (transaction.used) {
      throw createContractViolationError(
        `${transaction.owner.label} replay token may be placed at most once and was already replayed.`,
      );
    }

    if (preparedReplays.has(entry.child.replay)) {
      throw createContractViolationError(
        `${owner.label} received the same replay token more than once and it was already replayed.`,
      );
    }

    const wrapperClipPath = lowerClip(entry.child.wrapper?.clip);
    preparedReplays.set(entry.child.replay, {
      transaction,
      ...(wrapperClipPath === undefined ? {} : { wrapperClipPath }),
    });
    transactionsToConsume.push(transaction);
  };

  for (const output of outputs) if (isCompositeOutputHandle(runtime, output)) visitHandle(output);
  placements.forEach(placement => (placement.used = true));
  entriesToConsume.forEach(entry => (entry.used = true));
  transactionsToConsume.forEach(transaction => (transaction.used = true));

  return { outputs: preparedOutputs, replays: preparedReplays };
};
