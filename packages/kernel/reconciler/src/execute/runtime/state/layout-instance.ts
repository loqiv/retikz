import type {
  CanonicalScopeInheritance,
  CompileWarning,
  CompositeChildHandle,
  CompositeContextKey,
  CompositeInputScope,
  CompositeLayout,
  CompositeLayoutProjection,
  CompositeResolution,
  InputLayoutChildEnvironment,
  LayoutChildHandle,
  LayoutContribution,
  LayoutProposal,
} from '@retikz/core';
import { assertCompositeContextKey, selectCompositeInputScope } from '@retikz/core';
import { isJsonStructurallyEqual } from '@retikz/foundation';
import type { PropertyPath } from '@retikz/foundation';

import { isInheritanceEqual } from '../../shared';
import type {
  ChildSlot,
  ChildVariant,
  LayoutEntry,
  LayoutEvent,
  LayoutEvidence,
  LayoutFact,
  LayoutFactLookup,
  LayoutHistory,
  LayoutRead,
  LayoutStructure,
} from './layout-history';
import {
  findMatchingFact,
  matchesContextReads,
  reachableFacts,
  recordContextRead,
  reproveLayoutEvents,
  sameProposal,
} from './layout-history';
import type { ContextEnvironment } from './subtree-context';
import { findBinding, readBinding } from './subtree-context';

const noInputs: ReadonlyArray<never> = [];

/** 单个 Composite 实例在当前编译轮次内共享的局部布局状态与增量历史中枢 */
export class LayoutInstance {
  /** 已解析的复合组件定义与输入 */
  resolution?: CompositeResolution;
  /** `prepare` 阶段返回的结构数据及期间记录的告警，同轮仅计算一次 */
  structure?: { value: unknown; warnings?: Array<CompileWarning> };
  /** 按局部 `childKey` 索引的直接子槽位表 */
  readonly slotsByKey = new Map<string, ChildSlot>();
  /** 按 `CompositeChildHandle` 反查直接子槽位的索引表 */
  readonly slotsByHandle = new Map<CompositeChildHandle, ChildSlot>();
  /** 按 `LayoutChildHandle` 反查已选子项变体的索引表 */
  readonly variantsByHandle = new Map<LayoutChildHandle, ChildVariant>();
  /** 本实例通过 `createLayoutProjection` 发布的领域投影登记表 */
  projections?: WeakMap<CompositeLayoutProjection, { key: object; value: unknown }>;
  /** 本轮已求解的各提案完整布局列表，同提案查询直接命中 */
  readonly layouts: Array<LayoutEntry> = [];
  /** 上一轮成功提交的只读布局历史基线，供跨轮重证复用 */
  previousHistory?: LayoutHistory;
  /** 本轮待提交的新布局历史草稿；为空表示静态编译不启用增量录制 */
  currentHistory?: LayoutHistory;
  /** 当前最内层正在录制依赖读边的目标（外层 layout 或嵌套 fact） */
  private recordingDeps?: LayoutFact;
  /** 当前正在执行的顶层 `layout` 回调对应的根依赖记录 */
  private activeLayoutDeps?: LayoutFact;
  /** 按来源路径缓存的绑定输入作用域，供 `selectSourceChild` 复用 */
  private sourceScopes?: Map<string, CompositeInputScope>;
  /** 按键分桶的领域续算事实缓存，供 `getOrCreateLayoutFact` 跨请求复用 */
  private facts?: Map<object, Array<LayoutFact>>;

  /** 只按当前实例的直接位置选择，绝不按作者对象或绘图 id 合并兄弟 */
  selectSource(source: CompositeInputScope, path: PropertyPath, address: string): CompositeInputScope {
    const sources = (this.sourceScopes ??= new Map());
    let selected = sources.get(address);
    if (!selected) {
      selected = selectCompositeInputScope(source, path);
      sources.set(address, selected);
    }
    return selected;
  }

  /** 初始化本轮增量历史草稿并绑定同提供者的上轮只读基线 */
  beginHistory(provider: CompositeResolution['layout'], previous?: LayoutHistory) {
    if (this.currentHistory) return;
    this.previousHistory = previous?.provider === provider ? previous : undefined;
    this.currentHistory = { provider };
  }

  /** 只复制纯声明，绑定、调用期来源、上下文或 memo 不能当成稳定的结构输入 */
  reuseStructure(callable: CompositeResolution, inheritance: CanonicalScopeInheritance) {
    const stored = this.previousHistory?.structure;
    if (
      !stored ||
      !this.currentHistory ||
      stored.prepare !== callable.prepare ||
      !isJsonStructurallyEqual(stored.source, callable.source) ||
      !isInheritanceEqual(stored.inheritance, inheritance)
    )
      return;
    this.structure = { value: stored.value };
    this.currentHistory.structure = stored;
    for (const declaration of stored.declarations) {
      const child: ChildSlot = {
        ...declaration,
        inputs: { source: declaration.child, bindings: [] },
        placement: declaration.handle,
      };
      this.slotsByKey.set(child.key, child);
      this.slotsByHandle.set(child.handle, child);
    }
  }

  /** 在纯声明结构无副作用时将其记入本轮历史，供下轮跳过 `prepare` */
  rememberStructure(callable: CompositeResolution, inheritance: CanonicalScopeInheritance) {
    if (!this.currentHistory || !this.structure || this.structure.warnings || this.sourceScopes) return;
    const declarations: LayoutStructure['declarations'] = [];
    for (const { key, child, handle, inheritance: entry, scopes, index, placement } of this.slotsByKey.values()) {
      if (placement !== handle) return;
      declarations.push({ key, child, handle, inheritance: entry, scopes, index });
    }
    this.currentHistory.structure = {
      source: callable.source,
      prepare: callable.prepare,
      inheritance,
      value: this.structure.value,
      declarations,
    };
  }

  /** 开启一次顶层 `layout` 回调的依赖录制，需与 `endLayout` 成对调用 */
  startLayout(inheritance: CanonicalScopeInheritance) {
    this.activeLayoutDeps = this.currentHistory ? { inputs: noInputs, inheritance, pending: false } : undefined;
    this.recordingDeps = this.activeLayoutDeps;
    return this.activeLayoutDeps;
  }

  /** 结束当前顶层 `layout` 回调的依赖录制并清空活跃栈指针 */
  endLayout() {
    this.recordingDeps = undefined;
    this.activeLayoutDeps = undefined;
  }

  /** 仅沿先前的原读取顺序重证，不在前提尚未确认时执行旧选择 */
  reuseLayout(proposal: LayoutProposal, evidence: LayoutEvidence) {
    const entry = this.previousHistory?.selected;
    if (
      !entry?.dependencies ||
      !this.currentHistory?.structure ||
      this.previousHistory?.structure !== this.currentHistory.structure ||
      !sameProposal(proposal, entry.proposal) ||
      !matchesContextReads(entry.dependencies.reads, evidence.environment)
    )
      return;
    let aliases: Map<LayoutChildHandle, ChildVariant> | undefined;
    const dependencies = reproveLayoutEvents(entry.dependencies, evidence, this.factLookup(), read => {
      const child = this.slotsByKey.get(read.childKey);
      if (!child) return false;
      const result = evidence.replaySelection(child, read);
      if (result.kind === 'failed') return false;
      (aliases ??= new Map()).set(read.handle, this.variantsByHandle.get(result.result)!);
      return true;
    });
    if (!dependencies) return;
    if (aliases) for (const [handle, item] of aliases) this.variantsByHandle.set(handle, item);
    this.layouts.push(dependencies === entry.dependencies ? entry : { ...entry, dependencies });
    return entry.layout;
  }

  /** 只有选中布局的可达子图可以成为下一轮基线 */
  promoteLayout(layout: CompositeLayout<unknown>) {
    if (!this.currentHistory) return;
    const choice = this.layouts.find(entry => entry.layout === layout);
    this.currentHistory.selected =
      this.currentHistory.structure && !choice?.dependencies?.transient ? choice : undefined;
    const events = choice?.dependencies?.events;
    this.currentHistory.facts = events && reachableFacts(events);
    this.currentHistory.children = undefined;
  }

  /** 不能跨轮核验的依赖只允许在同轮命中 */
  markTransient() {
    if (this.recordingDeps) this.recordingDeps.transient = true;
  }

  /** 记录当前依赖作用域内产生的编译告警并标记为仅同轮有效 */
  recordWarning(warning: CompileWarning) {
    if (!this.recordingDeps) return;
    this.markTransient();
    const warnings = (this.recordingDeps.warnings ??= []);
    if (!warnings.includes(warning)) warnings.push(warning);
  }

  /** 记录一次直接子布局选择；若发生在嵌套 fact 内部则标记该 fact 仅同轮有效 */
  recordSelection(item: ChildVariant) {
    if (!this.recordingDeps) return;
    if (this.recordingDeps !== this.activeLayoutDeps) return this.markTransient();
    this.appendEvent({
      kind: 'selection',
      handle: item.handle!,
      childKey: item.slot.key,
      proposal: item.proposal,
      environment: item.environment,
    });
  }

  /** 记录一次直接子布局投影读取并返回原值 */
  recordProjection<T>(item: ChildVariant, projection: LayoutRead['projection'], value: T): T {
    if (this.currentHistory)
      this.appendEvent({
        kind: 'projection',
        childKey: item.slot.key,
        proposal: item.proposal,
        environment: item.environment,
        projection,
        value,
      });
    return value;
  }

  /** 记录一次直接子项尺寸测量读取，供跨轮重证比对 */
  recordMeasurement(
    slot: ChildSlot,
    proposal: LayoutProposal,
    environment: InputLayoutChildEnvironment | undefined,
    expected: LayoutContribution,
    executed: boolean,
  ) {
    if (this.currentHistory)
      this.appendEvent({
        kind: 'measurement',
        childKey: slot.key,
        proposal,
        environment,
        expected,
        executed,
      });
  }

  /** 记录顶层 `layout` 回调中对上下文键的绑定读取 */
  recordLayoutContextRead(environment: ContextEnvironment, key: object) {
    if (!this.recordingDeps || this.recordingDeps !== this.activeLayoutDeps) return;
    recordContextRead(this.recordingDeps, key, findBinding(environment, key));
  }

  /** 嵌套工厂命中时也将真实读取转交外围，失败不留下半成品 */
  getOrCreateFact<TValue>(
    request: {
      key: CompositeContextKey<TValue>;
      inputs: ReadonlyArray<unknown>;
      create: () => TValue;
    },
    env: {
      inheritance: CanonicalScopeInheritance;
      evidence: LayoutEvidence;
      warn?: (warning: CompileWarning) => void;
    },
  ): TValue {
    const { key, inputs, create } = request;
    const { inheritance, evidence, warn } = env;
    assertCompositeContextKey(key);
    const prior = findMatchingFact({ key, inputs, inheritance, strict: true }, evidence, this.factLookup());
    if (prior) {
      if (prior.reads) for (const read of prior.reads.keys()) readBinding(evidence.environment, read);
      if (warn) prior.warnings?.forEach(warn);
      this.recordFact(key, prior.inputs, prior.inheritance, prior);
      return prior.value as TValue;
    }
    const facts = (this.facts ??= new Map<object, Array<LayoutFact>>());
    let variants = facts.get(key);
    if (!variants) {
      variants = [];
      facts.set(key, variants);
    }
    const { environment } = evidence;
    const entry: LayoutFact = { inputs: [...inputs], pending: true, inheritance };
    const outer = this.recordingDeps;
    this.recordingDeps = entry;
    variants.push(entry);
    const previous = environment.observe;
    environment.observe = (bindingKey, binding) => {
      previous?.(bindingKey, binding);
      if (binding === findBinding(environment, bindingKey)) recordContextRead(entry, bindingKey, binding);
    };
    try {
      const value = create();
      entry.value = value;
      entry.pending = false;
      return value;
    } catch (error) {
      variants.splice(variants.indexOf(entry), 1);
      throw error;
    } finally {
      this.recordingDeps = outer;
      if (entry.pending) this.markTransient();
      else this.recordFact(key, entry.inputs, inheritance, entry);
      environment.observe = previous;
    }
  }

  private factLookup(): LayoutFactLookup {
    return {
      slotsByKey: this.slotsByKey,
      facts: this.facts,
      previousFacts: this.previousHistory?.facts,
    };
  }

  private appendEvent(event: LayoutEvent) {
    if (this.recordingDeps) (this.recordingDeps.events ??= []).push(event);
  }

  private recordFact(
    key: object,
    inputs: ReadonlyArray<unknown>,
    inheritance: CanonicalScopeInheritance,
    entry: LayoutFact,
  ) {
    if (!this.recordingDeps) return;
    if (entry.warnings) for (const warning of entry.warnings) this.recordWarning(warning);
    if (entry.transient) this.markTransient();
    // 绑定和诊断已经沿调用栈传递，无跨轮历史且无未决读取时省掉不可能失效的边
    if (!this.currentHistory && !entry.events?.length && !entry.reads) return;
    this.appendEvent({ kind: 'fact', key, inputs, inheritance, entry });
  }
}
