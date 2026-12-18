---
description: Composite 以稳定子项共享可续算的局部布局。父项只依赖读过的投影，放置不重跑子树，Node、Path 分离占位和发射，选中输出才可提交。
keywords: 父子布局复用、CompositeDefinition、prepare、layout、compose、LayoutChildHandle、PreparedNodeLayout、PathDefinition、calculateFlexLayout、calculateGridLayout、layoutSurfaceFrame、Weave
---

# ADR-103：父子共享局部布局，放置不再执行子树

- 状态：Accepted（2026-12-17，设计获批）
- 提案日期：2026-12-17
- 关联：[Kernel v0.5](../../roadmaps/v0.5.md) · [绘图完备性](../../architecture/core-drawing-complete.md) · [编译职责](./080-unified-reconciler-compilation.md) · [Layout ADR-007](../../../../library/_notes/decisions/layout/v0.1/007-nested-measurement.md)

## 背景与目标

一个包了内边距的文本已经按给定宽度排过版。父容器求高时只需加上下内边距，居中时只需决定平移。但一次贡献查询只交回数字，下一次布局又要找到同一段文本、恢复列宽、分配行高。即便叶子测量全部命中，祖先也可能反复求解同一段子树。反过来，子项换了等宽的字，父项可以保留分配，却不能保留旧字。

目标是让每层既能使用子项已完成的工作，也能把自己的结果交给上一层。**同一逻辑位置、同一有效约束与依赖下，每份被需要的布局事实只生产一次。** 新需求只补差额；未消费的轴、视觉包络和绘制不因预热而计算。改变断行、轨道分配或形状反馈属于新问题，不承诺每个节点总共只量一次。

## 决策：子项拥有局部结果，父项拥有放置，执行器拥有提交

1. **先确定结构，不预量整树。** 同一实例的来源子项和生成子项都有稳定位置。声明与当前试算序号、绘图 id、对象地址分离。仅在约束确定后才能选择的分支，按需声明，不能因查询阶段不同换一个身份。
2. **约束向下，结果向上。** 尺寸贡献、局部布局和视觉查询的成本不同。父项只索取需要的事实，子项保留产生这些事实的工作。已知槽宽时可直接布局；固定尺寸可直接作答；只需高度时不为填满结果计算另一个轴。布局可以继续使用求宽时的列轮廓和正文，不是从宽高两个数字重建。
3. **放置引用结果，不重放计算。** 父项选择直接子项的一份局部结果，加上自己的变换、裁剪、顺序，再向祖先提供自己的结果。引用不递归复制后代。单纯平移且没有世界空间依赖时，更新放置及受影响的对外几何，不重新排版。
4. **沿实际读取传播，沿选中关系交付。** 只读了高度的父项，不因子项换字但高度相同而重新分配。父项复用的是分配和对子位置的选择，不是旧子图。子项绘制、对外引用及资源仍按本轮更新。冷编译与增量编译共用这一语义；不增加另一棵可独立提交的树。

## 基础数据结构与公开契约

以下 TypeScript 契约除明确归 Layout 与 Standard 的组合能力外均由 `@retikz/core` 导出。`SceneReconciler` 实现上下文并驱动各阶段；内置与第三方使用同一个 `defineComposite`。三个函数是能力边界，不是三次全树遍历。

### 一份定义，三项职责

```ts
type CompositeDefinition<
  TComposite,
  TStructure,
  TOutputInput,
  TNamespace extends string = string,
  TType extends string = string,
  TArtifact extends JsonValue = never,
  TMemo extends object = never,
> = {
  namespace: TNamespace;
  type: TType;
  schema: ZodType<TComposite> & ZodType<{ namespace: NoInfer<TNamespace>; type: NoInfer<TType> }>;
  prepare: (composite: TComposite, context: CompositeStructureContext, memo?: TMemo) => TStructure;
  layout: (
    structure: TStructure,
    request: CompositeLayoutRequest,
    context: CompositeLayoutContext,
  ) => CompositeLayoutResult<TOutputInput>;
  compose: (
    structure: TStructure,
    selected: CompositeLayout<TOutputInput>,
    context: CompositeOutputContext,
    memo?: TMemo,
  ) => CompositeOutput<TArtifact, TMemo>;
} & ([TArtifact] extends [never] ? { artifactSchema?: never } : { artifactSchema: ZodType<TArtifact> });

declare function defineComposite<
  const TNamespace extends string,
  const TType extends string,
  TComposite,
  TStructure,
  TOutputInput,
  TArtifact extends JsonValue = never,
  TMemo extends object = never,
  const TDefinition extends object = object,
>(
  definition: CompositeDefinition<TComposite, TStructure, TOutputInput, TNamespace, TType, TArtifact, TMemo> &
    TDefinition,
): CompositeDefinition<TComposite, TStructure, TOutputInput, TNamespace, TType, TArtifact, TMemo> & TDefinition;
```

注册键、完整 schema、产物约束和原样返回不变。三个回调均必填、同步、确定性，不得依赖调用次数。`TStructure` 关联结构的生产与消费，`TOutputInput` 关联布局与输出，均由定义自行选择；不需要私有输出输入时用 `undefined`。扩展字段不参与阶段参数的上下文推断。`CompositeArtifactOf<TDefinition>` 仍由注册键与 `artifactSchema` 推导，不从布局投影推导。`prepare` 只组装本实例的稳定声明和领域输入，不接收父提案；`layout` 补齐本次请求；`compose` 只组装选定布局的子声明及产物，不返回 Scene，不再改布局。透传组件可以直接用一个子项句柄作为结构，用该子项的局部结果作为选择。

`AnyCompositeDefinition` 保持有 / 无 artifact 两个注册分支，保留上述三个同名回调；擦除时私有参数类型取 `never`，结构及布局载荷返回 `unknown`，memo 返回 `object`，schema 仍为 `ZodType`。`CompositeRegistry`、`bindComposite`、`resolveComposite` 的调用签名、未注册分支和注册分支 `kind: 'compile'` 不变。已注册绑定及 `CompositeResolution` 删除 `compile`，替换为以下三个必填成员（代码块只列成员，不另导出分组类型）；只允许同一绑定、同一实例的解析值和阶段结果相互配对，不允许混用不同定义的擦除值。

```ts
type RegisteredCompositeStages = {
  prepare: (composite: unknown, context: CompositeStructureContext, memo?: object) => unknown;
  layout: (
    structure: unknown,
    request: CompositeLayoutRequest,
    context: CompositeLayoutContext,
  ) => CompositeLayoutResult<unknown>;
  compose: (
    structure: unknown,
    selected: CompositeLayout<unknown>,
    context: CompositeOutputContext,
    memo?: object,
  ) => CompositeOutput<JsonValue, object>;
};
```

### 声明与来源

```ts
declare const compositeChildBrand: unique symbol;
type CompositeChildHandle = Readonly<{ [compositeChildBrand]: never }>;

type CompositeContext = Readonly<{
  theme: CanonicalTheme;
  readContext: <TValue>(key: CompositeContextKey<TValue>) => TValue | undefined;
  warn: (code: string, message: string, subPath?: PropertyPath) => void;
}>;

type CompositeStructureContext = CompositeContext &
  CompositeRuntimeInputContext &
  Readonly<{
    provideContext: <TValue>(
      child: IRChild | CompositeBoundChild,
      key: CompositeContextKey<TValue>,
      value: NoInfer<TValue>,
    ) => CompositeBoundChild;
    withTheme: (theme: IRTheme) => CompositeStructureContext;
    withScope: (scope: Pick<IRScopeProperties, 'defaults' | 'theme'>) => CompositeStructureContext;
    getOrCreateChild: (childKey: string, createChild: () => IRChild | CompositeBoundChild) => CompositeChildHandle;
  }>;
```

沿用 [来源绑定](./048-composite-runtime-input.md) 的 `runtimeInput`、`selectSourceChild`、`bindChild`、`transferChild` 和 [上下文](./097-composite-subtree-context.md) 的最近提供者、缺失与遮蔽语义。`withTheme`、`withScope` 派生环境，不修改原环境。`subPath` 缺省为当前来源。工厂同步、只在本轮首次声明该位置时执行，其依赖归入声明，命中也要转传。不能把创建时的上下文保存到下次调用。

`childKey` 是本实例内直接子位置的必填局部键。来源项沿用稳定兄弟 key，缺省按位置；嵌套来源须区分完整所属槽，冲突的作者 key 仍按 [091](./091-composite-keyed-output-changes.md) 诊断并按位置隔离。生成项按稳定角色区分。条件分支产生不同声明时必须区分分支键；相同声明下的不同提案**不**换键。容器定义负责在声明前按兄弟组识别重复作者键，保留既有告警和最后项寻址，给冲突项分配互不相撞的位置键；不能将重复作者键直接当作同一位置。相同局部键只定义一个输入及入口环境；同环境重复获取返回同一声明，不调用新工厂覆盖旧值。同轮经不同派生上下文以同键声明而有效入口环境不同，按 `CORE_CONTRACT_VIOLATION` 拒绝。派生上下文不改变句柄所有者；求值使用声明捕获的入口环境，而非查询方后加的覆盖。跨轮匹配键只定位，仍须核实定义、输入、绑定和环境。独立声明同一裸 IR 是两个位置；从同一绑定派生的不同候选仍共享一次放置权。

### 逐项求解与续算

```ts
type CompositeLayoutRequest =
  | Readonly<{ kind: 'contribution'; proposal: LayoutProposal; axis: LayoutMeasurementAxis }>
  | Readonly<{ kind: 'layout'; proposal: LayoutProposal }>;

type CompositeLayout<TOutputInput> = Readonly<{
  allocationBounds: Readonly<BoundsRect>;
  alignmentGuides?: ReadonlyArray<LayoutAlignmentGuide>;
  placements?: ReadonlyArray<LayoutChildPlacement>;
  projection?: CompositeLayoutProjection;
  outputInput: TOutputInput;
}>;

type CompositeLayoutResult<TOutputInput> =
  | Readonly<{ kind: 'contribution'; contribution: LayoutContribution }>
  | Readonly<{ kind: 'layout'; layout: CompositeLayout<TOutputInput> }>;

declare const layoutProjectionBrand: unique symbol;
type CompositeLayoutProjection = Readonly<{ [layoutProjectionBrand]: never }>;
type InputLayoutChildEnvironment = Readonly<{
  scopes?: ReadonlyArray<Pick<CompositeCompileScopeProperties, 'transforms' | 'position' | 'localNamespace'>>;
  transforms?: ReadonlyArray<Transform>;
}>;

declare const layoutChildBrand: unique symbol;
type LayoutChildHandle = Readonly<{ [layoutChildBrand]: never }>;
type LayoutChildProbe<TResult> =
  Readonly<{ kind: 'resolved'; result: TResult }> | Readonly<{ kind: 'failed'; failure: LayoutChildFailure }>;

type CompositeLayoutContext = Omit<CompositeStructureContext, 'withScope' | 'withTheme'> &
  Readonly<{
    withTheme: (theme: IRTheme) => CompositeLayoutContext;
    withScope: (scope: Pick<IRScopeProperties, 'defaults' | 'theme'>) => CompositeLayoutContext;
    getOrCreateLayoutFact: <TValue>(
      key: CompositeContextKey<TValue>,
      inputs: readonly unknown[],
      createFact: () => NoInfer<TValue>,
    ) => TValue;
    createLayoutProjection: <TValue>(
      key: CompositeContextKey<TValue>,
      value: NoInfer<TValue>,
    ) => CompositeLayoutProjection;
    getChildProjection: <TValue>(layout: LayoutChildHandle, key: CompositeContextKey<TValue>) => TValue | undefined;
    tryMeasureChild: <TAxis extends LayoutMeasurementAxis>(
      child: CompositeChildHandle,
      proposal: LayoutProposal,
      axis: TAxis,
      environment?: InputLayoutChildEnvironment,
    ) => LayoutChildProbe<Extract<LayoutContribution, { axis: TAxis }>>;
    tryLayoutChild: (
      child: CompositeChildHandle,
      proposal: LayoutProposal,
      environment?: InputLayoutChildEnvironment,
    ) => LayoutChildProbe<LayoutChildHandle>;
    getSlotSize: (layout: LayoutChildHandle) => Readonly<{ width: number; height: number }>;
    getAllocationBounds: (layout: LayoutChildHandle) => Readonly<BoundsRect>;
    getAlignmentGuides: (layout: LayoutChildHandle) => ReadonlyArray<LayoutAlignmentGuide>;
    tryMeasureVisualBounds: (layout: LayoutChildHandle) => LayoutChildProbe<Readonly<BoundsRect> | undefined>;
    resolvePathTargets: (layout: LayoutChildHandle, query: PathTargetQuery) => PathTargetQueryResult;
    raise: (failure: LayoutChildFailure) => never;
  }>;
```

- 提案仍为 [017](./017-layout-proposal-probe-contract.md) 的双轴 intrinsic / range / exact。根无外部约束时用 `naturalLayoutProposal`。请求和回答的 kind、贡献轴必须相符；单轴只交该轴。定义返回所求轴的实际占位尺寸，执行器按提案投影一次，`tryMeasureChild` 的消费者拿到槽尺寸，不是视觉尺寸。实际占位含局部原点和溢出，不能为空缺；无占位用零矩形。槽按轴从占位推导：intrinsic 取实际大小，range 钳制到给定区间，exact 取指定值。未给对齐线即没有，查询返回空序列。
- `tryLayoutChild` 给出直接子项一份特定提案下的只读局部布局引用，不消费放置权。三个 `get` 只投影已存在的值，不触发求解。尺寸查询可以从相符的布局投影或已求出的贡献回答，不反推未知基线、视觉或其他提案。最低和自然分别成立；两者都需要时，可复用同一断词或轨道结果，不能从数值碰巧相同推断等价。
- `getOrCreateLayoutFact` 为本实例保留可单独核验的领域工作，代替整块求解状态。`key` 用现有 `createCompositeContextKey` 创建，每类事实持有一个稳定键，与子树提供值分开寻址。`inputs` 是该工作的全部显式参数，按长度和逐项 `Object.is` 区分变体。工厂同步且仅在缺失时执行，返回不可变值，不得捕获未列入参数的可变来源。读取子投影、引用、环境或其他事实形成该项自己的依赖，命中也转传；不保存工厂、回调上下文和失败凭据。无法追踪的输入必须显式列入；无法证明独立时包含完整提案和相关输入，不凭等值猜测。
- 同一实例内不同请求可取同一事实；跨轮只有成功提交所依赖的事实且参数、读取仍有效时可命中。命中外层前须核对内层依赖，投影相同即可截止。比如 Grid 占格依赖顺序和跨度，列轮廓依赖子宽与交叉约束，行高依赖最终列槽；只改行高仍可取原列分配。未选、失效或失败分支不能写回基线。`outputInput` 只存对应答案的私有不可变载荷，不是提交依据；不得指向后来可改写的选择。
- `environment` 缺省为当前入口、无额外作用域或变换。`scopes` 按外到内给出包围该项的坐标与名称环境，未填字段同普通 Scope；`transforms` 是最内层放置变换，缺省恒等。它们参与世界到局部引用求值，不将变换烘焙进局部结果。若最终位置要等分配后才知道，可以先在初始环境求解，再用最终环境请求同一位置；不读该环境的事实直接沿用。即使同一轮，含外部锚点的子项在真实平移下也要先核对世界到局部映射，再选择结果。跨轮祖先变换变化使相关读取失效，按新环境重新求解受影响部分，不视为提供者违约。影响尺寸的反馈必须由领域有界收敛；未决的自依赖、不可逆变换或不收敛须报错，不能提交猜测位置。
- 对一次求值，先使用已具备的事实，只有缺项才调用定义；命中也登记读取。相同状态的同一投影不可重进后代。变更时核对来源、作用域、真实消费的约束、主题、字体、单位、引用和上下文读取（含未命中）。子项局部结果的身份变化本身不使父布局失效，只传播已读取投影的值变化。数值按既有精度与零值规范比较，槽、矩形、指南线、路径点按所读投影的字段与顺序比较，不比较包装对象地址。私有事实与自定义投影按 `Object.is` 判断，提供者须保留可证明未变的结果引用；不能证明时重新求值。声明与布局句柄只在所属实例的有效结构和候选内可用。它们是无发布权的位置引用；当执行器跨轮保留完整结构或选择时，其中的引用随之有效，按当前候选解析到本轮结果，不需遍历或重写领域载荷。定义不得自行跨轮保存句柄；结构或选择失效后引用随之失效。无法核验的外部依赖不得跨轮命中。

### 选中、查询与提交

```ts
type LayoutChildPlacement = Readonly<{
  layout: LayoutChildHandle;
  environment?: InputLayoutChildEnvironment;
  clip?: IRClip;
}>;

type CompositeOutputContext = CompositeContext &
  CompositeRuntimeInputContext &
  Pick<CompositeStructureContext, 'provideContext'> &
  Pick<
    CompositeLayoutContext,
    'getAllocationBounds' | 'getAlignmentGuides' | 'getSlotSize' | 'getChildProjection' | 'resolvePathTargets'
  > &
  Readonly<{
    canPatch: boolean;
    shouldCaptureArtifacts: boolean;
    withTheme: (theme: IRTheme) => CompositeOutputContext;
    withScope: (scope: Pick<IRScopeProperties, 'defaults' | 'theme'>) => CompositeOutputContext;
    measureVisualBounds: (layout: LayoutChildHandle) => Readonly<BoundsRect> | undefined;
    placeChild: (layout: LayoutChildHandle) => CompositeCompileChild;
    keyed: (key: string, child: IRComposite | CompositeBoundChild | CompositeCompileChild) => CompositeCompileChild;
    createScope: (
      props: CompositeCompileScopeProperties,
      children: ReadonlyArray<CompositeOutputChild>,
    ) => CompositeCompileChild;
  }>;

type CompositeOutput<TArtifact extends JsonValue = never, TMemo extends object = never> = Readonly<
  RequireExactlyOne<{
    children: ReadonlyArray<CompositeOutputChild>;
    patches: ReadonlyArray<CompositeOutputPatch>;
  }> & { artifact?: TArtifact; memo?: TMemo }
>;
```

`placements` 是当前局部布局选定的直接子项关系，省略即空，不含只测不放的候选。每项以引用关联唯一的子位置及有效求解结果，不从私有 `outputInput` 猜测。`environment` 缺省沿用该次求解环境；变化时只能沿用经核验不受影响的事实，否则应先按新环境求解。`placeChild` 只能引用本次选择；它把最内层变换及可选的父坐标系裁剪装入输出，缺省不裁剪。外层 `scopes` 由输出的真实 Scope 提供，执行器核对语义一致，不重复套用。最终顺序以输出声明为准，沿用 zIndex 规则。同一子位置的多个提案或环境候选共享一次正式放置权。

**核验放置环境。** 选择时按本轮实际读取验证；输出时不再试算。

- `defaults` / `theme` 的布局有效值及继承屏障须与声明一致；自定义定义无法证明独立时按完整有效环境核对。子树自定义绑定保留声明来源，核对最近提供者及未命中读取，值按 `Object.is` 比较；同值换源重新登记依赖。不得在输出时改绑以冒用旧几何。
- `position` / `transforms` / `localNamespace` 按有效坐标映射、引用可见性和所读目标核验。无相关读取时可变换或改变外层名称环境，仍在实际环境检查名称冲突和发布。已被布局、路径或视觉决策读取的值改变而未先求解，即为环境不符，按 `CORE_CONTRACT_VIOLATION` 拒绝。
- `pointerEvents`、`zIndex` 与放置后的 `clip` 是输出外壳，不回写子局部占位；`paintOnly` 只抑制对外贡献，不得用它消去已被父布局依赖的发布。已证明只影响绘制的样式差异仅更新绘制；若改变已读视觉或几何，则不再是纯绘制差异。

正式输出应用补丁后，每个已选位置必须恰有一个落点。落点保存子位置、选中的提案、放置和声明地址；地址仍按 [091](./091-composite-keyed-output-changes.md) 解释，不能拿输出 key 冒充布局身份。`patches: []` 可保留同位置、同提案及同放置的声明并接入更新的子内容；提案从 100 改到 120、变换或裁剪改变都必须显式替换对应声明或返回完整 children。改序按移动操作处理，增删同步增删落点。保留项的子位置失效、当前提案无有效结果、实际落点缺少、多出或与选择不符均以 `CORE_CONTRACT_VIOLATION` 拒绝，输出阶段不得隐式补做布局；未消费的临时输出句柄、隔离查询和失败事务均不消耗正式放置权。

仅需输出的绑定子项可在 `compose` 内重新选择来源、转交、绑定或提供上下文，直接返回 `CompositeBoundChild`，不要求预布局。原始绑定句柄仍限产生它的回调，不能放入结构、续算事实或私有载荷；`getOrCreateChild` 在工厂返回时接管绑定声明而非保留旧凭据。隔离查询与正式输出各自创建本次回调的绑定；候选不能耗用正式权利。补丁重用声明也要核对当前来源与共享放置权。只在输出读取的 `runtimeInput` 或上下文只使对应输出失效。

`CompositeOutputChild` 的既有联合与 `CompositeOutputPatch` 的操作地址不变。参与本组件布局或已查询的子项必须用所选引用，不能再交一份同内容 IR。仅输出时才需要的装饰、路径、锚点可以直接声明；由执行器按正常语义处理，不能反向改变该组件的占位与对齐线。`compose` 没有发起子布局的权限，所有阶段上下文仅在各自调用内有效。

- **局部查询不等于提交。** [路径查询](./054-geometry-query-reuse.md) 读取所选子布局根局部坐标，不含未来放置。视觉查询沿用 measurement 的图元包络，无可见内容返回 `undefined`，不是失败、未求或零矩形。有贡献的点和线保留真实矩形，哪怕四字段全为零。成功的空结果可复用，比较投影先比较有无再比较数值，不能用占位猜测。组合只跳过空值；遵循真实分组逐层合并、裁剪再变换，不能把裁剪分发到各项。只有最终消费边界才按原语义把空值转换成数值，既有区域、文本度量和产物格式不变。若需要输出声明才能确定局部引用或视觉，允许只为被明确选作查询对象的布局，在隔离环境中构造所需的局部输出。此时 `canPatch`、`shouldCaptureArtifacts` 均为 false，不提交 memo；不可见的候选不发布任何结果。同一局部结果可查询多次，再放置一次。相同环境下复用已完成的局部工作；最终捕获额外产物时可以补建输出声明，不重新布局。`compose` 中的投影和路径操作仅限当前选定子项。捕获产物或可视辅助线若需补齐已选子项的视觉信息，`measureVisualBounds` 在同一局部结果上按需计算，失败直接提升，不允许改选或重新排版。纯尺寸请求本身不能触发绘制；若领域尺寸确实取决于视觉，须显式请求该子投影并承担其成本。
- **基线与私有状态。** 保留 [089](./089-incremental-composite-contract.md) 与 [091](./091-composite-keyed-output-changes.md) 的提交边界。`memo` 来自同实例上次成功提交，静态、首次、未匹配或强制全算均缺省，此时 `canPatch` 为 false。两个回调读取同一只读基线；只有正式输出产生下轮 memo，省略即不保留。不可把本轮句柄、上下文或续算状态写入 memo、IR、Scene 或 artifact。支持补丁时仍可返回完整 children；补丁仅修改声明，未触及的放置也要关联本轮子项并重新核验依赖，不能持久化旧放置权。
- **捕获与隔离。** `artifact` 缺省不产生。遵守 [100](./100-opt-in-compile-artifacts.md)、[101](./101-composite-capture-artifacts-context.md) 与 [096](./096-paint-only-composite-scope.md)：仅开启捕获且非纯绘制的正式输出启用，关闭时忽略返回值；开启时校验声明和 JSON 快照。捕获与否、完整或补丁不能改变几何、绘制和寻址。纯绘制内容可自行排版，但不向外贡献占位、名称或产物。只有执行器能按本轮放置、来源与命名空间发布。

### 领域布局投影不依赖产物捕获

`projection` 缺省表示没有额外领域结果。定义通过 `createLayoutProjection` 将一个类型化键和只读的局部结果配对，父项用 `getChildProjection` 从已解的直接子布局读取，键按身份比较，不匹配或缺失返回 `undefined`。键由 `createCompositeContextKey` 创建，沿用 `CompositeContextKey` 的类型与真实性校验，但不读写祖先提供值。读取纳入依赖；值必须是稳定事实，不能含后代句柄、上下文或发布权。它不是可枚举的子树、JSON 产物或查询时另跑的求解器。

`@retikz/layout` 提供以下公开投影，Flex 和 Grid 的完整局部结果均提供它：

```ts
type LayoutItemPlacement = Readonly<{
  key: string;
  sourceIndex: number;
  slotBounds: Readonly<BoundsRect>;
  allocationBounds: Readonly<BoundsRect>;
  translation: Readonly<{ x: number; y: number }>;
}>;
declare const layoutItemPlacementsKey: CompositeContextKey<ReadonlyArray<LayoutItemPlacement>>;
```

按来源序（索引从零开始）给出子项在容器局部空间的槽位、实际占位与从子项局部到容器的平移；key 沿用 Layout 子项规则，空容器返回空序列。容器占位直接读 `getAllocationBounds`。正式 artifact 由同一组放置事实补充视觉等字段，不反过来充当布局输入。Link 的 Flow 通过此投影取独立容器的逐项占位和槽宽。具名 Block 不走该投影，使用下节的 calculateGridLayout。只需数值放置的组合与 Definition 同源求解，不强开捕获，不制造虚假上下文。

### 数值组合不穿透子树

有时一组区域要分别交付视觉范围或锚点，却共同遵循一个分配规则。即使槽、平移和整个容器的视觉都相同，某个标题的描边仍可能变宽。此时不把区域藏在另一实例下再索取孙项：**实际子项由需要这些事实的定义直接声明，分配算法只传回调用者自己的选择。**

`@retikz/layout` 导出以下数值入口。函数与 Flex / Grid Definition 共用分配实现，不接受执行器、可提交声明、捕获开关或伪造的上下文。类型中的 `TSelection` 是调用者自己的局部结果，不是投影字段。

```ts
type LayoutItemInput<TItem extends IRFlexLayoutItem | IRGridLayoutItem, TSelection> = Omit<TItem, 'child'> &
  Readonly<{
    measure: <TAxis extends LayoutMeasurementAxis>(
      proposal: LayoutProposal,
      axis: TAxis,
    ) => Extract<LayoutContribution, { axis: TAxis }>;
    layout: (proposal: LayoutProposal) => Readonly<{
      allocationBounds: Readonly<BoundsRect>;
      alignmentGuides?: ReadonlyArray<LayoutAlignmentGuide>;
      selected: TSelection;
    }>;
  }>;
type LayoutGroupResult<TSelection> = Readonly<{
  allocationBounds: Readonly<BoundsRect>;
  contentBounds: Readonly<BoundsRect>;
  alignmentGuides?: ReadonlyArray<LayoutAlignmentGuide>;
  items: ReadonlyArray<LayoutItemPlacement & { readonly selected: TSelection }>;
}>;
type LayoutGroupContext = Pick<CompositeLayoutContext, 'getOrCreateLayoutFact'> &
  Readonly<{ groupKey: string; inputs: readonly unknown[] }>;
type LayoutGroupCalculator<TBox, TItem extends IRFlexLayoutItem | IRGridLayoutItem> = {
  <TSelection>(
    context: LayoutGroupContext,
    box: TBox,
    items: ReadonlyArray<LayoutItemInput<TItem, TSelection>>,
    request: Extract<CompositeLayoutRequest, { kind: 'contribution' }>,
  ): LayoutContribution;
  <TSelection>(
    context: LayoutGroupContext,
    box: TBox,
    items: ReadonlyArray<LayoutItemInput<TItem, TSelection>>,
    request: Extract<CompositeLayoutRequest, { kind: 'layout' }>,
  ): LayoutGroupResult<TSelection>;
};
declare const calculateFlexLayout: LayoutGroupCalculator<
  Pick<
    IRFlexLayout,
    'direction' | 'wrap' | 'gap' | 'alignItems' | 'alignContent' | 'justifyContent' | 'size' | 'padding'
  >,
  IRFlexLayoutItem
>;
declare const calculateGridLayout: LayoutGroupCalculator<
  Pick<
    IRGridLayout,
    | 'columns'
    | 'rows'
    | 'implicitColumn'
    | 'implicitRow'
    | 'autoFlow'
    | 'overlap'
    | 'gap'
    | 'alignItems'
    | 'justifyItems'
    | 'alignContent'
    | 'justifyContent'
    | 'size'
    | 'padding'
  >,
  IRGridLayoutItem
>;
```

- `context` 仅传当前 owner 的 getOrCreateLayoutFact、实例内稳定的非空 groupKey 和所有不能追踪的回调参数 inputs（无则空数组）。组键区分 heading、main 等逻辑分组，不随请求变化；同一组同轮不能混用不同的直接位置语义。inputs 必须覆盖所绑定位置、分支与闭包读取的非追踪数据，不得包含临时上下文或操作。算法按组键、显式输入及各段真实消费的箱/项目配置和提案分量分别登记占格、轮廓、列分配、行与分组事实，沿用 Object.is 和实际读边语义；不得用整份请求、回调身份或参数包装对象替代分段依赖。未变的列区间从求高延续到完整布局，不存活求值回调，不跨实例共享。
- 箱与项目参数同原 IR 的默认值、约束和来源序，省略对齐线表示没有。输入为已类型化的合法配置，沿用布局错误与有界反馈规则。按需同步调用 measure（返回已投影的子槽贡献）或 layout（返回未投影的子局部占位）；不得留存回调。无效答案按契约错误拒绝，回调抛错原样传播。贡献只返请求轴的实际占位，由其消费者投影一次；完整结果按来源序附最终选择，空组返回空数组。放置坐标与上述投影一致。调用者负责显式输入和依赖、真实环境校验、必要的有界反馈以及最终声明；数值函数不发起绘制或拥有放置权。
- 直接项可选中本实例的子布局句柄；纯分组可选中含本实例直接项的局部数值结果。不把带 selected 的对象用作公开子投影、memo 或 artifact。可复用事实不保存输入回调。Block 由同一次选定的 Grid 取格宽和平移，从直接单元取基线或旋转端点，首行校准由 Block 独立求值。Legend 直接持有标题和 Track，不改变注册依赖。Link / Lane 直接持有标题、说明、绘图和图例，在数值组间累加平移，捕获时才补各区视觉。
- 外框仍归 Standard。`@retikz/standard/presentation` 导出下列纯盒模型能力，Surface 和带框的直接组合共用，不再对外提供带回调的编译函数。

```ts
type SurfaceFrameInput = Pick<IRSurface, 'padding' | 'cornerRadius' | 'background' | 'border' | 'overflow'>;
declare function calculateSurfaceContentProposal(frame: SurfaceFrameInput, proposal: LayoutProposal): LayoutProposal;
declare function layoutSurfaceFrame(
  frame: SurfaceFrameInput,
  proposal: LayoutProposal,
  content: Readonly<{ allocationBounds: Readonly<BoundsRect>; slotSize: Readonly<{ width: number; height: number }> }>,
): Readonly<{
  allocationBounds: Readonly<BoundsRect>;
  translation: Readonly<{ x: number; y: number }>;
  background?: IRPath;
  border?: IRPath;
  clip?: IRClip;
}>;
```

沿用 Surface 默认值。两入口均以外部提案为准，内提案扣除 padding，exact 或 range 上限不足仍报原错误。外框 exact 取指定值，其他情况按内容槽加 padding，平移为左上内边距减内容局部原点。圆角限制为不超过任一半边，缺省无对应装饰就省略，裁剪仅在 clip 策略下产生。背景、边框为待声明 IR 而非图元或已提交结果，按原层序包围裁剪的内容。具名引用仍由调用者声明。只求贡献不组装装饰。捕获时如需外框视觉，按同一选择查询实际装饰，不能再排一次内容。

### Node 的占位独立于绘制

Core 将已有正文与外框计算开放为可续用的原子阶段，增加不具备绘制注册权的局部布局入口。保留 `compileNode` 的完整编译语义，不另设 Scene 编译器。

```ts
declare function measureNodeBody(
  canon: CanonicalNode,
  context: Pick<NodeCompileContext, 'measureText' | 'texLowering' | 'allocationWidthProposal' | 'irPath'>,
  prepared?: Pick<PreparedNodeLayout, 'content' | 'frame'>,
): Required<Pick<PreparedNodeLayout, 'content' | 'frame'>>;

type NodeBodyLayoutResult = Readonly<{
  layout: Required<Pick<PreparedNodeLayout, 'content' | 'frame' | 'placement' | 'allocationPoints'>>;
  alignmentGuides?: ReadonlyArray<LayoutAlignmentGuide>;
}>;

declare function layoutNodeBody(
  canon: CanonicalNode,
  context: Omit<NodeCompileContext, 'registerPaint' | 'registerClipPath'>,
  prepared?: PreparedNodeLayout,
): NodeBodyLayoutResult;

declare function compileNode(
  canon: CanonicalNode,
  context: NodeCompileContext,
  prepared?: PreparedNodeCompilation,
): CompiledNode;
```

`PreparedNodeLayout` 新增 `allocationPoints?: ReadonlyArray<Position>`，缺省表示尚未投影。`CompiledNode.layout` 由仅要求 `overall` 改为 `WithRequiredProperties<PreparedNodeLayout, 'overall' | 'allocationPoints'>`；直接完整编译与先布局再编译均从该字段交付占位，无需额外调度。`prepared` 省略即无已验证工作；执行器保证所传部分在本次仍有效。正文与外框足以推导请求时不做剩余布局。若需要位置、旋转、对齐线或锚点，再补齐主体局部布局。`layoutNodeBody` 只保证正文、框、主体定位和占位就绪，不要求计算标签，不能将该部分标为 `overall`。`compileNode` 消费这些准备项，补齐未就绪的标签测量与放置，只有含全部所需标签的完整布局才能作为 `overall` 直接绘制。`allocationPoints` 为带外边距的主体外框四角，按左上、右上、左下、右下排列，使用与绘制相同的局部几何；不加入标签绘制范围或阴影。先变换四角再取所需空间的包围盒。未产生对齐线时省略。最终编译使用已完成的 `layout` 及仍有效的绘制部分，不能从绘制边界数组的顺序反推占位。普通正文只消费水平提案；这不授权对任意组件删除纵向约束。

### Path 占位先于输出

相同的描边图元可以具有不同的占位点，视觉包络不能回答这个问题。旧提供者只在 `compile` 返回时交出两者，即使宿主不迭代图元也不能阻止回调提前绘制。Core 将路径定义分为布局与发射；目标、正文和标签求值的结果沿用到输出。普通贡献只支付实际需要的几何成本，不给整条 Path 开试绘例外。

```ts
declare const pathPartBrand: unique symbol;
type PathLayoutPart<TKind extends 'stroke' | 'labels'> = Readonly<{
  [pathPartBrand]: TKind;
  boundsPoints: ReadonlyArray<IRPosition>;
}>;

type PathStrokeGeometry = Readonly<
  Pick<CanonicalPath, 'strokeWidth' | 'isStrokeEnabled' | 'lineCap' | 'lineJoin' | 'dashPattern' | 'dashOffset'>
>;
type PathDefinitionLayoutContext<TPath extends IRPathBase = IRPathBase> = Readonly<{
  path: PathDefinitionConfig<TPath>;
  round: (value: number) => number;
  strokeGeometry: PathStrokeGeometry;
  materializePath: (input?: Readonly<{ children?: ReadonlyArray<IRStep> }>) => ReadonlyArray<PathCommand>;
  resolveHostLabel: (label: IRPathLabel) => PathDefinitionLabel;
  layoutStroke: (source?: IRPathBase) => PathLayoutPart<'stroke'> | null;
  layoutHostLabels: (input: InputPathLabel) => PathLayoutPart<'labels'>;
  layoutBoundaryLabels: (input: ReadonlyArray<InputPathBoundaryLabel>) => PathLayoutPart<'labels'>;
}>;
type PathDefinitionEmitContext<TPath extends IRPathBase = IRPathBase> = Readonly<{
  path: PathDefinitionConfig<TPath>;
  round: (value: number) => number;
  appearance: CompiledPathAppearance;
  emitPart: (part: PathLayoutPart<'stroke' | 'labels'>) => ReadonlyArray<ScenePrimitive>;
}>;
type PathDefinitionLayout<TOutputInput> = Readonly<{
  boundsPoints: ReadonlyArray<IRPosition>;
  outputInput: TOutputInput;
}>;
type PathDefinition<TPath extends IRPathBase = IRPathBase, TOutputInput = undefined> = {
  name: string;
  schema: ZodType<TPath>;
  layout: (context: PathDefinitionLayoutContext<TPath>) => PathDefinitionLayout<TOutputInput> | null;
  emit: (context: PathDefinitionEmitContext<TPath>, input: TOutputInput) => Iterable<ScenePrimitive>;
};
declare function definePath<TPath extends IRPathBase, TOutputInput = undefined>(
  definition: PathDefinition<TPath, TOutputInput>,
): PathDefinition<TPath, TOutputInput>;
type AnyPathDefinition = Readonly<{
  name: string;
  schema: ZodType;
  layout: (context: never) => PathDefinitionLayout<unknown> | null;
  emit: (context: never, input: never) => Iterable<ScenePrimitive>;
}>;
```

- 保留名称、schema、原样返回和同一注册解析通路；内置 Stroke、Extension 的 Ribbon 和自定义定义均使用两个必填同步回调。擦除值只在同一绑定内配对。移除 `PathDefinition.compile`、`PathDefinitionCompileContext`、`StrokeEmitter`、`PathCompileResult` 及旧上下文操作；不保留旧定义驱动。无私有载荷时显式返回 `outputInput: undefined`。回调须确定、无副作用，不得把上下文、绘制结果、可变资源或发布权放入布局。
- `layout` 返回 null 即无占位和输出，不调用 emit；非空结果由提供者明确交付**完整的宿主局部点集**，包括所采用的标签和装饰，不由宿主猜测或重加。空点集不贡献占位；即使 emit 返回空迭代也不取消已确定的占位。先校验点集再以原有包围中心确定宿主 rotate / scale，点和图元各应用一次。首个图元承接原主体身份与路径动画，保留分组与元数据规则。emit 按返回顺序给出未包宿主变换的图元，不能改写占位。主体装饰或空结果仍遵守原有错误、裁剪及资源校验。
- `strokeGeometry` 只投影当前宿主在继承、覆盖与默认解析后的描边几何，字段一律同 CanonicalPath，线宽缺省为 1；不含填充、描边 paint、颜色、透明度、阴影或混合模式，单改这些绘制值不使未读相关视觉的布局失效；isStrokeEnabled 仍在补默认线宽前判定，不能以线宽非零反推。纯几何读取不触发 paint、clip 或图元；所读值变化必须使相关事实失效。颜色及资源身份不是布局参数，要由样式决定额外领域几何时须用 schema 中独立的几何输入。
- `materializePath` 无参数时按当前步骤取几何命令，替换 children 时只取替代几何，不求描边或图元。标准描边请求直接使用已绑定目标和描边阶段，不递归调用 PathDefinition；省略 source 取当前路径**未包宿主变换**的主体、标记和标签，显式 source 按独立局部路径求标准描边并应用该来源自身的变换。标签请求保留来源、采样、侧向偏移和边界法向，返回定位后的角点和不透明引用。Ribbon 用轮廓、采样与两类标签合成点集，输出只补样式和相应图元。宿主只在 emit 读取 appearance 时登记所需 paint；布局不能取得发射服务。
- 现有 Mark 的图元包络确实参与描边占位。仅由 Stroke 显式请求所需标记的局部视觉，隔离资源并在最终输出复用同一份标记几何及可核验的资源；不得为此发射主体、箭头或标签。没有这项视觉依赖的尺寸请求必须零发射。标签按布局角点计入，不能从发射结果反推。标记视觉查询失败归首次需要它的求值；仅输出失败不污染尺寸请求。
- **Mark 的输入身份。** MarkDefinition 签名不变。涉及标记的冷编译、先布局后输出和增量编译均以同一局部规则解析 stroke 和 fill：普通色透传，缺省取 contextStroke，资源由 Core 按标准登记的内容身份给出引用，不受登记顺序或外部宿主别名影响。标记可以观察这些规范值；依赖变化使相关视觉事实失效。选中后按原声明重登记，按本轮宿主返回值绑定图元中获授权的 paint 引用，返回 undefined 时按原标记规则取 contextStroke，不做任意字符串替换。同一标记内，若多个输入映射为同一局部资源 ID，各自正式登记值在上述缺省处理后必须一致：字符串按值、contextStroke 按种类、资源引用按 ID 比较，种类不同即不同。若不一致，以 CORE_CONTRACT_VIOLATION 拒绝并回滚，不按字段来源、声明先后或对象身份猜测。此规则只针对沿线标记；端点箭头仍在输出阶段使用原宿主。未知引用按契约拒绝，正式资源同 ID 异内容仍是冲突，失败不得提交。自定义宿主通过改变登记返回值影响标记几何的旧行为不再保留。
- 每个 part 由本次布局产生，只能在其对应输出中调用 emitPart；多次读取复用已完成的局部工作，不授予额外发布权。原有宿主裁剪快照与资源授权仍逐项校验。伪造、跨实例、跨选择、过期引用、非法点或图元均为契约违约；一般提供者错误保留来源和原因。上下文随回调结束失效。

Core 对执行器的公开入口如下，`pathLayoutBrand` 如同其他品牌不导出。

```ts
declare const pathLayoutBrand: unique symbol;
type PreparedPathLayout = Readonly<{
  [pathLayoutBrand]: never;
  boundsPoints: ReadonlyArray<IRPosition>;
}>;
declare function layoutPath(
  resolution: PathResolution,
  context: Omit<PathCompileContext, 'registerPaint' | 'registerClipPath' | 'resources'>,
  prepared?: PreparedPathCompilation,
): Required<Pick<PreparedPathCompilation, 'layout' | 'targetMap'>> & Pick<PreparedPathCompilation, 'stroke'>;
```

`PreparedPathCompilation` 新增 `layout?: PreparedPathLayout | null`，undefined 未求、null 已求为空。非空点已经应用宿主变换。`CompiledPath` 新增必填 `layout: PreparedPathLayout | null`；`compilePath` 签名不变，消费同一准备项，保留 `PathEmitOutput.boundsPoints` 作为该事实的完整编译投影。已准备的 emit 必须配套有效的 layout 和目标绑定，禁止以旧绘制重建布局。传入已求 layout（含 null）却缺目标绑定，或传入已求 emit（含 null）却缺 layout、目标绑定或空值状态不一致，均以 CORE_CONTRACT_VIOLATION 拒绝；空 Map 是合法绑定。layoutPath 不接收绘制服务；Core 只在实际查询标记视觉时按需创建隔离 paint registry，保留所用绘制输入及局部引用。compilePath 采用此结果时核验输入、向当前宿主重新登记并重映射资源引用，不能直接沿用隔离 ID、再次发射标记或泄漏未选资源。执行器保证提供者、提案、目标、所读样式、字体、作用域及依赖仍有效；私有载荷与 part 同布局保留，跨轮无法核验则重算。仅绘制变化不能重做仍有效的几何，输出使用本轮外观和资源；沿用现有空结果、事务提交和拒绝回滚语义。

## 行为、失败语义与兼容性

- **默认行为。** 等价输入下首次与增量交付一致。保持 [065](./065-compiled-layout-paint.md) 的布局与绘制影响分离；不把父项放置变化传播为无条件的子项尺寸失效。首次纯尺寸求值不创建完整子树绘制工作区。未选结果只在仍有消费者时保留；跨轮仅保留成功提交且可核验的事实。
- **可恢复失败。** 三个 `try` 操作只把原有可恢复试算错误返回为 `failed`。调用方可选择另一合法候选，或在当前调用中用 `raise` 按原原因、来源路径与提供者提升；不得把失败当零尺寸或跨轮复用失败凭据。失败若影响选择，其读取也影响后续失效。路径查询保留原有直接抛错语义。仅输出时可发现的错误推迟到第一次真正需要它的局部查询或正式输出，不预先试绘所有候选。`resolvePathTargets` 若首次构造隔离输出即失败，直接抛出对应的提供者错误并保留原因及来源，不转成空坐标或 `failed`；目标无效仍标明 source 或 points 下标，失败不消耗放置权。
- **不可恢复失败。** 伪造、过期、跨实例、环境不符或重复放置，错误分支或轴，非法尺寸、提案和指南线，无基线补丁等契约错误沿 `CORE_CONTRACT_VIOLATION` 路径立即终止。尺寸须有限非负，坐标及端点有限。同一未决事实的依赖环必须诊断；领域反馈只在有界规则内求解，不得以新键无限递归。保留现有引用错误、重复名称与提供者错误分类。不承诺旧试算序号。候选告警只随实际采用的依赖交付一次；执行失败或宿主拒绝时，名称、资源、输出、私有状态、依赖和 revision 一并不推进。
- **破坏性替换。** 替代 [052](./052-unified-composite-compilation.md) 的单一 `CompositeDefinition.compile`、[053](./053-layout-measurement-reuse.md) 的跨回调身份限制、[102](./102-upward-layout-facts.md) 的 `intrinsicMinimum` 附加字段，以及 [089](./089-incremental-composite-contract.md)、[097](./097-composite-subtree-context.md) 中依赖回调内重放的部分。废止输出时因 defaults / theme 改变而隐式重编译子树的行为；贡献请求不再接受完整布局替代。保留最小 / 自然的独立语义与 Flex 同时需要时先自然、失败即停的顺序。删除 `CompositeCompileContext`（含 `evaluation`、`proposal`、`measureChild`、`layoutChild`、`replay`）、`CompositeEvaluation`、`CompositeContributionResult`、`LayoutMeasurementProbe`、`LayoutChildResult`、`CompositeReplay`、`CompositeReplayWrapper`、`CompositeCompileResult`、`CompositeEvaluationResult`。`LayoutChildProbe` 改为泛型，`LayoutChildFailure` 保留。旧定义、手写上下文和依赖绘制试错的提供者必须改写，无别名、兼容执行器或双轨注册。
- **依赖旧回调的跨包入口。** `@retikz/layout` 删除 `compileFlexLayout`、`compileGridLayout`、`compileOverlayLayout`、`compileTrackLayout`、`LayoutProbeChild`、`MeasuredLayoutChild`、`PlacedLayoutChild`、`requireLayoutProbe`、`measureLayoutChild`、`placeLayoutChild`、`replayLayoutChildren`；`@retikz/standard/presentation` 删除 `compileSurface`、`compileSurfaceContent`。这些是对旧执行上下文的直接入口，不保留另一套可绕过实例和依赖核验的驱动。独立容器经 IR 和直接投影组合；同一 owner 的数值组使用上述分配和外框能力。原有作者工厂与 artifact 格式不变。
- **React / Vanilla。** 不增加作者属性、不改变 JSON IR 或 renderer 协议。两端使用相同定义与执行器；来源追踪、槽位、文字、锚点、裁剪、绘制顺序和捕获语义一致。生成位置不是新的作者写地址。
