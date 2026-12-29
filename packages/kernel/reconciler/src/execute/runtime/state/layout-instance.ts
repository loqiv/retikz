import type {
  CanonicalScopeInheritance,
  CompileWarning,
  CompositeChildHandle,
  CompositeContextKey,
  CompositeInputScope,
  CompositeLayout,
  CompositeLayoutProjection,
  CompositeResolution,
  LayoutChildHandle,
  LayoutProposal,
} from '@retikz/core';
import { assertCompositeContextKey, selectCompositeInputScope } from '@retikz/core';
import { isJsonStructurallyEqual } from '@retikz/foundation';
import type { PropertyPath } from '@retikz/foundation';

import { isInheritanceEqual } from '../../shared';
import type {
  ChildSlot,
  ChildVariant,
  LayoutDependencyRecorder,
  LayoutEntry,
  LayoutEvidence,
  LayoutFact,
  LayoutFactLookup,
  LayoutHistory,
  LayoutStructure,
} from './layout-history';
import {
  doesContextMatchReads,
  findMatchingFact,
  isLayoutProposalEqual,
  reachableFacts,
  reproveLayoutEvents,
} from './layout-history';
import { readBinding } from './subtree-context';

/** 单个 Composite 实例在当前编译轮次内共享的持久布局缓存与增量历史中枢（不持有单次回调的动态录制栈） */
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

  /** 仅沿先前的原读取顺序重证，不在前提尚未确认时执行旧选择 */
  reuseLayout(proposal: LayoutProposal, evidence: LayoutEvidence) {
    const entry = this.previousHistory?.selected;
    if (
      !entry?.dependencies ||
      !this.currentHistory?.structure ||
      this.previousHistory?.structure !== this.currentHistory.structure ||
      !isLayoutProposalEqual(proposal, entry.proposal) ||
      !doesContextMatchReads(entry.dependencies.reads, evidence.environment)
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

  /** 嵌套工厂命中时也将真实读取转交外围，失败不留下半成品 */
  getOrCreateFact<TValue>(
    request: {
      key: CompositeContextKey<TValue>;
      inputs: ReadonlyArray<unknown>;
      create: () => TValue;
    },
    context: {
      inheritance: CanonicalScopeInheritance;
      evidence: LayoutEvidence;
      recorder: LayoutDependencyRecorder;
      warn?: (warning: CompileWarning) => void;
    },
  ): TValue {
    const { key, inputs, create } = request;
    const { inheritance, evidence, recorder, warn } = context;
    assertCompositeContextKey(key);
    const prior = findMatchingFact({ key, inputs, inheritance, strict: true }, evidence, this.factLookup());
    if (prior) {
      if (prior.reads) for (const read of prior.reads.keys()) readBinding(evidence.environment, read);
      if (warn) prior.warnings?.forEach(warn);
      recorder.recordFact(key, prior.inputs, prior.inheritance, prior);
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
    variants.push(entry);
    try {
      const value = recorder.withFactScope(entry, environment, create);
      entry.value = value;
      entry.pending = false;
      return value;
    } catch (error) {
      variants.splice(variants.indexOf(entry), 1);
      throw error;
    } finally {
      if (entry.pending) recorder.markTransient();
      else recorder.recordFact(key, entry.inputs, inheritance, entry);
    }
  }

  private factLookup(): LayoutFactLookup {
    return {
      slotsByKey: this.slotsByKey,
      facts: this.facts,
      previousFacts: this.previousHistory?.facts,
    };
  }
}
