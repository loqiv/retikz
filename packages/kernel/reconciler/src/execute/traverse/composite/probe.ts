import type {
  CanonicalScopeInheritance,
  CompileOccurrenceLocator,
  CompileWarning,
  CompositeInputScope,
  CompositeLayoutResult,
  IRChild,
  IRComposite,
  LayoutMeasurementAxis,
  LayoutProposal,
  PathTargetQuery,
  PathTargetQueryResult,
  SceneResources,
  Transform,
} from '@retikz/core';
import { calculateBoundsOfPrimitives, createBoundaryStore, createContractViolationError } from '@retikz/core';
import { isJsonStructurallyEqual } from '@retikz/foundation';
import { isFiniteBoundsRect } from '@retikz/math';
import type { BoundsRect } from '@retikz/math';

import { CompileProvenanceTracker, sceneOutputCapture } from '../../provenance';
import type {
  CompileRuntime,
  CompositeCompileOwner,
  CompositeReplayTransaction,
  ContextEnvironment,
  NamespaceStack,
} from '../../runtime';
import { createCompileEnvironment, createWorkspaceCompileState } from '../../runtime';
import {
  createDuplicateWarning,
  formatCompileOccurrence,
  freezeOccurrence,
  isInheritanceEqual,
  withCompileWarningOccurrence,
} from '../../shared';
import type { CompositeElementDispatcher } from '../_shared';
import type { NestedIdsPublisher, SubtreeCompileHost } from '../subtree';
import { boundsRectOf, contributionOfBounds, snapshotAlignmentGuides, snapshotAllocationBounds } from './layout';
import { opaqueDescendantIds } from './output-list';
import {
  checkProbeWarning,
  createProbeTargetResolver,
  hasLocalPlacement,
  isPrimitiveTree,
  needsPublishedTargets,
  unavailablePathTargets,
} from './probe-helpers';

export { checkProbeWarning };

/** 嵌套复合组件隔离测量回调，由 evaluate 注入以避免模块间运行时循环依赖 */
export type CompositeMeasurementPreparer = (
  parent: CompositeProbeContext,
  target: CompositeProbeTarget & { child: IRComposite },
  environment: CompositeProbeEnvironment,
  axis: LayoutMeasurementAxis | undefined,
  checkWarning: NonNullable<CompositeProbeContext['checkWarning']>,
) => CompositeLayoutResult<unknown>;

/** 单次组件回调的隔离试编译依赖 */
export type CompositeProbeContext = {
  /** 仅查询时核验诊断，不将其发布到父工作区 */
  checkWarning?: (warning: CompileWarning) => void;
  subtreeContext?: ContextEnvironment;
  /** 用于 fork 名称环境的外层编译状态 */
  runtime: CompileRuntime;
  /** 试编译结果所属回调 */
  owner: CompositeCompileOwner;
  /** 组件定义的完整名称 */
  key: string;
  /** 调用组件的位置 */
  occurrence: CompileOccurrenceLocator;
  /** 当前组件递归深度 */
  compositeDepth: number;
  /** 在同一会话内以独占执行状态编译隔离子树 */
  host: SubtreeCompileHost;
  /** 准备嵌套复合组件的隔离测量，由 evaluate 入口注入 */
  prepareMeasurement: CompositeMeasurementPreparer;
};

/** 单次隔离试算的目标子项、布局提案与出现位置 */
export type CompositeProbeTarget = {
  /** 待试算的子元素 IR */
  child: IRChild;
  /** 隔离试算使用的布局提案副本 */
  proposal: LayoutProposal;
  /** 试算出现位置 */
  occurrence: CompileOccurrenceLocator;
};

/** 单次隔离试算继承的变换链、完整继承上下文与运行时输入 */
export type CompositeProbeEnvironment = {
  /** 继承的祖先变换链 */
  scopeChain: ReadonlyArray<Transform>;
  /** 调用方声明子项时的放置环境，子组件自身的类只在进入该组件时叠加 */
  inheritance: CanonicalScopeInheritance;
  /** 绑定子项携带的运行时输入作用域 */
  inputs?: CompositeInputScope;
  /** 重放物化时是否已包含当前作用域链 */
  scopeChainApplied?: boolean;
};

/** 单次隔离求值的可选测量与观察策略 */
export type CompositeEvaluateOptions = {
  /** 正式输出在已打开的事务中直接登记绘图资源 */
  committing?: boolean;
  /** 仅求单轴尺寸贡献时指定的测量轴 */
  measurementAxis?: LayoutMeasurementAxis;
  /** 增量试算复用阶段分发器 */
  compositeDispatcher?: CompositeElementDispatcher;
  /** 嵌套输出向当前试算收集声明 ID 的局部发布回调 */
  publishNestedIds?: NestedIdsPublisher;
  /** 是否观察名称引用读取以判断试算结果可缓存性 */
  observeDependencies?: boolean;
};

/** 隔离布局物化后的视觉边界、重放事务与路径目标查询入口 */
export type ProbeCompositeLayoutResult = {
  visualBounds: Readonly<BoundsRect> | undefined;
  transaction: CompositeReplayTransaction;
  resolvePathTargets: (query: PathTargetQuery) => PathTargetQueryResult;
};

/** 在隔离工作区执行子布局并收集未提交贡献 */
export const evaluateCompositeLayout = (
  probeContext: CompositeProbeContext,
  target: CompositeProbeTarget,
  environment: CompositeProbeEnvironment,
  options: CompositeEvaluateOptions = {},
) => {
  const { key, occurrence, compositeDepth, runtime, host } = probeContext;
  const { child, proposal: clonedProposal, occurrence: probeOccurrence } = target;
  const { scopeChain: probeScopeChain, inheritance: probeInheritance, inputs: probeInputs } = environment;
  const probeTheme = probeInheritance.theme;
  const {
    measurementAxis,
    compositeDispatcher = probeContext.host.compositeDispatcher?.probe(probeOccurrence, false).begin(),
    publishNestedIds,
    observeDependencies = false,
  } = options;

  const localWarnings: Array<CompileWarning> = [];
  const workspace =
    options.committing || measurementAxis !== undefined
      ? {
          ...runtime.state.workspace,
          ...(options.committing ? {} : { boundaryStore: createBoundaryStore() }),
          diagnosticCollector: {
            warnings: localWarnings,
            collect: (warning: CompileWarning) => {
              localWarnings.push(warning);
            },
          },
        }
      : createWorkspaceCompileState(runtime.env);
  const warnings = workspace.diagnosticCollector.warnings;

  const captureWarning = (warning: CompileWarning): void => {
    checkProbeWarning(key, occurrence, warning);
    workspace.diagnosticCollector.collect(warning);
  };

  const isMeasurement = measurementAxis !== undefined;
  let registrationOccurrences: Map<string, CompileOccurrenceLocator> | undefined;
  const registrationKey = (frameDepth: number, id: string): string => `${frameDepth}\u0000${id}`;
  const parentNamespace = runtime.state.execution.namespaceStack;
  const baselineIdentity = parentNamespace.identity;
  const namespaceStack = parentNamespace.fork(
    {
      onDuplicate: info => {
        if (info.namespace === baselineIdentity) return;
        const warning = withCompileWarningOccurrence(createDuplicateWarning(info), info.occurrence ?? probeOccurrence);
        captureWarning(warning);
      },
      ...(isMeasurement
        ? {}
        : {
            onRegister: info =>
              (registrationOccurrences ??= new Map()).set(
                registrationKey(info.frameDepth, info.id),
                freezeOccurrence(info.occurrence ?? probeOccurrence),
              ),
          }),
    },
    options.committing ? 'delivery' : 'snapshot',
  );

  const probeProvenanceTracker =
    isMeasurement || runtime.state.execution.provenanceTracker === undefined
      ? undefined
      : new CompileProvenanceTracker(namespaceStack.identity);

  const sandboxRuntime: CompileRuntime = {
    env: runtime.env,
    context: {
      ...runtime.context,
      ...(isMeasurement ? { shouldCaptureArtifacts: false } : {}),
      layoutOnly: isMeasurement
        ? !('namespace' in child) && child.type === 'scope' && child.children.some(needsPublishedTargets)
          ? 'names'
          : 'bounds'
        : options.committing && runtime.context.layoutOnly === 'names'
          ? 'names'
          : undefined,
      compositeInputs: probeInputs ?? { source: child, bindings: [] },
      theme: probeTheme,
      padding: undefined,
    },
    state: {
      composite: runtime.state.composite,
      ...createCompileEnvironment(
        {
          ...workspace,
          diagnosticCollector: { ...workspace.diagnosticCollector, collect: captureWarning },
        },
        {
          namespaceStack,
          provenanceTracker: probeProvenanceTracker,
        },
      ),
    },
  };

  let targetNamespace: NamespaceStack | undefined;
  let targetChain = probeScopeChain;
  let readReference = false;
  const compile = () =>
    host.compileSubtree([child], sandboxRuntime, {
      subtreeContext: probeContext.subtreeContext,
      transformChains: probeScopeChain,
      inheritance: probeInheritance,
      occurrence: probeOccurrence,
      compositeDepth: compositeDepth + 1,
      compositeDispatcher,
      publishNestedIds,
      generated: true,
      probe: true,
      shouldSkipAllocation: false,
      skipBounds: isMeasurement,
      proposal: clonedProposal,
      ...(isMeasurement ? { measurementAxis } : {}),
      ...(isMeasurement || options.committing || 'namespace' in child || child.type !== 'scope'
        ? {}
        : {
            captureScopeTargets: (scope, namespace, chain) => {
              if (scope !== child) return;
              targetNamespace = namespace.fork();
              targetNamespace.leaveScope();
              targetChain = chain;
            },
          }),
    });

  const laid = observeDependencies
    ? namespaceStack.observeReferences(() => {
        readReference = true;
      }, compile)
    : compile();
  const namespaceChanges = isMeasurement ? [] : namespaceStack.diffTopFrame(parentNamespace);
  const probeFrameDepth = namespaceStack.depth - 1;
  const namespaceChangeOccurrences =
    namespaceChanges.length === 0
      ? []
      : namespaceChanges.map(
          change => registrationOccurrences?.get(registrationKey(probeFrameDepth, change.id)) ?? probeOccurrence,
        );
  const hasRegistrations = (registrationOccurrences?.size ?? 0) > 0;
  let resolvePathTargets: (query: PathTargetQuery) => PathTargetQueryResult = unavailablePathTargets;
  if (!isMeasurement && !options.committing) {
    let cachedResolver: ((query: PathTargetQuery) => PathTargetQueryResult) | undefined;
    resolvePathTargets = query => {
      cachedResolver ??= createProbeTargetResolver(
        sandboxRuntime,
        targetNamespace ?? namespaceStack,
        targetChain,
        probeTheme,
      );
      return cachedResolver(query);
    };
  }
  return {
    resolvePathTargets,
    laid,
    workspace,
    namespaceChanges,
    namespaceChangeOccurrences,
    hasRegistrations,
    warnings,
    probeProvenanceTracker,
    targetChain,
    readReference,
  };
};

/** 没有直接贡献的子项才进入子树遍历，纯数值请求不分配绘图工作区 */
export const layoutCompositeChild = (
  parent: CompositeProbeContext,
  target: CompositeProbeTarget,
  environment: CompositeProbeEnvironment,
  axis?: LayoutMeasurementAxis,
) => {
  const { child, occurrence } = target;
  const dispatcher = parent.host.compositeDispatcher?.probe(occurrence, false).begin();
  if ('namespace' in child)
    return parent.prepareMeasurement(
      dispatcher ? { ...parent, host: { ...parent.host, compositeDispatcher: dispatcher } } : parent,
      { ...target, child },
      environment,
      axis,
      warning => checkProbeWarning(parent.key, parent.occurrence, warning),
    );
  const { laid } = evaluateCompositeLayout(parent, target, environment, {
    measurementAxis: axis ?? 'both',
    compositeDispatcher: dispatcher,
  });
  const allocationBounds = snapshotAllocationBounds(boundsRectOf(laid), parent.key, occurrence);
  return axis
    ? { kind: 'contribution' as const, contribution: contributionOfBounds(axis, allocationBounds) }
    : {
        kind: 'layout' as const,
        layout: {
          allocationBounds,
          alignmentGuides:
            laid.layout.alignmentGuides && snapshotAlignmentGuides(laid.layout.alignmentGuides, parent.owner.label),
          outputInput: undefined,
        },
      };
};

/** 将隔离布局结果封装为可选择重放的事务 */
export const probeCompositeLayout = (
  probeContext: CompositeProbeContext,
  target: CompositeProbeTarget,
  environment: CompositeProbeEnvironment,
  committing = false,
): ProbeCompositeLayoutResult => {
  const { key, runtime, host } = probeContext;
  const { child, proposal: clonedProposal, occurrence: probeOccurrence } = target;
  const {
    scopeChain: probeScopeChain,
    inheritance: probeInheritance,
    scopeChainApplied = false,
    inputs: probeInputs,
  } = environment;
  const probeTheme = probeInheritance.theme;
  const probeStage = host.compositeDispatcher?.probe(probeOccurrence, scopeChainApplied);
  const tracker = runtime.state.execution.provenanceTracker;

  const eligible =
    probeStage !== undefined &&
    !probeInputs?.bindings.length &&
    isPrimitiveTree(child) &&
    (tracker === undefined || tracker[sceneOutputCapture]?.capture !== undefined);
  const previous = probeStage?.current;

  if (
    eligible &&
    previous &&
    (tracker === undefined || previous.contribution.provenance !== undefined) &&
    isJsonStructurallyEqual(previous.child, child) &&
    isJsonStructurallyEqual(previous.proposal, clonedProposal) &&
    (isJsonStructurallyEqual(previous.chain, probeScopeChain) || (scopeChainApplied && previous.localPlacement)) &&
    isInheritanceEqual(previous.contribution.inheritance, probeInheritance)
  ) {
    let cachedResolver: ((query: PathTargetQuery) => PathTargetQueryResult) | undefined;
    return {
      visualBounds: previous.visualBounds,
      transaction: {
        ...previous.contribution,
        originOccurrence: probeOccurrence,
      },
      resolvePathTargets: query => {
        cachedResolver ??= createProbeTargetResolver(
          runtime,
          runtime.state.execution.namespaceStack.fork(),
          previous.localPlacement ? probeScopeChain : previous.targetChain,
          probeTheme,
        );
        return cachedResolver(query);
      },
    };
  }

  const dispatcher = probeStage?.begin();
  let nestedIds = dispatcher ? opaqueDescendantIds(child) : undefined;
  const publishNestedIds: NestedIdsPublisher | undefined = dispatcher
    ? (_, ids) => {
        if (!ids.size) return;
        nestedIds ??= new Map();
        for (const [id, index] of ids) nestedIds.set(id, index);
      }
    : undefined;
  const isDirectCommit = committing && !eligible;
  const {
    laid,
    workspace,
    namespaceChanges,
    namespaceChangeOccurrences,
    hasRegistrations,
    resolvePathTargets,
    warnings,
    probeProvenanceTracker,
    targetChain,
    readReference,
  } = evaluateCompositeLayout(probeContext, target, environment, {
    compositeDispatcher: dispatcher,
    publishNestedIds,
    observeDependencies: eligible,
    committing: isDirectCommit,
  });
  const resources: SceneResources = isDirectCommit
    ? { paints: [], clips: [] }
    : {
        paints: workspace.paintRegistry.getResources(),
        clips: workspace.clipRegistry.getResources(),
      };
  const allocationBounds = boundsRectOf(laid);
  if (
    !isFiniteBoundsRect(allocationBounds) ||
    !Number.isFinite(allocationBounds.x + allocationBounds.width) ||
    !Number.isFinite(allocationBounds.y + allocationBounds.height)
  ) {
    throw createContractViolationError(
      `Composite '${key}' at ${formatCompileOccurrence(probeOccurrence)} produced non-finite allocationBounds.`,
    );
  }
  const visualBounds = isDirectCommit
    ? undefined
    : calculateBoundsOfPrimitives(laid.primitives, resources, 'measurement');
  const contribution = {
    nestedIds,
    primitives: laid.primitives,
    primitiveZIndices: laid.primitiveZIndices,
    geometries: laid.geometries,
    bounds: laid.bounds,
    allocations: laid.layout.allocations,
    namespaceChanges,
    namespaceChangeOccurrences,
    ...(probeProvenanceTracker === undefined ? {} : { provenance: probeProvenanceTracker.capture(laid.primitives) }),
    resources,
    warnings: [...warnings],
    artifacts: laid.artifacts,
    inheritance: probeInheritance,
    ...(scopeChainApplied ? { scopeChainApplied: true } : {}),
  };

  const transaction: CompositeReplayTransaction = {
    ...contribution,
    originOccurrence: probeOccurrence,
  };

  if (eligible && !readReference && !hasRegistrations && warnings.length === 0) {
    probeStage.store({
      child,
      proposal: clonedProposal,
      chain: probeScopeChain,
      localPlacement: scopeChainApplied && hasLocalPlacement(child),
      targetChain,
      visualBounds,
      contribution,
    });
  }
  return { visualBounds, transaction, resolvePathTargets };
};
