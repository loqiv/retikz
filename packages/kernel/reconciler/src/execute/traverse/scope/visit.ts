import type {
  CompiledReferenceGeometry,
  CompiledScope,
  IRScope,
  LayoutBoundsContribution,
  ScopePlacementPreparation,
  Transform,
} from '@retikz/core';
import {
  compileScope,
  calculateScopeRectangleEnvelope,
  prepareScopePlacement,
  projectLayoutWithTransform,
  projectPublishedReference,
  projectScopeCompileLayouts,
  projectScopeOutputBounds,
  resolveScope,
} from '@retikz/core';

import { sceneOutputCapture } from '../../provenance';
import type { CompileRuntime } from '../../runtime';
import { buildCompileChildPath } from '../../shared';
import { createTreePositionContext, filterUnambiguousAlignmentGuides, transformAlignmentGuides } from '../_shared';
import type { TreeOutputState } from '../_shared';
import { flushPendingPathEmissions } from '../leaf';
import { createSubtreeCompileState } from '../subtree';
import type { SubtreeCompileFrame, SubtreeCompileState, SubtreeCompileContext } from '../subtree';
import { bindScopeOutputAnimations, emitScopeGroup } from './group';
import type {
  ScopeLayoutPlaceholderContext,
  ScopeVisitHost,
  ScopeExecutionOptions,
  ScopeExecutionSteps,
} from './types';

// ⚡当前 Core 契约要求提供几何；普通匿名分组内部复用空产物，不用于布局查询或发布
const unusedEnvelope = calculateScopeRectangleEnvelope(undefined);

/** 当前契约下，具名、显式形状及依赖自身锚点的放置仍需包络 */
export const needsScopeEnvelope = (
  ir: Omit<IRScope, 'children'>,
  preparation: ScopePlacementPreparation,
  parent: Pick<SubtreeCompileContext, 'paintOnly' | 'collectPaintGeometry'>,
): boolean =>
  preparation.preliminaryTransforms === undefined ||
  preparation.positionTarget !== undefined ||
  ((!(ir.paintOnly || parent.paintOnly) || parent.collectPaintGeometry === true) &&
    (ir.id !== undefined || ir.boundingShape !== undefined));

/** 有 scope.id 时注册占位布局，返回后续替换所需的父 namespace frame 深度 */
const registerScopeLayoutPlaceholder = (
  runtime: CompileRuntime,
  id: string | undefined,
  input: ScopeLayoutPlaceholderContext,
): number => {
  const { index, frame, scopeId } = input;
  const {
    context: { pathPrefix: locatorPrefix, transformChains },
  } = frame;
  const parentFrameDepth = runtime.state.execution.namespaceStack.depth - 1;
  if (id === undefined) {
    return parentFrameDepth;
  }

  const placeholderLayout = {
    position: runtime.state.execution.scopeTransformComposer.apply([0, 0], transformChains),
  };
  runtime.state.execution.namespaceStack.register(
    id,
    {
      geometry: placeholderLayout,
      irPath: [...buildCompileChildPath(locatorPrefix, index), 'id'],
      state: 'scope-placeholder',
      scopeId,
    },
    runtime.state.execution.warningOccurrence,
  );

  return parentFrameDepth;
};

/** 将 Scope 子项的父布局占位与对齐线按 Scope 最终变换投影到父帧 */
export const projectScopeChildAllocationsAndGuides = (
  runtime: CompileRuntime,
  frame: SubtreeCompileFrame,
  childState: Pick<SubtreeCompileState, 'allocations' | 'alignmentGuides'>,
  scopeTransforms: ReadonlyArray<Transform>,
): void => {
  const composer = runtime.state.execution.scopeTransformComposer;
  const layoutContext = frame.context.layout;
  if (layoutContext?.shouldSkipAllocation !== true && childState.allocations.length > 0) {
    const hasScopeTransforms = scopeTransforms.length > 0;
    for (const contribution of childState.allocations) {
      if (contribution.shouldSkipAllocation === true) continue;
      frame.state.allocations.push({
        boundsPoints: hasScopeTransforms
          ? contribution.boundsPoints.map(point => composer.apply(point, scopeTransforms))
          : contribution.boundsPoints,
        shouldSkipAllocation: layoutContext?.shouldSkipAllocation,
      });
    }
  }

  if (childState.alignmentGuides.length > 0) {
    const structuralGuides = filterUnambiguousAlignmentGuides(childState.alignmentGuides);
    const transformedGuides = transformAlignmentGuides(structuralGuides, scopeTransforms, chain =>
      composer.compose(chain),
    );
    if (transformedGuides !== undefined) {
      for (const guide of transformedGuides) frame.state.alignmentGuides.push(guide);
    }
  }
};

/** 将 Scope 子项的可见边界按最终变换与裁剪投影到父帧 */
export const projectScopeChildBounds = (
  runtime: CompileRuntime,
  frame: SubtreeCompileFrame,
  childBounds: ReadonlyArray<LayoutBoundsContribution>,
  scopeTransforms: Array<Transform>,
  clipRef: string | undefined,
): void => {
  if (frame.context.skipBounds || childBounds.length === 0) return;
  if (clipRef === undefined && scopeTransforms.length === 0 && !childBounds.some(item => item.isDecoration)) {
    for (const item of childBounds) frame.state.bounds.push(item);
    return;
  }
  for (const item of projectScopeOutputBounds(
    childBounds,
    { type: 'group', transforms: scopeTransforms, ...(clipRef === undefined ? {} : { clipRef }) },
    { paints: [], clips: clipRef === undefined ? [] : runtime.state.workspace.clipRegistry.getResources() },
  )) {
    frame.state.bounds.push(item);
  }
};

/** 编排单个 scope 子树，处理命名空间、局部输出容器、延迟 path 和 scope group 输出 */
export const prepareScopeExecution = (
  execution: { runtime: CompileRuntime; output: TreeOutputState; host: ScopeVisitHost },
  target: { ir: IRScope; index: number },
  frame: SubtreeCompileFrame,
  options: ScopeExecutionOptions = {},
): ScopeExecutionSteps => {
  const { runtime, output, host } = execution;
  const { ir, index } = target;
  const {
    captureScopeTargets,
    compositeDepth = 0,
    generatedOccurrence,
    semanticOwner,
    compileNested,
    preResolvedClipPath,
    resolvedScope,
  } = options;
  const {
    context: {
      pathPrefix: locatorPrefix,
      transformChains,
      inheritance: inheritedStyle,
      compositeInput,
      layout: layoutContext,
    },
    state: frameState,
  } = frame;

  const irPath = buildCompileChildPath(locatorPrefix, index);
  // 生成 Scope 在此仅核对自身属性，不因外壳命中而跳过子项
  const canon =
    resolvedScope ??
    (generatedOccurrence &&
      output.compositeDispatcher?.resolveScope(
        runtime,
        { occurrence: generatedOccurrence, ir, path: irPath },
        frame.context,
      )) ??
    resolveScope(ir, {
      parent: inheritedStyle,
      shapeRegistry: runtime.env.registries.shapeRegistry,
      clipRegistry: runtime.env.registries.clipRegistry,
      irPath,
    });
  const style = canon.inheritance;
  const scopeGeometryContext = {
    positionContext: createTreePositionContext(runtime, transformChains),
    irPath,
    onWarn: runtime.state.workspace.diagnosticCollector.collect,
  };
  const paintOnly = frame.context.paintOnly || ir.paintOnly;
  const preparation = prepareScopePlacement(
    { type: 'scope', id: paintOnly ? undefined : canon.style.id, ...canon.transform },
    scopeGeometryContext,
  );

  // runtime Scope 可能包住在当前 frame 外完成的 replay probe，因此它的数值 transform
  // 必须在 Scope 收尾时统一投影到普通 child 与 replay 导入的 布局发布结果
  const { preliminaryTransforms } = preparation;
  const preliminaryScopeChain =
    preliminaryTransforms === undefined
      ? transformChains
      : runtime.state.execution.scopeTransformComposer.append(transformChains, preliminaryTransforms);
  const scopeId = runtime.state.execution.namespaceStack.enterScope(paintOnly ? undefined : ir.id);
  const parentFrameDepth = paintOnly ? -1 : registerScopeLayoutPlaceholder(runtime, ir.id, { index, frame, scopeId });

  const didPushNamespaceFrame = ir.localNamespace === true;
  if (didPushNamespaceFrame) {
    runtime.state.execution.namespaceStack.pushFrame();
  }

  // ⚡匿名普通分组不读取自身包络；只有命名、显式外框或自身锚点才需要它
  const needsEnvelope = needsScopeEnvelope(ir, preparation, frame.context);
  const skipChildGeometries = frame.context.skipGeometries === true && !needsEnvelope;
  const retainedChildren = options.selectChildren?.(preparation);
  const state: SubtreeCompileState = retainedChildren ?? createSubtreeCompileState();
  let scopeTransforms: Array<Transform> = [];
  let compiledScope: CompiledScope;

  const scopeFrame: SubtreeCompileFrame = {
    context: {
      compositeInput,
      subtreeContext: frame.context.subtreeContext,
      ...(frame.context.publishNestedIds === undefined ? {} : { publishNestedIds: frame.context.publishNestedIds }),
      skipGeometries: skipChildGeometries,
      skipBounds: frame.context.skipBounds,
      paintOnly: paintOnly && 'group',
      collectPaintGeometry: !!paintOnly && (needsEnvelope || frame.context.collectPaintGeometry),
      layout: layoutContext,
      transformChains: preliminaryScopeChain,
      pathPrefix: irPath,
      ...(semanticOwner === undefined ? {} : { compileOwner: semanticOwner }),
      inheritance: style,
    },
    state,
  };

  const children = () => {
    if (compileNested === undefined) {
      host.compileChildren(runtime, ir.children, scopeFrame, {
        isRoot: false,
        scopeOccurrence: generatedOccurrence,
        compositeDepth,
      });
    } else {
      compileNested(scopeFrame, preliminaryTransforms);
    }
  };

  const compileContext = {
    ...scopeGeometryContext,
    layouts: needsEnvelope ? state.geometries : [],
    resolvedClipPath: preResolvedClipPath,
    registerClip: runtime.state.workspace.clipRegistry.register,
    registerClipPath: runtime.state.workspace.clipRegistry.registerPath,
  };

  const project = (compiled: CompiledScope) => {
    const intrinsicLayout = {
      shape: compiled.shape,
      boundary: compiled.boundary,
      geometry: compiled.layout.overall.geometry,
    };
    compiledScope = compiled;
    scopeTransforms = compiled.layout.overall.transforms;

    const postTransforms =
      preliminaryTransforms === undefined
        ? scopeTransforms
        : scopeTransforms.slice(0, scopeTransforms.length - preliminaryTransforms.length);

    if (postTransforms.length === 0) {
      for (const publication of state.publications) frameState.publications.push(publication);
    } else if (state.publications.length === 1) {
      const layout = state.publications[0];
      const projected = projectPublishedReference(layout, transformChains, postTransforms);
      runtime.state.execution.namespaceStack.replacePublishedGeometry(layout, projected);
      frameState.publications.push(projected);
    } else if (state.publications.length > 1) {
      const replacements = new Map<CompiledReferenceGeometry, CompiledReferenceGeometry>();
      for (const layout of state.publications) {
        const projected = projectPublishedReference(layout, transformChains, postTransforms);
        replacements.set(layout, projected);
        frameState.publications.push(projected);
      }
      runtime.state.execution.namespaceStack.replacePublishedGeometries(replacements);
    }

    for (const artifact of state.artifacts) frameState.artifacts.push(artifact);

    if (postTransforms.length > 0) {
      for (const pendingPath of state.paths) {
        pendingPath.scopeChain = runtime.state.execution.scopeTransformComposer.insert(
          pendingPath.scopeChain,
          transformChains.length,
          postTransforms,
        );
      }
    }

    if ((!paintOnly && !frame.context.skipGeometries) || frame.context.collectPaintGeometry) {
      if (ir.id === undefined && scopeTransforms.length === 0) {
        for (const geometry of state.geometries) frameState.geometries.push(geometry);
      } else if (ir.id !== undefined || state.geometries.length > 0) {
        for (const geometry of projectScopeCompileLayouts(ir, intrinsicLayout, state.geometries, scopeTransforms))
          frameState.geometries.push(geometry);
      }
    }
    if (!paintOnly && ir.id !== undefined) {
      const finalEnvelope =
        scopeTransforms.length === 0
          ? intrinsicLayout
          : projectLayoutWithTransform(
              intrinsicLayout,
              runtime.state.execution.scopeTransformComposer.compose(scopeTransforms),
            );
      const globalEnvelope = projectLayoutWithTransform(
        finalEnvelope,
        runtime.state.execution.scopeTransformComposer.compose(transformChains),
      );
      runtime.state.execution.namespaceStack.replaceGeometry(ir.id, globalEnvelope, parentFrameDepth, scopeId);
      frameState.publications.push(globalEnvelope);
    }
  };

  const paths = () => {
    flushPendingPathEmissions(runtime, output, state.paths);
    if (paintOnly) return;
    captureScopeTargets?.(
      ir,
      runtime.state.execution.namespaceStack,
      runtime.state.execution.scopeTransformComposer.append(transformChains, scopeTransforms),
    );
    projectScopeChildAllocationsAndGuides(runtime, frame, state, scopeTransforms);
  };

  const dispose = () => {
    runtime.state.execution.namespaceStack.leaveScope();
    if (didPushNamespaceFrame) {
      runtime.state.execution.namespaceStack.popFrame();
    }
  };

  const publish = () => {
    if (canon.animations.length > 0 || (compiledScope!.emit.overall.animations?.length ?? 0) > 0) {
      const bound = bindScopeOutputAnimations(
        canon,
        compiledScope!,
        state.primitives.length,
        {
          ...scopeGeometryContext,
          layouts: state.geometries,
          resolvedClipPath: preResolvedClipPath,
          registerClip: runtime.state.workspace.clipRegistry.register,
          registerClipPath: runtime.state.workspace.clipRegistry.registerPath,
        },
        runtime.context.theme.tokens,
      );
      compiledScope = bound.compiled;
      for (const warning of bound.diagnostics) runtime.state.workspace.diagnosticCollector.collect(warning);
    }
    const clipRef = emitScopeGroup(runtime, output, compiledScope, {
      scopePrimitives: state.primitives,
      paintOnly: paintOnly === true ? true : undefined,
      pointerEvents: ir.pointerEvents ?? frame.context.pointerEvents,
      ordered: retainedChildren !== undefined,
      frame,
      ...(semanticOwner === undefined ? {} : { semanticOwner }),
    });

    if (!paintOnly) projectScopeChildBounds(runtime, frame, state.bounds, scopeTransforms, clipRef);
  };

  return {
    children,
    project,
    paths,
    publish,
    dispose,
    childFrame: scopeFrame,
    get transforms() {
      return scopeTransforms;
    },
    get compiled() {
      return compiledScope;
    },
    preparation,
    unusedEnvelope: needsEnvelope ? undefined : unusedEnvelope,
    canon,
    compileContext,
  };
};

/** 完整构建按语义顺序执行 Scope，增量更新将实际阶段操作交给驱动 */
const compileScopeTree = (
  execution: { runtime: CompileRuntime; output: TreeOutputState; host: ScopeVisitHost },
  target: { ir: IRScope; index: number },
  frame: SubtreeCompileFrame,
  options: ScopeExecutionOptions = {},
): void => {
  const { runtime, output } = execution;
  const { ir } = target;
  const occurrence = options.generatedOccurrence;
  const warnings = runtime.state.workspace.diagnosticCollector.warnings;
  const start = warnings.length;
  const steps = prepareScopeExecution(execution, target, frame, options);
  try {
    steps.children();
    const layoutOnly = runtime.context.layoutOnly !== undefined;
    // 子项已处理，此处复用的是 Scope 自身的编译阶段，而非整块输出
    const compiled =
      (!layoutOnly && occurrence
        ? output.compositeDispatcher?.compileScope(runtime, { occurrence, ir }, frame.context, {
            steps,
            diagnostics: warnings.slice(start),
          })
        : undefined) ??
      compileScope(steps.canon, steps.compileContext, {
        layout: { preparation: steps.preparation, envelope: steps.unusedEnvelope },
        emit: layoutOnly ? { clip: { clipRef: undefined } } : undefined,
      });
    steps.project(compiled);
    steps.paths();
  } finally {
    steps.dispose();
  }
  if (runtime.context.layoutOnly === undefined) steps.publish();
};

/** 仅对输出阶段独立、已闭合的基础子树尝试整块复用 */
export const visitScope = (
  execution: { runtime: CompileRuntime; output: TreeOutputState; host: ScopeVisitHost },
  target: { ir: IRScope; index: number },
  frame: SubtreeCompileFrame,
  options: ScopeExecutionOptions = {},
): void => {
  const { runtime, output } = execution;
  const { ir } = target;
  const occurrence = options.generatedOccurrence;
  const dispatcher = output.compositeDispatcher;
  const tracker = runtime.state.execution.provenanceTracker;
  if (
    runtime.context.layoutOnly !== undefined ||
    !dispatcher?.block ||
    !occurrence ||
    options.captureScopeTargets ||
    (tracker !== undefined && !tracker[sceneOutputCapture]?.capture)
  ) {
    compileScopeTree(execution, target, frame, options);
    return;
  }
  const blockInput =
    options.blockInput ??
    (!options.compileNested && ir.children.every(child => !('namespace' in child) && child.type !== 'scope')
      ? [ir]
      : undefined);
  if (!blockInput) {
    compileScopeTree(execution, target, frame, options);
    return;
  }
  dispatcher.block({
    runtime,
    output,
    frame,
    occurrence,
    input: blockInput,
    compile: local => compileScopeTree(execution, target, local, options),
  });
};
