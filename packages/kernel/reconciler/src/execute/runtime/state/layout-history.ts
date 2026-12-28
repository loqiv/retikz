import type {
  CanonicalScopeInheritance,
  CompileOccurrenceLocator,
  CompileWarning,
  CompositeChildHandle,
  CompositeLayout,
  CompositeLayoutProjection,
  CompositeResolution,
  IRChild,
  IRScopeProperties,
  InputLayoutChildEnvironment,
  LayoutAlignmentGuide,
  LayoutAxisProposal,
  LayoutChildHandle,
  LayoutChildProbe,
  LayoutContribution,
  LayoutMeasurementAxis,
  LayoutProposal,
  PathTargetQuery,
  PathTargetQueryResult,
  Transform,
} from '@retikz/core';
import { createContractViolationError } from '@retikz/core';
import { isJsonStructurallyEqual } from '@retikz/foundation';
import type { BoundsRect } from '@retikz/math';

import { isInheritanceEqual } from '../../shared';
import type { ReferenceRead } from '../../shared';
import type { CompositeReplayTransaction } from './composite';
import type { ContextBindings, ContextEnvironment, ProvidedInputs } from './subtree-context';
import { findBinding } from './subtree-context';

type ChildRead = {
  childKey: string;
  environment?: InputLayoutChildEnvironment;
};

type ProposalRead = ChildRead & { proposal: LayoutProposal };

/** 记录对直接子布局某项投影的读取，供跨轮重证比对 */
export type LayoutRead = ProposalRead & {
  kind: 'projection';
  projection: 'slotSize' | 'allocationBounds' | 'alignmentGuides' | 'visual' | object;
  value: unknown;
};

/** 记录对直接子项尺寸测量的读取与期望结果 */
export type MeasurementRead = ProposalRead & {
  kind: 'measurement';
  expected: LayoutContribution;
  executed: boolean;
};

/** 记录对直接子布局选择的读取，供跨轮重放选择链 */
export type SelectionRead = ProposalRead & { kind: 'selection'; handle: LayoutChildHandle };

type FactRead = {
  kind: 'fact';
  key: object;
  inputs: ReadonlyArray<unknown>;
  inheritance: CanonicalScopeInheritance;
  entry: LayoutFact;
};

type ContextReadSnapshot = { present: boolean; value: unknown };

/** 布局回调与领域事实录制到的单条依赖事件 */
export type LayoutEvent = LayoutRead | MeasurementRead | SelectionRead | FactRead;

/** 单条领域续算事实或顶层布局的依赖读边与结果缓存 */
export type LayoutFact = {
  events?: Array<LayoutEvent>;
  warnings?: Array<CompileWarning>;
  transient?: boolean;
  inheritance: CanonicalScopeInheritance;
  inputs: ReadonlyArray<unknown>;
  reads?: Map<object, ContextReadSnapshot>;
  value?: unknown;
  pending: boolean;
};

/** 重证布局事实或已选答案时查询本轮证据与受控重放的回调集合 */
export type LayoutEvidence = {
  environment: ContextEnvironment;
  measurement: (slot: ChildSlot, read: MeasurementRead) => LayoutContribution | undefined;
  replayMeasurement: (slot: ChildSlot, read: MeasurementRead) => LayoutContribution | undefined;
  replaySelection: (slot: ChildSlot, read: SelectionRead) => LayoutChildProbe<LayoutChildHandle>;
  projection: (slot: ChildSlot, read: LayoutRead) => boolean;
};

/** 组件实例内单个直接子位置的稳定声明与入口环境 */
export type ChildSlot = {
  key: string;
  child: IRChild;
  handle: CompositeChildHandle;
  inputs: ProvidedInputs;
  placement: object;
  inheritance: CanonicalScopeInheritance;
  scopes: ReadonlyArray<Pick<IRScopeProperties, 'defaults'>>;
  first?: ChildVariant;
  origin?: CompileOccurrenceLocator;
  locator?: CompileOccurrenceLocator;
  index: number;
};

/** 同一直接子位置在特定提案与环境下的求值变体 */
export type ChildVariant = {
  slot: ChildSlot;
  inputs: ProvidedInputs;
  world?: ReadonlyArray<Transform>;
  references?: Array<ReferenceRead>;
  visual?: {
    visualBounds: Readonly<BoundsRect> | undefined;
    transaction: CompositeReplayTransaction;
    resolvePathTargets: (query: PathTargetQuery) => PathTargetQueryResult;
  };
  proposal: LayoutProposal;
  environment?: InputLayoutChildEnvironment;
  pending?: boolean;
  next?: ChildVariant;
  contributions?: Partial<Record<LayoutMeasurementAxis, LayoutContribution>>;
  handle?: LayoutChildHandle;
  layout?: {
    allocationBounds: Readonly<BoundsRect>;
    alignmentGuides?: ReadonlyArray<LayoutAlignmentGuide>;
    projection?: CompositeLayoutProjection;
    slotSize: Readonly<{ width: number; height: number }>;
  };
};

/** 单条提案的布局求解结果及其依赖记录 */
export type LayoutEntry = {
  proposal: LayoutProposal;
  layout: CompositeLayout<unknown>;
  dependencies?: LayoutFact;
  warnings?: Array<CompileWarning>;
};

/** 可跨轮复用的纯声明结构快照 */
export type LayoutStructure = {
  source: CompositeResolution['source'];
  prepare: CompositeResolution['prepare'];
  inheritance: CanonicalScopeInheritance;
  value: unknown;
  declarations: Array<Pick<ChildSlot, 'key' | 'child' | 'handle' | 'inheritance' | 'scopes' | 'index'>>;
};

/** 仅由 Weave 的成功候选提交，与本次声明、回调和发布权分开 */
export type LayoutHistory = {
  provider: CompositeResolution['layout'];
  structure?: LayoutStructure;
  selected?: LayoutEntry;
  facts?: Map<object, Array<LayoutFact>>;
  children?: Map<string, LayoutHistory>;
};

/** 查询可复用领域事实时所需的键、输入、继承环境与递归严格标志 */
export type LayoutFactQuery = {
  key: object;
  inputs: ReadonlyArray<unknown>;
  inheritance: CanonicalScopeInheritance;
  strict: boolean;
};

/** 跨轮重证事实与事件时所需的局部实例视图 */
export type LayoutFactLookup = {
  slotsByKey: ReadonlyMap<string, ChildSlot>;
  facts?: ReadonlyMap<object, ReadonlyArray<LayoutFact>>;
  previousFacts?: ReadonlyMap<object, ReadonlyArray<LayoutFact>>;
  validating?: Set<LayoutFact>;
};

/** 判断两条单轴布局提案是否语义相等 */
export const sameAxisProposal = (a: LayoutAxisProposal, b: LayoutAxisProposal): boolean => {
  if (a === b) return true;
  switch (a.kind) {
    case 'exact':
      return b.kind === 'exact' && a.value === b.value;
    case 'range':
      return b.kind === 'range' && a.min === b.min && a.max === b.max;
    case 'intrinsic':
      return b.kind === 'intrinsic' && a.mode === b.mode;
  }
};

/** 判断两份二维布局提案是否语义相等 */
export const sameProposal = (a: LayoutProposal, b: LayoutProposal) =>
  a === b || (sameAxisProposal(a.x, b.x) && sameAxisProposal(a.y, b.y));

/** 将一次上下文绑定读取结果记入当前依赖记录 */
export const recordContextRead = (entry: LayoutFact, key: object, binding: ContextBindings | undefined) => {
  (entry.reads ??= new Map()).set(key, {
    present: binding !== undefined,
    value: binding?.values.get(key),
  });
};

/** 检查已记录的上下文绑定快照是否与本轮环境完全一致 */
export const matchesContextReads = (
  reads: ReadonlyMap<object, ContextReadSnapshot> | undefined,
  environment: ContextEnvironment,
): boolean => {
  if (!reads) return true;
  for (const [key, expected] of reads) {
    const binding = findBinding(environment, key);
    if ((binding !== undefined) !== expected.present || !Object.is(binding?.values.get(key), expected.value))
      return false;
  }
  return true;
};

/** 从依赖事件列表递归收集所有非瞬态可达事实，供提交到下一轮历史 */
export const reachableFacts = (
  events: ReadonlyArray<LayoutEvent>,
  facts?: Map<object, Array<LayoutFact>>,
): Map<object, Array<LayoutFact>> | undefined => {
  for (const event of events) {
    if (event.kind !== 'fact' || event.entry.transient) continue;
    const { key, entry } = event;
    const map = (facts ??= new Map());
    const list = map.get(key);
    if (list?.includes(entry)) continue;
    if (list) list.push(entry);
    else map.set(key, [entry]);
    if (entry.events) reachableFacts(entry.events, map);
  }
  return facts;
};

const matchesLayoutEvent = (
  read: LayoutRead | MeasurementRead,
  evidence: LayoutEvidence,
  slotsByKey: ReadonlyMap<string, ChildSlot>,
  replay: boolean,
): boolean => {
  const child = slotsByKey.get(read.childKey);
  if (!child) return false;
  if (read.kind === 'projection') return evidence.projection(child, read);
  const current =
    evidence.measurement(child, read) ??
    (replay && read.executed ? evidence.replayMeasurement(child, read) : undefined);
  return current !== undefined && isJsonStructurallyEqual(current, read.expected);
};

const areFactInputsEqual = (left: ReadonlyArray<unknown>, right: ReadonlyArray<unknown>): boolean => {
  if (left === right) return true;
  if (left.length !== right.length) return false;
  for (let index = 0; index < left.length; index++) {
    if (Object.hasOwn(left, index) !== Object.hasOwn(right, index) || !Object.is(left[index], right[index])) {
      return false;
    }
  }
  return true;
};

const reproveFactEntry = (
  entry: LayoutFact,
  query: LayoutFactQuery,
  evidence: LayoutEvidence,
  lookup: LayoutFactLookup,
): LayoutFact | undefined => {
  if (!areFactInputsEqual(query.inputs, entry.inputs) || !isInheritanceEqual(query.inheritance, entry.inheritance))
    return;
  if (entry.pending) {
    if (query.strict) throw createContractViolationError('Recursive layout fact: ' + String(query.key));
    return;
  }
  if (!matchesContextReads(entry.reads, evidence.environment)) return;
  if (!entry.events?.length) return entry;
  const validating = (lookup.validating ??= new Set());
  if (validating.has(entry)) return;
  validating.add(entry);
  try {
    return reproveLayoutEvents(entry, evidence, lookup);
  } finally {
    validating.delete(entry);
  }
};

/** 依次在本轮缓存与上轮历史中查找并重证可复用的领域事实 */
export const findMatchingFact = (
  query: LayoutFactQuery,
  evidence: LayoutEvidence,
  lookup: LayoutFactLookup,
): LayoutFact | undefined => {
  const match = (entries: ReadonlyArray<LayoutFact> | undefined, allowTransient: boolean) => {
    if (!entries) return;
    for (const entry of entries) {
      if (!allowTransient && entry.transient) continue;
      const current = reproveFactEntry(entry, query, evidence, lookup);
      if (current) return current;
    }
  };
  return match(lookup.facts?.get(query.key), true) ?? match(lookup.previousFacts?.get(query.key), false);
};

/** 仅在本轮命中不同来源时复制观察记录，不改写已提交历史 */
export const reproveLayoutEvents = (
  entry: LayoutFact,
  evidence: LayoutEvidence,
  lookup: LayoutFactLookup,
  select?: (read: SelectionRead) => boolean,
): LayoutFact | undefined => {
  const events = entry.events;
  if (!events) return entry;
  let rebound: Array<LayoutEvent> | undefined;
  for (let i = 0; i < events.length; i++) {
    const read = events[i];
    if (read.kind === 'fact') {
      const current = findMatchingFact(
        { key: read.key, inputs: read.inputs, inheritance: read.inheritance, strict: false },
        evidence,
        lookup,
      );
      if (!current) return;
      if (current !== read.entry) {
        if (
          !Object.is(current.value, read.entry.value) ||
          current.warnings !== read.entry.warnings ||
          (current.transient && !read.entry.transient)
        )
          return;
        (rebound ??= events.slice())[i] = { ...read, entry: current };
      }
    } else if (read.kind === 'selection') {
      if (!select?.(read)) return;
    } else if (!matchesLayoutEvent(read, evidence, lookup.slotsByKey, select !== undefined)) return;
  }
  return rebound ? { ...entry, events: rebound } : entry;
};
