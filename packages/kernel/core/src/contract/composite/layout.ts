import type {
  DeepReadonly,
  JsonObject,
  JsonValue,
  OpenString,
  PropertyPath,
  RequireExactlyOne,
  ValueOf,
} from '@retikz/foundation';
import type { BoundsRect } from '@retikz/math';

import type {
  IRElementAnimationTrack,
  IRChild,
  IRClip,
  IRComposite,
  IRPosition,
  IRScopeProperties,
  IRTarget,
  IRTransform,
} from '../../schemas';
import type { Transform } from '../scene';
import type { MergedStyleDefaults } from '../scope';
import type { TextBlockMeasurer } from '../text';
import type { CanonicalTheme } from '../theme';
import type { CompositeContextKey } from './context-key';
import type { CompositeBoundChild, CompositeRuntimeInputContext } from './input';

/** 单轴布局提案的判别值 */
export const LayoutAxisProposalKind = {
  /** 请求子节点的内在尺寸贡献 */
  Intrinsic: 'intrinsic',
  /** 请求子节点在指定尺寸范围内布局 */
  Range: 'range',
  /** 要求子节点使用固定尺寸 */
  Exact: 'exact',
} as const;

/** 单轴 layout proposal 的判别值 */
export type LayoutAxisProposalKind = ValueOf<typeof LayoutAxisProposalKind>;

/** 内在尺寸提案的查询模式 */
export const LayoutIntrinsicMode = {
  /** 最小合法尺寸贡献 */
  Minimum: 'minimum',
  /** 自然尺寸贡献 */
  Natural: 'natural',
} as const;

/** intrinsic contribution 查询模式 */
export type LayoutIntrinsicMode = ValueOf<typeof LayoutIntrinsicMode>;

/** 对齐参考线所属的一维坐标轴 */
export const LayoutAlignmentGuideDimension = {
  /** 水平轴 */
  X: 'x',
  /** 垂直轴 */
  Y: 'y',
} as const;

/** alignment guide 所属维度的判别值 */
export type LayoutAlignmentGuideDimension = ValueOf<typeof LayoutAlignmentGuideDimension>;

/** Core 提供的稳定对齐参考线名称 */
export const BuiltinLayoutAlignmentGuideName = {
  /** 首行基线 */
  FirstBaseline: 'first-baseline',
  /** 末行基线 */
  LastBaseline: 'last-baseline',
} as const;

/** Core 内置 alignment guide 的稳定名称 */
export type BuiltinLayoutAlignmentGuideName = ValueOf<typeof BuiltinLayoutAlignmentGuideName>;

/** 子节点探测结果的判别值 */
export const LayoutChildProbeKind = {
  /** 探测成功 */
  Resolved: 'resolved',
  /** 探测失败 */
  Failed: 'failed',
} as const;

/** child probe 的结果判别值 */
export type LayoutChildProbeKind = ValueOf<typeof LayoutChildProbeKind>;

/** 父布局传给子项的单轴尺寸提案 */
export type LayoutAxisProposal =
  | Readonly<{
      /** 查询子项的内在尺寸贡献 */
      kind: typeof LayoutAxisProposalKind.Intrinsic;
      /** 查询最小或自然尺寸贡献 */
      mode: LayoutIntrinsicMode;
    }>
  | Readonly<{
      /** 在可用区间内确定布局槽位 */
      kind: typeof LayoutAxisProposalKind.Range;
      /** 布局槽位的有限非负最小尺寸 */
      min: number;
      /** 布局槽位的有限非负最大尺寸；省略表示无上限 */
      max?: number;
    }>
  | Readonly<{
      /** 父布局要求固定大小的布局槽位 */
      kind: typeof LayoutAxisProposalKind.Exact;
      /** 布局槽位的有限非负固定尺寸 */
      value: number;
    }>;

/** 父布局传给任意子项的双轴尺寸提案 */
export type LayoutProposal = Readonly<{
  /** 水平轴尺寸提案 */
  x: LayoutAxisProposal;
  /** 垂直轴尺寸提案 */
  y: LayoutAxisProposal;
}>;

/** 子项局部布局坐标中的一维对齐参考线 */
export type LayoutAlignmentGuide = Readonly<{
  /** 内置或自定义的对齐参考线名称 */
  name: OpenString<BuiltinLayoutAlignmentGuideName>;
  /** 对齐线所属的一维坐标轴 */
  dimension: LayoutAlignmentGuideDimension;
  /** 子项局部布局坐标中的有限位置 */
  position: number;
}>;

declare const layoutChildFailureBrand: unique symbol;

/** 仅限当前编译回调使用的不透明子项试算失败句柄 */
export type LayoutChildFailure = Readonly<{
  [layoutChildFailureBrand]: never;
}>;

declare const compositeCompileChildBrand: unique symbol;

/**
 * 仅限当前编译回调使用的复合组件输出子项
 * @description 只能由当前 compose 的 `placeChild()`、`keyed()` 或 `createScope()` 创建，不能读取、伪造、序列化、跨 callback 或跨 compile 使用
 */
export interface CompositeCompileChild {
  readonly [compositeCompileChildBrand]: never;
}

/** 复合组件创建作用域子项时传入的完整作用域属性 */
export type CompositeCompileScopeProperties = Readonly<
  Omit<IRScopeProperties, 'transforms' | 'animations'> & {
    /** 作用域变换列表，按普通作用域流水线在编译阶段展开 */
    transforms?: ReadonlyArray<IRTransform>;
    /** 作用域分组的声明式动画轨道 */
    animations?: ReadonlyArray<IRElementAnimationTrack>;
  }
>;

/** 在已布局结果的根局部空间中查询有序路径目标 */
export type PathTargetQuery = Readonly<{
  /** 初始参考点；相对形式以局部原点为基准 */
  source: IRTarget;
  /** 按 smooth cursor 规则消费的目标序列 */
  points: ReadonlyArray<IRTarget>;
}>;

/** 与输入点列一一对应的有限局部坐标，不包含路径裁剪或插值 */
export type PathTargetQueryResult = Readonly<{
  /** 起始参考点 */
  source: Readonly<IRPosition>;
  /** 有序目标参考点 */
  points: ReadonlyArray<Readonly<IRPosition>>;
}>;

/** 当前查询需要的尺寸轴 */
export type LayoutMeasurementAxis = 'x' | 'y' | 'both';

/** 仅包含已请求轴的尺寸贡献，不携带几何或提交状态 */
export type LayoutContribution =
  | Readonly<{ axis: 'x'; width: number }>
  | Readonly<{ axis: 'y'; height: number }>
  | Readonly<{ axis: 'both'; width: number; height: number }>;

/** 作者可返回普通图元、嵌套组件或本次回调创建的句柄 */
export type CompositeOutputChild = IRChild | CompositeBoundChild | CompositeCompileChild;

/** id 在场景中取最后一个同名声明；否则 parent 为当前作者输出树中唯一的显式 Scope key，target 为同父 key，两种寻址不能混用 */
type OutputSelection = Readonly<
  | { id: string | ReadonlyArray<string>; parent?: never; target?: never }
  | { id?: never; parent: string; target?: string | ReadonlyArray<string> }
  | { id?: never; parent?: string; target: string | ReadonlyArray<string> }
>;

/** 插入或移动的落点：id 或同父 target 指定锚点，position 指定前后；无锚点时追加到 parent 指定的 Scope 或输出根 */
type OutputPlacement = Readonly<
  | { id: string; parent?: never; target?: never; position: 'before' | 'after' }
  | ({ id?: never; parent?: string } & (
      | { target?: never; position?: never }
      | { target: string; position: 'before' | 'after' }
    ))
>;

/** 在同一组件的候选输出上按顺序应用，全部成功才提交；replace 保留目标槽位的 key */
export type CompositeOutputPatch =
  | (Readonly<{ kind: 'insert'; content: ReadonlyArray<CompositeOutputChild> }> & OutputPlacement)
  | (Readonly<{ kind: 'remove' }> & OutputSelection)
  | (Readonly<{ kind: 'replace'; id?: string; target?: string; content: CompositeOutputChild }> & OutputSelection)
  | Readonly<{
      kind: 'move';
      from: OutputSelection & Readonly<{ id?: string; target?: string }>;
      to: OutputPlacement;
    }>;

declare const compositeChildBrand: unique symbol;

/** 当前实例的直接子位置句柄，不包含提案与放置权 */
export interface CompositeChildHandle {
  readonly [compositeChildBrand]: never;
}

/** 复合组件通过 `CompositeContext.warn` 报告诊断时的可选发布钩子配置 */
export type CompositeWarnOptions = Readonly<{
  /** 仅当该条诊断所属布局被最终采纳并正式发布时触发一次的回调；试算丢弃时不触发 */
  onPublish?: () => void;
}>;

/**
 * 结构、布局与输出三个阶段共享的只读环境
 * @template TDefaults 当前组件声明的视觉默认层类型，默认 JsonObject 以兼容无参共享 helper
 */
export type CompositeContext<TDefaults extends JsonObject = JsonObject> = Readonly<{
  /** 当前作用域生效的规范化主题 */
  theme: CanonicalTheme;
  /** 当前作用域合并后的只读默认配置快照（含全局 `theme.defaults`、`Scope.class`、`Scope.defaults` 与 `withScope` 叠加后的 `position` / `node` / `path` / `composites` 默认值） */
  defaults: Readonly<MergedStyleDefaults>;
  /** 当前实例自身的去重类名。布局事实读取此字段时须显式列为 inputs */
  classes: ReadonlyArray<string>;
  /** 当前组件按优先级递增的已校验覆写层，未声明 defaultsSchema 时为空 */
  compositeDefaults: ReadonlyArray<DeepReadonly<TDefaults>>;
  /** 读取最近祖先提供的子树上下文值，未提供时返回 `undefined` */
  readContext: <TValue>(key: CompositeContextKey<TValue>) => TValue | undefined;
  /** 发出组件诊断告警，`subPath` 省略时定位到当前组件来源路径 */
  warn: (code: string, message: string, subPath?: PropertyPath, options?: CompositeWarnOptions) => void;
}>;

/**
 * 结构声明阶段上下文，用于按稳定局部键声明直接子项并捕获入口环境
 * @template TDefaults 当前组件声明的视觉默认层类型，默认 JsonObject 以兼容无参共享 helper
 */
export type CompositeStructureContext<TDefaults extends JsonObject = JsonObject> = CompositeContext<TDefaults> &
  CompositeRuntimeInputContext &
  Readonly<{
    /** 为指定子项绑定子树上下文键值，供其后代经 `readContext` 读取 */
    provideContext: <TValue>(
      child: IRChild | CompositeBoundChild,
      key: CompositeContextKey<TValue>,
      value: NoInfer<TValue>,
    ) => CompositeBoundChild;
    /** 派生应用作用域默认值后的子上下文，不修改当前上下文 */
    withScope: (scope: Pick<IRScopeProperties, 'defaults' | 'class'>) => CompositeStructureContext<TDefaults>;
    /** 按本实例内唯一非空 `childKey` 获取或声明直接子位置句柄，工厂仅在首次声明时同步执行 */
    getOrCreateChild: (childKey: string, createChild: () => IRChild | CompositeBoundChild) => CompositeChildHandle;
  }>;

/** 父级发起的单次尺寸贡献查询或完整局部布局请求 */
export type CompositeLayoutRequest =
  | Readonly<{ kind: 'contribution'; proposal: LayoutProposal; axis: LayoutMeasurementAxis }>
  | Readonly<{ kind: 'layout'; proposal: LayoutProposal }>;

/**
 * 局部布局结果，包含占位边界、直接子项选择与传给输出阶段的私有载荷
 * @template TOutputInput 供 `compose` 消费的私有不可变载荷类型
 */
export type CompositeLayout<TOutputInput> = Readonly<{
  /** 本实例在局部坐标系中的分配占位边界 */
  allocationBounds: Readonly<BoundsRect>;
  /** 对外暴露的一维对齐参考线，省略表示无对齐线 */
  alignmentGuides?: ReadonlyArray<LayoutAlignmentGuide>;
  /** 本次布局选中的直接子项与正式放置环境，省略表示无选中子项 */
  placements?: ReadonlyArray<LayoutChildPlacement>;
  /** 可供父级经 `getChildProjection` 读取的类型化领域投影 */
  projection?: CompositeLayoutProjection;
  /** 传给 `compose` 的私有不可变数据 */
  outputInput: TOutputInput;
}>;

/**
 * 与请求种类、贡献轴相符的局部答案
 * @template TOutputInput 供 `compose` 消费的私有不可变载荷类型
 */
export type CompositeLayoutResult<TOutputInput> =
  | Readonly<{ kind: 'contribution'; contribution: LayoutContribution }>
  | Readonly<{ kind: 'layout'; layout: CompositeLayout<TOutputInput> }>;

declare const layoutProjectionBrand: unique symbol;

/** 布局阶段提供的类型化领域投影句柄，不依赖产物捕获 */
export interface CompositeLayoutProjection {
  readonly [layoutProjectionBrand]: never;
}

/** 子项求值或放置时生效的外层作用域与最内层数值变换 */
export type InputLayoutChildEnvironment = Readonly<{
  /** 按外到内包围该子项的坐标、变换与局部名称环境 */
  scopes?: ReadonlyArray<Pick<CompositeCompileScopeProperties, 'transforms' | 'position' | 'localNamespace'>>;
  /** 最内层放置变换，省略表示恒等变换 */
  transforms?: ReadonlyArray<Transform>;
}>;

declare const layoutChildBrand: unique symbol;

/** 某个直接子位置在指定环境与提案下的只读局部布局句柄 */
export interface LayoutChildHandle {
  readonly [layoutChildBrand]: never;
}

/**
 * 布局查询的成功答案或当前回调可提升的失败凭据
 * @template TResult 探测成功时的返回值类型
 */
export type LayoutChildProbe<TResult> =
  | Readonly<{ kind: 'resolved'; result: TResult }>
  | Readonly<{ kind: 'failed'; failure: LayoutChildFailure }>;

/**
 * 按需测量直接子项，读取投影，复用领域事实
 * @template TDefaults 当前组件声明的视觉默认层类型，默认 JsonObject 以兼容无参共享 helper
 */
export type CompositeLayoutContext<TDefaults extends JsonObject = JsonObject> = Omit<
  CompositeStructureContext<TDefaults>,
  'withScope'
> &
  Readonly<{
    /** 派生应用作用域默认值后的布局上下文，不修改当前上下文 */
    withScope: (scope: Pick<IRScopeProperties, 'defaults' | 'class'>) => CompositeLayoutContext<TDefaults>;
    /** 按稳定键与显式参数获取或计算可跨请求复用的领域事实 */
    getOrCreateLayoutFact: <TValue>(
      key: CompositeContextKey<TValue>,
      inputs: ReadonlyArray<unknown>,
      createFact: () => NoInfer<TValue>,
    ) => TValue;
    /** 将类型化键与只读领域事实配对为布局投影句柄 */
    createLayoutProjection: <TValue>(
      key: CompositeContextKey<TValue>,
      value: NoInfer<TValue>,
    ) => CompositeLayoutProjection;
    /** 从已求解的直接子布局读取对应键的领域投影，不匹配或缺失时返回 `undefined` */
    getChildProjection: <TValue>(layout: LayoutChildHandle, key: CompositeContextKey<TValue>) => TValue | undefined;
    /** 按轴独立测量直接子项，单轴、双轴与完整布局不能相互代答 */
    tryMeasureChild: <TAxis extends LayoutMeasurementAxis>(
      child: CompositeChildHandle,
      proposal: LayoutProposal,
      axis: TAxis,
      environment?: InputLayoutChildEnvironment,
    ) => LayoutChildProbe<Extract<LayoutContribution, { axis: TAxis }>>;
    /** 在指定提案与环境下对直接子项执行局部布局，不消费正式放置权 */
    tryLayoutChild: (
      child: CompositeChildHandle,
      proposal: LayoutProposal,
      environment?: InputLayoutChildEnvironment,
    ) => LayoutChildProbe<LayoutChildHandle>;
    /** 读取已布局子项按其提案投影后的槽尺寸 */
    getSlotSize: (layout: LayoutChildHandle) => Readonly<{ width: number; height: number }>;
    /** 读取已布局子项的局部实际占位边界 */
    getAllocationBounds: (layout: LayoutChildHandle) => Readonly<BoundsRect>;
    /** 读取已布局子项对外发布的对齐参考线，无对齐线时返回空数组 */
    getAlignmentGuides: (layout: LayoutChildHandle) => ReadonlyArray<LayoutAlignmentGuide>;
    /** 按需计算已布局子项的视觉包络，无可见内容时成功返回 `undefined` */
    tryMeasureVisualBounds: (layout: LayoutChildHandle) => LayoutChildProbe<Readonly<BoundsRect> | undefined>;
    /** 在当前编译环境与作用域继承下无副作用测量文本块逻辑尺寸，不注册子项槽位 */
    measureTextBlock: TextBlockMeasurer;
    /** 在已布局子项的根局部坐标系中解析有序路径目标 */
    resolvePathTargets: (layout: LayoutChildHandle, query: PathTargetQuery) => PathTargetQueryResult;
    /** 立即重新抛出本次回调收到的子项试算失败凭据，保留原原因与来源路径 */
    raise: (failure: LayoutChildFailure) => never;
  }>;

/** 选中的直接子项及其正式放置环境与可选裁剪 */
export type LayoutChildPlacement = Readonly<{
  /** 本次选中的直接子项局部布局句柄 */
  layout: LayoutChildHandle;
  /** 正式放置环境，省略时沿用求解该局部布局时的环境 */
  environment?: InputLayoutChildEnvironment;
  /** 应用于放置后父坐标系的可选裁剪区域 */
  clip?: IRClip;
}>;

/**
 * 正式输出阶段上下文，只允许读取已选子布局并声明最终输出
 * @template TDefaults 当前组件声明的视觉默认层类型，默认 JsonObject 以兼容无参共享 helper
 */
export type CompositeOutputContext<TDefaults extends JsonObject = JsonObject> = CompositeContext<TDefaults> &
  CompositeRuntimeInputContext &
  Pick<CompositeStructureContext<TDefaults>, 'provideContext'> &
  Pick<
    CompositeLayoutContext<TDefaults>,
    'getAllocationBounds' | 'getAlignmentGuides' | 'getSlotSize' | 'getChildProjection' | 'resolvePathTargets'
  > &
  Readonly<{
    /** 当前调用是否具备已提交的增量输出基线以允许返回 `patches` */
    canPatch: boolean;
    /** 当前正式输出是否开启领域产物捕获（纯绘制或隔离查询下始终为 `false`） */
    shouldCaptureArtifacts: boolean;
    /** 派生应用作用域默认值后的输出上下文，不修改当前上下文 */
    withScope: (scope: Pick<IRScopeProperties, 'defaults' | 'class'>) => CompositeOutputContext<TDefaults>;
    /** 按需计算已选子布局的视觉包络，无可见内容时返回 `undefined`，失败时直接抛出 */
    measureVisualBounds: (layout: LayoutChildHandle) => Readonly<BoundsRect> | undefined;
    /** 将本次 `placements` 选中的直接子布局放入输出树，每个选中位置须且仅能放置一次 */
    placeChild: (layout: LayoutChildHandle) => CompositeCompileChild;
    /** 为输出子项绑定同父稳定键，供增量补丁寻址 */
    keyed: (key: string, child: IRComposite | CompositeBoundChild | CompositeCompileChild) => CompositeCompileChild;
    /** 创建包含完整作用域属性与输出子项的作用域节点 */
    createScope: (
      props: CompositeCompileScopeProperties,
      children: ReadonlyArray<CompositeOutputChild>,
    ) => CompositeCompileChild;
  }>;

/**
 * 正式输出声明，返回完整子项列表或相对上次成功提交基线的增量补丁
 * @template TArtifact 可选领域产物 JSON 类型，默认 `never`
 * @template TMemo 可选跨轮增量记忆对象类型，默认 `never`
 */
export type CompositeOutput<TArtifact extends JsonValue = never, TMemo extends object = never> = Readonly<
  RequireExactlyOne<{
    /** 本次完整输出子项列表 */
    children: ReadonlyArray<CompositeOutputChild>;
    /** 相对上次成功提交输出基线的有序补丁列表 */
    patches: ReadonlyArray<CompositeOutputPatch>;
  }> & {
    /** 开启捕获时附带的领域产物快照 */
    artifact?: TArtifact;
    /** 留给下轮编译读取的不可变私有记忆 */
    memo?: TMemo;
  }
>;

/** 根布局感知复合节点使用的深冻结自然尺寸提案 */
export const naturalLayoutProposal = Object.freeze({
  x: Object.freeze({
    kind: LayoutAxisProposalKind.Intrinsic,
    mode: LayoutIntrinsicMode.Natural,
  }),
  y: Object.freeze({
    kind: LayoutAxisProposalKind.Intrinsic,
    mode: LayoutIntrinsicMode.Natural,
  }),
}) satisfies LayoutProposal;
