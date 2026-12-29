import { compileNode, evaluatePosition, evaluatePositionTargetWorld, NodeTextColor, resolveNode } from '@retikz/core';
import type { CanonicalNode, NodeCompileContext, CompiledNode, IRNode, ScenePrimitive } from '@retikz/core';
import { isObjectPropertiesEqual, isJsonStructurallyEqual } from '@retikz/foundation';
import type { PropertyPath } from '@retikz/foundation';

import type { CompileRuntime, SubtreeCompileContext } from '../../../execute';
import {
  createNodeCompileContext,
  createNodeResolveContext,
  doReferencesMatch,
  findNodeMeasurement,
} from '../../../execute';
import { isTextBlockEqual, createWeaveObservation, restoreWeaveResources, retainWeaveReads } from '../../shared';
import type { WeaveObservation, WeaveStages, WeaveNodeState, WeaveReferenceRead } from '../../shared';
import {
  isCanonicalNodeEqual,
  isNodeLayoutInputEqual,
  isNodeMeasurementInputEqual,
  retainCanonicalNode,
} from './compare';

/** 编译变化的 Node 时的可选局部复用参数 */
type WeaveNodeReuseOptions = {
  previous?: { canon: CanonicalNode; compiled: CompiledNode };
  referencesValid?: boolean;
  restoreDrawing?: (primitives: Array<ScenePrimitive>) => void;
  onRetainedPlacement?: () => void;
};

/** 编译变化的 Node，并保留仍有效的局部布局 */
const compileWeaveNode = (canon: CanonicalNode, context: NodeCompileContext, reuse: WeaveNodeReuseOptions = {}) => {
  const { previous, referencesValid = true, restoreDrawing, onRetainedPlacement } = reuse;
  if (previous === undefined) return compileNode(canon, context);
  if (!referencesValid || !isNodeLayoutInputEqual(previous.canon, canon)) {
    const measured = isNodeMeasurementInputEqual(previous.canon, canon);
    return compileNode(canon, context, {
      layout: {
        ...(measured ? { content: previous.compiled.layout.content, frame: previous.compiled.layout.frame } : {}),
        labels: canon.labels.map((label, index) => ({
          measurement: isTextBlockEqual(previous.canon.labels[index]?.text, label.text)
            ? previous.compiled.layout.labels?.[index]?.measurement
            : undefined,
        })),
      },
    });
  }
  const position = canon.layout.position;
  const old = previous.compiled;
  const sameLabels = previous.canon.labels === canon.labels;
  // 仅直接坐标在标签变化时无须重复核验引用；非稳定放置交由 compileNode 内部完整重跑 placeNode，避免重复记录引用读取
  const stablePlacement = sameLabels || Array.isArray(position);
  if (stablePlacement) {
    if (!Array.isArray(position) && 'kind' in position)
      evaluatePositionTargetWorld(position.target, context.positionContext);
    else evaluatePosition(position, context.positionContext);
  }
  const sameLabel = canon.labels.map(
    (label, index) => sameLabels || isJsonStructurallyEqual(previous.canon.labels[index], label),
  );
  const layout = sameLabels
    ? old.layout
    : {
        content: old.layout.content,
        frame: old.layout.frame,
        allocationPoints: stablePlacement ? old.layout.allocationPoints : undefined,
        placement: stablePlacement ? old.layout.placement : undefined,
        labels: canon.labels.map((label, index) =>
          sameLabel[index]
            ? (old.layout.labels?.[index] ?? {})
            : {
                measurement: isTextBlockEqual(previous.canon.labels[index]?.text, label.text)
                  ? old.layout.labels?.[index]?.measurement
                  : undefined,
              },
        ),
      };
  const sameOpacity = previous.canon.style.opacity === canon.style.opacity;
  const emit = stablePlacement
    ? {
        frame: previous.canon.style === canon.style ? old.emit.frame : undefined,
        content: sameOpacity && previous.canon.text === canon.text ? old.emit.content : undefined,
        labels: sameLabel.map((same, index) => (same && sameOpacity ? (old.emit.labels?.[index] ?? {}) : {})),
      }
    : undefined;
  if (restoreDrawing && emit)
    restoreDrawing([
      ...(emit.frame ?? []),
      ...(emit.content ?? []),
      ...emit.labels.flatMap(label => label.overall ?? []),
    ]);
  const compiled = compileNode(canon, context, { layout, emit });
  // 仅当引用定位节点实际复用旧放置（跳过完整 placeNode）时，通知调用方在全部读取完成后补入旧引用读取
  if (stablePlacement && !Array.isArray(position)) onRetainedPlacement?.();
  return compiled;
};

/** 按输入、编译上下文与引用依赖复用节点产物，变化时保留有效的局部布局 */
export const executeWeaveNode = (
  runtime: CompileRuntime,
  child: IRNode,
  path: PropertyPath,
  context: SubtreeCompileContext,
  previous?: WeaveStages<WeaveNodeState>,
): {
  resolve: NonNullable<WeaveNodeState['resolve']>;
  compile: NonNullable<WeaveNodeState['compile']>;
  referenceReads: ReadonlyArray<WeaveReferenceRead>;
  reused: boolean;
} => {
  // child 来自不可变编辑输入；默认配置只取 Node 与定位通道，registry 与根配置由会话保证稳定
  const resolveInputs = {
    child,
    nodeDefaults: context.inheritance.defaults.node,
    positionDefaults: context.inheritance.defaults.position,
    theme: context.inheritance.theme,
  };
  const compileInputs = { scopeChain: context.transformChains, proposal: context.layout?.childProposal };
  const previousCompile = previous?.compile;
  const previousReads = previous?.referenceReads ?? [];
  const priorResolve = previous?.resolve;
  const before = priorResolve?.value;
  let observation: WeaveObservation | undefined;
  let canon = before;

  const sameResolveContext =
    priorResolve?.value != null &&
    previousCompile?.diagnostics.length === 0 &&
    (priorResolve.context.positionDefaults === resolveInputs.positionDefaults ||
      isJsonStructurallyEqual(priorResolve.context.positionDefaults, resolveInputs.positionDefaults)) &&
    (priorResolve.context.theme === resolveInputs.theme ||
      isJsonStructurallyEqual(priorResolve.context.theme, resolveInputs.theme)) &&
    isJsonStructurallyEqual(priorResolve.context.nodeDefaults, resolveInputs.nodeDefaults);
  // 1. 未命中解析阶段时才创建资源与诊断收集器
  if (!sameResolveContext || !isJsonStructurallyEqual(priorResolve.input, resolveInputs.child)) {
    observation = createWeaveObservation(runtime);
    const resolveContext = createNodeResolveContext(observation.runtime, path, context.inheritance);
    const defaults = resolveInputs.nodeDefaults?.style;
    // 仅填充变化且标签不依赖填充对比色时，解析本轮主体并沿用已确定化的标签
    const keepLabels =
      sameResolveContext &&
      before &&
      before.labels.length > 0 &&
      child.label === priorResolve.input.label &&
      child.style?.fill !== priorResolve.input.style?.fill &&
      (child.style?.textColor ?? defaults?.textColor ?? child.style?.color ?? defaults?.color) !==
        NodeTextColor.Contrast &&
      isObjectPropertiesEqual({ ...child, style: priorResolve.input.style }, priorResolve.input) &&
      isObjectPropertiesEqual({ ...child.style, fill: undefined }, { ...priorResolve.input.style, fill: undefined });
    const resolved = resolveNode(keepLabels ? { ...child, label: undefined } : child, resolveContext);
    canon = retainCanonicalNode(before, keepLabels ? { ...resolved, labels: before.labels } : resolved);
  } else {
    canon = priorResolve.value;
  }

  // 2. 核对引用、编译上下文与解析结果，并要求新旧诊断均允许整体复用
  const referencesValid =
    previousCompile !== undefined && doReferencesMatch(previousReads, runtime.state.execution.namespaceStack);
  const sameProposal =
    previousCompile !== undefined && isJsonStructurallyEqual(previousCompile.context.proposal, compileInputs.proposal);
  const canRetain =
    previousCompile !== undefined &&
    previousCompile.diagnostics.length === 0 &&
    (isJsonStructurallyEqual(previousCompile.context.scopeChain, compileInputs.scopeChain) ||
      (Array.isArray(before?.layout.position) && Array.isArray(canon.layout.position) && !previousReads.length)) &&
    sameProposal;
  if (
    before !== undefined &&
    previousCompile !== undefined &&
    canRetain &&
    referencesValid &&
    !observation?.diagnostics.length &&
    isCanonicalNodeEqual(before, canon)
  ) {
    restoreWeaveResources(runtime, previousCompile.resources);
    return {
      resolve: {
        input: child,
        context: {
          nodeDefaults: resolveInputs.nodeDefaults,
          positionDefaults: resolveInputs.positionDefaults,
          theme: resolveInputs.theme,
        },
        value: canon,
      },
      compile: { ...previousCompile, context: compileInputs },
      referenceReads: previousReads,
      reused: true,
    };
  }

  observation ??= createWeaveObservation(runtime);
  // 3. 整体不能复用时，选择仍有效的测量或布局产物参与重新编译
  const reusable =
    before !== undefined && previousCompile !== undefined && previousCompile.diagnostics.length === 0 && sameProposal
      ? { canon: before, compiled: previousCompile.value }
      : undefined;
  const measured =
    reusable === undefined
      ? findNodeMeasurement(runtime, child, context.inheritance, context.layout?.childProposal)
      : undefined;
  const compiled = runtime.state.execution.namespaceStack.observeReferences(observation.read, () =>
    measured !== undefined
      ? compileNode(canon, createNodeCompileContext(observation.runtime, canon.shape, path, context), measured)
      : compileWeaveNode(canon, createNodeCompileContext(observation.runtime, canon.shape, path, context), {
          previous: reusable,
          referencesValid: referencesValid && canRetain,
          restoreDrawing:
            previousCompile && (previousCompile.resources.paints.length || previousCompile.resources.clips.length)
              ? primitives => restoreWeaveResources(observation.runtime, previousCompile.resources, primitives)
              : undefined,
          onRetainedPlacement: () => retainWeaveReads(observation.reads, previousReads),
        }),
  );
  return {
    resolve: {
      input: child,
      context: {
        nodeDefaults: resolveInputs.nodeDefaults,
        positionDefaults: resolveInputs.positionDefaults,
        theme: resolveInputs.theme,
      },
      value: canon,
    },
    compile: { ...observation.facts(), context: compileInputs, value: compiled },
    referenceReads: observation.reads,
    reused: false,
  };
};
