import { DEFAULT_CANONICAL_THEME, naturalLayoutProposal } from '@retikz/core';
import type {
  CompositeBoundChild,
  CompositeCompileChild,
  CompositeLayoutContext,
  CompositeOutputContext,
  CompositeStructureContext,
  CompositeLayoutRequest,
  CompositeLayoutResult,
  CompositeLayout,
  CompositeChildHandle,
  LayoutChildHandle,
  LayoutChildProbe,
  LayoutContribution,
  LayoutMeasurementAxis,
  LayoutProposal,
} from '@retikz/core';

type LayoutContext = CompositeLayoutContext<never> & CompositeOutputContext<never>;

export function leafSize(proposal: LayoutProposal, responsive: boolean) {
  const x = proposal.x;
  let width = 16;
  if (responsive && x.kind === 'exact') width = x.value;
  if (responsive && x.kind === 'intrinsic' && x.mode === 'minimum') width = 4;
  if (responsive && x.kind === 'range') width = Math.min(width, x.max ?? width);
  return { width, height: responsive ? 128 / width : 8 };
}

// 在计时外包装调用；仅在同一次 layout 请求内按子项、求值种类和提案判重，不跨请求推断缓存命中。
export function observeContext<T extends CompositeLayoutContext>(context: T, counts: Record<string, number>): T {
  const seen = new Map<object, Set<string>>();
  function record(child: object, proposal: LayoutProposal, operation: string) {
    const key = JSON.stringify([operation, proposal]);
    const previous = seen.get(child) ?? new Set<string>();
    if (previous.has(key)) counts.repeatWithinRequest++;
    previous.add(key);
    seen.set(child, previous);
  }
  return {
    ...context,
    tryMeasureChild(child, proposal, axis) {
      counts.measure++;
      record(child, proposal, axis);
      return context.tryMeasureChild(child, proposal, axis);
    },
    tryLayoutChild(child, proposal) {
      counts.layout++;
      record(child, proposal, 'layout');
      return context.tryLayoutChild(child, proposal);
    },
  } satisfies CompositeLayoutContext;
}

export const observePlacement = <T extends CompositeOutputContext>(context: T, counts: Record<string, number>): T => ({
  ...context,
  placeChild(handle) {
    counts.place++;
    return context.placeChild(handle);
  },
});
export const counters = () => ({ measure: 0, layout: 0, place: 0, repeatWithinRequest: 0 });

// 受控宿主不执行 Core。私有品牌仅作本次 fixture 内的标识，不传给真实协调器。
export function containerContext(
  count: number,
  responsive: boolean,
  slotWidths?: ReadonlyArray<readonly [number, number]>,
): LayoutContext {
  const slotsPerItem = slotWidths ? 2 : 1;
  const handles = Array.from({ length: count * slotsPerItem }, () => ({}) as CompositeBoundChild);
  const widths = new Map<unknown, number>();
  slotWidths?.forEach(([first, second], i) => {
    widths.set(handles[2 * i], first);
    widths.set(handles[2 * i + 1], second);
  });
  const sizeOf = (child: unknown, proposal: LayoutProposal) =>
    slotWidths ? { width: widths.get(child)!, height: 8 } : leafSize(proposal, responsive);
  const compileChild = {} as CompositeCompileChild;
  type Size = { width: number; height: number };
  const sizeFor = (handle: LayoutChildHandle) => handle as unknown as Size;
  const boundsOf = (handle: LayoutChildHandle) => ({ x: 0, y: 0, ...sizeFor(handle) });
  const unsupported = (): never => {
    throw new Error('Unexpected host capability in layout benchmark');
  };
  const host = {
    runtimeInput: undefined,
    getOrCreateLayoutFact: (_key, _inputs, create) => create(),
    canPatch: false,
    shouldCaptureArtifacts: false,
    theme: DEFAULT_CANONICAL_THEME,
    defaults: {},
    classes: [],
    compositeDefaults: [],
    transferChild: unsupported,
    bindChild: unsupported,
    provideContext: unsupported,
    readContext: () => undefined,
    keyed: unsupported,
    withScope: unsupported,
    warn: unsupported,
    raise: unsupported,
    resolvePathTargets: unsupported,
    getOrCreateChild: (_, create) => create() as unknown as CompositeChildHandle,
    createLayoutProjection: () => ({}) as ReturnType<CompositeLayoutContext['createLayoutProjection']>,
    getChildProjection: () => undefined,
    tryMeasureVisualBounds: layout => ({ kind: 'resolved', result: boundsOf(layout) }),
    measureTextBlock: unsupported,
    getSlotSize: sizeFor,
    getAllocationBounds: boundsOf,
    measureVisualBounds: boundsOf,
    getAlignmentGuides: () => [],
    selectSourceChild: path =>
      handles[path[2] === 'slots' ? Number(path[1]) * slotsPerItem + Number(path[3]) : Number(path[1])],
    tryMeasureChild: <T extends LayoutMeasurementAxis>(
      child: CompositeChildHandle,
      proposal: LayoutProposal,
      axis: T,
    ) => {
      const { width, height } = sizeOf(child, proposal);
      const answer: LayoutContribution =
        axis === 'x' ? { axis, width } : axis === 'y' ? { axis, height } : { axis, width, height };
      return { kind: 'resolved', result: answer } as LayoutChildProbe<Extract<LayoutContribution, { axis: T }>>;
    },
    tryLayoutChild: (child, proposal) => ({
      kind: 'resolved',
      result: sizeOf(child, proposal) as unknown as LayoutChildHandle,
    }),
    placeChild: () => compileChild,
    createScope: () => compileChild,
  } satisfies LayoutContext;
  return host;
}

export function runContainer<TSource, TStructure, TInput, TOutput>(
  definition: {
    prepare: (source: TSource, ctx: CompositeStructureContext<never>) => TStructure;
    layout: (
      structure: TStructure,
      request: CompositeLayoutRequest,
      ctx: CompositeLayoutContext<never>,
    ) => CompositeLayoutResult<TInput>;
    compose: (structure: TStructure, selected: CompositeLayout<TInput>, ctx: CompositeOutputContext<never>) => TOutput;
  },
  node: NoInfer<TSource>,
  ctx: LayoutContext,
) {
  const structure = definition.prepare(node, ctx);
  const result = definition.layout(structure, { kind: 'layout', proposal: naturalLayoutProposal }, ctx);
  if (result.kind !== 'layout') throw Error('expected layout');
  return {
    ...definition.compose(structure, result.layout, ctx),
    allocationBounds: result.layout.allocationBounds,
    placements: result.layout.placements,
  };
}
