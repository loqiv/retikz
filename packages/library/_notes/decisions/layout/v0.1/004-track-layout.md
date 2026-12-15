---
description: 新增领域无关多槽轨道流布局 TrackLayout，统一轨道尺寸原子契约并吸收 paired-flow，实现三包一致公开契约。
keywords: TrackLayout、TrackLayoutItem、TrackLayoutSlot、LayoutTrackSize、trackScope、layout.trackLayout、paired-flow、LayoutGuides
---

# ADR-004：新增多槽轨道流布局 TrackLayout

- 状态：Accepted（2026-12-13，人工确认；经 `gpt-6.2-sol` 门禁审查并完成全部阻断项修订）
- 提案日期：2026-12-13
- 关联：[Layout v0.1 roadmap](../../../roadmaps/layout/v0.1.md) · [Layout 包家族](./001-layout-package-family.md) · [Layout 排版辅助框](./002-layout-guides.md) · [Layout 布局库设计](../../../architecture/layout-library-design.md)

## 背景与目标

表单、键值面板、图例与符号表常需将多个有序槽位作为一条不可拆分的条目排布：首槽按最宽内容自动对齐（或手动定宽），其余槽按比例分摊剩余空间，超限时按整条自动折列或折行。`FlexLayout` 无法跨条目对齐内部槽宽，`GridLayout` 无法按容器空间动态折列且需打散条目；包内已有的两槽 `paired-flow` 纯函数也不具备完整布局契约与多槽比例能力。本决策新增领域无关第四容器 `TrackLayout`（`layout.trackLayout`），统一共享轨道尺寸契约并取代旧 `paired-flow`。

## 核心决策

- **多槽轨道流模型**：每条子项包含 1 至多个有序槽位（可含 `null` 空槽占位），条目内各槽始终水平并排（间距 `slotGap`），条目间沿 `direction`（默认 `vertical`）排布并在 `wrap: 'wrap'` 且主轴存在有限可用空间时按整条不可拆分地折列或折行。最终槽轨道数取 `Math.max(tracks.length, maxItemSlotCount)`（无子项且未传 `tracks` 时为 `0`）。
- **共享轨道尺寸与默认推导**：将原 `GridTrackBreadthSchema` / `GridTrackSchema` 与 `GRID_LAYOUT_MAX_TRACKS_PER_AXIS` 提升更名为 `LayoutTrackBreadthSchema` / `LayoutTrackSizeSchema` 与 `LAYOUT_MAX_TRACKS_PER_AXIS`（`10_000`），供 `GridLayout` 与 `TrackLayout` 共用同一轨道尺寸词汇与求解语义。省略 `tracks` 或其长度不足最终轨道数时，槽 0 默认 `content(natural)` + `start`，其余槽默认 `fraction(1)` + `stretch`。
- **轨道对齐作用域（`trackScope`）**：
  - `uniform`（默认）：全容器内所有条目的同号内容驱动轨道统一按全局最宽对齐（水平模式与垂直模式均生效）；
  - `per-line`：垂直模式下每条物理列各自按本列最宽计算内容轨道；水平模式下每条条目按自身各槽内容宽独立排布（不强制同行不同条目的内容槽互相撑宽）。单列不折列时两者等价。
- **统一纯几何求解与兼容性**：从 `@retikz/layout` 移除旧 `PairedFlow*` 公开导出，改以同源 `TrackFlow*` 纯几何求解契约支撑 `TrackLayout` 与上层组合（含 `@retikz/standard` 图例，保持既有图例像素级布局语义兼容）。`LayoutItemKind`、`LayoutItemSchema`、`LayoutArtifactSchema` 与 `layoutGuides`（[ADR-002](./002-layout-guides.md)）同步纳入 `track` 分支，辅助框维持 tree-shaking。

## 公开契约

### `@retikz/layout`

**变更与删除**：

- `GRID_LAYOUT_MAX_TRACKS_PER_AXIS`、`GridTrackBreadthSchema` / `IRGridTrackBreadth`、`GridTrackSchema` / `IRGridTrack` 更名为 `LAYOUT_MAX_TRACKS_PER_AXIS`、`LayoutTrackBreadthSchema` / `IRLayoutTrackBreadth`、`LayoutTrackSizeSchema` / `IRLayoutTrackSize`；`GridLayoutSchema` 引用同步更新，JSON 形态不变。
- `LayoutItemKind` 新增 `Track: 'track'`；单子项 `LayoutItemBaseSchema` 的 `kind` 仅接受 `flex | grid | overlay`（拒绝 `{ kind: 'track', child }`）；`LayoutItemSchema` / `IRLayoutItem` 与 `LayoutArtifactSchema` / `LayoutArtifact` 新增 `track` 分支。
- 删除原 `PairedFlow*` 类型及 `resolvePairedFlowIntrinsicMainProfile`、`resolvePairedFlowPlan`、`translatePairedFlowPlan`。

**新增枚举与 Schema / IR**：

```ts
export const TrackLayoutDirection = { Vertical: 'vertical', Horizontal: 'horizontal' } as const;
export const TrackLayoutWrap = { NoWrap: 'nowrap', Wrap: 'wrap' } as const;
export const TrackLayoutTrackScope = { Uniform: 'uniform', PerLine: 'per-line' } as const;
export type TrackLayoutDirection = ValueOf<typeof TrackLayoutDirection>;
export type TrackLayoutWrap = ValueOf<typeof TrackLayoutWrap>;
export type TrackLayoutTrackScope = ValueOf<typeof TrackLayoutTrackScope>;
```

- `TrackLayoutTrackSchema` / `IRTrackLayoutTrack`：`IRLayoutTrackSize | { size?: IRLayoutTrackSize; justify?: LayoutAlignment }`（省略项沿用槽位默认）。
- `TrackLayoutSlotSchema` / `IRTrackLayoutSlot`：`IRChild | null | { child: IRChild | null; justify?: LayoutAlignment }`。
- `TrackLayoutItemSchema` / `IRTrackLayoutItem`：`{ kind: 'track'; key?: string; slots: Array<IRTrackLayoutSlot>; margin?: BoxSpacingValue; alignSelf?: LayoutAlignmentWithBaseline }`（`margin` 默认 `0`；`slots` 长度 `1..LAYOUT_MAX_TRACKS_PER_AXIS` 且至少含 1 个非空 `child`）。
- `TrackLayoutSchema` / `IRTrackLayout`：继承 `CompositeBaseSchema` 与 `LayoutContainerBoxSchema`（`size: content`、`padding: 0`、`overflow: visible`），包含 `namespace: 'layout'`、`type: 'trackLayout'`、`direction`（默认 `'vertical'`）、`wrap`（默认 `'nowrap'`）、`trackScope`（默认 `'uniform'`）、`tracks`（默认 `[]`，上限 `LAYOUT_MAX_TRACKS_PER_AXIS`）、`slotGap`（默认 `0`）、`gap`（`LayoutRowColumnGap`，默认 `0`）、`alignItems`（`LayoutAlignmentWithBaseline`，默认 `'start'`）、`justifyContent` / `alignContent`（`LayoutDistribution`，默认 `'start'`）、`children`（默认 `[]`）。
- `TrackLayoutArtifactSchema` / `TrackLayoutArtifact`：所有矩形与轨道起点均处于容器 allocation 局部坐标系，包含 `{ kind: 'track'; container: LayoutArtifactContainer; items: Array<TrackLayoutArtifactItem>; lines: Array<TrackLayoutArtifactLine>; spacing: Array<LayoutSpacingArtifact> }`：
  - `TrackLayoutArtifactItem`：`{ key: string; sourceIndex: number; lineIndex: number; marginBounds: LayoutArtifactRect; itemBounds: LayoutArtifactRect; slots: Array<TrackLayoutArtifactSlot | null> }`（`slots` 长度与作者条目 `slots` 一致，空槽为 `null`）；
  - `TrackLayoutArtifactSlot`：`{ slotIndex: number; trackIndex: number; slotBounds: LayoutArtifactRect; allocationBounds: LayoutArtifactRect; visualBounds: LayoutArtifactRect; translation: { x: number; y: number } }`；
  - `TrackLayoutArtifactLine`：`{ index: number; bounds: LayoutArtifactRect; itemIndexes: Array<number>; tracks: Array<LayoutTrackArtifact> }`（`itemIndexes` 为输入数组零基索引，与对应项 `sourceIndex` 一致）。

**新增定义、工厂与纯几何求解入口**：

```ts
export type InputTrackLayoutConfig = Omit<IRTrackLayout, 'namespace' | 'type'>;
export const trackLayoutDefinition: CompositeDefinition<
  IRTrackLayout,
  typeof LAYOUT_NAMESPACE,
  'trackLayout',
  TrackLayoutArtifact
>;
export type TrackLayoutCompileArtifact = CompositeArtifactOf<typeof trackLayoutDefinition>;
export const createTrackLayout: (input: InputTrackLayoutConfig) => IRTrackLayout;
export const compileTrackLayout: (
  node: IRTrackLayout,
  context: CompositeCompileContext,
) => CompositeCompileResult<TrackLayoutArtifact>;
export const trackLayoutProvider: CoreDependencyProvider;

export type TrackFlowMeasuredSlot = Readonly<{
  minimum: Readonly<{ width: number; height: number }>;
  natural: Readonly<{ width: number; height: number }>;
}>;
export type TrackFlowItem = Readonly<{
  key: string;
  sourceIndex: number;
  slots: ReadonlyArray<TrackFlowMeasuredSlot | null>;
  margin?: BoundsInsets;
  alignSelf?: LayoutAlignment;
}>;
export type TrackFlowOptions = Readonly<{
  direction: TrackLayoutDirection;
  wrap: TrackLayoutWrap;
  trackScope?: TrackLayoutTrackScope;
  tracks?: ReadonlyArray<IRTrackLayoutTrack>;
  slotGap: number;
  gap: Readonly<{ row: number; column: number }>;
  alignItems?: LayoutAlignment;
  justifyContent?: LayoutDistribution;
  alignContent?: LayoutDistribution;
  availableMainSize?: number;
  availableCrossSize?: number;
  origin?: Readonly<{ x: number; y: number }>;
}>;
export type TrackFlowLine = Readonly<{
  itemIndexes: ReadonlyArray<number>;
  bounds: BoundsRect;
  tracks: ReadonlyArray<LayoutTrackArtifact>;
  minimumMainSize: number;
  naturalMainSize: number;
  minimumCrossSize: number;
  naturalCrossSize: number;
}>;
export type TrackFlowItemSlots = Readonly<{
  sourceIndex: number;
  lineIndex: number;
  marginBounds: BoundsRect;
  itemBounds: BoundsRect;
  slots: ReadonlyArray<BoundsRect | null>;
}>;
export type TrackFlowPlan = Readonly<{
  bounds: BoundsRect;
  lines: ReadonlyArray<TrackFlowLine>;
  slots: ReadonlyArray<TrackFlowItemSlots>;
  minimumMainSize: number;
  naturalMainSize: number;
  minimumCrossSize: number;
  naturalCrossSize: number;
}>;
export const calculateTrackFlowIntrinsicMainProfile: (
  options: TrackFlowOptions & Readonly<{ items: ReadonlyArray<TrackFlowItem> }>,
) => Readonly<{ minimum: number; natural: number }>;
export const solveTrackFlowPlan: (
  options: TrackFlowOptions & Readonly<{ items: ReadonlyArray<TrackFlowItem> }>,
) => TrackFlowPlan;
export const translateTrackFlowPlan: (plan: TrackFlowPlan, delta: Readonly<{ x: number; y: number }>) => TrackFlowPlan;
```

- 职责边界：`TrackFlow*` 负责纯尺寸输入的折行/折列分组、轨道宽求解、`margin` 预算、条目内物理 `y` 对齐（`LayoutAlignment`）、`justifyContent`/`alignContent` 物理分布及整体平移；`compileTrackLayout` 在此之上负责 Core 两阶段探测与按槽宽重测、基线对齐、溢出裁剪、`replay`、`TrackLayoutArtifact` 与 `layoutGuides` 叠加。
- `translateTrackFlowPlan(plan, delta)` 同步平移 `bounds`、`lines[].bounds`、`lines[].tracks[].start`（仅加 `delta.x`）以及 `slots[]` 内 `marginBounds`、`itemBounds` 与每个非空槽位 `x/y`，不改变尺寸。

### `@retikz/layout-vanilla` 与 `@retikz/layout-react`（同一契约的等价表达）

```ts
// @retikz/layout-vanilla
export type InputTrackLayoutSlot =
  InputChild | null | Readonly<{ child: InputChild | null; justify?: LayoutAlignment }>;
export type InputTrackLayoutItem = Omit<IRTrackLayoutItem, 'slots'> & { slots: ReadonlyArray<InputTrackLayoutSlot> };
export type TrackLayoutOptions = Omit<InputTrackLayoutConfig, 'children'> & {
  guides?: InputLayoutGuides;
  children?: ReadonlyArray<InputTrackLayoutItem>;
};
export const trackLayoutInputEmbedAdapter: InputEmbedAdapter<TrackLayoutOptions>;
export const trackLayout: (options: TrackLayoutOptions, authoring?: unknown) => InputEmbed<TrackLayoutOptions>;

// @retikz/layout-react
export type TrackLayoutProps = Omit<TrackLayoutOptions, 'children'> &
  Readonly<{ authoring?: unknown; children?: ReactNode }>;
export type TrackLayoutItemProps = Omit<InputTrackLayoutItem, 'kind' | 'key' | 'slots'> &
  Readonly<{ itemKey?: string; children?: ReactNode }>;
export type TrackLayoutSlotProps = Readonly<{ justify?: LayoutAlignment }> &
  (
    | Readonly<{ children?: never; ir?: never }>
    | Readonly<{ children: ReactNode; ir?: never }>
    | Readonly<{ children?: never; ir: InputEmbedContribution['node'] }>
  );
export const TrackLayout: LayoutEmbeddableComponent<TrackLayoutProps>;
export const TrackLayoutItem: FC<TrackLayoutItemProps>;
export const TrackLayoutSlot: FC<TrackLayoutSlotProps>;
```

React 中 `<TrackLayout>` 直属子元素须为 `<TrackLayoutItem>`；`<TrackLayoutItem>` 透明展开数组与 `Fragment`，忽略直接的 `null` / `undefined` / `boolean`（不占槽索引），将其余直接子元素按序映射为 `slots[0..k-1]`；显式空槽占位、单槽 `justify` 覆写或直接 `ir` 槽位通过 `<TrackLayoutSlot>` 表达（静态与运行时均禁止同时传入 `children` 与 `ir`）；`itemKey` 映射到持久化 `key`。

## 行为、失败语义与兼容性

- **预算来源与单向求解（`分组 → 冻结 x → 重测 y`）**：单轴是否存在有限可用内容空间由容器尺寸策略与父级布局提案共同决定（`fixed`、`fill` 或带有限父提案的 `content` 均产生有限预算）。在 `vertical + wrap` 下先按初始自然高度与 `margin` 完成折列分组并锁定列成员；冻结所有轨道宽度后，以精确槽宽重测非空槽获取折行后真实高度与水平基线，不因重测增高回退重分组（超出部分保留真实溢出与可选裁剪）。在 `horizontal` 下，`uniform` 先按全局最宽锁定内容轨道再按整条外部宽折行，`per-line` 按每条自身有效槽宽折行。
- **轨道尺寸与比例分配（与 Grid 一致）**：比例阶段仅纳入裸 `fraction` 及上限为 `fraction` 的 `minmax`；比例作用于最终轨道宽，采用迭代冻结（内容下限高于按 `factor` 算得份额的轨道冻结于下限，余量重分配给其余活跃比例轨道）。固定上限 `minmax` 不参与比例阶段；当内容下限大于固定上限时，遵循下限优先原则保留内容下限。无有限水平预算时 `fraction` 退化为对应自然内容宽。
- **外边距、空槽、分布与辅助框**：条目 `margin` 包裹整条 `itemBounds` 外侧（扣减折行/折列及水平可用预算，不计入轨道内容宽）。空槽不触发 probe/replay 且不贡献内容宽；中间空槽保留轨道占位，条目尾部连续空槽不追加多余 `slotGap`（确保全员仅含首槽时总宽不含 `slotGap`）。`justifyContent` / `alignContent` 分别作用于容器内容区内的物理水平与垂直整组剩余空间。基线对齐缺少基线时回退 `start`；空间不足但存在有限解时保留真实 allocation、overflow 与 `clip`，条目顺序保持声明顺序。`layoutGuides` 对 `track` 投影：`padding`/`bounds`/`gap`/`distributed` 沿用通用规则，`margin` 画 `marginBounds` 与 `itemBounds` 环带，`lines` 画 `line.bounds`，`tracks` 画各行/列轨道矩形，`slots` 画非空槽 `slotBounds`。
- **失败语义**：非法 `minmax`（下限为 `fraction` 或固定 `max < min`）、非正 `fraction`、负或非有限间距、重复显式 `key`、空 `slots` 或全 `null` 槽、超 `LAYOUT_MAX_TRACKS_PER_AXIS` 轨道在 Schema 入口 fail-loud；React 非法子元素、`<TrackLayoutSlot>` 同传 `children` 与 `ir` 或含多内容报错；probe/replay 失败沿 Core context 上报，非有限几何与纯 `TrackFlow` 非法测量值抛出 `RetikzLayoutError(GeometryInvalid)`。
- **兼容性**：Alpha 破坏性变更，不保留 `GridTrack*`、`GRID_LAYOUT_MAX_TRACKS_PER_AXIS` 与 `PairedFlow*` 旧名别名；既有 `FlexLayout`、`GridLayout`、`OverlayLayout` 及 `@retikz/standard` 离散图例布局行为与像素结果保持兼容；穷尽匹配 `LayoutItemKind` / `LayoutArtifact` 的消费方需补 `'track'` 分支。
