import type { CompileOccurrenceLocator, CompositeOutputChild, IRComposite, IRScope } from '@retikz/core';
import { allocationPointsOf } from '@retikz/core';

import type { CompileOwnerKey, GeneratedSceneSlot } from '../../provenance';
import { bindGeneratedSceneChildren, sceneOutputCapture } from '../../provenance';
import type { CompositeCompileOwner } from '../../runtime';
import { enterContext } from '../../runtime';
import { buildCompileChildPath, formatCompileOccurrence } from '../../shared';
import type { PreparedChildContext } from '../_shared';
import type { NestedIdsPublisher, SubtreeCompileOptions, SubtreeCompileFrame } from '../subtree';
import { canCachePage } from './declarations';
import type { CompositeCompileSnapshot } from './evaluate';
import { evaluateCompositeCallback, prepareCompositeMeasurement, resolveCompositeEntry } from './evaluate';
import { createCompositeBoundChild, createCompositeScopeChild } from './handle';
import { compileCompositeOutputChildren } from './output';
import type { CompositeOutputList, Declaration } from './output-list';
import { attachNestedIds, compositePageSize, nestedOwnerAt, opaqueDescendantIds } from './output-list';
import { preflightCompositeOutputs } from './preflight';
import type { CompositeProbeContext } from './probe';
import type { CompositeExecutionContext, CompositeMemoSlot, CompositeOutputTarget } from './types';

/** 当前组件的执行模式及增量槽位 */
type CompositeCompileOptions = Pick<SubtreeCompileOptions, 'probe'> & {
  /** 作者实例的增量记忆槽位 */
  memoSlot?: CompositeMemoSlot;
};

/** 按分页声明树物化并编译输出子项，支持 provenance 槽位绑定与页级块复用 */
const compilePagedOutputList = (
  source: {
    tree: CompositeOutputList;
    result: CompositeCompileSnapshot;
    rootTarget: CompositeOutputTarget;
  },
  context: CompositeExecutionContext & CompositeProbeContext,
  compileChildren: (
    outputs: CompositeCompileSnapshot['children'],
    target: CompositeOutputTarget,
    offset?: number,
  ) => void,
): boolean => {
  const { tree, result, rootTarget } = source;
  const { semanticOwner } = rootTarget;
  const { runtime, host, owner } = context;
  if (semanticOwner && runtime.state.execution.provenanceTracker?.[sceneOutputCapture]) {
    const slotsOf =
      (list: CompositeOutputList) =>
      (index: number): GeneratedSceneSlot | undefined => {
        if (index >= list.length) return;
        const item = list.pages[Math.floor(index / compositePageSize)][index % compositePageSize];
        const value = item.value;
        return {
          key: item.key !== undefined && !list.duplicates?.has(item.key) ? item.key : undefined,
          declaration: item,
          children: value.kind === 'scope' || value.kind === 'irScope' ? slotsOf(value.children) : undefined,
        };
      };
    runtime.state.execution.provenanceTracker[bindGeneratedSceneChildren](semanticOwner, slotsOf(tree));
  }

  context.scopes = new WeakMap();
  const session = runtime.state.composite;

  const materialize = (
    item: Declaration,
    occurrence: CompileOccurrenceLocator,
    duplicates?: ReadonlySet<string>,
  ): CompositeOutputChild => {
    const index = occurrence.expansionPath.at(-1)?.index;
    if (duplicates?.has(item.key ?? String(index))) host.compositeDispatcher?.identify(occurrence, null);
    else if (item.key !== undefined) host.compositeDispatcher?.identify(occurrence, item.key);
    const value = item.value;
    switch (value.kind) {
      case 'ir':
        return value.child;
      case 'irScope': {
        // 只替换 children 的遍历方式；Scope 本身仍走普通 IR 的诊断、裁剪与来源通路
        const scope: IRScope = { type: 'scope', ...value.props, children: [] };
        const provided = value.provided;
        host.registerScopeChildren(scope, (target, transforms) =>
          runPages(value.children, {
            frame: provided
              ? {
                  context: { ...target.context, subtreeContext: enterContext(target.context.subtreeContext, provided) },
                  state: target.state,
                }
              : target,
            parentOccurrence: occurrence,
            scopeSegment: 'scopeChild',
            semanticOwner: target.context.compileOwner,
            authoredPreliminaryTransforms: transforms,
          }),
        );
        return scope;
      }
      case 'bound':
        return createCompositeBoundChild(session, owner, value.inputs);
      case 'replay':
        return result.freshReplays.get(item) ?? result.restore(value.probe, value.wrapper);
    }
    if (value.children.pages.length > 1) {
      const handle = createCompositeScopeChild(session, owner, value.props, []);
      context.scopes!.set(session.outputChildren.get(handle)!.child, (target, parentOwner, transforms) =>
        runPages(value.children, {
          frame: target,
          parentOccurrence: occurrence,
          scopeSegment: 'scopeChild',
          semanticOwner: parentOwner,
          authoredPreliminaryTransforms: transforms,
        }),
      );
      return handle;
    }
    const children: Array<CompositeOutputChild> = [];
    for (const page of value.children.pages)
      for (const child of page) {
        const position = {
          sourcePath: occurrence.sourcePath,
          expansionPath: [...occurrence.expansionPath, { kind: 'scopeChild' as const, index: children.length }],
        };
        children.push(materialize(child, position, value.children.duplicates));
      }
    return createCompositeScopeChild(session, owner, value.props, children);
  };

  const runPages = (list: CompositeOutputList, target: CompositeOutputTarget) => {
    const { frame: targetFrame, parentOccurrence: parent, scopeSegment: segment } = target;
    let closed = true;
    for (const [pageIndex, page] of list.pages.entries()) {
      const offset = pageIndex * compositePageSize;
      const position = (index: number) => ({
        sourcePath: parent.sourcePath,
        expansionPath: [...parent.expansionPath, { kind: segment, index }],
      });
      const compile = (pageFrame: SubtreeCompileFrame) =>
        compileChildren(
          result.canBorrowChildren && tree === list && result.children.length
            ? result.children.slice(offset, offset + page.length)
            : page.map((item, i) => materialize(item, position(offset + i), list.duplicates)),
          pageFrame === targetFrame ? target : { ...target, frame: pageFrame },
          offset,
        );
      if (
        list.pages.length > 1 &&
        host.compositeDispatcher?.block &&
        (!runtime.state.execution.provenanceTracker ||
          runtime.state.execution.provenanceTracker[sceneOutputCapture]?.capture) &&
        canCachePage(page)
      )
        closed =
          host.compositeDispatcher.block({
            runtime,
            output: host.output,
            frame: targetFrame,
            occurrence: position(offset),
            input: [page],
            compile,
            page,
          }) && closed;
      else {
        closed = false;
        compile(targetFrame);
      }
    }
    return closed;
  };

  return runPages(tree, rootTarget);
};

/** 编译完整输出快照的子项，并将组件产物、显式占位边界和对齐线汇入当前输出 */
const compileCompositeLayout = (
  result: CompositeCompileSnapshot,
  frame: SubtreeCompileFrame,
  context: CompositeExecutionContext & CompositeProbeContext,
  options: {
    semanticOwner?: CompileOwnerKey;
    slot?: CompositeMemoSlot;
    publishNestedIds?: NestedIdsPublisher;
  } = {},
): void => {
  const { semanticOwner, slot, publishNestedIds } = options;
  const { owner, occurrence, compositeDepth } = context;
  const { children, explicitAllocation, explicitAlignmentGuides, compositeArtifact } = result;

  // 准备输出环境：清除作者输入绑定，隔离子项对齐线；有显式占位边界时跳过子项占位累加，避免重复计入
  const outputFrame: SubtreeCompileFrame = {
    context: {
      ...frame.context,
      compositeInput: undefined,
      ...(publishNestedIds === undefined ? {} : { publishNestedIds }),
      ...(explicitAllocation === undefined ? {} : { layout: { ...frame.context.layout, shouldSkipAllocation: true } }),
    },
    state: { ...frame.state, alignmentGuides: [] },
  };
  // 写入组件产物前，统一检查输出句柄和 replay 凭证的归属、重复使用及裁剪信息
  if (compositeArtifact !== undefined) frame.state.artifacts.push(compositeArtifact);
  const compileChildren = (outputs: typeof children, target: CompositeOutputTarget, offset = 0) => {
    const prepared = preflightCompositeOutputs(context.runtime, outputs, owner);
    compileCompositeOutputChildren(
      { execution: context, owner, compositeDepth: compositeDepth + 1, prepared },
      outputs,
      target,
      { offset },
    );
  };
  const rootTarget: CompositeOutputTarget = {
    frame: outputFrame,
    parentOccurrence: occurrence,
    scopeSegment: 'output',
    semanticOwner,
  };
  const tree = result.tree;
  if (!tree) compileChildren(children, rootTarget);
  else {
    const closed = compilePagedOutputList({ tree, result, rootTarget }, context, compileChildren);
    if (slot) slot.closedChildren = closed && !tree.authors;
  }

  result.verify?.();
  // 子项输出完成后，将组件显式声明的占位边界和对齐线汇入父级布局
  if (explicitAllocation !== undefined && frame.context.layout?.shouldSkipAllocation !== true) {
    frame.state.allocations.push({
      boundsPoints: allocationPointsOf(explicitAllocation),
      shouldSkipAllocation: frame.context.layout?.shouldSkipAllocation,
    });
  }

  if (explicitAlignmentGuides !== undefined) frame.state.alignmentGuides.push(...explicitAlignmentGuides);
};

/** 执行组件回调并提交预检后的输出，测量模式返回根组件的分配贡献 */
export const compileComposite = (
  execution: CompositeExecutionContext,
  ir: IRComposite,
  frame: SubtreeCompileFrame,
  site: PreparedChildContext,
  options: CompositeCompileOptions = {},
): void => {
  const { runtime, host } = execution;
  const { index, occurrence, compositeDepth, semanticOwner } = site;
  const { probe } = options;
  if (ir.paintOnly || ir.pointerEvents)
    frame = {
      state: frame.state,
      context: {
        ...frame.context,
        paintOnly: frame.context.paintOnly || ir.paintOnly,
        pointerEvents: ir.pointerEvents ?? frame.context.pointerEvents,
      },
    };
  const irPath = buildCompileChildPath(frame.context.pathPrefix, index);

  // 未注册时普通编译已告警，当前组件到此结束；隔离试算的失败由解析阶段抛出
  const input = frame.context.compositeInput;
  const instance = input && runtime.state.composite.layoutInstances.get(input);
  const callable =
    instance?.entry ??
    resolveCompositeEntry(
      runtime,
      { ir, irPath, occurrence, inheritance: frame.context.inheritance },
      { compositeDepth, probe },
    );
  if (callable === undefined) return;

  // 放置凭证保留调用方环境，只有当前组件和展开子树进入自身类作用域
  const { entryInheritance } = callable;
  if (entryInheritance !== frame.context.inheritance)
    frame = { context: { ...frame.context, inheritance: entryInheritance }, state: frame.state };

  // 每次回调拥有独立身份，测量、布局试算和输出句柄共享这份归属上下文
  const { key } = callable;
  const owner: CompositeCompileOwner = {
    label: `Composite '${key}' at ${formatCompileOccurrence(occurrence)}`,
  };
  const context: CompositeExecutionContext & CompositeProbeContext = {
    runtime,
    host,
    owner,
    key,
    occurrence,
    compositeDepth,
    subtreeContext: frame.context.subtreeContext,
    prepareMeasurement: prepareCompositeMeasurement,
  };

  // 正式布局继续编译选中的子项
  const dispatcher = host.compositeDispatcher;
  const parentPublisher = frame.context.publishNestedIds;
  const slot = options.memoSlot ?? (parentPublisher ? {} : undefined);
  const result = evaluateCompositeCallback(callable, frame, irPath, context, { memoSlot: slot, probe });
  if (!slot || !dispatcher || !result.tree) {
    compileCompositeLayout(result, frame, context, { semanticOwner });
    return;
  }
  const tree = result.tree;
  slot.entryInheritance = entryInheritance;
  slot.layoutSummary = [result.explicitAllocation, result.explicitAlignmentGuides];
  if (!parentPublisher && !result.hasPlacements && slot.reuseChildren?.(tree, result.compositeArtifact)) return;
  const publications = new Map<Declaration, ReadonlyMap<string, number>>();
  const publishNestedIds: NestedIdsPublisher = (nested, ids) => {
    const item = nestedOwnerAt(tree, nested.expansionPath, occurrence.expansionPath.length);
    result.assertNestedOwnership(item, ids);
    if (item.value.kind === 'bound' && !('namespace' in item.value.child) && item.value.child.type === 'scope') {
      const joined = new Map(publications.get(item) ?? opaqueDescendantIds(item.value.child));
      for (const [id, nestedIndex] of ids) joined.set(id, nestedIndex);
      publications.set(item, joined);
    } else publications.set(item, ids);
  };
  compileCompositeLayout(result, frame, context, { semanticOwner, slot, publishNestedIds });
  const published = attachNestedIds(tree, publications);
  slot.declarations = published;
  parentPublisher?.(occurrence, published.ids);
};
