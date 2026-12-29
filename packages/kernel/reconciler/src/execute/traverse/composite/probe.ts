import type {
  CanonicalScopeInheritance,
  CanonicalTheme,
  CompileOccurrenceLocator,
  CompileWarning,
  CompositeInputScope,
  CompositeLayoutResult,
  IRChild,
  IRComposite,
  IRTarget,
  IRTransform,
  IRAnchorPosition,
  IRAtPosition,
  IRScopePosition,
  LayoutMeasurementAxis,
  LayoutProposal,
  PathTargetQuery,
  PathTargetQueryResult,
  SceneResources,
  Transform,
} from '@retikz/core';
import {
  BuiltinPath,
  BuiltinCompileWarningCode,
  EMPTY_STYLE_DEFAULTS,
  calculateBoundsOfPrimitives,
  createBoundaryStore,
  createContractViolationError,
} from '@retikz/core';
import { isJsonStructurallyEqual } from '@retikz/foundation';
import { isFiniteBoundsRect } from '@retikz/math';
import type { BoundsRect } from '@retikz/math';

import { RetikzReconcilerError, RetikzReconcilerErrorCode } from '../../../error';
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
  createExecutionInvariantError,
  formatCompileOccurrence,
  freezeOccurrence,
  withCompileWarningOccurrence,
} from '../../shared';
import type { CompositeElementDispatcher } from '../_shared';
import { createTreePositionContext, createLayoutTargetResolver } from '../_shared';
import { createPathResolveContext } from '../leaf';
import type { NestedIdsPublisher, SubtreeCompileHost } from '../subtree';
import { snapshotAllocationBounds, snapshotAlignmentGuides, boundsRectOf, contributionOfBounds } from './layout';
import { opaqueDescendantIds } from './output-list';

const PROBE_UNRESOLVED_WARNING_CODES: ReadonlySet<string> = new Set([
  BuiltinCompileWarningCode.UnresolvedNodeReference,
  BuiltinCompileWarningCode.OffsetBaseUnresolved,
  BuiltinCompileWarningCode.PolarOriginUnresolved,
  BuiltinCompileWarningCode.AtTargetUnresolved,
]);

/** 嵌套复合组件隔离测量回调，由 evaluate 注入以避免模块间运行时循环依赖 */
export type CompositeMeasurementPreparer = (
  parent: CompositeProbeContext,
  target: CompositeProbeTarget & { child: IRComposite },
  environment: CompositeProbeEnvironment,
  axis: LayoutMeasurementAxis | undefined,
  checkWarning: NonNullable<CompositeProbeContext['checkWarning']>,
) => CompositeLayoutResult<unknown>;

/** 每次调用绑定当时的可见名称，不保存上一轮的名称环境，并隔离诊断出口与边界缓存 */
const createProbeTargetResolver = (
  runtime: CompileRuntime,
  queryNamespace: NamespaceStack,
  targetChain: ReadonlyArray<Transform>,
  theme: CanonicalTheme,
) => {
  queryNamespace.setPhase('resolving');
  const silentRuntime: CompileRuntime = {
    ...runtime,
    state: {
      ...runtime.state,
      workspace: {
        ...runtime.state.workspace,
        boundaryStore: createBoundaryStore(),
        diagnosticCollector: { warnings: [], collect: () => {} },
      },
    },
  };
  return createLayoutTargetResolver(
    createTreePositionContext(silentRuntime, targetChain, queryNamespace),
    {
      ...createPathResolveContext(silentRuntime, {
        irPath: ['query'],
        scopeDefaults: EMPTY_STYLE_DEFAULTS,
        theme,
      }),
      // 查询仅绑定目标，不消费绘制默认值或向已完成的试算追加诊断
      warn: undefined,
      scopeDefaults: EMPTY_STYLE_DEFAULTS,
    },
    targetChain,
  );
};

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
  /** 继承的完整作用域上下文（theme + scopeDefaults + defaults） */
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

const readsName = (
  target: IRTarget | IRTransform | IRAnchorPosition | IRAtPosition | IRScopePosition | string | undefined,
): boolean => {
  if (target === undefined || Array.isArray(target)) return false;
  if (typeof target === 'string' || 'id' in target) return true;
  if ('target' in target) return readsName(target.target);
  if ('of' in target) return readsName(target.of);
  if ('origin' in target) return readsName(target.origin);
  return 'between' in target && target.between.some(readsName);
};

/** 只有具名引用可能消费局部定义生成的名称，纯数值路径不要求展开兄弟输出 */
const needsPublishedTargets = (child: IRChild): boolean => {
  if ('namespace' in child) return false;
  if (child.type === 'scope')
    return (
      readsName(child.position) || !!child.transforms?.some(readsName) || child.children.some(needsPublishedTargets)
    );
  if (child.type === 'path') {
    // 自定义布局可在回调中生成指向兄弟名称的新步骤
    if (child.kind !== undefined && child.kind !== BuiltinPath.Stroke) return true;
    return (
      child.children?.some(
        step =>
          ('to' in step && readsName(step.to)) ||
          ('from' in step && readsName(step.from)) ||
          ('center' in step && readsName(step.center)) ||
          ('points' in step && step.points.some(readsName)),
      ) ?? false
    );
  }
  return readsName(child.position);
};

/** 仅查询态可以保留名称环境；正式交付的借用帧不得逃逸 */
const unavailablePathTargets = (): never => {
  throw createExecutionInvariantError('Path target queries require an isolated layout snapshot');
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
              // 查询者位于子项外部，但可读取其根局部名称；真正祖先仍不可引用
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
  // 仅完整布局按需构造查询能力；尺寸贡献不构造或保留额外的引用环境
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
    namespaceStack,
    namespaceChanges,
    registrationOccurrences,
    registrationKey,
    probeOccurrence,
    warnings,
    probeProvenanceTracker,
    targetChain,
    readReference,
  };
};

/** 检查探测阶段产生的未解析引用告警，命中时立即以编译错误中止当前试算 */
export const checkProbeWarning = (key: string, occurrence: CompileOccurrenceLocator, warning: CompileWarning) => {
  if (PROBE_UNRESOLVED_WARNING_CODES.has(warning.code)) {
    throw new RetikzReconcilerError(
      RetikzReconcilerErrorCode.Compile,
      `Composite '${key}' at ${formatCompileOccurrence(occurrence)} cannot layout child with an unresolved reference: ${warning.message}`,
    );
  }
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
): {
  visualBounds: Readonly<BoundsRect> | undefined;
  transaction: CompositeReplayTransaction;
  resolvePathTargets: (query: PathTargetQuery) => PathTargetQueryResult;
} => {
  const { owner, key, runtime, host } = probeContext;
  const { child, proposal: clonedProposal, occurrence: probeOccurrence } = target;
  const {
    scopeChain: probeScopeChain,
    inheritance: probeInheritance,
    scopeChainApplied = false,
    inputs: probeInputs,
  } = environment;
  const probeTheme = probeInheritance.theme;
  // 同一出现位置分开记录原始试算与变换后的重放；命中只借用局部产物，replay 凭据仍属于本轮
  const probeStage = host.compositeDispatcher?.probe(probeOccurrence, scopeChainApplied);
  const tracker = runtime.state.execution.provenanceTracker;
  // 嵌套组件可读取回调环境，不能按普通 IR 的输入判断整次试算有效
  const isPrimitiveTree = (element: IRChild): boolean =>
    !('namespace' in element) && (element.type !== 'scope' || element.children.every(isPrimitiveTree));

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
    isJsonStructurallyEqual(previous.contribution.inheritance, probeInheritance)
  ) {
    let cachedResolver: ((query: PathTargetQuery) => PathTargetQueryResult) | undefined;
    return {
      visualBounds: previous.visualBounds,
      transaction: {
        ...previous.contribution,
        owner,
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
  const {
    laid,
    workspace,
    namespaceStack,
    namespaceChanges,
    registrationOccurrences,
    registrationKey,
    resolvePathTargets,
    warnings,
    probeProvenanceTracker,
    targetChain,
    readReference,
  } = evaluateCompositeLayout(probeContext, target, environment, {
    compositeDispatcher: dispatcher,
    publishNestedIds,
    observeDependencies: eligible,
    committing: committing && !eligible,
  });
  const resources: SceneResources =
    committing && !eligible
      ? { paints: [], clips: [] }
      : {
          paints: workspace.paintRegistry.getResources(),
          clips: workspace.clipRegistry.getResources(),
        };
  const probeFrameDepth = namespaceStack.depth - 1;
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
  // 槽位、占位及基线已经由选中布局拥有，发射阶段只补视觉投影
  const visualBounds =
    committing && !eligible ? undefined : calculateBoundsOfPrimitives(laid.primitives, resources, 'measurement');
  const contribution = {
    nestedIds,
    primitives: laid.primitives,
    primitiveZIndices: laid.primitiveZIndices,
    geometries: laid.geometries,
    bounds: laid.bounds,
    allocations: laid.layout.allocations,
    namespaceChanges,
    namespaceChangeOccurrences:
      namespaceChanges.length === 0
        ? []
        : namespaceChanges.map(
            change => registrationOccurrences?.get(registrationKey(probeFrameDepth, change.id)) ?? probeOccurrence,
          ),
    ...(probeProvenanceTracker === undefined ? {} : { provenance: probeProvenanceTracker.capture(laid.primitives) }),
    resources,
    warnings: [...warnings],
    artifacts: laid.artifacts,
    inheritance: probeInheritance,
    ...(scopeChainApplied ? { scopeChainApplied: true } : {}),
  };

  const transaction: CompositeReplayTransaction = {
    ...contribution,
    owner,
    originOccurrence: probeOccurrence,
  };
  // 显式局部点定位的 Node 与纯分组不消费祖先变换；名称读写和诊断另在实际执行时核对
  const hasLocalPlacement = (element: IRChild): boolean => {
    if ('namespace' in element) return false;
    if (element.type === 'node') return Array.isArray(element.position);
    return (
      element.type === 'scope' &&
      element.position === undefined &&
      element.transforms === undefined &&
      element.children.every(hasLocalPlacement)
    );
  };

  if (eligible && !readReference && (registrationOccurrences?.size ?? 0) === 0 && warnings.length === 0) {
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
