import type {
  CompileOccurrenceLocator,
  CompositeInputScope,
  IRChild,
  IRScope,
  ScenePrimitive,
  MergedScopeDefaults,
  Transform,
} from '@retikz/core';
import {
  BuiltinCompileWarningCode,
  CompileExpansionKind,
  mergeLayoutBounds,
  createLayoutProbeRecoverableError,
  isFatalProbeError,
  isLayoutProbeRecoverableError,
  naturalLayoutProposal,
  safeErrorMessage,
  selectCompositeInputScope,
} from '@retikz/core';
import type { AxisAlignedBounds } from '@retikz/math';

import type { CompileOwnerKey } from '../../provenance';
import type { CompileRuntime } from '../../runtime';
import { createExecutionInvariantError } from '../../runtime';
import {
  visitDuplicateSiblingKeys,
  createCompileChildPath,
  enrichLayoutProbeError,
  orderCompileArtifacts,
} from '../../shared';
import { filterUnambiguousAlignmentGuides, PATH_PLACEHOLDER, recordPrimitiveZIndex } from '../_shared';
import type { InternalScenePrimitive, PreparedChildContext, TreeExecutionHost, TreeOutputState } from '../_shared';
import type { CompositeMemoSlot } from '../composite';
import { compileComposite } from '../composite';
import { visitCoordinate, visitNode, queuePathChild, flushPendingPathEmissions } from '../leaf';
import { visitScope } from '../scope';
import type { ScopeExecutionOptions } from '../scope';
import type {
  SubtreeCompileRuntime,
  SubtreeCompileState,
  SubtreeCompileHost,
  SubtreeCompileOptions,
  SubtreeCompilation,
  SubtreeOutputContribution,
} from './compile';

/** 缺省根环境无可变成员；跨批共享空值，输出收集容器仍由每次执行独立创建 */
const emptyDefaults: MergedScopeDefaults = Object.freeze({});

/** 未指定祖先变换时共享只读空链，不作为批内输出容器使用 */
const emptyTransforms: ReadonlyArray<Transform> = Object.freeze([]);

/** 编译单个子元素时的可选定位、深度与组件运行时参数 */
export type CompileChildOptions = {
  /** 是否为当前子树执行根的直接子项 */
  isRoot?: boolean;
  /** 由生成 Scope 继承的父出现位置 */
  scopeOccurrence?: CompileOccurrenceLocator;
  /** 当前组件嵌套深度 */
  compositeDepth?: number;
  /** 增量作者实例显式传入的运行时输入绑定 */
  authoredInput?: CompositeInputScope;
  /** 作者实例的增量记忆槽位 */
  memoSlot?: CompositeMemoSlot;
};

/** 共享元素执行与输出工作区；计算顺序由所属驱动选择 */
export class CompileElementExecutor {
  /** 当前执行的输出记录 */
  readonly output: TreeOutputState = { zIndexMap: new WeakMap(), hasZIndex: false, pendingPathCount: 0 };

  /** 复用于所有叶节点访问的宿主视图，避免在遍历热路径重复分配 */
  private readonly leafHost: TreeExecutionHost;

  // 仅普通生成 Scope 使用；每个外壳对应本轮自己的输出位置
  private scopeChildren?: WeakMap<IRScope, NonNullable<ScopeExecutionOptions['compileNested']>>;

  constructor(
    private readonly rootChildren: ReadonlyArray<IRChild>,
    private readonly runtime: CompileRuntime,
    private readonly options: SubtreeCompileOptions & SubtreeCompileHost,
  ) {
    this.leafHost = { runtime, output: this.output };
  }

  /** 创建当前执行的根环境与输出收集容器 */
  createRootRuntime(): SubtreeCompileRuntime {
    const state: SubtreeCompileState = {
      primitives: [],
      geometries: [],
      paths: [],
      publications: [],
      bounds: [],
      allocations: [],
      alignmentGuides: [],
      artifacts: [],
    };

    return {
      context: {
        skipGeometries: this.options.skipRootGeometries,
        skipBounds: this.options.skipBounds,
        layout: {
          childProposal: this.options.proposal ?? naturalLayoutProposal,
          // ⚡默认跳过无人消费的父布局占位传播，测量和增量驱动按需显式开启
          shouldSkipAllocation: this.options.shouldSkipAllocation ?? true,
        },
        compositeInput: this.runtime.context.compositeInputs,
        subtreeContext: this.options.subtreeContext,
        transformChains: this.options.transformChains ?? emptyTransforms,
        pathPrefix: [],
        ...(this.runtime.state.execution.provenanceTracker === undefined
          ? {}
          : {
              compileOwner: this.runtime.state.execution.provenanceTracker.root,
            }),
        inheritance: { defaults: this.options.scopeDefaults ?? emptyDefaults, theme: this.runtime.context.theme },
      },
      state,
    };
  }

  /** 全量遍历当前根的子项；增量调度独立构建同形状态 */
  compileRootChildren(): SubtreeCompileState {
    const frame = this.createRootRuntime();
    this.compileChildren(this.rootChildren, frame, true);
    return frame.state;
  }

  /** 回填延迟路径、校验占位项并按层级排列图元 */
  finishPrimitives(state: SubtreeCompileState) {
    flushPendingPathEmissions(this.runtime, this.output, state.paths);

    if (this.output.pendingPathCount !== 0) {
      const detail = __DEV__ ? ` at ${this.collectPlaceholderLocators(state.primitives).join(', ')}` : '';
      throw createExecutionInvariantError(
        `internal: ${this.output.pendingPathCount} unresolved path placeholder(s) leaked into Scene output${detail}`,
      );
    }

    // 延迟路径已回填，输出容器中不再包含占位项；无显式 zIndex 时保持声明顺序跳过排序
    const primitives = state.primitives as Array<ScenePrimitive>;
    if (!this.output.hasZIndex || primitives.length <= 1) return primitives;
    return primitives.sort((a, b) => (this.output.zIndexMap.get(a) ?? 0) - (this.output.zIndexMap.get(b) ?? 0));
  }

  /** 完成绘制输出；根 Scene 无需父布局测量与重放数据 */
  finishDrawing(state: SubtreeCompileState) {
    const primitives = this.finishPrimitives(state);
    let visualBounds: AxisAlignedBounds | undefined;
    if (!this.options.skipBounds) {
      for (const contribution of state.bounds) {
        visualBounds = mergeLayoutBounds(visualBounds, contribution.boundsPoints, contribution.shadow);
      }
    }
    return {
      primitives,
      visualBounds,
      artifacts: this.runtime.context.shouldCaptureArtifacts ? orderCompileArtifacts(state.artifacts) : [],
    };
  }

  /** 子树同时交付父布局测量与重放所需的几何和顺序 */
  finish(state: SubtreeCompileState): SubtreeCompilation {
    // ⚡到达此处的尺寸测量只需占位边界，跳过排序、视觉边界、产物与对齐线组装
    if (this.options.measurementAxis !== undefined) {
      if (state.paths.length > 0) {
        flushPendingPathEmissions(this.runtime, this.output, state.paths);
      }
      return {
        primitives: [],
        primitiveZIndices: [],
        visualBounds: undefined,
        artifacts: [],
        layout: {
          allocations: state.allocations.filter(allocation => allocation.shouldSkipAllocation !== true),
          alignmentGuides: state.alignmentGuides.length
            ? filterUnambiguousAlignmentGuides(state.alignmentGuides)
            : undefined,
        },
        geometries: [],
        bounds: [],
      };
    }

    // 子树交付原始边界供父层放置；仅根 Scene 需要汇总 viewBox，对齐线由测量阶段交付。
    const primitives = this.finishPrimitives(state);
    return {
      primitives,
      visualBounds: undefined,
      artifacts: this.runtime.context.shouldCaptureArtifacts ? orderCompileArtifacts(state.artifacts) : [],
      primitiveZIndices: this.output.hasZIndex ? primitives.map(primitive => this.output.zIndexMap.get(primitive)) : [],
      layout: {
        allocations: state.allocations.filter(allocation => allocation.shouldSkipAllocation !== true),
      },
      geometries: state.geometries,
      bounds: state.bounds,
    };
  }

  /** 遍历子元素并继承编译环境；`isRoot` 标识当前子树根层（用于选择初始来源与输入绑定，不一定是 Scene 根层） */
  compileChildren(
    children: ReadonlyArray<IRChild>,
    runtime: SubtreeCompileRuntime,
    isRoot = false,
    scopeOccurrence?: CompileOccurrenceLocator,
    compositeDepth = this.options.compositeDepth ?? 0,
  ): void {
    visitDuplicateSiblingKeys(
      children,
      child => child.key,
      (key, index) =>
        this.runtime.state.workspace.diagnosticCollector.collect({
          code: BuiltinCompileWarningCode.DuplicateSiblingKey,
          message: 'duplicate sibling key: ' + key,
          path: createCompileChildPath(runtime.context.pathPrefix, index),
        }),
    );
    for (const [index, child] of children.entries())
      this.compileChild(child, index, runtime, { isRoot, scopeOccurrence, compositeDepth });
  }

  /** 准备声明的来源与输入绑定并编译，不生成子节点计算任务 */
  private selectScopeInput(source: CompositeInputScope, index: number) {
    const scopes = this.runtime.state.composite.scopeInputs;
    let children = scopes.get(source);
    if (!children) {
      children = new Map();
      scopes.set(source, children);
    }
    let inputs = children.get(index);
    if (!inputs) {
      inputs = selectCompositeInputScope(source, ['children', index]);
      children.set(index, inputs);
    }
    return inputs;
  }
  compileChild(
    child: IRChild,
    index: number,
    runtime: SubtreeCompileRuntime,
    options: CompileChildOptions = {},
  ): CompileOwnerKey | undefined {
    const {
      isRoot = false,
      scopeOccurrence,
      compositeDepth = this.options.compositeDepth ?? 0,
      authoredInput,
      memoSlot,
    } = options;
    const generated = scopeOccurrence !== undefined || (isRoot ? (this.options.generated ?? false) : false);
    const semanticOwner =
      runtime.context.compileOwner === undefined
        ? undefined
        : this.runtime.state.execution.provenanceTracker?.createOwner(
            child,
            index,
            runtime.context.compileOwner,
            generated,
            this.runtime.state.execution.namespaceStack.identity,
          );
    const occurrence = scopeOccurrence
      ? {
          sourcePath: scopeOccurrence.sourcePath,
          expansionPath: [...scopeOccurrence.expansionPath, { kind: CompileExpansionKind.ScopeChild, index }],
        }
      : isRoot && this.options.occurrence !== undefined && this.rootChildren.length === 1
        ? this.options.occurrence
        : {
            sourcePath: createCompileChildPath(runtime.context.pathPrefix, index),
            expansionPath: [],
          };
    const runtimeInputs =
      authoredInput ??
      (isRoot && this.options.occurrence !== undefined && this.rootChildren.length === 1
        ? this.runtime.context.compositeInputs
        : runtime.context.compositeInput === undefined
          ? undefined
          : this.selectScopeInput(runtime.context.compositeInput, index));
    this.compilePreparedChild(
      child,
      { context: { ...runtime.context, compositeInput: runtimeInputs }, state: runtime.state },
      { index, occurrence, compositeDepth, generated, semanticOwner },
      memoSlot,
    );
    return semanticOwner;
  }

  /** 编译已准备来源与输入绑定的子项，并统一包装外部编译失败 */
  private compilePreparedChild(
    child: IRChild,
    frame: SubtreeCompileRuntime,
    site: PreparedChildContext,
    memoSlot?: CompositeMemoSlot,
  ): void {
    try {
      this.runtime.state.execution.withWarningOccurrence(site.occurrence, () => {
        this.compileElement(child, frame, site, memoSlot);
      });
    } catch (thrown) {
      if (isFatalProbeError(thrown)) throw thrown;

      const providerKey = 'namespace' in child ? `${child.namespace}.${child.type}` : child.type;
      if (isLayoutProbeRecoverableError(thrown)) {
        throw enrichLayoutProbeError(thrown, providerKey, site.occurrence);
      }

      throw createLayoutProbeRecoverableError(safeErrorMessage(thrown, 'Child compilation threw a non-Error value'), {
        cause: thrown,
        providerKey,
        occurrence: site.occurrence,
      });
    }
  }

  private compileElement(
    child: IRChild,
    frame: SubtreeCompileRuntime,
    site: PreparedChildContext,
    memoSlot?: CompositeMemoSlot,
  ): void {
    if ('namespace' in child) {
      compileComposite(
        {
          runtime: this.runtime,
          host: {
            output: this.output,
            compositeDispatcher: this.output.compositeDispatcher,
            compileSubtree: this.options.compileSubtree,
            acceptContribution: this.acceptContribution.bind(this),
            registerScopeChildren: (scope, compile) => (this.scopeChildren ??= new WeakMap()).set(scope, compile),
            compilePreparedChild: (preparedChild, preparedFrame, preparedSite) =>
              this.compilePreparedChild(preparedChild, preparedFrame, preparedSite),
            compileScopeChild: (ir, scopeIndex, scopeFrame, options) =>
              visitScope(
                {
                  runtime: this.runtime,
                  output: this.output,
                  host: { compileChildren: this.compileChildren.bind(this) },
                },
                { ir, index: scopeIndex },
                scopeFrame,
                {
                  ...options,
                  captureScopeTargets: options?.captureScopeTargets ?? this.options.captureScopeTargets,
                  compositeDepth: options?.compositeDepth ?? this.options.compositeDepth,
                },
              ),
          },
        },
        child,
        frame,
        site,
        {
          memoSlot,
          probe: this.options.probe,
          assembleLayout: site.occurrence === this.options.occurrence ? this.options.assembleLayout : undefined,
        },
      );
      return;
    }
    switch (child.type) {
      case 'node':
        visitNode(this.leafHost, child, frame, site);
        break;
      case 'coordinate':
        visitCoordinate(this.leafHost, child, frame, site);
        break;
      case 'scope':
        visitScope(
          {
            runtime: this.runtime,
            output: this.output,
            host: {
              compileChildren: this.compileChildren.bind(this),
            },
          },
          { ir: child, index: site.index },
          frame,
          {
            captureScopeTargets: this.options.captureScopeTargets,
            generatedOccurrence: site.generated ? site.occurrence : undefined,
            compileNested: this.scopeChildren?.get(child),
            compositeDepth: site.compositeDepth,
            semanticOwner: site.semanticOwner,
          },
        );
        break;
      default:
        queuePathChild(this.leafHost, child, frame, site);
    }
  }

  /** 开发诊断：递归找出残留占位的 index 路径 */
  private collectPlaceholderLocators(
    primitives: ReadonlyArray<InternalScenePrimitive>,
    prefix = 'primitives',
  ): Array<string> {
    const locators: Array<string> = [];
    primitives.forEach((primitive, index) => {
      if (primitive.type === PATH_PLACEHOLDER) {
        locators.push(`${prefix}[${index}]`);
      } else if (primitive.type === 'group') {
        for (const locator of this.collectPlaceholderLocators(primitive.children, `${prefix}[${index}].children`)) {
          locators.push(locator);
        }
      }
    });

    return locators;
  }

  /** 将已提交的子树输出合入当前收集状态 */
  private acceptContribution(runtime: SubtreeCompileRuntime, contribution: SubtreeOutputContribution): void {
    const hasZIndices = contribution.primitiveZIndices.length > 0;
    for (const [index, primitive] of contribution.primitives.entries()) {
      runtime.state.primitives.push(primitive);
      if (hasZIndices) {
        const zIndex = contribution.primitiveZIndices[index];
        if (zIndex !== undefined) recordPrimitiveZIndex(this.output, primitive, zIndex);
      }
    }
    if (!runtime.context.skipGeometries) {
      for (const geometry of contribution.geometries) runtime.state.geometries.push(geometry);
    }
    for (const publication of contribution.publications) runtime.state.publications.push(publication);
    if (!runtime.context.skipBounds) {
      for (const bound of contribution.bounds) runtime.state.bounds.push(bound);
    }
    if (runtime.context.layout?.shouldSkipAllocation !== true) {
      for (const allocation of contribution.allocations) {
        runtime.state.allocations.push({
          boundsPoints: allocation.boundsPoints,
          shouldSkipAllocation: runtime.context.layout?.shouldSkipAllocation,
        });
      }
    }
    for (const artifact of contribution.artifacts) runtime.state.artifacts.push(artifact);
  }
}
