import type {
  AnyCompositeDefinition,
  CompositeLayout,
  CompositeLayoutResult,
  IRChild,
  LayoutChildHandle,
  LayoutProposal,
} from '@retikz/core';
import {
  ChildSchema,
  CompositeBaseSchema,
  defineComposite,
  LayoutChildProbeKind,
  naturalLayoutProposal,
} from '@retikz/core';
import type { BoundsRect } from '@retikz/math';
import type { CompileOptions, ExecuteOptions } from '@retikz/reconciler';
import { literal } from 'zod';

import { compileTestResult, compileTestResultWithArtifacts } from './compilation';

/** 通过公开父级布局探针观测到的子项布局几何结果 */
export type ObservedLayout = Readonly<
  Pick<CompositeLayout<undefined>, 'allocationBounds' | 'alignmentGuides'> & {
    slotSize: Readonly<{ width: number; height: number }>;
    visualBounds?: Readonly<BoundsRect>;
  }
>;

const createLayoutHarness = (
  proposal: LayoutProposal,
  onObserved: (observed: ObservedLayout) => void,
  measureVisualBounds: boolean,
) =>
  defineComposite({
    namespace: 'standard-test',
    type: 'layout-harness',
    schema: CompositeBaseSchema.extend({
      namespace: literal('standard-test'),
      type: literal('layout-harness'),
      child: ChildSchema,
    }),
    prepare: (_, context) => context.getOrCreateChild('subject', () => context.selectSourceChild(['child'])),
    layout: (handle, _, context): CompositeLayoutResult<LayoutChildHandle> => {
      const probe = context.tryLayoutChild(handle, proposal);
      if (probe.kind === LayoutChildProbeKind.Failed) return context.raise(probe.failure);
      const selected = probe.result;
      const allocationBounds = context.getAllocationBounds(selected);
      if (!measureVisualBounds) {
        onObserved({
          allocationBounds,
          slotSize: context.getSlotSize(selected),
          alignmentGuides: context.getAlignmentGuides(selected),
        });
      }
      return {
        kind: 'layout',
        layout: { allocationBounds, placements: [{ layout: selected }], outputInput: selected },
      };
    },
    compose: (_, { outputInput }: CompositeLayout<LayoutChildHandle>, context) => {
      if (measureVisualBounds) {
        onObserved({
          allocationBounds: context.getAllocationBounds(outputInput),
          slotSize: context.getSlotSize(outputInput),
          alignmentGuides: context.getAlignmentGuides(outputInput),
          visualBounds: context.measureVisualBounds(outputInput),
        });
      }
      return { children: [context.placeChild(outputInput)] };
    },
  });

/** 在公开布局探针父容器中编译单个被测 child，返回场景结果与观测到的布局分配 */
export const compileWithLayoutHarness = <const TComposite extends AnyCompositeDefinition = AnyCompositeDefinition>(
  child: IRChild,
  options: CompileOptions<TComposite> = {},
  {
    proposal = naturalLayoutProposal,
    execution = {},
    measureVisualBounds = false,
  }: {
    proposal?: LayoutProposal;
    execution?: ExecuteOptions;
    measureVisualBounds?: boolean;
  } = {},
) => {
  let observed: ObservedLayout | undefined;
  const harness = createLayoutHarness(
    proposal,
    value => {
      observed = value;
    },
    measureVisualBounds,
  );
  const output = compileTestResult(
    { type: 'scene', version: 1, children: [{ namespace: 'standard-test', type: 'layout-harness', child }] },
    { padding: 0, ...options, composites: [harness, ...(options.composites ?? [])] },
    execution,
  );
  if (observed === undefined) throw new Error('Expected layout harness probe to resolve');
  return { observed, output };
};

/** 在公开布局探针父容器中编译单个被测 child 并捕获领域产物 */
export const compileWithLayoutHarnessArtifacts = <
  const TComposite extends AnyCompositeDefinition = AnyCompositeDefinition,
>(
  child: IRChild,
  options: CompileOptions<TComposite> = {},
  {
    proposal = naturalLayoutProposal,
    execution = {},
    measureVisualBounds = false,
  }: {
    proposal?: LayoutProposal;
    execution?: Omit<ExecuteOptions, 'shouldCaptureArtifacts'>;
    measureVisualBounds?: boolean;
  } = {},
) => {
  let observed: ObservedLayout | undefined;
  const harness = createLayoutHarness(
    proposal,
    value => {
      observed = value;
    },
    measureVisualBounds,
  );
  const output = compileTestResultWithArtifacts(
    { type: 'scene', version: 1, children: [{ namespace: 'standard-test', type: 'layout-harness', child }] },
    { padding: 0, ...options, composites: [harness, ...(options.composites ?? [])] },
    execution,
  );
  if (observed === undefined) throw new Error('Expected layout harness probe to resolve');
  return { observed, output };
};
