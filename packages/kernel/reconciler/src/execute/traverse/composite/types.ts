import type {
  CanonicalScopeInheritance,
  CompileExpansionKind,
  Transform,
  CompileOccurrenceLocator,
  IRChild,
  IRScope,
  SceneClipPath,
  CompositeArtifact,
  CompositeCompileChild,
  CompositeOutputChild,
  LayoutAlignmentGuide,
} from '@retikz/core';
import type { BoundsRect } from '@retikz/math';

import type { CompileOwnerKey } from '../../provenance';
import type {
  CompileRuntime,
  CompositeCompileOwner,
  CompositeReplay,
  CompositeReplayDeclaration,
  CompositeReplayWrapper,
  CompositeRuntimeOutputChild,
  LayoutHistory,
  SelectedPlacement,
} from '../../runtime';
import type { PreparedChildContext, TreeOutputState } from '../_shared';
import type { ScopeExecutionOptions } from '../scope';
import type { SubtreeCompileFrame, SubtreeOutputContribution, SubtreeCompileHost } from '../subtree';
import type { CompositeOutputList, Declaration } from './output-list';

/** 组件三阶段求值完成后的输出快照 */
export type CompositeCompileSnapshot = {
  /** 从已提交的声明恢复本轮重放句柄 */
  restore: (probe: CompositeReplayDeclaration, wrapper?: CompositeReplayWrapper) => CompositeCompileChild;
  /** 输出完成后核验子项放置 */
  verify: (() => void) | undefined;
  /** 增量更新或身份检查所需的输出声明树 */
  tree: CompositeOutputList | undefined;
  /** 核验嵌套输出的标识归属 */
  assertNestedOwnership: (item: Declaration, ids: ReadonlyMap<string, number>) => void;
  /** 本轮声明对应的重放子项 */
  freshReplays: WeakMap<Declaration, CompositeOutputChild>;
  /** 当前布局是否选中了子项放置 */
  hasPlacements: boolean;
  /** 是否可直接使用回调返回的子项 */
  canBorrowChildren: boolean;
  /** 完整输出的子项，补丁模式下为空 */
  children: ReadonlyArray<CompositeOutputChild>;
  /** 选中布局的占位边界，仅绘制时为 undefined */
  explicitAllocation: Readonly<BoundsRect> | undefined;
  /** 选中布局的对齐参考线，仅绘制时为 undefined */
  explicitAlignmentGuides: ReadonlyArray<LayoutAlignmentGuide> | undefined;
  /** 启用产物捕获时收集的领域快照 */
  compositeArtifact: CompositeArtifact | undefined;
};

/** 完成预检的重放事务及外层裁剪 */
export type PreparedReplay = {
  /** 选中的隔离试编译贡献 */
  transaction: SelectedPlacement;
  /** 预检阶段解析的包装裁剪 */
  wrapperClipPath?: SceneClipPath;
};

/** 完成归属检查的组件输出子项 */
export type PreparedRuntimeOutput = {
  /** 绑定输入、重放或生成 Scope */
  output: CompositeRuntimeOutputChild;
  /** 生成 Scope 预先解析的裁剪 */
  scopeClipPath?: SceneClipPath;
};

/** 预检成功后供输出提交使用的句柄索引 */
export type PreparedCompositeOutputs = {
  /** 输出句柄对应的完整子项 */
  outputs: ReadonlyMap<object, PreparedRuntimeOutput>;
  /** 重放凭证对应的事务 */
  replays: ReadonlyMap<CompositeReplay, PreparedReplay>;
};

/** Composite 执行所需的遍历操作，不持有遍历器的私有状态 */
export type CompositeCompileHost = SubtreeCompileHost & {
  output: TreeOutputState;
  /** 将普通生成 Scope 的子项遍历绑定到本轮声明页 */
  registerScopeChildren: (scope: IRScope, compile: NonNullable<ScopeExecutionOptions['compileNested']>) => void;
  /** 接受已选择的子树贡献，输出容器由宿主维护 */
  acceptContribution: (frame: SubtreeCompileFrame, contribution: SubtreeOutputContribution) => void;
  /** 编译一个已绑定输入或生成的子项 */
  compilePreparedChild: (child: IRChild, frame: SubtreeCompileFrame, site: PreparedChildContext) => void;
  /** 编译生成的 Scope，允许其内容使用已预检的输出句柄 */
  compileScopeChild: (
    child: IRScope,
    index: number,
    frame: SubtreeCompileFrame,
    options?: ScopeExecutionOptions,
  ) => void;
};

/** 重放与输出提交的显式依赖 */
export type CompositeExecutionContext = {
  /** 大型已提交 Scope 延迟到实际执行该 Scope 时按页提交 */
  scopes?: WeakMap<
    CompositeRuntimeOutputChild,
    (frame: SubtreeCompileFrame, owner?: CompileOwnerKey, transforms?: ReadonlyArray<Transform>) => void
  >;
  /** 当前编译的工作区与名称环境 */
  runtime: CompileRuntime;
  /** 递归与诊断调度能力 */
  host: CompositeCompileHost;
};

/** 单次组件输出展开内不变的执行、归属与预检索引 */
export type CompositeOutputMaterializeContext = {
  /** 重放与输出提交的底层执行能力 */
  execution: CompositeExecutionContext;
  /** 所属组件回调身份 */
  owner: CompositeCompileOwner;
  /** 当前组件展开深度 */
  compositeDepth: number;
  /** 已通过预检的输出句柄与重放事务索引 */
  prepared: PreparedCompositeOutputs;
};

/** 单层组件输出提交的目标容器、展开位置与来源归属 */
export type CompositeOutputTarget = {
  /** 接收输出的子树帧 */
  frame: SubtreeCompileFrame;
  /** 当前层的父出现位置 */
  parentOccurrence: CompileOccurrenceLocator;
  /** 当前层追加的展开段类型 */
  scopeSegment: typeof CompileExpansionKind.Output | typeof CompileExpansionKind.ScopeChild;
  /** 当前层归属语义 owner */
  semanticOwner?: CompileOwnerKey;
  /** 作者 Scope 前置变换，供重放名称投影使用 */
  authoredPreliminaryTransforms?: ReadonlyArray<Transform>;
};

/** 单个作者实例的一轮领域状态交换，不传递给生成的子项 */
export type CompositeMemoSlot = {
  history?: LayoutHistory;
  /** 展开子树实际使用的继承环境，用于核对闭合页复用 */
  entryInheritance?: CanonicalScopeInheritance;
  /** 全部根页均已闭合 */
  closedChildren?: boolean;
  /** 影响闭合输出的占位与辅助线，独立于 artifact 和 memo */
  layoutSummary?: ReadonlyArray<unknown>;
  /** 作者回调完成后尝试共享已提交的子输出；artifact 单独更新 */
  reuseChildren?: (tree: CompositeOutputList, artifact?: CompositeArtifact) => boolean;
  checkOutputOwner?: (id: string) => void;
  memo?: object;
  declarations?: CompositeOutputList;
};
