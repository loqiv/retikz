import type {
  CanonicalTheme,
  CompileOccurrenceLocator,
  CompileWarning,
  CompiledReferenceGeometry,
  CompositeArtifact,
  CompositeBoundChild,
  CompositeCompileChild,
  CompositeCompileScopeProperties,
  CompositeInputScope,
  CompositeOutputChild,
  IRChild,
  IRClip,
  IRComposite,
  IRPathBase,
  IRScopeProperties,
  InputLayoutChildEnvironment,
  InputPathCompilation,
  LayoutBoundsContribution,
  LayoutContribution,
  LayoutProposal,
  MergedScopeDefaults,
  PathResolution,
  PreparedNodeLayout,
  PreparedPathCompilation,
  ScenePrimitive,
  SceneResources,
  Transform,
} from '@retikz/core';

import type { CompileProvenanceSnapshot } from '../../provenance';
import type { ReferenceRead } from '../../shared';
import type { LayoutInstance } from './layout-instance';
import type { NamespaceFrameChange } from './namespace';
import type { ProvidedInputs } from './subtree-context';

/** 只由执行器持有的提交事务标识，不经过定义接口 */
export type CompositeReplay = object;

/** 放置已选局部布局时附带的最内层变换与父坐标系裁剪 */
export type CompositeReplayWrapper = Readonly<{ transforms?: ReadonlyArray<Transform>; clip?: IRClip }>;

/** 预检前只绑定声明和消费权，正式输出复用已求的局部布局 */
export type SelectedPlacement = {
  owner: CompositeCompileOwner;
  used: boolean;
  placement?: { used: boolean };
  declaration: CompositeReplayDeclaration;
  nestedIds?: ReadonlyMap<string, number>;
  originOccurrence: CompileOccurrenceLocator;
  layoutIdentity?: object;
  defaults: MergedScopeDefaults;
  theme: CanonicalTheme;
  emit: (chain: ReadonlyArray<Transform>, shouldCaptureArtifacts: boolean) => CompositeReplayTransaction;
};

/** 可跨提交保存的重放声明；不含句柄、事务或运行时闭包 */
export type CompositeReplayDeclaration = {
  childKey: string;
  environment?: InputLayoutChildEnvironment;
  child: IRChild;
  proposal: LayoutProposal;
  scopes: ReadonlyArray<Pick<IRScopeProperties, 'theme' | 'defaults'>>;
  inputs?: ProvidedInputs;
  index: number;
};

/** 单个 layout-aware composite callback 的 context owner */
export type CompositeCompileOwner = {
  /** 错误消息使用的 composite key 与 occurrence */
  label: string;
  /** 当前回调创建的 keyed 包装与原始子项 */
  keys?: WeakMap<object, { key: string; child: IRComposite | CompositeBoundChild | CompositeCompileChild }>;
};

/** 保存布局探测的完整副作用快照，使成功结果可在最终位置仅重放一次 */
export type CompositeReplayTransaction = {
  placement?: { used: boolean };
  // 只有被选中重放时才参与补丁 id 的所有权判断
  nestedIds?: ReadonlyMap<string, number>;
  /** 可跨提交保存的重放声明；不含句柄、事务或运行时闭包 */
  declaration?: CompositeReplayDeclaration;
  /** 已验证的独立布局快照身份；输出块不持有回调凭证 */
  layoutIdentity?: object;
  /** 创建 transaction 的 layout-aware composite callback owner */
  owner: CompositeCompileOwner;
  /** probe 根 occurrence，用于 replay 时保留 probe 内部路径后缀 */
  originOccurrence: CompileOccurrenceLocator;
  /** 防止同一个 token 重复 placement */
  used: boolean;
  /** probe 完成的 primitive tree */
  primitives: Array<ScenePrimitive>;
  /** 与 primitives 对齐的父层 zIndex */
  primitiveZIndices: Array<number | undefined>;
  /** probe 的父布局输入 */
  geometries: Array<CompiledReferenceGeometry>;
  /** probe 自动 layout 几何贡献 */
  bounds: Array<LayoutBoundsContribution>;
  /** probe allocation 几何贡献 */
  allocations: Array<LayoutBoundsContribution>;
  /** probe namespace 当前 frame 变更 */
  namespaceChanges: Array<NamespaceFrameChange>;
  /** 与 namespaceChanges 对齐的最终注册 occurrence */
  namespaceChangeOccurrences: Array<CompileOccurrenceLocator>;
  /** 与 probe 图元树配对的完整来源，仅在选中重放时导入 */
  provenance?: CompileProvenanceSnapshot;
  /** probe 已解析资源 */
  resources: SceneResources;
  /** 仅在 replay 时发布的 warning */
  warnings: Array<CompileWarning>;
  /** 仅在 replay 时发布的 artifacts */
  artifacts: Array<CompositeArtifact>;
  /** probe 时的有效样式，用于判断 replay 是否需要在新 Scope 中重新物化 */
  defaults: MergedScopeDefaults;
  /** probe 时的有效 Theme ，用于判断 replay 是否需要在新 Scope 中重新物化 */
  theme: CanonicalTheme;
  /** replay transaction 是否已经在当前 Scope preliminary chain 中完成 layout publication 投影 */
  scopeChainApplied?: boolean;
};

/** context output tree 中的递归节点 */
export type CompositeRuntimeOutputChild =
  | {
      /** 区分绑定输入的子项、布局重放与作用域输出 */
      kind: 'bound';
      /** 绑定局部运行时输入的子项 IR */
      child: IRChild;
      /** 仅交给绑定子项消费的运行时输入 */
      runtimeInputs: ProvidedInputs;
    }
  | {
      /** 区分绑定输入的子项、布局重放与作用域输出 */
      kind: 'replay';
      /** 同次编译中布局探测结果的重放凭证 */
      replay: CompositeReplay;
      /** 应用于重放结果的外层变换或包装 */
      wrapper?: CompositeReplayWrapper;
    }
  | {
      /** 区分绑定输入的子项、布局重放与作用域输出 */
      kind: 'scope';
      /** 生成作用域的继承、变换与布局属性 */
      props: CompositeCompileScopeProperties;
      /** 按输出顺序排列的作用域子项 */
      children: ReadonlyArray<CompositeOutputChild>;
    };

/** 不透明输出句柄对应的回调内上下文条目 */
type CompositeRuntimeOutputEntry = {
  placement?: { used: boolean; source?: object };
  /** 创建该输出句柄的复合组件回调身份 */
  owner: CompositeCompileOwner;
  /** 句柄对应的实际输出子树 */
  child: CompositeRuntimeOutputChild;
  /** 输出句柄是否已经被消费，防止重复放置 */
  used: boolean;
};

/** 编译内 WeakMap 保存的不透明布局失败快照 */
export type LayoutProbeFailureEntry = {
  /** 创建失败凭证的回调身份，限制跨回调使用 */
  owner: CompositeCompileOwner;
  /** 最接近失败位置的 provider 标识 */
  providerKey: string;
  /** 保留复合展开路径的完整失败位置 */
  occurrence: CompileOccurrenceLocator;
  /** 用于重新抛出时构造诊断的失败详情 */
  detail: string;
  /** 原始抛出值，作为最终错误的原因保留 */
  cause: unknown;
  /** 该失败是否已被提升抛出，防止重复使用 */
  consumed: boolean;
};

/** 尺寸贡献及从测量入口环境读取的值 */
type CachedMeasurement = {
  result: LayoutContribution;
  /** 直接节点的正文和外框，与贡献共享本轮淘汰上限 */
  layout?: PreparedNodeLayout;
  reads?: ReadonlyMap<object, unknown>;
};

/** 单次顶层编译共享的组件句柄和有界测量缓存，隔离试编译复用同一会话 */
export class CompositeCompileState {
  /** 仅保留可核对引用且无诊断的路径布局，不能把未选资源发布到外层 */
  readonly pathLayouts = new WeakMap<
    IRPathBase,
    {
      input: Pick<InputPathCompilation, 'irPath' | 'scopeChain' | 'scopeDefaults' | 'theme'>;
      resolution: PathResolution;
      reads: ReadonlyArray<ReferenceRead>;
      prepared: PreparedPathCompilation;
    }
  >();
  /** 子项声明拥有的本轮布局事实，不把运行时状态附着到作者输入 */
  readonly scopeInputs = new WeakMap<object, Map<number, CompositeInputScope>>();
  readonly layoutInstances = new WeakMap<object, LayoutInstance>();

  /** 有界的编译内成功贡献缓存 */
  private measurements: Map<string, CachedMeasurement> = new Map();

  /** 对象依赖的编译内身份 */
  private measurementIdentities: WeakMap<object, number> = new WeakMap();

  /** 不可 JSON 编码的原始运行时输入也按值身份区分 */
  private measurementPrimitiveIdentities: Map<unknown, number> = new Map();

  /** 下一个局部身份序号 */
  private nextMeasurementIdentity = 0;

  /** 重放令牌到隔离探测事务的映射，不跨编译共享 */
  readonly replayTransactions: WeakMap<object, SelectedPlacement> = new WeakMap();

  /** 不透明输出句柄到上下文输出节点的映射，不跨编译共享 */
  readonly outputChildren: WeakMap<object, CompositeRuntimeOutputEntry> = new WeakMap();

  /** 以不透明布局失败标识索引当前回调或编译内的失败元数据 */
  readonly failures: WeakMap<object, LayoutProbeFailureEntry> = new WeakMap();

  /** 未参与本轮测量的输入不需要创建查询键 */
  hasMeasurementIdentity(child: IRChild): boolean {
    return this.measurementIdentities.has(child);
  }

  /** 为运行时依赖分配编译内身份，不将其写入作者输入 */
  getOrCreateIdentity(dependency: unknown): number {
    if ((typeof dependency !== 'object' || dependency === null) && typeof dependency !== 'function') {
      const existing = this.measurementPrimitiveIdentities.get(dependency);
      if (existing !== undefined) return existing;
      const identity = this.nextMeasurementIdentity++;
      if (this.measurementPrimitiveIdentities.size >= 4096) this.measurementPrimitiveIdentities.clear();
      this.measurementPrimitiveIdentities.set(dependency, identity);
      return identity;
    }
    const existing = this.measurementIdentities.get(dependency);
    if (existing !== undefined) return existing;
    const identity = this.nextMeasurementIdentity++;
    this.measurementIdentities.set(dependency, identity);
    return identity;
  }

  getMeasurement(key: string): CachedMeasurement | undefined {
    const result = this.measurements.get(key);
    if (result !== undefined) {
      this.measurements.delete(key);
      this.measurements.set(key, result);
    }
    return result;
  }

  /** 保存成功贡献并限制同次编译的缓存规模 */
  setMeasurement(key: string, result: CachedMeasurement): void {
    this.measurements.set(key, result);
    if (this.measurements.size > 4096) {
      const oldest = this.measurements.keys().next();
      if (!oldest.done) this.measurements.delete(oldest.value);
    }
  }
}
