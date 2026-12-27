import type {
  CompileOccurrenceLocator,
  CompiledPath,
  PathCompileContext,
  PathResolution,
  PathResolveContext,
  IRPathBase,
  IRTarget,
  InputPathCompilation,
  LayoutBoundsContribution,
  PositionTargetEvaluateContext,
  ScenePrimitive,
  Transform,
} from '@retikz/core';
import { layoutPath, compilePath, createPathTargetResolver, resolvePathAnimations, resolvePath } from '@retikz/core';
import { isJsonStructurallyEqual } from '@retikz/foundation';

import type { CompileOwnerKey } from '../../provenance';
import type { CompileRuntime } from '../../runtime';
import type { ReferenceRead } from '../../shared';
import { createExecutionInvariantError, doReferencesMatch, createCompileChildPath } from '../../shared';
import type {
  ChildCompileContext,
  CompositeElementDispatcher,
  TreeExecutionHost,
  TreeOutputState,
  InternalScenePrimitive,
} from '../_shared';
import {
  PATH_PLACEHOLDER,
  applyPrimitiveParticipation,
  createTreePositionContext,
  recordPrimitiveZIndex,
} from '../_shared';
import type { SubtreeCompileRuntime } from '../subtree';

/** 等待命名引用完成注册后再 emit 的 path 任务 */
export type PendingPathEmission = InputPathCompilation & {
  /** 入队时的编译出现位置，仅供驱动绑定诊断 */
  occurrence: CompileOccurrenceLocator;
  /** 路径几何完成后写入的当前作用域边界贡献 */
  bounds: Array<LayoutBoundsContribution>;
  /** path allocation 几何贡献 */
  allocations: Array<LayoutBoundsContribution>;
  /** 延续入队时的占位跳过标记，路径完成后不单独参与父布局占位汇总 */
  shouldSkipAllocation?: boolean;
  /** 延续入队时的边界跳过标记，路径完成后不向视觉边界汇总 */
  skipBounds?: boolean;
  paintOnly?: SubtreeCompileRuntime['context']['paintOnly'];
  pointerEvents?: 'none';
  /** path 在所属图元数组中的原位回填槽 */
  placeholderSlot: {
    /** 持有占位项、等待原位回填的图元数组 */
    primitives: Array<InternalScenePrimitive>;
    /** 需要被最终路径图元替换的对象引用 */
    placeholder: { type: typeof PATH_PLACEHOLDER };
  };
  /** 产生 path primitive 的语义 owner */
  semanticOwner?: CompileOwnerKey;
};

/** 合并 path 样式并加入延迟 emit 队列，保留顶层绘制顺序占位 */
export const queuePathChild = (
  { runtime, output }: TreeExecutionHost,
  ir: IRPathBase,
  frame: SubtreeCompileRuntime,
  site: ChildCompileContext,
): void => {
  const { index, occurrence, semanticOwner } = site;
  const {
    context: {
      transformChains,
      pathPrefix,
      inheritance: { defaults, theme },
      layout,
    },
    state: { primitives, paths, bounds, allocations },
  } = frame;
  const irPath = createCompileChildPath(pathPrefix, index);
  const placeholder = { type: PATH_PLACEHOLDER } as const;
  if (runtime.context.layoutOnly === undefined) primitives.push(placeholder);
  const pending: PendingPathEmission = {
    path: resolvePathAnimations(ir, irPath, runtime.state.workspace.diagnosticCollector.collect),
    irPath,
    scopeChain: transformChains,
    bounds,
    allocations,
    ...(layout?.shouldSkipAllocation === undefined ? {} : { shouldSkipAllocation: layout.shouldSkipAllocation }),
    ...(frame.context.skipBounds === undefined ? {} : { skipBounds: frame.context.skipBounds }),
    paintOnly: frame.context.paintOnly || ir.paintOnly,
    pointerEvents: ir.pointerEvents ?? frame.context.pointerEvents,
    placeholderSlot: { primitives, placeholder },
    occurrence,
    theme,
    scopeDefaults: defaults,
    ...(semanticOwner === undefined ? {} : { semanticOwner }),
  };
  output.pendingPathCount++;
  paths.push(pending);
};

/** 无变换的纯字面量路径可直接使用局部坐标，不必先按目标绑定再查回 */
export const canDrawLiteralPath = (canon: PathResolution, chain: ReadonlyArray<Transform>): boolean => {
  const literal = (point: IRTarget) =>
    Array.isArray(point) &&
    Number.isFinite(point[0]) &&
    Number.isFinite(point[1]) &&
    !Object.is(point[0], -0) &&
    !Object.is(point[1], -0);
  return (
    chain.length === 0 &&
    canon.stroke !== undefined &&
    !canon.canonicalPath.arrow &&
    !canon.canonicalPath.marks?.length &&
    !canon.canonicalPath.label?.length &&
    !!canon.canonicalPath.children?.every(step =>
      step.kind === 'line' || step.kind === 'move'
        ? (!('label' in step) || step.label === undefined) && literal(step.to)
        : step.kind === 'smooth' && step.label === undefined && step.points.every(literal),
    )
  );
};

/** 创建全量与增量共用的 Path 确定化上下文 */
export const createPathResolveContext = (
  runtime: CompileRuntime,
  pending: Pick<InputPathCompilation, 'irPath' | 'scopeDefaults' | 'theme'>,
): PathResolveContext => ({
  ...runtime.context.registries,
  ...runtime.context.layout,
  isInlineMathEnabled: runtime.context.host.lowerTex !== undefined,
  warn: (code, message) => runtime.state.workspace.diagnosticCollector.collect({ code, message, path: pending.irPath }),
  scopeDefaults: pending.scopeDefaults,
  mode: pending.theme.mode,
  irPath: pending.irPath,
});

/** 创建 Path 计算上下文，不选择 prepared 产物 */
export const createPathCompileContext = (
  runtime: CompileRuntime,
  pending: InputPathCompilation,
): PathCompileContext => {
  // ⚡按变换链对象身份缓存位置上下文，仅在当前 PathCompileContext 内有效，名称仍动态查询
  const positionContextCache = new WeakMap<ReadonlyArray<Transform>, PositionTargetEvaluateContext>();
  const targetResolver = createPathTargetResolver(chain => {
    let context = positionContextCache.get(chain);
    if (context === undefined) {
      context = createTreePositionContext(runtime, chain);
      positionContextCache.set(chain, context);
    }
    return context;
  });
  return {
    ...pending,
    targetResolver,
    registries: runtime.context.registries,
    ...runtime.context.layout,
    ...runtime.context.host,
    boundaryStore: runtime.state.workspace.boundaryStore,
    registerClipPath: runtime.state.workspace.clipRegistry.registerPath,
    registerPaint: runtime.state.workspace.paintRegistry.register,
    resources: () => ({
      paints: runtime.state.workspace.paintRegistry.getResources(),
      clips: runtime.state.workspace.clipRegistry.getResources(),
    }),
    onWarn: runtime.state.workspace.diagnosticCollector.collect,
    resolveTransform: chain => runtime.state.execution.scopeTransformComposer.compose(chain),
  };
};

/** 查找当前路径在本轮测量阶段已缓存且输入与引用仍匹配的路径布局 */
export const measuredPath = (runtime: CompileRuntime, pending: PendingPathEmission) => {
  const entry = runtime.state.composite.pathLayouts.get(pending.path);
  if (!entry) return;
  const { input } = entry;
  if (
    isJsonStructurallyEqual(input.scopeChain, pending.scopeChain) &&
    isJsonStructurallyEqual(input.scopeDefaults, pending.scopeDefaults) &&
    isJsonStructurallyEqual(input.theme, pending.theme) &&
    isJsonStructurallyEqual(input.irPath, pending.irPath) &&
    doReferencesMatch(entry.reads, runtime.state.execution.namespaceStack)
  )
    return entry;
};

/** 在与绘制相同的引用可见阶段求占位，保留真实名称读边并在正式输出时核对 */
const measurePendingPath = (runtime: CompileRuntime, pending: PendingPathEmission) => {
  if (pending.paintOnly || pending.shouldSkipAllocation) return;
  let prepared = measuredPath(runtime, pending)?.prepared;
  if (!prepared) {
    const namespace = runtime.state.execution.namespaceStack;
    const { warnings } = runtime.state.workspace.diagnosticCollector;
    const before = warnings.length;
    const resolution = resolvePath(pending.path, createPathResolveContext(runtime, pending));
    const reads: Array<ReferenceRead> = [];
    namespace.setPhase('resolving');
    try {
      prepared = namespace.observeReferences(
        (name, entry, kind) => {
          reads.push({ name, entry, kind });
        },
        () => layoutPath(resolution, createPathCompileContext(runtime, pending)),
      );
    } finally {
      namespace.setPhase('registering');
    }
    if (warnings.length === before) {
      const { irPath, scopeChain, scopeDefaults, theme } = pending;
      runtime.state.composite.pathLayouts.set(pending.path, {
        input: { irPath, scopeChain, scopeDefaults, theme },
        resolution,
        reads,
        prepared,
      });
    }
  }
  if (prepared.layout) pending.allocations.push({ boundsPoints: prepared.layout.boundsPoints });
};

/** 完整计算延迟 Path，不读取跨批结果 */
const compilePendingPath = (runtime: CompileRuntime, pending: PendingPathEmission): CompiledPath => {
  const measured = measuredPath(runtime, pending);
  const canon = measured?.resolution ?? resolvePath(pending.path, createPathResolveContext(runtime, pending));
  const namespace = runtime.state.execution.namespaceStack;
  namespace.setPhase('resolving');
  try {
    return compilePath(
      canon,
      createPathCompileContext(runtime, pending),
      measured?.prepared ?? (canDrawLiteralPath(canon, pending.scopeChain) ? { targetMap: new Map() } : undefined),
    );
  } finally {
    namespace.setPhase('registering');
  }
};

/** 将已完成的 Path 结果原位回填到输出容器 */
export const assemblePaths = (
  runtime: CompileRuntime,
  output: TreeOutputState,
  pendingPaths: ReadonlyArray<PendingPathEmission>,
  results: ReadonlyArray<CompiledPath>,
): void => {
  const replacementsBySink = new Map<
    Array<InternalScenePrimitive>,
    Map<InternalScenePrimitive, ReadonlyArray<ScenePrimitive>>
  >();
  for (const [index, pendingPath] of pendingPaths.entries()) {
    const compiled = results[index];
    const result = compiled.emit;
    const rawPrimitives = applyPrimitiveParticipation(
      result?.primitives ?? [],
      pendingPath.paintOnly === true ? true : undefined,
      pendingPath.pointerEvents,
    );
    const primitives = runtime.state.execution.provenanceTracker?.materializePrimitives(rawPrimitives) ?? rawPrimitives;
    const { primitives: sink, placeholder } = pendingPath.placeholderSlot;
    let replacements = replacementsBySink.get(sink);
    if (replacements === undefined) {
      replacements = new Map();
      replacementsBySink.set(sink, replacements);
    }
    replacements.set(placeholder, primitives);
    if (pendingPath.semanticOwner !== undefined) {
      runtime.state.execution.provenanceTracker?.recordPrimitives(primitives, pendingPath.semanticOwner, 'path');
    }

    output.pendingPathCount--;

    const { zIndex } = pendingPath.path;
    if (zIndex !== undefined) {
      for (const prim of primitives) recordPrimitiveZIndex(output, prim, zIndex);
    }
    if (compiled.layout !== null && !pendingPath.paintOnly) {
      // ⚡两种内部边界汇总只读同一份已物化点集，并在关闭收集时直接跳过
      if (pendingPath.skipBounds !== true) {
        pendingPath.bounds.push({
          boundsPoints: compiled.layout.boundsPoints,
          shadow: compiled.style.shadow,
        });
      }
      if (pendingPath.shouldSkipAllocation !== true) {
        pendingPath.allocations.push({
          boundsPoints: compiled.layout.boundsPoints,
          shouldSkipAllocation: pendingPath.shouldSkipAllocation,
        });
      }
    }
  }
  for (const [sink, replacements] of replacementsBySink) {
    const materialized: Array<InternalScenePrimitive> = [];
    for (const primitive of sink) {
      const replacement = replacements.get(primitive);
      if (replacement === undefined) materialized.push(primitive);
      else {
        for (const emitted of replacement) materialized.push(emitted);
        replacements.delete(primitive);
      }
    }
    if (replacements.size !== 0)
      throw createExecutionInvariantError('internal: path placeholder missing from its sink');
    for (let index = 0; index < materialized.length; index++) sink[index] = materialized[index];
    sink.length = materialized.length;
  }
};

/** 在命名引用可查阶段 emit 延迟 path，并把结果回填到对应输出容器 */
export const flushPendingPathEmissions = (
  runtime: CompileRuntime,
  output: TreeOutputState,
  pendingPaths: ReadonlyArray<PendingPathEmission>,
): void => {
  if (pendingPaths.length === 0) return;
  if (runtime.context.layoutOnly !== undefined) {
    for (const pending of pendingPaths) {
      runtime.state.execution.withWarningOccurrence(pending.occurrence, () => measurePendingPath(runtime, pending));
      output.pendingPathCount--;
    }
    return;
  }

  // 等名称注册完毕才核对生成 Path 的阶段记录，使引用目标按本轮几何解析
  const { compositeDispatcher } = output;
  const compileWithDispatcher = (dispatcher: CompositeElementDispatcher, pending: PendingPathEmission) => {
    const namespace = runtime.state.execution.namespaceStack;
    namespace.setPhase('resolving');
    try {
      return dispatcher.path(runtime, pending);
    } finally {
      namespace.setPhase('registering');
    }
  };
  const compiled = pendingPaths.map(pending =>
    runtime.state.execution.withWarningOccurrence(pending.occurrence, () =>
      compositeDispatcher ? compileWithDispatcher(compositeDispatcher, pending) : compilePendingPath(runtime, pending),
    ),
  );
  assemblePaths(runtime, output, pendingPaths, compiled);
};
