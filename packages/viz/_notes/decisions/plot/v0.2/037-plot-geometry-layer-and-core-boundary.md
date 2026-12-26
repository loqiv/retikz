---
description: 在 @retikz/plot 引入独立 geometry 分层承接纯领域几何算法，确立 Plot 与 @retikz/core 的四级依赖边界并在 Core 抽出 pathLabelPositionRatioOf 原子能力
keywords: geometry、pathLabelPositionRatioOf、CoordinateFrame、PathCommand、CellGeometry、Plot、Core、分层边界
---

# ADR-037：Plot 领域几何分层与 Core 运行时依赖边界

- 状态：Accepted
- 决策日期：2026-12-25
- 关联：[版本规划](../../../roadmaps/plot/v0.2.md)、[可视化能力边界](../../../architecture/plot-visualization-complete.md)、[坐标语法设计](../../../architecture/plot-design.md)、[ADR-034](./034-coordinate-contract-decoupling.md)、[ADR-035](./035-plot-lowering-contract-decoupling.md)、[ADR-036](./036-unified-coordinate-curve-projection.md)
- 修订：[ADR-035](./035-plot-lowering-contract-decoupling.md) 与 [ADR-036](./036-unified-coordinate-curve-projection.md) 中归属 `contract` 与 `providers` 的曲线/单元投影、坐标帧纯几何及 Core 运行时复用边界

## 背景与目标

[ADR-034](./034-coordinate-contract-decoupling.md)、[ADR-035](./035-plot-lowering-contract-decoupling.md) 与 [ADR-036](./036-unified-coordinate-curve-projection.md) 已将 Core 场景树构造（`IRScope` / `IRNode` / `IRPath` / `IRStep`）从 Plot 领域层收口至下沉管线，并统一了 `CellGeometry` 与 `PathCommand` 投影契约。但在既有六层架构（`shared → schemas → contract → providers → resolve → pipeline`）下，仍存在两类基础架构拥堵：

1. **纯领域几何算法缺少独立归属层，导致 `contract` 与 `providers` 持续膨胀**：参数曲线采样与向心 Catmull-Rom 拟合、单元轮廓离散、笛卡尔与极坐标空间帧构造、旋转文本包围盒几何及位置抖动确定性采样算法，既依赖 Plot 领域契约（无法下沉 `@retikz/math` 或 `shared`），又必须同时被内置 `providers` 与领域 `resolve` 消费（无法反向放入 `resolve` 或 `pipeline`）。因此这些重型算法被迫滞留在 `contract` 与 `providers`，使契约层与适配层远超协议与注册职责。
2. **Plot 层对 `@retikz/core` 的运行时依赖缺少精确分级边界**：
   - Plot 轴标题沿线位置比例换算调用了 Core 完整的路径标签几何解析入口，引入不必要的路径标签默认补全耦合；
   - Plot 主题中性默认构造在 provider 层隐式回退调用 Core 默认主题色表，而非显式消费上下文已解析的 `CanonicalTheme` 颜色；
   - 图元下沉期通过运行时读取 Core Schema 形状反射宿主属性键，未从 Plot Source Schema 单一真源派生；
   - 现有分层门禁仅拦截 Core 场景树类型，尚未对 `geometry` 层及非下沉层级的 Core 运行时导入建立机械约束。

本决策的目标是在维持单一发布包 `@retikz/plot` 的前提下，确立独立领域几何层 `geometry` 与清晰的四级 `@retikz/core` 依赖边界，并在 `@retikz/core` 抽出权威位置比例换算原子 `pathLabelPositionRatioOf`。

## 决策：确立 `geometry` 七层单向拓扑、抽出 Core 位置比例原子并建立四级 Core 依赖红线

1. **在 `@retikz/plot` 确立七层单向依赖拓扑**：
   - 依赖方向修订为严格单向：`shared → schemas → contract → geometry → providers → resolve → pipeline`。
   - **`geometry` 职责边界**：专门承接依赖 Plot 领域契约（如 `CoordinateFrame`、`CellGeometry`、`AxisTextLayout`、`PositionScale`）、具备独立输入输出与可测试语义的纯空间/屏幕几何算法，包括通用曲线与单元投影、坐标系空间帧与几何度量、以及位置调整纯数学算法。
   - **`geometry` 禁止事项**：不查 registry，不解释 Source IR 配置默认值、等价简写与继承级联，不选择默认 provider，不持有编译或迭代布局状态，不构造任何 Core 场景树 IR。
   - **`contract` 与 `providers` 回归薄层**：`contract` 仅保留协议类型、窄上下文与 `defineXxx` 入口；`providers` 仅保留内置 Definition 声明、轻量适配与 registry 合并。既有从 `@retikz/plot` 包根公开导出的通用投影函数与常量保持公开契约不变，其内部所有权由 `contract` 迁至 `geometry`。

2. **在 `@retikz/core` 抽出权威路径标签位置比例原子 `pathLabelPositionRatioOf`**：
   - `@retikz/core` 公开纯值换算函数 `pathLabelPositionRatioOf`，统一覆盖全部 7 个 `PathLabelPosition` 关键字（`at-start`、`very-near-start`、`near-start`、`midway`、`near-end`、`very-near-end`、`at-end`）、数值透传与省略默认 `0.5`，由 Core 路径标签解析与上层包（如 Plot 轴标题定位）共同消费，避免上层调用完整路径标签几何解析或复制位置词汇表。

3. **确立 `@retikz/plot` 对 `@retikz/core` 的四级依赖边界**（原则：不复制 Core 权威值语义，也不放任 Core 运行时泄漏）：
   - **L1（纯值原子类型、受控词汇枚举与持久化 Schema）**：全包允许通过 `import type` 复用 Core 图形值原子与宿主服务类型（`PathCommand`、`IRGraphicStyle`、`IRPaintValue`、`IRShapeValue`、`IRContextualColor`、`IRFont`、`IRTextBlock`、`IRBoxSize`、`IRPathArrow`、`NodeTextAlign`、`NodeLabelPlacement`、`CssColorValue`、`CanonicalTheme`、`TextBlockMeasurer`、`TextBlockMetrics` 等），以及通道开放写回面 `ChannelWriters` 的宿主类型协议；仅 `schemas` 层合法复用 Core 值原子 Zod Schema 与受控词汇枚举（如 `Side`、`ThemeMode`）维护持久化 IR 单一真源，并由 Plot Schema 同源派生宿主属性投影键集合。
   - **L2（清理多余 Core 运行时调用）**：Plot 主题中性默认构造显式接收已解析的分类调色板，不再隐式回退调用 Core 默认主题色表；轴标题位置换算改用 Core 原子 `pathLabelPositionRatioOf`；移除图元下沉对 Core Schema 对象的运行时反射。
   - **L3（不可复制的 Core 权威值协议，严格限缩于窄边界）**：保留 Core 权威值协议工具而不复制其语义——`geometry` 仅允许复用 `commandArcPointAt`、`commandArcSweep` 与 `pathLabelPositionRatioOf` 三个无状态纯值协议函数；`getPathStepSlots`、`resolveBoxSpacing`、`mergeGraphicStyle`、`categoricalColorAt`、`Side` 与外部值原子校验 Schema 仅限缩于 `resolve` 窄边界与 `pipeline` 下沉边界，禁止进入 `shared`、`contract`、`geometry` 或 `providers`。
   - **L4（Core 场景树 IR 与宿主运行时）**：`IRScene`、`IRScope`、`IRChild`、`IRNode`、`IRPath`、`IRPathBase`、`IRStep`、`IRCoordinate`、`IRNodeDefault`、`IRNodeLabel`、`IRPathLabel` 的构造与 Core Composite / 宿主运行时集成由 `pipeline` 下沉边界独占。

理由：

1. **消除依赖方向死锁**：`providers` 需要直接装配内置坐标系与位置调整的纯几何实现且不得反向依赖 `resolve`；引入 `geometry` 层使“薄 `contract`”“薄 `providers`”与严格单向无环依赖同时成立，类比 `@retikz/math` 之于 `@retikz/core` 的 `providers`。
2. **避免复制平行语义**：保留 Core 对 `PathCommand` 扫角约定、路径标签位置词汇、`BoxSpacing` 级联与 `opacity` 因子合并的单一真源，避免为追求表面零导入在 Plot 内造出语义漂移的副本。
3. **平稳奠定长期架构基线**：本决策不修改持久化 `IRPlot` Schema，不破坏 `@retikz/plot` 既有包根公开 API，可在零下游破坏前提下确立清晰的分层与静态门禁基线。

## 基础数据结构与公开契约

### 1. `@retikz/core` 新增公开纯值原子（非破坏增量）

```ts
/**
 * 将路径标签位置关键字或数值折算为沿线比例
 * @description 覆盖全部 7 种 `PathLabelPosition` 关键字；传入数值时不做校验或截断原样透传（持久化合法范围由 `PathLabelSchema` 约束），省略或传入 `undefined` 时默认返回 `0.5`
 * @param position 可选路径标签位置关键字或数值比例
 * @returns 沿线位置比例
 */
export declare const pathLabelPositionRatioOf: (position?: PathLabelPosition | number) => number;
```

- 归属：`@retikz/core` 包根公开导出，供 Core 路径标签解析与上层包共同复用。

### 2. `@retikz/plot` 分层与公开面约定

- `@retikz/plot` 包根既有公开的通用投影能力（`DEFAULT_CURVE_SAMPLES`、`SampleCurveCommandsOptions`、`sampleCurveCommands`、`canProjectSegment`、`projectCoordinateSegment`、`canProjectPolyline`、`projectCoordinatePolyline`、`canProjectGridLine`、`projectCoordinateGridLine`、`densifyCellContour`、`DensifyCellContourOptions`、`canProjectCell`、`projectCoordinateCell`）保持签名与公开导出不变，内部实现所有权迁入 `geometry` 层。
- Plot 主题中性默认构造属于包内能力，要求显式传入已解析的分类调色板，不再隐式回退调用 `@retikz/core` 的默认主题色表。
- 本 ADR 不修改持久化 `IRPlot` Schema，不新增或移除 `@retikz/plot` 包根公开 API。

## 行为、失败语义与兼容性

- **默认行为**：
  - `@retikz/core` 的 `resolvePathLabelPlacement` 委托 `pathLabelPositionRatioOf`，全部 7 种关键字（`at-start: 0`、`very-near-start: 0.125`、`near-start: 0.25`、`midway: 0.5`、`near-end: 0.75`、`very-near-end: 0.875`、`at-end: 1`）、数值透传与省略默认 `0.5` 行为完全不变；
  - `@retikz/plot` 的曲线采样拟合、单元轮廓投影、笛卡尔/极坐标空间帧与几何计算、Jitter 确定性随机位移、主题默认色板和图元宿主属性下沉与迁移前完全等价。
- **失败与诊断**：
  - 全部既有异常类型、诊断码、报错边界（如非法采样数、缺少投影能力、非负边距、重复轴位置与缺失主题注册）保持不变；
  - 包内分层门禁对跨层反向导入、运行时依赖环、受保护层类型环与已完成层的非法 `@retikz/core` 运行时/场景树导入在测试阶段直接失败。
- **兼容性 / breaking**：
  - `@retikz/core` 为纯增量非破坏公开导出（新增 `pathLabelPositionRatioOf`）；
  - `@retikz/plot` 对外公开 API、持久化 `IRPlot` Schema 与运行时行为零破坏性变更；主题中性默认构造属于包内私有能力，不构成公开破坏。
- **React / Vanilla 等价性**：
  - 本决策不修改持久化 `IRPlot` Schema、Vanilla authoring 输入与 React props 表面，`@retikz/plot-react`、`@retikz/plot-vanilla`、`@retikz/chart` 与 JSON IR 天然等价且无需代码适配。
