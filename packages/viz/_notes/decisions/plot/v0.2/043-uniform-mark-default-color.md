---
description: 删除 Plot markBase 中的 defaultColorGroup 与 defaultColorIndex，回归纯 Grammar of Graphics 默认配色（未显式着色图元统一使用主题 palette.categorical[0]），并由上层 Chart 在 lowering 时按需显式指定异色
keywords: defaultColorGroup、defaultColorIndex、markBase、IRPlotMark、palette.categorical、默认配色、Plot、Chart
---

# ADR-043：移除 `defaultColorGroup` / `defaultColorIndex` 并统一图元默认配色

- 状态：Accepted
- 决策日期：2026-12-31
- 关联：[版本规划](../../../roadmaps/plot/v0.2.md)、[可视化能力边界](../../../architecture/plot-visualization-complete.md)、[Chart 005 连接散点](../../chart/v0.1/005-connected-scatter.md)、[Chart 006 回归图](../../chart/v0.1/006-regression.md)

## 背景与目标

此前 `@retikz/plot` 的编译期默认颜色采用按 `marks` 声明顺序递进的游标分配（`palette.categorical[nextIndex++]`），同时在 `markBase` 公开了两个控制字段：

- `defaultColorGroup`：让多个同组图元共享首次出现时分配到的色板槽位；
- `defaultColorIndex`：跳过游标直接钉死 `palette.categorical[index]`。

这套机制混合了 Series 驱动库（按声明顺序轮换色板）与 Grammar of Graphics（多图元组合构成单一视觉对象）的冲突假设：

1. **隐式顺序耦合**：在 Plot 中插入参考线、背景带或标注图元会导致后续所有未着色图元的默认色整体漂移，对人类与 LLM 都不可预测。
2. **概念泄露**：`defaultColorGroup` 主要服务于 `@retikz/chart` 将多图元 recipe 粘回同一颜色槽位，把上层业务分组概念泄露进了底层 `IRPlotMark` 公共契约。
3. **冗余索引能力**：当图元需要精确颜色或主题色板槽位时，已可通过 `properties`（静态颜色或 Core `$palette.<name>.<index>` token）或 `color` / `fill` / `stroke` 数据通道直接表达，无需再暴露 `defaultColorIndex`。

**目标**：让 `@retikz/plot` 回归纯 Grammar of Graphics 默认配色模型，彻底移除 `defaultColorGroup`、`defaultColorIndex` 及跨图元顺序游标；明确上层 `@retikz/chart` 的异色配色归属。

## 决策：未显式着色图元统一取 `palette.categorical[0]`

- **`@retikz/plot` 公开契约与编译行为**：
  - 从 `markBase`（从而从 `PointMark`、`IntervalMark`、`PathMark`、`LinkMark` 的 Schema 与 `IRPlotMark` 类型）直接删除 `defaultColorGroup` 与 `defaultColorIndex`，不保留别名、兼容层或静默忽略。
  - 删除编译期跨图元色板索引调度（`assignDefaultColorPaletteIndices` 与 `defaultColorPaletteIndices`）。所有未声明颜色编码且未声明常量 paint 的图元，统一使用当前有效 Plot 主题的 `palette.categorical[0]`（经 `channelContext.defaultColor` 透传），与图元在 `marks` 数组中的位置无关。
  - 显式常量 paint（如 `color` / `fill` / `stroke`，含 `$palette.*` Core 主题 token）与数据驱动颜色通道（如 `color` / `fill` / `stroke` 字段映射，仍按 ordinal/continuous/diverging scale 消费完整 `palette.categorical`）优先级与行为不变。
- **`@retikz/chart` 边界归属**：
  - 移除 `resolveChartSemanticMarks` 中的 `__chart.default-color.*` 分组注入；同色多图元复合配方（如 `ranged-dot`、无 `series` 时的 `connected-scatter` 默认/muted 模式）不再写入任何默认色字段，天然共享 Plot 的 `palette.categorical[0]`。
  - 需要无 `series` 异色的 Chart 配方（如 `regression` 的趋势线与 `connected-scatter` 在 `colorMode: 'mark'` 下的连线）由 Chart 解析阶段调用 `@retikz/plot` 公开的 `resolvePlotTheme`（含 `plotThemeDefinitions`、`theme.defaultPlot` 与 `plotExtension.defaultPlot` 级联）取得有效分类色板，在对应成员未显式配置颜色时通过 `categoricalColorAt(palette, 1)` 写入明确 `stroke`。

## 基础数据结构与公开契约

| 包              | 符号 / 字段                                                             | 变更前                                                                            | 变更后                                                                                                                            |
| --------------- | ----------------------------------------------------------------------- | --------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| `@retikz/plot`  | `markBase.defaultColorGroup`                                            | `NonBlankStringSchema.optional()`                                                 | 删除（strictObject 拒收）                                                                                                         |
| `@retikz/plot`  | `markBase.defaultColorIndex`                                            | `NonNegativeIntegerSchema.optional()`                                             | 删除（strictObject 拒收）                                                                                                         |
| `@retikz/plot`  | 未着色图元默认色                                                        | 按 `defaultColorIndex` / `defaultColorGroup` / 声明顺序轮换 `palette.categorical` | 统一取有效 `palette.categorical[0]`                                                                                               |
| `@retikz/chart` | `ChartRecipeResolveContext.palette` / `ChartMarkResolveContext.palette` | 无                                                                                | 可选非空只读 `NonEmptyReadonlyArray<CssColorValue>`，经 Plot 公开 `resolvePlotTheme` 推导，用于无 `series` 异色配方解析默认成员色 |

## 行为、失败语义与兼容性

- **局部确定性**：新增、删除或重排无颜色编码图元不再改变其他图元的默认颜色；无颜色编码时的形状图例字形复用图元的默认首色或显式填充色。
- **失败语义**：在任意 Plot mark IR 中传入 `defaultColorGroup` 或 `defaultColorIndex` 均由 `strictObject` Schema 直接抛出 `ZodError`。
- **兼容性 / Breaking**：`0.2.x` Alpha 破坏性变更，直接删除旧字段，不提供兼容转换或迁移 fallback；`@retikz/plot-vanilla`、`@retikz/plot-react`、`@retikz/chart` 与 `apps/docs` 同步收敛。
