---
description: 将 PositionBindingSchema 的范围边界绑定从 edge 升级为统一的归一化范围比例 fraction，支持 start/center/end 关键字与 [0, 1] 数值并移除 PositionEdge
keywords: PositionBindingSchema、IRPlotPositionBinding、PositionFractionKeyword、PositionFractionSchema、PositionFraction、fraction、NormalizedFractionSchema、位置编码、Plot
---

# ADR-042：统一范围归一化位置绑定 `fraction`

- 状态：Accepted
- 决策日期：2026-12-31
- 关联：[版本规划](../../../roadmaps/plot/v0.2.md)、[可视化能力边界](../../../architecture/plot-visualization-complete.md)、[坐标语法设计](../../../architecture/plot-design.md)
- 修订：修订 [ADR-021](./021-unified-mark-position-inputs.md) 的第三类位置输入，将 `{ edge: 'start' | 'end' }` 替换为 `{ fraction: 'start' | 'center' | 'end' | number }`，移除 `PositionEdge`；保留字段绑定 `{ field }`、数据空间常量 `{ value }`、三分支互斥约束以及实例来源和域贡献规则。

## 背景与目标

[ADR-021](./021-unified-mark-position-inputs.md) 将位置输入收敛为「数据字段 `{ field }`、数据空间常量 `{ value }`、范围边界 `{ edge: 'start' | 'end' }`」三类互斥原语。实践中有两类明显局限：

1. **表达力受限**：`{ edge }` 仅能表示角色范围的两个端点，无法表达面板居中（水印、空状态、四象限中心标注）、相对内缩的面板角标或事件顶部标签（如 `0.05` / `0.95`）、极坐标环带中径（`0.5`）或局部区间参考带（如 `0.25` 到 `0.75`）。
2. **属性名过窄且与全仓词汇割裂**：`edge` 仅指边界，语义上无法自然容纳居中与任意比例；而 `@retikz/core` 与 `@retikz/foundation` 已统一使用 `fraction` 与 `NormalizedFractionSchema`（`[0, 1]`）表达区间归一化比例。

**目标**：在不引入数据统计关键字、不引入坐标系专属方向词的前提下，将第三类位置输入升级为坐标系无关的「最终角色范围归一化位置」原语 `{ fraction }`，以最小正交集合统一覆盖端点、中点与任意 `[0, 1]` 范围比例定位。

## 决策：以 `{ fraction }` 替代 `{ edge }` 表达最终角色范围的归一化位置

将 `PositionBindingSchema` 的第三分支从 `{ edge: PositionEdge }` 直接替换为 `{ fraction: PositionFraction }`，同时移除 `PositionEdge`，不保留旧键别名或双读回退：

- **统一词汇**：复用 `@retikz/foundation` 的 `NormalizedFractionSchema`（闭区间 `[0, 1]` 有限实数），并与三个高频语义关键字 `'start' | 'center' | 'end'`（分别等价于 `0`、`0.5`、`1`）组成单一判别分支 `{ fraction }`。
- **单向线性插值**：`{ fraction }` 直接在当前视图最终坐标角色比例尺的 `range = [r0, r1]` 上按线性比例求值（`r0 + (r1 - r0) * t`，其中 `t ∈ [0, 1]`），自动跟随比例尺反转（`reverse`）、分面/轨道局部范围与布局收敛结果，天然适用于一维/二维笛卡尔、极坐标及任意自定义坐标系。
- **严守语法边界**：
  - 统计极值与聚合（`min` / `max` / `mean` / `median`）继续由 `@retikz/data` transform 计算后通过 `{ field }` 消费，不进入位置绑定关键字；
  - 屏幕方向词（`top` / `bottom` / `left` / `right` / `inner` / `outer`）不进入单维位置绑定；坐标轴放置 `AxisPlacementKind.Edge` 的坐标系原生 `edge` 语义保持不变；
  - 数值范围限定闭区间 `[0, 1]`，不开放越界比例（避免极坐标径向 `< 0` 穿过圆心退化或无边界溢出）；确需贴边外移时通过图元屏幕偏移表达。

理由：

1. **本质正交**：`{ field }`（数据字段）、`{ value }`（数据空间常量）、`{ fraction }`（映射后范围空间归一化位置）分别对应三种互不重叠的定位空间，`start` / `center` / `end` 与 `[0, 1]` 同属同一数学模型，零概念割裂。
2. **全仓一致且对 LLM 友好**：与 `@retikz/core` 的 `fraction: NormalizedFractionSchema` 词汇对齐，避免与 `scale.range`（数组）或 `NodeTarget.anchor` 撞词；三个关键字覆盖最高频语义，数值 `[0, 1]` 兜底全部精细相对定位，无需记忆长尾预设名。

## 基础数据结构与公开契约

以下变更归属 `@retikz/plot` 公开入口：

| 类别 | 符号 / 字段                                       | 变更前                                             | 变更后                                                                                               |
| ---- | ------------------------------------------------- | -------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| 移除 | `PositionEdge`（值与类型）                        | `'start' \| 'end'`                                 | 删除                                                                                                 |
| 新增 | `PositionFractionKeyword`（值与类型）             | 无                                                 | `{ Start: 'start', Center: 'center', End: 'end' }`（取值 `'start' \| 'center' \| 'end'`）            |
| 新增 | `PositionFractionSchema`                          | 无                                                 | `PositionFractionKeyword` 枚举与 `NormalizedFractionSchema`（`[0, 1]` 有限实数）的联合 Schema        |
| 新增 | `PositionFraction`（类型）                        | 无                                                 | `PositionFractionKeyword \| number`（由 `PositionFractionSchema` 推导）                              |
| 变更 | `PositionBindingSchema` / `IRPlotPositionBinding` | `{ field } \| { value } \| { edge: PositionEdge }` | `{ field } \| { value } \| { fraction: PositionFraction }`（三分支严格互斥，必填各自单键，无缺省值） |

未变部分：`Position1DEncodingSchema`、`Position2DEncodingSchema`、`Position3DEncodingSchema`、`PositionEncodingSchema` 及各图元上使用 `PositionBindingSchema` 的位置槽位（`position`、`from` / `to`、`bounds[role].from` / `to`、Link 端点与步骤投影位置）结构保持不变，自动继承新分支。

最小公开契约与示例：

```ts
export const PositionFractionKeyword = {
  Start: 'start',
  Center: 'center',
  End: 'end',
} as const;

export type PositionFractionKeyword = 'start' | 'center' | 'end';
export type PositionFraction = PositionFractionKeyword | number;

export type IRPlotPositionBinding = { field: string } | { value: number | string } | { fraction: PositionFraction };

// 面板居中标注（跨坐标系适用）
const centerMark = {
  type: 'point',
  encodings: { position: { x: { fraction: 'center' }, y: { fraction: 'center' } } },
  properties: { text: 'Empty' },
  contributeToDomain: false,
} as const;

// 数据与范围比例混用：按时间字段定位 X，固定在绘图区顶部 95% 高度
const topEventMarker = {
  type: 'point',
  encodings: { position: { x: { field: 'date' }, y: { fraction: 0.95 } } },
} as const;
```

## 行为、失败语义与兼容性

- **映射与边界精确性**：
  - 关键字归一化比例固定为 `'start' → 0`、`'center' → 0.5`、`'end' → 1`；数值输入直接使用 `t ∈ [0, 1]`。
  - 在角色最终比例尺 `range = [r0, r1]` 上按 `t === 0 ? r0 : t === 1 ? r1 : r0 + (r1 - r0) * t` 求值，保证两端与 `range[0]`、`range[1]` 精确一致且随 `reverse`、分面与轨道范围变化。
  - 目标角色缺少比例尺或 `range` 含非有限数时，映射结果按既有不可映射位置规则处理（不回退零值或像素原点）。
- **域贡献、实例来源、留白与溯源**：
  - `{ fraction }` 不参与数据域推导、字段类型推断、显式区间居中刻度生成与字段血缘记录；仅含 `{ fraction }` 或全部排除域贡献时，仍须由同角色其他图元或显式 `scale.domain` 提供有效定义域，缺域时按既有规则报错。
  - `{ fraction }` 不建立数据字段依赖：仅含 `{ value }` / `{ fraction }` 的图元按既有规则在每个实际坐标视图生成单一独立实例；与任意字段编码混用时按结果行逐行展开并复用范围比例位置。
  - 参与自动数据域留白计算（如点图元 `domainPadding`）时，若任一位置角色使用 `{ fraction }`，继续明确 fail-loud 抛出 `RetikzPlotError`（不虚构数据域值）。
- **失败与诊断**：
  - Schema 入口直接拒收（`ZodError`）：旧键 `{ edge }`、混合键（如 `{ field, fraction }` 或 `{ value, fraction }`）、未知关键字、超出 `[0, 1]` 的数值（含负数、`> 1`、`NaN`、`Infinity`）及额外未知属性。
  - 运行时输入与数据单元格返回值仍不解释为 `{ fraction }` 指令。
- **兼容性 / Breaking**：
  - `0.2.x` Alpha 破坏性变更：直接删除 `PositionEdge` 与 `{ edge }`，不保留兼容转换、旧名别名或新旧双轨。
  - 轴放置配置中的 `AxisPlacementKind.Edge` 与 `{ kind: 'edge', edge: string }` 属于坐标系原生轴边选择，不受本 ADR 影响。
- **React / Vanilla / Chart 等价性**：
  - `@retikz/plot-vanilla`、`@retikz/plot-react` 与 `@retikz/chart` 直接透传并消费同一 `IRPlotPositionBinding` 契约，不设仅限单一宿主的位置简写或旧键兼容；`@retikz/plot-vanilla` 的区间 `angle` 语法糖同步改写为 `{ from: { fraction: 'start' }, to: { fraction: 'end' } }`。
