---
description: 为 PathLabel 与 StepLabel 引入默认开启的 keepUpright 属性，在 sloped 沿切向旋转前自动翻正倒置角度并按翻正后方向施加 side 偏移。
keywords: IRPathLabel、PathLabelSchema、IRPathLabelDefault、CanonicalPathLabelPlacement、PathDefinitionLabel、placePathLabel、PlacedPathLabel、StepLabelProps、keepUpright、sloped、路径标签、自动翻正
---

# ADR-002：路径标签沿切向旋转保持正立（`PathLabel.keepUpright`）

- 状态：Accepted
- 决策日期：2026-12-22
- 关联：[Kernel v0.6 Roadmap](../../roadmaps/v0.6.md)、[Core 绘图完备设计](../../architecture/core-drawing-complete.md)、[标签附着与定位](../settled/label-placement.md)

## 背景与目标

`@retikz/core` 的 `NodeLabel` / `BoundaryLabel` 已提供 `keepUpright` 用于防止旋转标签倒立，而沿路径中心线采样的 `PathLabel`（含路径宿主标签与步骤标签）仅提供 `sloped` 布尔开关：启用 `sloped: true` 时直接按切向量方向角 `atan2(ty, tx)` 旋转。

这带来明确的图形表达缺口：

1. 在有向图回边、状态机反向转移、环形连线左半圆及从右向左绘制的折线/曲线上，采样切向角落在 `(90°, 270°)`，启用 `sloped: true` 会直接产生倒立文字，严重损害可读性。
2. 作者无法在不破坏路径语义（例如有向箭头方向、起点到终点的归一化 `position` 比例）的前提下手动纠正倒立标签。

本决策旨在为 `PathLabel` 补齐 `keepUpright` 公开契约，使沿切向旋转的路径标签默认保持正立可读，并明确翻正角度与 `side` 偏移、作用域继承及 authoring 适配层的统一语义。

## 决策：为 `PathLabel` 引入默认开启的 `keepUpright`，先翻正切向角再施加 `side` 偏移

在 `@retikz/core` 的 `PathLabel` 契约中新增可选布尔属性 `keepUpright`（经作用域默认合并后缺省为 `true`）。当 `sloped: true` 且 `keepUpright` 生效时，若归一化切向角落在 `(90°, 270°)`，先将旋转角翻转 180° 至 `(-90°, 90°)`，再以翻正后的阅读坐标系施加 `side` 偏移与旋转，使 `side: 'top'` / `'bottom'` 始终对应视觉上方/下方且文字保持正立；严格垂直切向（`±90°`）不翻转。

理由：

1. **遵循领域通用惯例与阅读直觉**：LaTeX TikZ 的 `sloped`（默认正立，需 `allow upside down` 才倒置）、Cytoscape `autorotate` 及地图沿路标注（`text-keep-upright`）均默认防倒立，并在翻正后的阅读坐标系中解释上方/下方偏移；默认 `true` 使高频反向边场景开箱即用，仅需倒置时显式关闭。
2. **复用 Core 既有标签词汇与继承链**：沿用 `BoundaryLabel` / `NodeLabel` 已确立的 `keepUpright` 字段名，不引入第二套同义布尔开关或拆改 `sloped` 类型；字段在 IR 中保持可选、在默认合并后解析为确定态 `boolean`，使 `scope.defaults.path.label.keepUpright` 与实例覆盖保持一致。
3. **跨宿主统一语义**：所有消费 Core 路径标签布局的宿主（内置 Stroke、Ribbon 及自定义 `PathDefinition`）与描边打断（`interrupt` / `gap`）统一基于翻正后的视觉外框计算，避免上层复制几何翻转逻辑。

## 基础数据结构与公开契约

### 1. `@retikz/core` 路径标签 IR 与默认继承契约

变更前：`PathLabelSchema`（`IRPathLabel`）与 `PathLabelDefaultSchema`（`IRPathLabelDefault`）仅包含 `sloped?: boolean`，不包含 `keepUpright`。

变更后：

```ts
// IRPathLabel（PathLabelSchema 推导类型）新增可选字段
export type IRPathLabel = {
  // ...既有字段保持不变
  /** 是否在 sloped 沿切向旋转且切向朝左时自动翻转 180° 保持正立；省略时继承作用域默认，仍省略则默认 true */
  keepUpright?: boolean;
};

// IRPathLabelDefault（PathLabelDefaultSchema，用于 scope.defaults.path.label）同步继承该可选字段
export type IRPathLabelDefault = {
  // ...既有字段保持不变
  keepUpright?: boolean;
};
```

字段约束：

- `keepUpright`：可选，`boolean`。IR Schema 不在解析期注入静态默认值，以保留 `undefined` 供 `scope.defaults.path.label` 继承链合并。

### 2. `@retikz/core` 规范化与路径扩展契约

变更前：`CanonicalPathLabelPlacement`、`CanonicalPathLabel` 与 `PathDefinitionLabel` 不包含 `keepUpright`。

变更后：经路径标签放置解析后统一补齐为确定态布尔值：

```ts
export type CanonicalPathLabelPlacement = {
  // ...既有字段保持不变
  /** 已补齐默认值的正立翻转开关（缺省解析为 true） */
  keepUpright: boolean;
};

export type CanonicalPathLabel = {
  // ...既有字段保持不变
  /** 已补齐默认值的正立翻转开关（缺省解析为 true） */
  keepUpright: boolean;
};

export type PathDefinitionLabel<TLabel extends IRPathLabel = IRPathLabel> = {
  // ...既有字段保持不变
  /** 已补齐默认值的正立翻转开关（缺省解析为 true） */
  keepUpright: boolean;
};
```

`HostPathLabel`（`Omit<PathDefinitionLabel, 'interrupt' | 'gap'>`）随之自动包含确定态 `keepUpright: boolean`。

同时将 Core 既有的原子路径标签定位入口 `placePathLabel` 与返回类型 `PlacedPathLabel` 纳入 `@retikz/core` 公开导出，并将入参收窄为已解析的放置配置，供上层布局（如 `@retikz/link` 边标签预留框计算）直接复用单一几何真源：

```ts
export type PlacedPathLabel = {
  left: number;
  top: number;
  transforms?: Array<Transform>;
  boundsPoints: Array<IRPosition>;
};

export declare const placePathLabel: (
  canon: Pick<CanonicalPathLabelPlacement, 'side' | 'sloped' | 'distance' | 'keepUpright'>,
  sample: CurveSegmentSample,
  block: Readonly<{ width: number; height: number }>,
  context?: Readonly<{ round?: (value: number) => number; placement?: Readonly<{ sideOffset?: number }> }>,
) => PlacedPathLabel;
```

### 3. `@retikz/react` 路径段标签组件契约

变更前：`<PathLabel>`（`PathLabelProps`）自动继承 `IRPathLabel` 全部配置字段，而 `<StepLabel>`（`StepLabelProps`）仅显式选取 `position`、`side`、`sloped`、`interrupt`。

变更后：

```ts
export type StepLabelProps = Pick<IRPathLabel, 'position' | 'side' | 'sloped' | 'keepUpright' | 'interrupt'> & {
  /** 标签文字内容；必须是字符串 */
  children: string;
};
```

## 行为、失败语义与兼容性

- **默认行为**：
  - `sloped` 为 `false` 或省略时，`keepUpright` 不产生任何旋转或偏移效果。
  - `sloped` 为 `true` 时，根据采样切向量计算原始方向角 `rawDeg = atan2(ty, tx) * 180 / π`（范围 `(-180°, 180°]`）：
    - 当 `keepUpright` 为 `true`（默认）且归一化角度严格位于 `(90°, 270°)`（等价于 `rawDeg > 90°` 或 `rawDeg < -90°`）时，旋转角翻转 180° 落入 `(-90°, 90°)`（`rawDeg > 90°` 时减 `180°`，`rawDeg < -90°` 时加 `180°`，避免产生 `360°` 或 `-180°` 冗余角）；
    - 当切向严格垂直（`rawDeg === 90°` 或 `rawDeg === -90°`）或切向朝右（`[-90°, 90°]`）时，不翻转；
    - 当 `keepUpright` 为 `false` 时，保持原始切向角 `rawDeg`，允许文字随路径方向倒置。
  - **先翻正角度再按 `side` 偏移**：以翻正后的有效角度作为标签局部坐标系旋转角，绕路径采样锚点旋转经 `side` 与 `distance` 偏移后的文本块；因此反向路径（如 `180°` 翻正为 `0°`）上 `side: 'top'` 落在视觉上方、`side: 'bottom'` 落在视觉下方、`side: 'left'`/`'right'` 落在视觉左右侧，`side: 'center'` 居中于采样点。
  - **包围盒与描边打断**：`boundsPoints` 与 Scene `GroupPrimitive` 的 `rotate` 变换均使用同一有效旋转角；`interrupt: true` 据翻正后的最终视觉包围盒计算断口区间。
  - **作用域继承**：遵循 `实例 label.keepUpright` > `内层 scope.defaults.path.label.keepUpright` > `外层 scope.defaults.path.label.keepUpright` > 内置默认 `true`；`defaults.reset` 包含 `'path'` 或 `true` 时阻断外层继承并回落内置默认 `true`。
  - **不改变 `NodeLabel` / `BoundaryLabel` 默认值**：节点边界标签因 `rotate` 接受显式数值角度，继续维持既有 `keepUpright` 默认 `false` 不变。
- **失败与诊断**：
  - 非布尔值的 `keepUpright` 在 IR Schema 入口校验阶段失败，沿用既有 Zod 校验错误契约；无新增运行时错误码或编译警告。
  - 增量编译在 `CanonicalPathLabel.keepUpright` 变更时失效放置缓存并复用未变文本度量。
- **兼容性 / breaking**：
  - **0.x 行为变更**：既有 `sloped: true` 且切向朝左（`rawDeg ∈ (-180°, -90°) ∪ (90°, 180°]`）的路径/步骤标签，若未显式声明 `keepUpright: false`，将自动翻正且 `side` 偏移改按视觉上下左右解释；需要旧倒立行为时显式传入 `keepUpright: false`。
  - **类型变更**：`CanonicalPathLabelPlacement`、`CanonicalPathLabel` 与 `PathDefinitionLabel` 新增必填字段 `keepUpright: boolean`；经 Core 解析函数生成的调用方无感知，手写构造这些内部/扩展对象的自定义代码或测试 mock 需补齐该字段。
  - 不保留旧行为兼容开关或别名字段。
- **React / Vanilla 等价性**：
  - `@retikz/vanilla` 的路径、步骤、`way` 语法与 `defaults.path.label` 直接复用 `IRPathLabel` / `IRPathLabelDefault`，天然等价支持 `keepUpright`。
  - `@retikz/react` 的 `<Path label>`、`<PathLabel>`、`<Step label>`、`<StepLabel>` 与 `<Scope defaults={{ path: { label } }}>` 完整透传 `keepUpright`，与 Vanilla 和 Core IR 表达同一契约。
