import type {
  CompositeCompileChild,
  CompositeCompileContext,
  CompositeOutputChild,
  CompositeReplayWrapper,
  IRChild,
  IRScope,
  LayoutChildProbe,
  LayoutChildResult,
  LayoutMeasurementAxis,
  LayoutProposal,
} from '@retikz/core';
import { LayoutChildProbeKind } from '@retikz/core';
import type { IRFlexLayout, LayoutArtifactItemBase } from '@retikz/layout';
import { compileFlexLayout, LAYOUT_NAMESPACE, LayoutType } from '@retikz/layout';
import type { BoundsRect } from '@retikz/math';
import { mergeBoundsRects } from '@retikz/math';

import { RetikzDiagramError, RetikzDiagramErrorCode } from '../../../errors';

/** 已提前完成单次编译的主绘图区输入，供外框直接复用尺寸、视觉边界与重放输出 */
export type PrecompiledFoundationDrawing = Readonly<{
  /** 主绘图区的布局探测结果（承载分配边界、视觉边界与槽位尺寸） */
  probe: LayoutChildResult;
  /** 可选的重放工厂，用于在接收外框平移/裁剪包装器时输出预封装子节点 */
  replayOutput?: (context: CompositeCompileContext, wrapper?: CompositeReplayWrapper) => CompositeCompileChild;
  /** 开启产物收集且外框含 Flex 布局时供 Core 登记嵌套 Flex 产物的原始绘图子节点 */
  rawChild?: IRChild;
}>;

/** 外框单次 Flex 编译返回的局部子树、边界与嵌套索引 */
export type CompiledFlexSubtree = Readonly<{
  children: ReadonlyArray<CompositeOutputChild>;
  allocationBounds: BoundsRect;
  visualBounds: BoundsRect;
  artifactItems?: ReadonlyArray<LayoutArtifactItemBase>;
  nestedBySourceIndex: ReadonlyMap<number, CompiledFlexSubtree>;
}>;

/** 外框占位的空作用域图元，用于拦截主绘图区槽位与空壳 Surface 视觉边界测量 */
export const DRAWING_PLACEHOLDER: IRScope = Object.freeze({ type: 'scope', children: [] });

/** 仅供合成 Flex 结果持有的私有占位回放令牌；若意外透传给真实 reconciler 会立刻暴露而非误重放主绘图区 */
const SYNTHETIC_REPLAY_TOKEN: LayoutChildResult['replay'] = Object.freeze({}) as unknown as LayoutChildResult['replay'];

/** 判断子元素是否为 Layout Flex 复合节点 */
export const isFlexLayout = (child: IRChild): child is IRFlexLayout =>
  'namespace' in child && child.namespace === LAYOUT_NAMESPACE && child.type === LayoutType.Flex;

/** 判断子元素是否为 Core Scope 节点 */
export const isScope = (child: IRChild): child is IRScope => child.type === 'scope';

/** 抛出外框组合阶段不变量错误 */
export const foundationCompositionFailure = (reason: string): never => {
  throw new RetikzDiagramError({
    code: RetikzDiagramErrorCode.FoundationCompositionFailed,
    message: `Diagram Foundation could not expose its canonical Layout placement: ${reason}`,
    details: { stage: 'assemble', path: [], reason },
  });
};

const proposalKeyOf = (proposal: LayoutProposal): string => {
  const axisKey = (axis: LayoutProposal['x']): string => {
    if (axis.kind === 'exact') return `e:${axis.value}`;
    if (axis.kind === 'range') return `r:${axis.min}:${axis.max ?? ''}`;
    return `i:${axis.mode}`;
  };
  return `${axisKey(proposal.x)}|${axisKey(proposal.y)}`;
};

const wrapCompileChild = (
  context: CompositeCompileContext,
  child: CompositeCompileChild,
  wrapper: CompositeReplayWrapper | undefined,
): CompositeCompileChild => {
  if (wrapper === undefined) return child;
  const props: Omit<IRScope, 'type' | 'children'> = {
    ...(wrapper.transforms === undefined ? {} : { transforms: [...wrapper.transforms] }),
    ...(wrapper.clip === undefined ? {} : { clip: wrapper.clip }),
  };
  return props.transforms === undefined && props.clip === undefined ? child : context.createScope(props, [child]);
};

const measureFromResult = (
  result: LayoutChildResult,
  axis: LayoutMeasurementAxis,
): {
  kind: typeof LayoutChildProbeKind.Resolved;
  result:
    | { axis: 'x'; width: number }
    | { axis: 'y'; height: number }
    | { axis: 'both'; width: number; height: number };
} => {
  if (axis === 'x') return { kind: LayoutChildProbeKind.Resolved, result: { axis: 'x', width: result.slotSize.width } };
  if (axis === 'y')
    return { kind: LayoutChildProbeKind.Resolved, result: { axis: 'y', height: result.slotSize.height } };
  return {
    kind: LayoutChildProbeKind.Resolved,
    result: { axis: 'both', width: result.slotSize.width, height: result.slotSize.height },
  };
};

/** 单次递归编译外框 Flex 子树，透传已编译主绘图区并在同一次遍历中采集区域几何 */
export const compileFoundationFlex = (
  flex: IRFlexLayout,
  proposal: LayoutProposal,
  context: CompositeCompileContext,
  drawing: PrecompiledFoundationDrawing,
  shouldCaptureArtifacts: boolean,
): CompiledFlexSubtree => {
  const authoredChildren = flex.children ?? [];
  const boundChildren = authoredChildren.map(item => context.bindChild(item.child, []));
  const childIndexByBound = new Map<unknown, number>(boundChildren.map((bound, index) => [bound, index]));
  const syntheticResults = new Map<LayoutChildResult, CompositeCompileChild>();
  const nestedBySourceIndex = new Map<number, CompiledFlexSubtree>();
  const probeCache = new Map<number, Map<string, LayoutChildProbe>>();
  const nestedCache = new Map<number, Map<string, { compiled: CompiledFlexSubtree; result: LayoutChildResult }>>();

  const compileNestedFlex = (
    index: number,
    nestedFlex: IRFlexLayout,
    wrapperScope: IRScope | undefined,
    childProposal: LayoutProposal,
  ): { compiled: CompiledFlexSubtree; result: LayoutChildResult } => {
    const key = proposalKeyOf(childProposal);
    let byProposal = nestedCache.get(index);
    if (byProposal === undefined) {
      byProposal = new Map();
      nestedCache.set(index, byProposal);
    }
    const cached = byProposal.get(key);
    if (cached !== undefined) {
      nestedBySourceIndex.set(index, cached.compiled);
      return cached;
    }

    const nestedContext = wrapperScope === undefined ? context : context.withScope(wrapperScope);
    const compiled = compileFoundationFlex(nestedFlex, childProposal, nestedContext, drawing, shouldCaptureArtifacts);
    const outputChild: CompositeCompileChild =
      wrapperScope === undefined
        ? context.createScope({}, compiled.children)
        : nestedContext.createScope(
            {
              ...(wrapperScope.defaults === undefined ? {} : { defaults: wrapperScope.defaults }),
              ...(wrapperScope.localNamespace === undefined ? {} : { localNamespace: wrapperScope.localNamespace }),
            },
            compiled.children,
          );
    const result: LayoutChildResult = {
      allocationBounds: compiled.allocationBounds,
      visualBounds: compiled.visualBounds,
      slotSize: { width: compiled.allocationBounds.width, height: compiled.allocationBounds.height },
      replay: SYNTHETIC_REPLAY_TOKEN,
    };
    syntheticResults.set(result, outputChild);
    nestedBySourceIndex.set(index, compiled);
    const entry = { compiled, result };
    byProposal.set(key, entry);
    return entry;
  };

  const resolveIndexedChild = (
    activeContext: CompositeCompileContext,
    index: number,
    childProposal: LayoutProposal,
  ): LayoutChildProbe => {
    const authored = authoredChildren[index].child;
    if (authored === DRAWING_PLACEHOLDER) {
      return { kind: LayoutChildProbeKind.Resolved, result: drawing.probe };
    }

    if (isFlexLayout(authored)) {
      return {
        kind: LayoutChildProbeKind.Resolved,
        result: compileNestedFlex(index, authored, undefined, childProposal).result,
      };
    }

    if (isScope(authored) && authored.children.length === 1 && isFlexLayout(authored.children[0])) {
      return {
        kind: LayoutChildProbeKind.Resolved,
        result: compileNestedFlex(index, authored.children[0], authored, childProposal).result,
      };
    }

    const key = proposalKeyOf(childProposal);
    let byProposal = probeCache.get(index);
    if (byProposal === undefined) {
      byProposal = new Map();
      probeCache.set(index, byProposal);
    }
    const cached = byProposal.get(key);
    if (cached !== undefined) return cached;

    const probe = activeContext.layoutChild(boundChildren[index], childProposal);
    byProposal.set(key, probe);
    return probe;
  };

  const createFlexProxyContext = (base: CompositeCompileContext): CompositeCompileContext => ({
    ...base,
    shouldCaptureArtifacts,
    evaluation: { kind: 'layout' },
    proposal,
    withScope: scope => createFlexProxyContext(base.withScope(scope)),
    selectSourceChild: path => boundChildren[path[1] as number],
    layoutChild: (child, childProposal) => {
      const index = childIndexByBound.get(child);
      return index === undefined
        ? base.layoutChild(child, childProposal)
        : resolveIndexedChild(base, index, childProposal);
    },
    measureChild: (child, childProposal, axis) => {
      const index = childIndexByBound.get(child);
      if (index === undefined) return base.measureChild(child, childProposal, axis);
      const authored = authoredChildren[index].child;
      if (authored === DRAWING_PLACEHOLDER) return measureFromResult(drawing.probe, axis);
      if (
        isFlexLayout(authored) ||
        (isScope(authored) && authored.children.length === 1 && isFlexLayout(authored.children[0]))
      ) {
        const probe = resolveIndexedChild(base, index, childProposal);
        return probe.kind === LayoutChildProbeKind.Failed ? probe : measureFromResult(probe.result, axis);
      }
      const key = proposalKeyOf(childProposal);
      const cached = probeCache.get(index)?.get(key);
      if (cached !== undefined) {
        return cached.kind === LayoutChildProbeKind.Failed ? cached : measureFromResult(cached.result, axis);
      }
      return base.measureChild(child, childProposal, axis);
    },
    replay: (result, wrapper) => {
      if (result === drawing.probe) {
        return drawing.replayOutput === undefined
          ? base.replay(drawing.probe, wrapper)
          : drawing.replayOutput(base, wrapper);
      }
      const synthetic = syntheticResults.get(result);
      return synthetic === undefined ? base.replay(result, wrapper) : wrapCompileChild(base, synthetic, wrapper);
    },
  });

  const compiled = compileFlexLayout(flex, createFlexProxyContext(context));
  if ('kind' in compiled) {
    return foundationCompositionFailure('FlexLayout returned contribution during layout evaluation.');
  }
  const allocationBounds = compiled.allocationBounds ?? { x: 0, y: 0, width: 0, height: 0 };
  const artifactItems = compiled.artifact?.items;

  let mergedVisual: BoundsRect | undefined;
  if (shouldCaptureArtifacts && artifactItems !== undefined) {
    for (const item of artifactItems) {
      if (item.visualBounds.width > 0 || item.visualBounds.height > 0) {
        mergedVisual = mergeBoundsRects(mergedVisual, item.visualBounds);
      }
    }
  }

  return {
    children: compiled.children ?? [],
    allocationBounds,
    visualBounds: mergedVisual ?? allocationBounds,
    ...(artifactItems === undefined ? {} : { artifactItems }),
    nestedBySourceIndex,
  };
};
